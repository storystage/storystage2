/**
 * The Blocks editor (`14-editors.md` section 3i): Blockly over one method at a time, on the
 * editor contract. The program belongs to the studio: the workspace is built from it
 * (`toBlocks`), each finished gesture becomes edits (`editsFor`) applied through `host.apply` as
 * one undo step, and any change made elsewhere (undo, the Prompter, Tiles) rebuilds the method.
 * A block dropped outside the method goes back (decision 0064), as do blocks the program would
 * refuse. A block's menu is ours (`blockMenu.ts`), in place of Blockly's.
 */
import * as Blockly from 'blockly/core';
import * as BlocklyEnglish from 'blockly/msg/en';
import {
  applyEdits,
  copyNode,
  EditRefused,
  idMinter,
  idsOf,
  indexProgram,
  isStatement,
  type Expression,
  type ListenerDecl,
  type MethodDecl,
  type NodeId,
  type Program,
  type Statement,
} from '@storystage/ast';
import { STORY_WORDS } from '@storystage/story-api';
import {
  aiWords,
  canDrop,
  copyProblem,
  describer,
  fill,
  inEventAlone,
  itemChange,
  listenerListOf,
  namesAt,
  newAssign,
  newSetItem,
  listInReach,
  listsToSetAt,
  newLocal,
  refusedWords,
  word,
  type MenuChange,
  type NameInScope,
  type PaletteLine,
  type PaletteTab,
  type VARIABLE_TYPES,
} from '@storystage/story-api/editing';
import {
  EMPTY_VIEW,
  type CodeEditor,
  type DropHint,
  type DropPlace,
  type EditorCommand,
  type EditorHost,
  type HighlightKind,
  type HighlightMark,
  type ViewState,
} from '@storystage/editor-contract';
import { markAi } from './aiMark.ts';
import { changeFor, detailPlace, menuFor, type MenuAction } from './blockMenu.ts';
import { defineBlocks } from './definitions.ts';
import { keepFocus } from './keepFocus.ts';
import { NoteField } from './noteField.ts';
import {
  askSides,
  dropFromPalette,
  freshIn,
  holdsKnown,
  slotWords,
  type AskRequest,
  type Fresh,
} from './drops.ts';
import { ADD_DETAIL_INPUT, AddDetailField } from './addDetail.ts';
import { dragsAlone } from './drag.ts';
import { editsFor } from './gestures.ts';
import { addItemAsk, addItemWords, chooseNeeded, takeOutItem } from './listItems.ts';
import { limitsFor, valueProblem } from './numberField.ts';
import { picturedChoice, picturesFor } from './pictures.ts';
import { soundsFor, type FilmSoundWords } from './sounds.ts';
import { RENDERER, registerRenderer, storyTheme } from './renderer.ts';
import {
  BlocksMismatch,
  expressionOf,
  fromBlocks,
  toBlocks,
  type BlockState,
  type WorkspaceState,
} from './mapping.ts';
import { inputOfPlace, missedQuestion, questionFits } from './questionDrop.ts';
import blockWords from './strings/en-GB.json' with { type: 'json' };
import { nodeType } from './shapes.ts';
import { toolboxFor, withNewIds } from './toolbox.ts';

const WORDS = blockWords as Readonly<Record<string, string>>;
/** What finds a list's "add ▾" for focus. It isn't saved. */
const ADD_ITEM_FIELD = 'SS_ADD_ITEM';
const STORY = STORY_WORDS as Readonly<Record<string, string>>;

/**
 * Blockly's own menu items that don't fit here: its undo (the studio keeps the one history),
 * comments (the program has its own comment block), collapsing, inline inputs, help, and its
 * duplicate, delete and disable, which ours replace (`blockMenu.ts`).
 */
const BLOCKLY_MENU = [
  'undoWorkspace',
  'redoWorkspace',
  'cleanWorkspace',
  'collapseWorkspace',
  'expandWorkspace',
  'workspaceDelete',
  'blockDuplicate',
  'blockComment',
  'blockInline',
  'blockCollapseExpand',
  'blockDisable',
  'blockDelete',
  'blockHelp',
];

/** What our keys do: the block menu's actions, and copy and paste (spec 14, 3d). */
type KeyAction = MenuAction | { readonly kind: 'copy' } | { readonly kind: 'paste' };

/** Each workspace's key actions: Blockly's menus and keys are shared by every workspace. */
const menuActions = new WeakMap<
  Blockly.Workspace,
  (block: NodeId | null, action: KeyAction) => void
>();

/** The block a key acts on: the one with focus, or the one a value stands in. */
function blockFor(scope: { focusedNode?: unknown }): Blockly.BlockSvg | null {
  let node = scope.focusedNode;
  while (node instanceof Blockly.BlockSvg && node.isShadow()) node = node.getParent();
  return node instanceof Blockly.BlockSvg ? node : null;
}

/**
 * Our keys, as in Tiles (`14-editors.md` section 3d): Ctrl+/ switches a statement off or on,
 * Ctrl+D duplicates it (Cmd on a Mac or iPad), Ctrl+C and Ctrl+V copy and paste it, and Alt+↑ and
 * Alt+↓ move it one place in its list. Blockly's own D, C, V and X make or take loose blocks
 * outside the program and its one history, so they go.
 */
function registerKeys() {
  const keys = Blockly.ShortcutRegistry.registry;
  const { KeyCodes } = Blockly.utils;
  const both = (code: number) => [
    keys.createSerializedKey(code, [KeyCodes.CTRL]),
    keys.createSerializedKey(code, [KeyCodes.META]),
  ];
  for (const blockly of ['duplicate', 'copy', 'paste', 'cut'])
    if (keys.getRegistry()[blockly]) keys.unregister(blockly);
  const alt = (code: number) => [keys.createSerializedKey(code, [KeyCodes.ALT])];
  const ours = [
    ['ss_switch', both(KeyCodes.SLASH), { kind: 'switch' }],
    ['ss_duplicate', both(KeyCodes.D), { kind: 'duplicate' }],
    ['ss_copy', both(KeyCodes.C), { kind: 'copy' }],
    ['ss_paste', both(KeyCodes.V), { kind: 'paste' }],
    ['ss_move_up', alt(KeyCodes.UP), { kind: 'moveUp' }],
    ['ss_move_down', alt(KeyCodes.DOWN), { kind: 'moveDown' }],
  ] as const;
  for (const [name, keyCodes, action] of ours) {
    if (keys.getRegistry()[name]) continue;
    keys.register({
      name,
      preconditionFn: (ws) => !ws.isDragging() && menuActions.has(ws),
      callback: (ws, e, _shortcut, scope) => {
        const block = blockFor(scope);
        const run = menuActions.get(ws);
        if (!run || (block && block.workspace !== ws)) return false;
        // Paste needs no block: with none, it goes at the end of the method.
        if (!block && action.kind !== 'paste') return false;
        e.preventDefault();
        run((block?.id as NodeId | undefined) ?? null, action);
        return true;
      },
      keyCodes: [...keyCodes],
    });
  }
  // Blockly's T goes to the palette: rolled up, that comes back first, or focus would go nowhere.
  const toPalette = keys.getRegistry()[TO_PALETTE];
  if (!toPalette?.callback || toPalette === ourToPalette) return;
  const go = toPalette.callback;
  ourToPalette = {
    ...toPalette,
    callback: (ws, ...rest) => {
      rolledUp.get(ws)?.();
      return go(ws, ...rest);
    },
  };
  keys.unregister(TO_PALETTE);
  keys.register(ourToPalette);
}
/** Blockly's own shortcut for its palette. */
const TO_PALETTE = Blockly.ShortcutItems.names.FOCUS_TOOLBOX;
let ourToPalette: Blockly.ShortcutRegistry.KeyboardShortcut | null = null;
/** The workspaces whose palette is rolled up, and what unfolds each. */
const rolledUp = new WeakMap<Blockly.WorkspaceSvg, () => void>();

/** Every method and listener in a program, by id. */
function ownerIn(program: Program, id: NodeId | null): MethodDecl | ListenerDecl | null {
  for (const t of program.types)
    for (const m of [...t.methods, ...t.listeners]) if (id === null || m.id === id) return m;
  return null;
}

/** The type a method or listener belongs to, for the palette's "your own" blocks. */
function typeOf(program: Program, id: NodeId | null): NodeId | null {
  for (const t of program.types)
    if ([...t.methods, ...t.listeners].some((m) => m.id === id)) return t.id;
  return null;
}

/**
 * `references` and `referenceWord` are the film's sounds and their labels (7.17): a sound block's
 * ▾ offers them, and the block, its undo labels and what's said show a sound by its label.
 */
export interface BlocksEditorOptions extends FilmSoundWords {
  /**
   * How big the blocks are drawn: Settings › Accessibility's text size (1, 1.25 or 1.5; decision
   * 0035). Blockly lays blocks out from its own text, so the whole workspace scales. Default 1.
   */
  readonly scale?: number;
  /**
   * Told when Blockly can't draw the open method, as when a value doesn't fit its place. The editor
   * has let go of its workspace by the time this returns to whoever asked for the drawing, so half
   * a method is never read back as the learner's edit. Without it, the error is thrown.
   */
  readonly onBroken?: (error: unknown) => void;
  /** Told when T, Blockly's key for the palette, has unfolded it (`foldPalette`). */
  readonly onPaletteUnfolded?: () => void;
  /**
   * Asks the learner for one value of a block just dropped (the shared cascade, section 2.3),
   * shown at `anchor`, the block's own element. Resolves to `null` for Escape, which cancels
   * the drop. Without it, a dropped block keeps its empty values.
   */
  readonly ask?: (
    request: AskRequest & { readonly anchor: Element | null },
  ) => Promise<Expression | null>;
  /**
   * Asks which detail to add to a block, for its "add detail ▾" (the shared `DetailMenu`), shown
   * at `anchor`. Resolves to the detail's name, or `null` for Escape. Without it, a row has no
   * "add detail ▾" and details are added from the block's menu.
   */
  readonly chooseDetail?: (request: {
    readonly program: Program;
    readonly node: NodeId;
    readonly anchor: Element;
  }) => Promise<string | null>;
  /**
   * The variable block's question, as it's dropped (the shared `NewVariable`, spec 14 2.3): a
   * name not in `taken`, and what kind of value it holds. `null` for Escape, which cancels the
   * drop. Without it, a dropped variable block puts nothing in.
   */
  readonly newVariable?: (request: {
    readonly taken: readonly string[];
    readonly anchor: Element | null;
  }) => Promise<{ readonly name: string; readonly type: VariableType } | null>;
  /**
   * The set block's question, as it's dropped (the shared `ChooseVariable`): which of the
   * variables there that may change, or, with `item`, that one of that list's items changes (27.9).
   * `null` for Escape, which cancels the drop.
   */
  readonly chooseVariable?: (request: {
    readonly names: readonly NameInScope[];
    readonly anchor: Element | null;
    /** For "set item … of … to …": `names` are the lists, and it asks only which of them. */
    readonly items: boolean;
  }) => Promise<{ readonly id: NodeId; readonly item?: boolean } | null>;
}

/** What a variable may hold, as the variable block's question offers it. */
export type VariableType = (typeof VARIABLE_TYPES)[number];

/** The Blocks editor, with the palette's object and tab, which the studio's picker sets. */
export interface BlocksEditor extends CodeEditor {
  setPalette(target: Expression, tab: PaletteTab): void;
  /**
   * Rolls the palette up, so the code has its room, or unfolds it. It stays as it is while the
   * palette's blocks change.
   */
  foldPalette(folded: boolean): void;
  /**
   * The open scene's dialogue lines, in script order, from the studio: the palette offers each as
   * a ready-made speak line under "from the script" (spec 06, 4.1). Give the same array until the
   * script changes.
   */
  setScriptLines(lines: readonly PaletteLine[]): void;
  /**
   * Scrolls the palette so the block drawn by `el` is in view, for Learn's Show me where: the
   * palette is Blockly's flyout, which the page can't scroll. False if `el` isn't in the palette.
   */
  revealInPalette(el: Element): boolean;
}

/** Room left above a block the palette is scrolled to, in pixels. */
const REVEAL_ROOM = 24;

/**
 * Learn's drop target, in the workspace's own units, so it scrolls and zooms with the blocks: the
 * dashed line's length, the label's height and padding, the gap from the line down to the label,
 * and the room left above it when the workspace is scrolled to it (as Tiles leaves, 96 px).
 */
const HINT_LINE = 96;
const HINT_LABEL = 28;
const HINT_PAD = 10;
const HINT_GAP = 8;
const HINT_ROOM = 96;
const SVG_NS = 'http://www.w3.org/2000/svg';

const sameHint = (a: DropHint | null, b: DropHint | null): boolean =>
  a === b ||
  (!!a &&
    !!b &&
    a.words === b.words &&
    a.at.parent === b.at.parent &&
    a.at.slot === b.at.slot &&
    a.at.index === b.at.index);

/**
 * Blockly 13 gives each connection's highlight a `figure` role, including inside the palette's
 * list, where only options may be (axe: aria-required-children). The highlight is only drawing,
 * so it is hidden from screen readers. To report to Blockly; remove when it is fixed there.
 */
function quietPalette(ws: Blockly.WorkspaceSvg) {
  const flyout = ws.getFlyout()?.getWorkspace();
  for (const path of flyout?.getParentSvg().querySelectorAll('.blocklyHighlightedConnectionPath') ??
    [])
    path.setAttribute('aria-hidden', 'true');
  // Which entry each palette block is (`toolbox.ts`), on the block as drawn.
  for (const block of flyout?.getTopBlocks(false) ?? [])
    if (block.data) block.getSvgRoot().setAttribute('data-callee', block.data);
}

/**
 * Blockly 13 marks its menu's items `aria-selected` as the highlight moves, which a `menuitem` may
 * not have (axe: aria-allowed-attr); focus already says which item is current. So it's taken off
 * while the menu is open. To report to Blockly; remove when it is fixed there.
 */
function quietMenu(doc: Document) {
  setTimeout(() => {
    const menu = doc.querySelector('.blocklyContextMenu');
    if (!menu) return;
    const strip = () => {
      for (const item of menu.querySelectorAll('[aria-selected]'))
        item.removeAttribute('aria-selected');
    };
    strip();
    new MutationObserver(strip).observe(menu, {
      subtree: true,
      attributeFilter: ['aria-selected'],
    });
  }, 0);
}

/** The scene itself, the palette's object until the learner picks one. */
const THE_SCENE: Expression = { id: 'palscene' as NodeId, kind: 'this' };

/**
 * Words broken into lines of about `width` characters, at spaces: Blockly's warning bubble draws
 * one line per line of text, so a long error would otherwise run across the whole workspace.
 */
export function wrapped(text: string, width = 50): string {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/u).filter(Boolean)) {
    if (line && line.length + 1 + word.length > width) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines.join('\n');
}

/** How long the words stay up when a question goes back: long enough to read twice, as in Tiles. */
const NOTE_MS = 8000;

/** The id of an error's warning on its block, so clearing it leaves any other warning alone. */
const ERROR_WARNING = 'ss-error';

export function createBlocksEditor(options: BlocksEditorOptions = {}): BlocksEditor {
  let ws: Blockly.WorkspaceSvg | null = null;
  let host: EditorHost | null = null;
  let owner: NodeId | null = null;
  /** The statement last copied, kept by this editor as Tiles keeps its own. */
  let clipboard: Statement | null = null;
  let loading = false;
  let settling: ReturnType<typeof setTimeout> | null = null;
  let stopListening: (() => void) | null = null;
  /** Watches the size of the space the editor has. */
  let sized: ResizeObserver | null = null;
  let stopKeeping: (() => void) | null = null;
  const highlights = new Map<HighlightKind, readonly HighlightMark[]>();
  /** The statements the Prompter has just built, which wear its solid badge. */
  let fresh: ReadonlySet<string> = new Set();
  let target: Expression = THE_SCENE;
  let tab: PaletteTab = 'actions';
  let lines: readonly PaletteLine[] = [];
  /** While the cascade asks about a dropped block, the workspace waits. */
  let asking = false;
  /** The block last picked up, by pointer or Blockly's move (M), until its drag is settled. */
  let moving: NodeId | null = null;
  /** Learn's drop target, and its drawing while it shows; each draw waits for Blockly's. */
  let hint: DropHint | null = null;
  /** How wide its words were drawn, in the workspace's own measure. */
  let hintWidth = 0;
  let hintDrawn: SVGGElement | null = null;
  let hintTurn = 0;
  /**
   * A question being dragged from the palette, and how many values in the method it fits (null
   * until worked out), so a miss can say why (the owner's choice of 30 Nov; spec 14, 3i.4). Its
   * `block` is as it left the palette: dropped on an empty value, Blockly puts that value inside it,
   * in the place of its "this penguin".
   */
  let question: { id: string; block: BlockState; fits: number | null } | null = null;
  /** Whether a drag is under way: marks worked out after it ended aren't drawn (S6's review). */
  let dragging = false;
  /** Why a question went back, shown over the code until `NOTE_MS` pass or something is moved. */
  let note: HTMLElement | null = null;
  let noteTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * The values in the method a palette question fits, each marked while it's dragged, as Tiles
   * marks them: worked out a tick after the drag starts, so the block moves at once.
   */
  function markFits(id: string) {
    question = null;
    if (!ws || !host || owner === null || tab !== 'questions') return;
    const block = ws.getBlockById(id);
    if (!block?.outputConnection || indexProgram(host.program()).has(id as NodeId)) return;
    const saved = Blockly.serialization.blocks.save(block) as BlockState | null;
    if (!saved) return;
    question = { id, block: saved, fits: null };
    setTimeout(() => {
      if (question?.id !== id || !dragging) return;
      const places = fitsFor(block);
      question = { ...question, fits: places.length };
      for (const at of places) {
        const value = ws?.getBlockById(at.node)?.getInput(inputOfPlace(at))?.connection;
        const held = value?.targetBlock();
        if (!(held instanceof Blockly.BlockSvg)) continue;
        held.addClass('ss-drop-fits');
        // A ring behind the block's outline, as Tiles draws a white ring round a dashed one.
        const outline = held.pathObject.svgPath;
        const ring = outline.cloneNode() as SVGElement;
        ring.setAttribute('class', 'ss-drop-ring');
        ring.removeAttribute('filter');
        outline.before(ring);
      }
    }, 0);
  }

  function fitsFor(block: Blockly.Block) {
    if (!host || owner === null) return [];
    const saved = Blockly.serialization.blocks.save(block) as BlockState | null;
    return saved ? questionFits(host.program(), owner, saved, options) : [];
  }

  function unmarkFits() {
    for (const block of ws?.getAllBlocks(false) ?? []) block.removeClass('ss-drop-fits');
    for (const ring of ws?.getCanvas().querySelectorAll('.ss-drop-ring') ?? []) ring.remove();
  }

  /**
   * Shows `words` over the top of the code for a while, aria-hidden, and says them; or puts them
   * away with `null`. Over the workspace, not the palette, and fixed there as the code scrolls.
   */
  function showNote(words: string | null) {
    if (noteTimer) clearTimeout(noteTimer);
    noteTimer = null;
    note?.remove();
    note = null;
    if (words === null || !ws || !host) return;
    host.announce(words);
    const p = ws.getInjectionDiv().ownerDocument.createElement('p');
    p.className = 'ss-drop-note';
    p.setAttribute('aria-hidden', 'true');
    p.textContent = words;
    p.style.left = `${ws.getMetricsManager().getAbsoluteMetrics().left + 8}px`;
    ws.getInjectionDiv().append(p);
    note = p;
    noteTimer = setTimeout(() => showNote(null), NOTE_MS);
  }

  /** A change that wasn't made: says so and why, over the code and aloud, once (7.20). */
  const refuse = (reason: string) => showNote(refusedWords(reason));

  /**
   * Where a place in a list of statements is on the workspace: the connection a block put there
   * would join (the list's own, or the one under the statement before), or null if it isn't drawn.
   */
  function connectionAt(at: DropPlace): Blockly.RenderedConnection | null {
    const input = ws?.getBlockById(at.parent)?.getInput(at.slot.toUpperCase());
    let connection = (input?.connection ?? null) as Blockly.RenderedConnection | null;
    for (let i = 0; i < at.index && connection; i++)
      connection = connection.targetBlock()?.nextConnection ?? null;
    return connection;
  }

  /** Where that connection is, in the workspace's own measure. */
  function pointOf(at: DropPlace): Blockly.utils.Coordinate | null {
    const connection = connectionAt(at);
    if (!connection) return null;
    const block = connection.getSourceBlock().getRelativeToSurfaceXY();
    const offset = connection.getOffsetInBlock();
    return new Blockly.utils.Coordinate(block.x + offset.x, block.y + offset.y);
  }

  /**
   * The drop target as drawn: a dashed line at the place, and its words in a label just under it,
   * clear of the block above, so they're read where the block will go.
   */
  function hintAt(at: Blockly.utils.Coordinate, words: string): SVGGElement {
    const doc = ws!.getParentSvg().ownerDocument;
    const make = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>) => {
      const el = doc.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      return el;
    };
    // Only a picture: Learn's step card says the words. It never takes the pointer from a drag.
    const g = make('g', {
      class: 'ss-drop-hint',
      'aria-hidden': 'true',
      'pointer-events': 'none',
      transform: `translate(${at.x},${at.y})`,
    });
    g.append(
      make('line', { class: 'ss-drop-line', x1: '0', y1: '0', x2: String(HINT_LINE), y2: '0' }),
    );
    const label = make('g', {
      transform: `translate(0,${HINT_GAP})`,
    });
    const box = make('rect', {
      class: 'ss-drop-label',
      height: String(HINT_LABEL),
      rx: String(HINT_LABEL / 2),
    });
    const text = make('text', {
      class: 'ss-drop-words',
      x: String(HINT_PAD),
      y: String(HINT_LABEL / 2),
      'dominant-baseline': 'central',
    });
    text.textContent = words;
    label.append(box, text);
    g.append(label);
    return g;
  }

  /**
   * Draws the drop target again where its place is now, once Blockly has drawn the blocks, or
   * takes it away: with no hint, a place not in the open method, or while one of the code's blocks
   * is moving. It stays as a palette's block is carried to it, until Blockly's own drop marker
   * shows (`.ss-drop-hint` in the studio's CSS). `scroll` brings a new one into view.
   */
  function drawHint(scroll = false) {
    const turn = ++hintTurn;
    hintDrawn?.remove();
    hintDrawn = null;
    if (!ws || !hint || movingOurs()) return;
    void Blockly.renderManagement.finishQueuedRenders().then(() => {
      if (turn !== hintTurn || !ws || !hint || movingOurs()) return;
      const at = pointOf(hint.at);
      if (!at) return;
      const drawn = hintAt(at, hint.words);
      ws.getCanvas().append(drawn);
      hintDrawn = drawn;
      const text = drawn.querySelector('text');
      const width = text?.getComputedTextLength?.() || hint.words.length * 8;
      hintWidth = width + 2 * HINT_PAD;
      drawn.querySelector('rect')?.setAttribute('width', String(hintWidth));
      if (!scroll) return;
      // Into the workspace's view, then the page's: the workspace often starts low on the page.
      const view = ws.getParentSvg().getBoundingClientRect();
      const box = drawn.getBoundingClientRect();
      if (box.top < view.top || box.bottom > view.bottom)
        ws.scroll(ws.scrollX, HINT_ROOM - at.y * ws.scale);
      // At once: a smooth scroll starts late on a busy computer, and the page then slides as the
      // learner presses the palette, so they pick up the block below (27 Dec 2026).
      drawn.scrollIntoView?.({ block: 'nearest' });
    });
  }

  /** Whether the block being moved is one the code has, not a new one from the palette. */
  const movingOurs = () => moving !== null && !!host && idsOf(host.program()).has(moving);

  /**
   * A palette's block let go over the drop target joins on there, though it's too far for
   * Blockly's own join: a learner holds a block by its middle and lets go on the target's words
   * (25 Dec 2026; twelve drops in fifteen on the target missed, and a missed block goes).
   */
  function joinAtHint() {
    if (!ws || !hint || moving === null || movingOurs()) return;
    const block = ws.getBlockById(moving);
    const top = block?.previousConnection;
    if (!block || !top || top.isConnected()) return;
    const place = connectionAt(hint.at);
    const at = pointOf(hint.at);
    if (!place || !at || !ws.connectionChecker.canConnect(place, top, false)) return;
    const target = new Blockly.utils.Rect(
      at.y,
      at.y + HINT_GAP + HINT_LABEL,
      at.x,
      at.x + Math.max(HINT_LINE, hintWidth),
    );
    if (block.getBoundingRectangleWithoutChildren().intersects(target)) place.connect(top);
  }

  const toolboxOf = (self: NodeId) =>
    toolboxFor(
      host!.program(),
      target,
      self,
      tab,
      lines,
      owner !== null && listInReach(host!.program(), owner),
    );

  /** The palette for the chosen object, as the program has it now. */
  function updatePalette() {
    if (!ws || !host) return;
    const self = typeOf(host.program(), owner);
    if (self) ws.updateToolbox(toolboxOf(self) as never);
    quietPalette(ws);
  }

  /**
   * The palette rolled up or not. Blockly leaves room for a flyout that isn't its `autoClose` kind,
   * so that's what a rolled-up one is; its container is hidden, which showing new blocks in it
   * leaves alone.
   */
  function foldPalette(folded: boolean) {
    const flyout = ws?.getFlyout();
    if (!ws || !flyout || folded === rolledUp.has(ws)) return;
    if (folded)
      rolledUp.set(ws, () => {
        foldPalette(false);
        options.onPaletteUnfolded?.();
      });
    else rolledUp.delete(ws);
    flyout.autoClose = folded;
    if (!folded) flyout.setVisible(true);
    flyout.setContainerVisible(!folded);
    // Blockly gives the list its `region` role as it shows the blocks, and not to an `autoClose` one.
    if (!folded) updatePalette();
    ws.recordDragTargets();
    ws.resize();
    refitNotes();
    drawHint();
  }

  /** Shows the open method as the program has it now, or tells `onBroken` that Blockly can't. */
  function rebuild() {
    if (!options.onBroken) return draw();
    try {
      draw();
    } catch (e) {
      // First, while the editor's still there to say whether it had focus.
      options.onBroken(e);
      letGo();
    }
  }

  /** Lets go of the workspace: nothing here reads or draws after it. */
  function letGo() {
    if (settling !== null) clearTimeout(settling);
    settling = null;
    showNote(null);
    question = null;
    stopListening?.();
    stopListening = null;
    sized?.disconnect();
    sized = null;
    stopKeeping?.();
    stopKeeping = null;
    if (ws) menuActions.delete(ws);
    hintTurn++;
    hintDrawn = null;
    hint = null;
    const old = ws;
    ws = null;
    host = null;
    old?.dispose();
  }

  /**
   * Blockly's own load. One that throws leaves Blockly's settings as they were part-way, for every
   * workspace on the page, so they're put back.
   */
  function load(state: WorkspaceState, into: Blockly.WorkspaceSvg) {
    const group = Blockly.Events.getGroup();
    const undo = Blockly.Events.getRecordUndo();
    try {
      Blockly.serialization.workspaces.load(state, into);
    } catch (e) {
      Blockly.Events.setGroup(group);
      Blockly.Events.setRecordUndo(undo);
      Blockly.utils.dom.stopTextWidthCache();
      throw e;
    }
  }

  function draw() {
    if (!ws || !host) return;
    const method = ownerIn(host.program(), owner);
    loading = true;
    Blockly.Events.disable();
    // Each word's width is kept until all is drawn, and it's drawn here: Blockly keeps them only for
    // its own load, so what's added below had every block's words measured again, one at a time.
    Blockly.utils.dom.startTextWidthCache();
    try {
      ws.clear();
      if (method) {
        owner = method.id;
        load(toBlocks(host.program(), method), ws);
        ws.getBlockById(method.id)?.setMovable(false);
        for (const block of ws.getAllBlocks(false)) {
          block.customContextMenu = menuOn(block);
          addDetailOn(block);
          addItemOn(block);
          chooseOn(block);
          dragsAlone(block);
        }
        ws.getTopBlocks(false)[0]?.render();
      }
    } finally {
      Blockly.utils.dom.stopTextWidthCache();
      Blockly.Events.enable();
      loading = false;
    }
    drawBadges();
    for (const [kind, marks] of highlights) paint(kind, marks);
    updatePalette();
    drawHint();
  }

  /**
   * The blocks back as the program has them, with focus on the block the learner was on: a move
   * by keyboard that's refused (or left outside the method) keeps their place. If Blockly hasn't
   * given the moved block focus back yet (later under load), focus goes to that block.
   */
  function putBack() {
    const was = Blockly.getFocusManager().getFocusedNode();
    const block =
      was instanceof Blockly.BlockSvg
        ? was
        : was instanceof Blockly.Field
          ? was.getSourceBlock()
          : null;
    const id = block && block.workspace === ws ? (block.id as NodeId) : moving;
    rebuild();
    if (id) focusOn(id);
  }

  /** After a gesture: the edits it made, one step, or the blocks back as they were. */
  function settle() {
    settling = null;
    if (!ws || !host || owner === null) return;
    // A drag, or words being typed in a block (Blockly's text editor, which sets the value at
    // each key): the step is made when it's done, so a value chosen anew can be drawn again.
    if (ws.isDragging() || Blockly.WidgetDiv.isVisible()) {
      settling = setTimeout(settle, 50);
      return;
    }
    try {
      settleNow();
    } finally {
      moving = null;
      question = null;
      drawHint();
    }
  }

  function settleNow() {
    if (!ws || !host || owner === null) return;
    joinAtHint();
    let read;
    try {
      read = fromBlocks(Blockly.serialization.workspaces.save(ws) as WorkspaceState);
    } catch (e) {
      if (!(e instanceof BlocksMismatch)) throw e;
      putBack();
      return;
    }
    // A block from the palette, landed in the method. (A value it took the place of is left
    // loose on the workspace by Blockly; the drop's edits take it out.)
    const program = host.program();
    const asked = question;
    const fresh = freshIn(program, read).map((f) =>
      f.node.id === asked?.id ? { ...f, node: expressionOf(asked.block) } : f,
    );
    // A palette block holding blocks the program has (a drag begun before the drop was a step,
    // landed in it; S6's find): never made a step, which would copy them. They go back.
    if (fresh.some((f) => holdsKnown(program, f))) return putBack();
    if (fresh.length === 1) return void dropped(fresh[0]!);
    if (fresh.length > 1) return putBack();
    const loose = ws.getTopBlocks(false).filter((b) => b.id !== owner);
    if (loose.length > 0) {
      // A question dropped anywhere but a value goes back and says why, on screen and aloud.
      const missed = question && loose.find((b) => b.id === question!.id);
      if (missed) showNote(missedQuestion(question!.fits ?? fitsFor(missed).length));
      // An event that holds no blocks has no place for one: nothing else says why it went back.
      else if (inEventAlone(program, owner)) showNote(word('drop.eventAlone'));
      else host.announce(WORDS['editor.looseBlock']!);
      putBack();
      return;
    }
    const result = editsFor(host.program(), read, options);
    if (result.kind === 'none') return;
    if (result.kind === 'putBack') return putBack();
    const applied = host.apply(result.edits, result.label, 'blocks');
    // Said aloud, as Tiles says it (14-editors 3f.5, 3i.9): "Move penguin say …".
    if (!applied.ok) {
      refuse(applied.reason);
      return putBack();
    }
    host.announce(result.label);
    // A value chosen in place is a new node: drawn again with its new id, focus on it if it had it.
    // A loop whose item changed kind is drawn again too, as its block still says the old one.
    if (result.renewed.size > 0 || result.edits.some((e) => e.kind === 'retype')) {
      const was = Blockly.getFocusManager().getFocusedNode();
      // Its ▾, when that has the focus: Enter then opens it again.
      const field = was instanceof Blockly.Field ? was : null;
      const block = field ? field.getSourceBlock() : was;
      const on = block instanceof Blockly.BlockSvg ? (block.id as NodeId) : null;
      const name = field?.name;
      rebuild();
      const next = on ? (result.renewed.get(on) ?? on) : null;
      if (next) focusOn(next, name);
    }
  }

  /** A block from the palette: placed, its values asked for, then one step (or nothing). */
  /**
   * The variable or set block's question, before its values are asked (spec 14, 2.3), as Tiles'
   * bar asks it: the block that's asked about, or `null` if nothing goes in. "set item … of … to …"
   * asks which list only when there's more than one (27.9).
   */
  async function askedFirst(fresh: Fresh, anchor: Element | null): Promise<Fresh | null> {
    const entry = ws?.getBlockById(fresh.node.id)?.data;
    if (!host || fresh.place.kind !== 'statement') return fresh;
    if (!['control:variable', 'control:assign', 'control:setItem'].includes(String(entry)))
      return fresh;
    const program = host.program();
    const names = namesAt(program, fresh.place);
    const mint = idMinter(program);
    if (entry === 'control:variable') {
      const made = await options.newVariable?.({ taken: names.map((v) => v.name), anchor });
      if (!made) return null;
      return { ...fresh, node: newLocal(made.name, { kind: 'story', name: made.type }, mint) };
    }
    const items = entry === 'control:setItem';
    const settable = items ? listsToSetAt(program, fresh.place) : names.filter((v) => v.assignable);
    if (settable.length === 0) {
      host.announce(WORDS[items ? 'editor.noListToChange' : 'editor.nothingToSet']!);
      return null;
    }
    const only = items && settable.length === 1 ? settable[0] : undefined;
    const chosen = only ?? (await options.chooseVariable?.({ names: settable, anchor, items }));
    if (!chosen) return null;
    // It says whose it is: the method's, the scene's (7.18; spec 14, 2.7) or the film's (27.1).
    const held = settable.find((v) => v.id === chosen.id);
    const node = (items || ('item' in chosen && chosen.item) ? newSetItem : newAssign)(
      chosen.id,
      mint,
      held,
    );
    return { ...fresh, node };
  }

  async function dropped(dropping: Fresh) {
    if (!host) return;
    const anchor = ws?.getBlockById(dropping.node.id)?.getSvgRoot() ?? null;
    let fresh = dropping;
    // Where focus goes afterwards: the new block, or else where it would have gone, so a learner
    // on the keyboard (Blockly's move, then the cascade) keeps their place, even after Escape.
    let then: NodeId = fresh.place.kind === 'statement' ? fresh.place.parent : fresh.place.node;
    asking = true;
    try {
      const asked = await askedFirst(dropping, anchor);
      if (!asked || !host) return;
      fresh = asked;
      const ask = options.ask;
      const outcome = await dropFromPalette(
        host.program(),
        fresh,
        ask ? (request) => ask({ ...request, anchor }) : null,
        options,
      );
      if (!host) return;
      if (outcome.kind === 'refused') refuse(outcome.reason);
      if (outcome.kind === 'edits') {
        const applied = host.apply(outcome.edits, outcome.label, 'blocks');
        if (applied.ok) {
          host.announce(outcome.label);
          const first = outcome.edits[0];
          if (first?.kind === 'insert') then = first.node.id;
        } else refuse(applied.reason);
      }
    } finally {
      asking = false;
      // The new blocks take the program's ids, and a cancelled drop goes.
      rebuild();
      focusOn(then);
    }
  }

  /** "add detail ▾" at the end of a statement's row, while it can take another detail. */
  function addDetailOn(block: Blockly.BlockSvg) {
    if (!host || !options.chooseDetail || !block.previousConnection) return;
    const items = menuFor(host.program(), block.id as NodeId);
    if (!items.some((i) => i.action.kind === 'addDetail')) return;
    block
      .appendDummyInput(ADD_DETAIL_INPUT)
      .appendField(new AddDetailField((b) => void chooseDetail(b.id as NodeId)));
  }

  /**
   * "or ▾" after a listener's last key or object, or "choose ▾" in an empty list (24 Nov 2026):
   * it asks for another through the cascade, which offers only those not chosen yet. After any
   * other list's last item, or in an empty one, it's "add ▾".
   */
  function addItemOn(block: Blockly.BlockSvg) {
    if (!host || !options.ask || block.type !== nodeType('arrayOf')) return;
    const add = addItemWords(host.program(), block.id as NodeId);
    if (!add) return;
    const empty =
      block.inputList.every((i) => !i.connection) &&
      listenerListOf(host.program(), block.id as NodeId) !== null;
    block
      .appendDummyInput(ADD_DETAIL_INPUT)
      .appendField(
        new AddDetailField(
          (b) => void addItem(b.id as NodeId),
          empty ? WORDS['block.chooseItem']! : add.shows,
          add.name,
        ),
        ADD_ITEM_FIELD,
      );
  }

  /** "choose ▾" on something an event needs that hasn't been chosen yet (spec 23). */
  function chooseOn(block: Blockly.BlockSvg) {
    if (!host || !options.ask || block.type !== nodeType('none')) return;
    const needs = chooseNeeded(host.program(), block.id as NodeId);
    if (!needs) return;
    block
      .appendDummyInput(ADD_DETAIL_INPUT)
      .appendField(
        new AddDetailField(
          (b) => void chooseNeed(b.id as NodeId),
          WORDS['block.chooseItem'],
          needs.name,
        ),
      );
  }

  /** What an event needs, asked for and put in its place, as one step. */
  async function chooseNeed(empty: NodeId) {
    const anchor = ws?.getBlockById(empty)?.getSvgRoot() ?? null;
    if (!host || !options.ask || asking) return;
    const needs = chooseNeeded(host.program(), empty);
    if (!needs) return;
    const { place, label } = needs;
    const put = (v: Expression, program: Program) => canDrop(program, place, v, options);
    asking = true;
    let value: Expression | null = null;
    try {
      const answer = await options.ask({ program: host.program(), place, label, anchor });
      if (answer) value = await whole(answer, put, anchor);
    } finally {
      asking = false;
    }
    if (value && host) applyChange(put(value, host.program()), value.id);
  }

  /** Another key or object, asked for, as one step ("Add up arrow to when W is pressed"). */
  async function addItem(list: NodeId) {
    const anchor = ws?.getBlockById(list)?.getSvgRoot() ?? null;
    if (!host || !options.ask || asking) return;
    const asks = addItemAsk(host.program(), list);
    if (!asks) return;
    asking = true;
    let value: Expression | null = null;
    try {
      const answer = await options.ask({ program: host.program(), ...asks, anchor });
      const at = host && indexProgram(host.program()).get(list)?.node;
      if (answer && at?.kind === 'arrayOf')
        value = await whole(
          answer,
          (v, program) => itemChange(program, list, at.items.length, v, options),
          anchor,
        );
    } finally {
      asking = false;
    }
    if (!value || !host) return;
    const program = host.program();
    const at = indexProgram(program).get(list)?.node;
    if (at?.kind !== 'arrayOf') return;
    // After "add ▾" focus stays on it, ready for the next, as in Tiles.
    const next = listenerListOf(program, list) ? undefined : ADD_ITEM_FIELD;
    applyChange(itemChange(program, list, at.items.length, value, options), list, next);
  }

  /**
   * An answer from a value menu made whole: the program's own ids, and for one of the maths and
   * tests ("??? + ???", 7.18) its sides asked for in turn at `anchor`, as a drop's are, each in
   * a program showing it where `change` puts it. `null` for Escape at a side, or when it can't
   * go there, which is said.
   */
  async function whole(
    answer: Expression,
    change: (value: Expression, program: Program) => MenuChange,
    anchor: Element | null,
  ): Promise<Expression | null> {
    const ask = options.ask;
    if (!host || !ask) return null;
    const program = host.program();
    const mint = idMinter(program);
    let refused: string | null = null;
    const value = await askSides(
      withNewIds(answer, mint),
      (v) => {
        const made = change(v, program);
        if (!made.ok) {
          refused = made.reason;
          return null;
        }
        try {
          return applyEdits(program, made.edits);
        } catch (e) {
          if (!(e instanceof EditRefused)) throw e;
          refused = e.reason;
          return null;
        }
      },
      (request) => ask({ ...request, anchor }),
      mint,
    );
    if (refused !== null) refuse(refused);
    return value;
  }

  /** A shared change, applied as one step and said aloud, then the method drawn again. */
  function applyChange(change: MenuChange, then: NodeId, field?: string) {
    if (!host) return;
    if (!change.ok) return refuse(change.reason);
    const applied = host.apply(change.edits, change.label, 'blocks');
    if (applied.ok) host.announce(change.label);
    else refuse(applied.reason);
    rebuild();
    focusOn(then, field);
  }

  /** Which detail, from the shared menu, then its value, as one step. */
  async function chooseDetail(node: NodeId) {
    const anchor = ws?.getBlockById(node)?.getSvgRoot();
    if (!host || !options.chooseDetail || !anchor || asking) return;
    asking = true;
    let detail: string | null;
    try {
      detail = await options.chooseDetail({ program: host.program(), node, anchor });
    } finally {
      asking = false;
    }
    if (detail) await act(node, { kind: 'addDetail', detail });
  }

  /**
   * A move, a way of walking or a gesture chosen from the shared menu, with its pictures, or a
   * paint, in place of Blockly's drop-down (`pictures.ts`). A value of the same type goes into the
   * block as Blockly's own choice does, and any other takes the block's place, as a drop there
   * would, so it's the same one step; Escape changes nothing. Focus goes back to its ▾ first,
   * as Blockly's drop-down gives it back, so it's on the value once it's drawn again.
   */
  function choosePictured(block: Blockly.Block): boolean {
    if (!host || !options.ask || !(block instanceof Blockly.BlockSvg)) return false;
    const program = host.program();
    const id = block.id as NodeId;
    const choice = picturedChoice(program, id, options.pictureOf);
    const holder = choice && indexProgram(program).get(choice.place.node)?.node;
    if (!choice || !holder) return false;
    if (asking) return true;
    asking = true;
    const label = slotWords(choice.place, holder as Statement | Expression);
    const anchor = block.getSvgRoot();
    const held = indexProgram(program).get(id)?.node;
    const swap = (v: Expression, p: Program) => canDrop(p, choice.place, v, options);
    const alike = (v: Expression | null) =>
      v?.kind === 'enum' && held?.kind === 'enum' && v.type === held.type;
    void options
      .ask({ program, ...choice, label, anchor })
      .then((answer) => (!answer || alike(answer) ? answer : whole(answer, swap, anchor)))
      .catch(() => null)
      .then((answer) => {
        asking = false;
        setTimeout(() => {
          const now = ws?.getBlockById(id);
          if (!now || !host) return;
          Blockly.getFocusManager().focusNode(now.getField('VALUE') ?? now);
          if (!answer) return;
          if (answer.kind === 'enum' && alike(answer)) now.setFieldValue(answer.value, 'VALUE');
          // Focus goes on the new value's ▾, as a drop-down leaves it, not on the whole block.
          else applyChange(swap(answer, host.program()), answer.id, 'VALUE');
        }, 0);
      });
    return true;
  }

  /** A block's menu: ours, in place of whatever Blockly offers. */
  function menuOn(block: Blockly.BlockSvg) {
    return (offered: unknown[]) => {
      offered.length = 0;
      if (!host) return;
      for (const item of menuFor(host.program(), block.id as NodeId))
        offered.push({
          text: item.words,
          enabled: true,
          callback: () => void act(block.id as NodeId, item.action),
        });
      // An item of a list: "Take up arrow out" (24 Nov 2026).
      const out = takeOutItem(host.program(), block.id as NodeId, options);
      if (out)
        offered.push({
          text: out.words,
          enabled: true,
          callback: () => applyChange(out.change, out.then),
        });
      if (offered.length > 0) quietMenu(block.getSvgRoot().ownerDocument);
    };
  }

  /**
   * A menu action or key, as one step, said aloud. Adding a detail asks for its value first,
   * through the cascade, as a drop does; Escape adds nothing.
   */
  async function act(node: NodeId, action: MenuAction) {
    if (!host || asking) return;
    let value: Expression | undefined;
    if (action.kind === 'addDetail') {
      if (!options.ask) return;
      const anchor = ws?.getBlockById(node)?.getSvgRoot() ?? null;
      asking = true;
      let answer: Expression | null;
      try {
        answer = await options.ask({
          program: host.program(),
          place: detailPlace(node, action.detail),
          label: STORY[`detail.${action.detail}`] ?? action.detail,
          anchor,
        });
        if (answer)
          answer = await whole(
            answer,
            (v, program) => changeFor(program, node, action, v, options),
            anchor,
          );
      } finally {
        asking = false;
      }
      if (!answer || !host) return;
      value = answer;
    }
    // The editor's words, so a label names a sound by its name (S6's #788).
    const change = changeFor(host.program(), node, action, value, options);
    if (!change.ok) return refuse(change.reason);
    const applied = host.apply(change.edits, change.label, 'blocks');
    if (applied.ok) host.announce(change.label);
    else refuse(applied.reason);
    // Blockly didn't make this change, so the method is drawn again from the program.
    rebuild();
    const first = change.edits[0];
    if (action.kind !== 'delete') focusOn(first?.kind === 'insert' ? first.node.id : node);
  }

  /**
   * Copy and paste, as Tiles has them (spec 14, 3d): copy keeps the statement a block is in;
   * paste puts a copy of it, with new ids and `copiedFrom`, after the statement the chosen block
   * is in, at the top of the method from its own block, or at its end with nothing chosen. Each
   * paste is one step in the studio's history. A value or the method's own block copies nothing.
   */
  function clip(kind: 'copy' | 'paste', node: NodeId | null): boolean {
    if (!host || owner === null) return false;
    const program = host.program();
    const index = indexProgram(program);
    // The statement the block is in: a value's own statement, or none for the method's block.
    let at = node === null ? undefined : index.get(node);
    while (at && !isStatement(at.node) && at.parent !== null) at = index.get(at.parent);
    const statement = at && isStatement(at.node) ? at : null;
    if (kind === 'copy') {
      if (!statement) return false;
      // What was copied before stays, as nothing was copied now.
      const problem = copyProblem(program, statement.node.id);
      if (problem !== null) {
        refuse(problem);
        return true;
      }
      clipboard = statement.node as Statement;
      host.announce(
        fill(WORDS['editor.copied']!, { what: describer(program, options)(clipboard) }),
      );
      return true;
    }
    if (!clipboard) {
      host.announce(WORDS['editor.nothingCopied']!);
      return false;
    }
    const method = ownerIn(program, owner);
    if (!method) return false;
    const place =
      statement && statement.parent !== null && typeof statement.key === 'number'
        ? { parent: statement.parent, slot: statement.slot, index: statement.key + 1 }
        : node === owner
          ? { parent: owner, slot: 'body', index: 0 }
          : { parent: owner, slot: 'body', index: method.body.length };
    const copy = copyNode(clipboard, idMinter(program));
    const drop = canDrop(program, { kind: 'statement', ...place } as never, copy, options);
    if (!drop.ok) {
      refuse(drop.reason);
      return false;
    }
    const applied = host.apply(drop.edits, drop.label, 'blocks');
    if (applied.ok) host.announce(drop.label);
    else refuse(applied.reason);
    rebuild();
    if (applied.ok) focusOn(copy.id);
    return applied.ok;
  }

  /**
   * Focus on a block, or its field named `field`, once Blockly's menu has closed: closing, it puts focus back where the menu
   * opened, on a block the redraw has replaced.
   */
  function focusOn(node: NodeId, field?: string) {
    setTimeout(() => {
      const block = ws?.getBlockById(node);
      const at = field === undefined ? null : block?.getField(field);
      if (block) Blockly.getFocusManager().focusNode(at ?? block);
    }, 0);
  }

  function onChange(e: Blockly.Events.Abstract) {
    if (e instanceof Blockly.Events.ViewportChange) refitNotes();
    if (loading || asking) return;
    if (e instanceof Blockly.Events.BlockDrag && e.isStart && e.blockId) {
      moving = e.blockId as NodeId;
      dragging = true;
      drawHint();
      showNote(null);
      markFits(e.blockId);
    }
    // A drag's end is settled as soon as Blockly is done with it, not at the next look 50 ms on,
    // so a quick learner's next drag is less likely to begin before the drop is a step.
    if (e instanceof Blockly.Events.BlockDrag && !e.isStart) {
      dragging = false;
      unmarkFits();
      if (settling !== null) clearTimeout(settling);
      settling = setTimeout(settle, 0);
      return;
    }
    if (e.isUiEvent) return;
    if (settling === null) settling = setTimeout(settle, 0);
  }

  /** Notes take as many lines as the workspace's width asks. */
  function refitNotes() {
    for (const block of ws?.getBlocksByType(nodeType('comment'), false) ?? [])
      for (const field of block.getFields()) if (field instanceof NoteField) field.refit();
  }

  /**
   * The AI badges as the program has them (spec 14, 3j). After one of the blocks' own steps they
   * change where they are, with nothing rebuilt, so focus stays.
   */
  function drawBadges() {
    if (!ws || !host) return;
    const nodes = indexProgram(host.program());
    for (const block of ws.getAllBlocks(false)) {
      const node = block.outputConnection ? undefined : nodes.get(block.id as NodeId)?.node;
      if (node) markAi(block, { fresh: fresh.has(block.id), saved: aiWords(node) });
    }
  }

  function paint(kind: HighlightKind, marks: readonly HighlightMark[]) {
    if (!ws) return;
    const asked = new Set<string>(marks.map((m) => m.node));
    // The Prompter names every value in what it added: one outline round the lot, as Tiles has.
    const within = (block: Blockly.BlockSvg) =>
      kind === 'prompter' && block.outputConnection && asked.has(block.getParent()?.id ?? '');
    const marked = new Set(
      ws.getAllBlocks(false).filter((block) => asked.has(block.id) && !within(block)),
    );
    for (const block of ws.getAllBlocks(false)) {
      block.removeClass(`ss-highlight-${kind}`);
      if (kind === 'error') block.setWarningText(null, ERROR_WARNING);
    }
    if (kind === 'prompter') {
      fresh = new Set([...marked].filter((b) => !b.outputConnection).map((b) => b.id));
      drawBadges();
    }
    for (const mark of marks) {
      const block = ws.getBlockById(mark.node);
      if (!block || !marked.has(block)) continue;
      block.addClass(`ss-highlight-${kind}`);
      // An error explains itself beside its block, in plain words (07-ux section 7.4): Blockly's
      // warning, open, so it's seen without a click, and read with the block.
      if (kind === 'error' && mark.message) {
        block.setWarningText(wrapped(mark.message), ERROR_WARNING);
        const icon = block.getIcon(Blockly.icons.IconType.WARNING);
        if (icon && 'setBubbleVisible' in icon) void icon.setBubbleVisible(true);
      }
    }
  }

  const selected = (): NodeId[] => {
    const s = Blockly.common.getSelected();
    if (s instanceof Blockly.BlockSvg && s.workspace === ws) return [s.id as NodeId];
    // Blockly selects a block only while the workspace has focus. Once a button outside it is
    // pressed, such as Rehearse to here, the block that had it is still the learner's choice.
    const had = ws && Blockly.FocusableTreeTraverser.findFocusedNode(ws);
    return had instanceof Blockly.BlockSvg ? [had.id as NodeId] : [];
  };

  return {
    id: 'blocks',
    displayName: WORDS['editor.name']!,

    mount(element: HTMLElement, editorHost: EditorHost, view: ViewState = EMPTY_VIEW) {
      // `blockly/core` brings no words of its own: Blockly's English ones name its workspace and
      // menus for screen readers (English only, decision 0036; our own wording follows with 7.6).
      Blockly.setLocale(BlocklyEnglish as unknown as Record<string, string>);
      // A switched-off block is named so for screen readers (3i.7).
      Blockly.Msg['BLOCK_LABEL_DISABLED'] = WORDS['editor.switchedOff']!;
      defineBlocks();
      keepFocus();
      host = editorHost;
      owner = ownerIn(host.program(), view.method)?.id ?? ownerIn(host.program(), null)?.id ?? null;
      const self = typeOf(host.program(), owner);
      // Blockly's menus stay in the workspace, where its focus rules expect them: on the page, its
      // drop-down closed as it opened. The studio's stylesheet lets them show past its edge.
      registerRenderer();
      // Hidden (Learn is open, or a tablet is turned upright), the editor has no size. Blockly
      // measures that too when the window changes, and loses the code's place. So it's noted first,
      // by a listener added before Blockly's (a window's run in that order), and put back once
      // there's a size again.
      const hasSize = () => element.clientWidth > 0 && element.clientHeight > 0;
      let place: { x: number; y: number } | null = null;
      const keepPlace = () => {
        if (ws && !hasSize()) place ??= { x: ws.scrollX, y: ws.scrollY };
      };
      window.addEventListener('resize', keepPlace);
      stopKeeping = () => window.removeEventListener('resize', keepPlace);
      ws = Blockly.inject(element, {
        renderer: RENDERER,
        theme: storyTheme(),
        // Screen 02's dotted workspace; the stylesheet gives the dots their colour.
        grid: { spacing: 20, length: 1, colour: '#3D342C', snap: false },
        toolbox: self ? (toolboxOf(self) as never) : undefined,
        trashcan: false,
        sounds: false,
        move: { scrollbars: true, drag: true, wheel: true },
        zoom: { controls: false, wheel: false, startScale: options.scale ?? 1 },
      });
      // The studio keeps the one history (07-ux section 7.5): Blockly keeps none of its own, so
      // its Ctrl+Z does nothing here and the studio's undoes the step, and its menu has no Undo.
      ws.MAX_UNDO = 0;
      // Before any block is drawn: a sound block's ▾ and label read the film's sounds.
      soundsFor(ws, options);
      picturesFor(ws, choosePictured);
      limitsFor(ws, {
        problem: (block, typed) => host && valueProblem(host.program(), block.id as NodeId, typed),
        refuse,
      });
      for (const id of BLOCKLY_MENU)
        if (Blockly.ContextMenuRegistry.registry.getItem(id))
          Blockly.ContextMenuRegistry.registry.unregister(id);
      registerKeys();
      menuActions.set(ws, (node, action) => {
        if (action.kind === 'copy' || action.kind === 'paste') clip(action.kind, node);
        else if (node !== null) void act(node, action);
      });
      ws.addChangeListener(onChange);
      // Blockly measures its space again only when the window changes, and says so only if it has
      // scrolled too. A panel beside it can take some, and a note's lines follow the space.
      if (typeof ResizeObserver !== 'undefined') {
        sized = new ResizeObserver(() => {
          if (!ws) return;
          keepPlace();
          if (!hasSize()) return;
          Blockly.svgResize(ws);
          if (place) ws.scroll(place.x, place.y, false);
          place = null;
          refitNotes();
        });
        sized.observe(element);
      }
      stopListening = host.subscribe((change) => {
        // The editor's own steps are drawn already (a palette drop redraws itself when done), but
        // for the mark that a change puts on a block AI made.
        if (change.source !== 'blocks') rebuild();
        else drawBadges();
      });
      rebuild();
      if (view.focus) this.focus(view.focus);
    },

    unmount(): ViewState {
      const view: ViewState = {
        method: owner,
        selection: selected(),
        focus: selected()[0] ?? null,
      };
      letGo();
      return view;
    },

    setPalette(next: Expression, nextTab: PaletteTab) {
      target = next;
      tab = nextTab;
      updatePalette();
    },

    foldPalette,

    setScriptLines(next: readonly PaletteLine[]) {
      if (next === lines) return;
      lines = next;
      updatePalette();
    },

    revealInPalette(el: Element) {
      const palette = ws?.getFlyout()?.getWorkspace();
      const block = palette?.getTopBlocks(false).find((b) => b.getSvgRoot().contains(el));
      if (!palette || !block) return false;
      // Already in view: left where it is.
      const view = palette.getParentSvg().getBoundingClientRect();
      const drawn = block.getSvgRoot().getBoundingClientRect();
      if (drawn.top >= view.top && drawn.bottom <= view.bottom) return true;
      // Near the top of the palette (`scroll` takes the canvas's offset, so it's negative).
      const y = block.getRelativeToSurfaceXY().y * palette.scale;
      palette.scroll(palette.scrollX, REVEAL_ROOM - y);
      return true;
    },

    dropHint(next: DropHint | null) {
      const fresh = next !== null && !sameHint(hint, next);
      hint = next;
      drawHint(fresh);
    },

    openMethod(method: NodeId) {
      owner = method;
      rebuild();
    },

    highlight(marks: readonly HighlightMark[], kind: HighlightKind) {
      highlights.set(kind, marks);
      paint(kind, marks);
    },

    focus(node?: NodeId) {
      if (!ws) return;
      const block = node ? ws.getBlockById(node) : null;
      if (block) Blockly.getFocusManager().focusNode(block);
      else Blockly.getFocusManager().focusTree(ws);
    },

    selection: () => selected(),

    command(command: EditorCommand): boolean {
      const block = Blockly.common.getSelected();
      if (!(block instanceof Blockly.BlockSvg) || !host) return false;
      const id = block.id as NodeId;
      const items = menuFor(host.program(), id);
      const offered = (kind: MenuAction['kind']) => items.find((i) => i.action.kind === kind);
      switch (command) {
        case 'delete':
        case 'duplicate':
        case 'moveUp':
        case 'moveDown':
        case 'toggleEnabled': {
          // A value stays in its slot, and the method's own block stays too.
          const item = offered(command === 'toggleEnabled' ? 'switch' : command);
          if (!item) return false;
          void act(id, item.action);
          return true;
        }
        case 'addDetail':
        case 'openMenu': {
          // "add detail ▾"'s own menu, where the studio gives one; else the block's menu.
          if (command === 'addDetail' && options.chooseDetail && offered('addDetail')) {
            void chooseDetail(id);
            return true;
          }
          // Through Blockly's own menu key: `showContextMenu` is internal to Blockly.
          const menu = Blockly.ShortcutRegistry.registry.getRegistry()['menu'];
          if (items.length === 0 || !menu?.callback || !ws) return false;
          Blockly.getFocusManager().focusNode(block);
          return menu.callback(ws, new KeyboardEvent('keydown'), menu, { focusedNode: block });
        }
        case 'copy':
        case 'paste':
          return clip(command, id);
        default:
          return false;
      }
    },
  };
}
