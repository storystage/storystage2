/**
 * Option C as a `CodeEditor` (WP0.8 contract; spec 14, section 1). The program belongs to the
 * host: the editor draws it, redraws on every change the host reports whatever made it, and
 * hands back where the learner was when it's unmounted, so switching editors keeps their place.
 *
 * Every edit (spec 14, 3c–3e) comes from the shared model through `actions.ts`, goes to the host
 * as one labelled step, and is announced in the same words as its undo label. A new block from
 * the palette or the control bar (3a) is filled in a preview first (`insert.ts`), so it reaches
 * the host as one step, or not at all.
 */
import {
  copyNode,
  idMinter,
  isStatement,
  type NodeId,
  type Program,
  type Statement,
} from '@storystage/ast';
import {
  EMPTY_VIEW,
  type CodeEditor,
  type DropHint,
  type EditorCommand,
  type EditorHost,
  type HighlightKind,
  type HighlightMark,
  type ViewState,
} from '@storystage/editor-contract';
import {
  canDrop,
  changeFor,
  copyProblem,
  describer,
  inEventAlone,
  listenerListOf,
  emptySlots,
  namesAt,
  listsToSetAt,
  newAssign,
  lineCall,
  newCall,
  newControl,
  newLocal,
  newSetItem,
  type Ask,
  type CascadeOptions,
  type ControlKind,
  type MenuAction,
  type NameInScope,
  type PaletteItem,
  type PaletteTab,
  type Place,
  type PaletteLine,
  scopeAt,
  type ReferenceType,
  methodTitleIn,
  type StatementPlace,
  type ValuePlace,
  questionPlaces,
  readyFor,
  refusedWords,
  valuePlacesIn,
  word,
} from '@storystage/story-api/editing';
import type { Expression } from '@storystage/ast';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import {
  copyOf,
  duplicate,
  moveBy,
  putAt,
  removeDetail,
  removeItem,
  removeStatement,
  setValue,
  toggleEnabled,
  type Change,
} from './actions.ts';
import { asksFirst, ControlBar, type AskingKind, type BarKind } from './controls.tsx';
import {
  addListener,
  answerSlot,
  beginInsert,
  insertionPlace,
  isPending,
  nodeIn,
  targets,
  type Pending,
} from './insert.ts';
import {
  AskValue,
  ChooseVariable,
  DetailMenu,
  NewVariable,
  RowMenu,
  ValueMenu,
  type VariableType,
} from './menus.tsx';
import { MethodsPanel } from './panel.tsx';
import { MethodTabs } from './tabs.tsx';
import { indexOf, isWhereItIs, place, placeKey, placesIn, whereIs } from './places.ts';
import { tileVariables } from './tokens.ts';
import {
  gapPlaceAt,
  hintedPlaceAt,
  jointedIn,
  placeAt,
  TilesView,
  valueKey,
  valuePlaceAt,
  type FocusKey,
  type Highlights,
  type KeyAction,
  type Moving,
  type ValuePill,
} from './view.tsx';
import { t } from './words.ts';
import './tiles.css';

const NO_HIGHLIGHTS: Highlights = {
  rehearse: new Map(),
  error: new Map(),
  prompter: new Map(),
  link: new Map(),
};

/** The first method or listener of the first type that has one. */
function firstMethod(program: Program): NodeId | null {
  for (const type of program.types) {
    const first = type.methods[0] ?? type.listeners[0];
    if (first) return first.id;
  }
  return null;
}

/** How long the pointer stays on a place during a drag before the place is checked. */
const SETTLE_MS = 60;
/** How long the words stay up when a question goes back: long enough to read twice. */
const NOTE_MS = 8000;

/** A drag's place as one string: a statement place, or a value a question would replace. */
const anyKey = (p: Place) => (p.kind === 'statement' ? placeKey(p) : `value:${valueKey(p)}`);

/** Whether a focus key is a node (not an empty list) still in the program. */
const isNode = (program: Program, key: FocusKey | null): key is NodeId =>
  key !== null && indexOf(program).has(key as NodeId);

type Menu =
  | {
      readonly kind: 'value';
      readonly place: ValuePlace;
      readonly label: string;
      readonly anchor: Element;
      readonly detail?: string;
      /** One of a list's items, which its menu can take out. */
      readonly item?: true;
      /** The words of the value there now, for the menu to mark. */
      readonly current?: string;
      /** It asks for a value of a block being put in (`pending`). */
      readonly pending?: true;
    }
  | {
      readonly kind: 'ask';
      readonly place: ValuePlace;
      readonly label: string;
      readonly anchor: Element;
      readonly ask: Ask;
      readonly pending?: true;
    }
  | { readonly kind: 'details'; readonly node: NodeId; readonly anchor: Element }
  /** A row's menu (spec 14, 3c.7). */
  | { readonly kind: 'row'; readonly node: NodeId; readonly anchor: Element }
  /** The variable tile's question, for a variable at `at`: its name and what it holds. */
  | {
      readonly kind: 'variable';
      readonly at: StatementPlace;
      readonly anchor: Element;
      readonly taken: readonly string[];
    }
  /** The set tile's question, for an assignment at `at`: which variable. */
  | {
      readonly kind: 'assign';
      readonly at: StatementPlace;
      readonly anchor: Element;
      readonly names: readonly NameInScope[];
    }
  /** The set item tile's question, when there's more than one list: which. */
  | {
      readonly kind: 'setItem';
      readonly at: StatementPlace;
      readonly anchor: Element;
      readonly names: readonly NameInScope[];
    };

interface MovingState extends Moving {
  /**
   * Every place in the method, in reading order, that a keyboard move steps through, skipping
   * those it may not go. Each is checked only when a step reaches it, so picking a statement up
   * in a long method costs one walk, not a check of every place (spec 14, 3h).
   */
  readonly stops: readonly StatementPlace[];
}

export interface TileEditorOptions extends CascadeOptions {
  /**
   * In the studio (spec 14, 4.1): the Code editor's bar gives the palette's object and tab
   * (`setPalette`) and the method tabs (`openMethod`), so Tiles draws no object picker, palette
   * tabs or method tabs of its own. Its palette list and control tiles bar stay.
   */
  readonly studio?: boolean;
  /** Told each time a row is drawn, not when one is skipped: for measuring spec 14, 3h. */
  readonly onRowDrawn?: (node: NodeId) => void;
  /** Told when Tiles can't draw the open method; nothing shows then. */
  readonly onBroken?: (error: unknown) => void;
}

export class TileEditor implements CodeEditor {
  readonly id = 'tiles' as const;
  readonly displayName = t('name');

  private host: EditorHost | null = null;
  private root: Root | null = null;
  private element: HTMLElement | null = null;
  private stop: (() => void) | null = null;
  private method: NodeId | null = null;
  private focusKey: FocusKey | null = null;
  private highlights: Highlights = NO_HIGHLIGHTS;
  private menu: Menu | null = null;
  private moving: MovingState | null = null;
  private clipboard: Statement | null = null;
  private refocus = false;
  /** Whether focus goes to the event's heading next, after a choice in it. */
  private toHeading = false;
  /** The palette's object (a field's id, or `this`) and tab. */
  private target = 'this';
  private tab: PaletteTab = 'actions';
  /** The scene's dialogue lines, offered as speak lines under "from the script" (spec 06, 4.1). */
  private lines: readonly PaletteLine[] = [];
  /** A new block being filled before it goes in. */
  private pending: Pending | null = null;
  /** The value pill last in focus, where a question from the palette goes. */
  private pill: ValuePill | null = null;
  /** A new block being dragged from the palette or the control bar: a question is a value. */
  private fresh: Statement | Expression | null = null;
  /** Being dragged from the bar: a variable or set tile, which asks its question once dropped. */
  private freshAsk: AskingKind | null = null;
  /** During a drag: the place the pointer is over, and what each place checked so far said. */
  private over: string | null = null;
  private verdicts = new Map<string, boolean>();
  /** A check waiting for the frame to be drawn. */
  private checking: (() => void) | null = null;
  /** The studio's picker is open ("From the shelf…"): no menu opens and nothing takes focus. */
  private picking = false;
  /** Learn's "Show me where": a dashed drop line and its words (decision 0077). */
  private hint: DropHint | null = null;
  /** Why a question went back or a change wasn't made, shown over the code until `NOTE_MS` pass or something is moved. */
  private note: string | null = null;
  private noteTimer: ReturnType<typeof setTimeout> | null = null;
  /** The objects that had joints when the rows were last drawn (`refreshJoints`). */
  private shownJoints = '';

  private readonly options: TileEditorOptions;

  /**
   * `jointsOf` and `references` feed the cascade from the scene and Backstage (spec 14, 2.3);
   * `jointWord` and `referenceWord` word them, so a sound reads by its label, not its id (7.17).
   * Keep the one options object: the words are worked out once for each program and it.
   */
  constructor(options: TileEditorOptions = {}) {
    this.options = options;
  }

  /**
   * The palette's object and tab, from the studio's bar (spec 14, 4.1), as Blocks takes them:
   * `this`, or one of its fields.
   */
  setPalette(target: Expression, tab: PaletteTab): void {
    this.target = target.kind === 'fieldRef' ? target.field : 'this';
    this.tab = tab;
    this.render();
  }

  /**
   * The open scene's dialogue lines, in script order, from the studio (spec 06, 4.1): the palette
   * offers each as a ready-made speak line. Give the same array until the script changes.
   */
  setScriptLines(lines: readonly PaletteLine[]): void {
    if (lines === this.lines) return;
    this.lines = lines;
    this.render();
  }

  /**
   * The studio's film or models have changed. A model's joints can come after its object does, so
   * the rows are drawn again if an object has gained or lost them; otherwise this does nothing.
   */
  refreshJoints(): void {
    if (this.host && this.jointed() !== this.shownJoints) this.render();
  }

  /** The objects here that have joints now, as one string. */
  private jointed(): string {
    return jointedIn(this.host!.program(), this.method, this.options.jointsOf).join(',');
  }

  mount(element: HTMLElement, host: EditorHost, view: ViewState = EMPTY_VIEW): void {
    this.host = host;
    this.element = element;
    this.method = view.method ?? firstMethod(host.program());
    this.focusKey = view.focus ?? view.selection[0] ?? null;
    const { onBroken } = this.options;
    this.root = createRoot(element, onBroken ? { onUncaughtError: (e) => onBroken(e) } : {});
    this.stop = host.subscribe(() => this.render());
    this.render();
  }

  unmount(): ViewState {
    const view: ViewState = {
      method: this.method,
      selection: this.selection(),
      focus: this.host && isNode(this.host.program(), this.focusKey) ? this.focusKey : null,
    };
    this.stop?.();
    this.root?.unmount();
    this.host = this.root = this.element = this.stop = null;
    this.menu = this.moving = this.pending = this.fresh = this.hint = null;
    this.say(null);
    return view;
  }

  openMethod(method: NodeId): void {
    this.method = method;
    this.focusKey = null;
    this.pill = null;
    this.menu = this.moving = this.pending = null;
    this.render();
  }

  highlight(marks: readonly HighlightMark[], kind: HighlightKind): void {
    const byNode = new Map(marks.map((m) => [m.node, m.message] as const));
    this.highlights = { ...this.highlights, [kind]: byNode };
    this.render();
  }

  dropHint(hint: DropHint | null): void {
    this.hint = hint;
    this.render();
  }

  focus(node?: NodeId): void {
    if (node) this.focusKey = node;
    this.refocus = true;
    this.render();
  }

  selection(): readonly NodeId[] {
    return this.host && isNode(this.host.program(), this.focusKey) ? [this.focusKey] : [];
  }

  command(command: EditorCommand): boolean {
    const key = this.focusKey;
    if (!key || !this.host) return false;
    switch (command) {
      case 'delete':
        return this.act('delete', key);
      case 'copy':
        return this.act('copy', key);
      case 'paste':
        return this.act('paste', key);
      case 'duplicate':
        return this.act('duplicate', key);
      case 'moveUp':
        return this.act('moveUp', key);
      case 'moveDown':
        return this.act('moveDown', key);
      case 'toggleEnabled':
        return this.act('toggle', key);
      case 'openMenu':
      case 'addDetail': {
        const el = this.element?.querySelector<HTMLElement>(
          command === 'addDetail'
            ? `[data-detail="${CSS.escape(key)}"]`
            : `[data-key="${CSS.escape(key)}"][data-pill]`,
        );
        el?.click();
        return !!el;
      }
    }
  }

  // ---- Edits --------------------------------------------------------------------------------

  /** Sends a change to the host as one step, and says what happened. */
  private apply(change: Change): boolean {
    const host = this.host;
    if (!host) return false;
    if (!change.ok) {
      if (change.reason) this.refuse(change.reason);
      return false;
    }
    const was = this.focusKey;
    if (change.focus) this.focusKey = change.focusAt ?? change.focus;
    this.refocus = true;
    const before = host.program();
    const result = host.apply(change.edits, change.label, this.id);
    if (!result.ok) {
      // Nothing went anywhere, so neither does the learner.
      this.focusKey = was;
      this.refuse(result.reason);
      return false;
    }
    host.announce(change.label);
    // A change reaches the editor as the host's notice, which draws it; drawing again here would
    // draw a long method twice for one edit (spec 14, 3h).
    if (host.program() === before) this.render();
    return true;
  }

  /** A change that wasn't made: says so and why, over the code and aloud, once (spec 14, 4.9). */
  private refuse(reason: string): void {
    this.say(refusedWords(reason));
  }

  private statementAt(key: FocusKey): Statement | null {
    const node = this.host && indexOf(this.host.program()).get(key as NodeId)?.node;
    return node && isStatement(node) ? node : null;
  }

  /**
   * A row menu's choice (spec 14, 3c.7). The commands are the keys' own, so a menu and a key do
   * the same; a detail to add asks for its value first, as "add detail ▾" does.
   */
  private rowAction(node: NodeId, action: MenuAction, anchor: Element): void {
    this.menu = null;
    // Back to the row, whether or not the change can be made.
    this.refocus = true;
    switch (action.kind) {
      case 'switch':
        void this.act('toggle', node);
        return;
      case 'moveUp':
      case 'moveDown':
      case 'duplicate':
      case 'delete':
        void this.act(action.kind, node);
        return;
      case 'addDetail':
        this.menu = {
          kind: 'value',
          place: { kind: 'value', node, slot: 'details', param: action.detail },
          label: word(`detail.${action.detail}`),
          anchor,
        };
        this.render();
        return;
      case 'removeDetail': {
        const change = changeFor(this.host!.program(), node, action, undefined, this.options);
        this.apply(change.ok ? { ...change, focus: node } : change);
        return;
      }
    }
  }

  private act(action: KeyAction, key: FocusKey): boolean {
    const host = this.host;
    if (!host) return false;
    const program = host.program();
    const statement = this.statementAt(key);
    switch (action) {
      case 'delete':
        return !!statement && this.apply(removeStatement(program, statement.id, this.options));
      case 'toggle':
        return !!statement && this.apply(toggleEnabled(program, statement.id, this.options));
      case 'duplicate':
        return !!statement && this.apply(duplicate(program, statement.id, this.options));
      case 'moveUp':
      case 'moveDown':
        return (
          !!statement &&
          this.apply(moveBy(program, statement.id, action === 'moveUp' ? -1 : 1, this.options))
        );
      case 'copy': {
        if (!statement) return false;
        const problem = copyProblem(program, statement.id);
        if (problem !== null) {
          // What was copied before stays, as nothing was copied now.
          this.refuse(problem);
          return true;
        }
        this.clipboard = statement;
        host.announce(t('copied', { what: describer(program, this.options)(statement) }));
        return true;
      }
      case 'paste': {
        if (!this.clipboard) {
          host.announce(t('nothingCopied'));
          return false;
        }
        const where = statement ? whereIs(program, statement.id) : null;
        const [parent, slot] = key.split('/') as [NodeId, StatementPlace['slot']];
        const at = where
          ? place(where.parent, where.slot, where.index + 1)
          : place(parent, slot ?? 'body', 0);
        return this.apply(putAt(program, at, copyOf(program, this.clipboard), this.options));
      }
      case 'pickUp':
        return !!statement && this.pickUp(statement.id);
      case 'next':
      case 'previous':
        return this.step(action === 'next' ? 1 : -1);
      case 'putDown':
        return this.putDown();
      case 'cancel':
        return this.cancelMove();
    }
  }

  // ---- Moving -------------------------------------------------------------------------------

  /** Whether a statement may stop at `p`: where it is now, or anywhere it may go. */
  private canStop(program: Program, node: NodeId, p: StatementPlace): boolean {
    const where = whereIs(program, node);
    if (!where) return false;
    const key = placeKey(p);
    if (key === placeKey(place(where.parent, where.slot, where.index))) return true;
    // Just below itself is the same position, so it isn't a stop of its own.
    if (key === placeKey(place(where.parent, where.slot, where.index + 1))) return false;
    return canDrop(program, p, { existing: node }).ok;
  }

  private pickUp(node: NodeId): boolean {
    const program = this.host!.program();
    const where = whereIs(program, node);
    if (!where || this.method === null) return false;
    const stops = placesIn(program, this.method);
    if (stops.length === 0) return false;
    const here = placeKey(place(where.parent, where.slot, where.index));
    const at = stops.find((p) => placeKey(p) === here) ?? null;
    this.moving = { node, at, stops };
    this.host!.announce(
      t('moving', { what: describer(program, this.options)(indexOf(program).get(node)!.node) }),
    );
    this.render();
    return true;
  }

  private step(delta: 1 | -1): boolean {
    const moving = this.moving;
    if (!moving?.at) return false;
    const program = this.host!.program();
    const now = placeKey(moving.at);
    let i = moving.stops.findIndex((p) => placeKey(p) === now) + delta;
    while (moving.stops[i] && !this.canStop(program, moving.node, moving.stops[i]!)) i += delta;
    const at = moving.stops[i];
    if (!at) return false;
    this.moving = { ...moving, at };
    this.host!.announce(this.placeWords(at));
    this.render();
    return true;
  }

  private placeWords(at: StatementPlace): string {
    const program = this.host!.program();
    const parent = indexOf(program).get(at.parent)?.node;
    const describe = describer(program, this.options);
    const holder = parent as unknown as Record<string, readonly Statement[]> | undefined;
    const total = (holder?.[at.slot]?.length ?? 0) + 1;
    const owner = describe.ownerOf(at.parent);
    const type = owner ? indexOf(program).get(owner)?.node : undefined;
    const where = !parent
      ? ''
      : parent.kind === 'method' && type?.kind === 'type'
        ? methodTitleIn(type, parent)
        : parent.kind === 'method' || parent.kind === 'listener'
          ? describe(parent)
          : describe.short(parent);
    return t('dropsAt', { n: String(at.index + 1), total: String(total), where });
  }

  private putDown(): boolean {
    const moving = this.moving;
    const program = this.host!.program();
    this.moving = null;
    if (!moving?.at || isWhereItIs(program, moving.node, moving.at)) {
      this.host!.announce(t('cancelled'));
      this.focusKey = moving?.node ?? this.focusKey;
      this.refocus = true;
      this.render();
      return false;
    }
    return this.apply(putAt(program, moving.at, { existing: moving.node }, this.options));
  }

  private cancelMove(): boolean {
    const node = this.moving?.node;
    this.moving = null;
    this.host?.announce(t('cancelled'));
    if (node) this.focusKey = node;
    this.refocus = true;
    this.render();
    return true;
  }

  // ---- New blocks ---------------------------------------------------------------------------

  /** The type the open method belongs to: what `this` is, and where new events go. */
  private ownerType(program: Program): NodeId | null {
    const index = indexOf(program);
    for (
      let at = this.method ? index.get(this.method) : undefined;
      at;
      at = at.parent ? index.get(at.parent) : undefined
    )
      if (at.node.kind === 'type') return at.node.id;
    return null;
  }

  private targetExpression(program: Program, mint: () => NodeId) {
    const type = this.ownerType(program);
    if (!type) return null;
    const all = targets(program, type);
    return (all.find((x) => x.key === this.target) ?? all[0])?.make(mint) ?? null;
  }

  /** Starts putting in a block: straight in if it needs nothing, else the cascade asks first. */
  private begin(node: Statement | Expression, at: Place): void {
    const program = this.host!.program();
    const started = beginInsert(program, at, node, this.options);
    if (!isPending(started)) {
      this.apply(started);
      return;
    }
    this.pending = started;
    this.render();
  }

  /** A palette item as a new block: a call on the chosen object, or one of the maths and tests. */
  private fromPalette(program: Program, item: PaletteItem): Statement | Expression | null {
    const mint = idMinter(program);
    if (item.kind === 'value') return copyNode(item.value, mint);
    const target = this.targetExpression(program, mint);
    if (!target) return null;
    // A script line's speak line (spec 06, 4.1): said by its speaker's object, else the chosen one.
    if (item.kind === 'line')
      return lineCall(program, target, item.line, mint, this.ownerType(program) ?? undefined);
    return newCall(program, target, item.callee, item.tab === 'questions', mint);
  }

  private insertFromPalette(item: PaletteItem): void {
    const program = this.host!.program();
    const node = this.fromPalette(program, item);
    if (!node || this.method === null) return;
    const question = item.tab === 'questions';
    if (question) {
      if (!this.pill) return this.say(t('needsValue'));
      this.begin(node, this.pill.place);
      return;
    }
    this.begin(node, insertionPlace(program, this.method, this.focusKey));
  }

  private insertControl(kind: BarKind): void {
    const program = this.host!.program();
    if (this.method === null) return;
    // Said before a question is asked for a tile that couldn't go in (spec 23, section 3).
    if (inEventAlone(program, this.method)) return this.say(word('drop.eventAlone'));
    const at = insertionPlace(program, this.method, this.focusKey);
    if (asksFirst(kind)) return this.askFirst(kind, at);
    this.begin(newControl(kind, idMinter(program)), at);
  }

  /**
   * The variable, set or set item tile, for a place: ask its question by the tile, then put it in
   * through the cascade like any other block (spec 14, 2.3). Set needs a variable there that may
   * change, and set item a list; with only one list there's nothing to ask.
   */
  private askFirst(kind: AskingKind, at: StatementPlace): void {
    if (!this.element) return;
    const names = namesAt(this.host!.program(), at);
    const anchor =
      this.element.querySelector(`[data-kind="${kind}"]`) ?? this.element.querySelector('.tl-tree');
    if (!anchor) return;
    if (kind === 'setItem') {
      const lists = listsToSetAt(this.host!.program(), at);
      const [only] = lists;
      if (!only) {
        this.host!.announce(t('setItem.none'));
        this.render();
        return;
      }
      if (lists.length === 1) return this.answered(this.setOne(only), at);
      this.menu = { kind, at, anchor, names: lists };
    } else if (kind === 'variable') {
      this.menu = { kind, at, anchor, taken: names.map((v) => v.name) };
    } else {
      const settable = names.filter((v) => v.assignable);
      if (settable.length === 0) {
        this.host!.announce(t('assign.none'));
        this.render();
        return;
      }
      this.menu = { kind, at, anchor, names: settable };
    }
    this.render();
  }

  /** "set item ??? of squares to ???", for a list in reach. */
  private setOne(list: NameInScope): Statement {
    return newSetItem(list.id, idMinter(this.host!.program()), list);
  }

  /** The variable, set or set item tile's question was answered: the block, then the cascade. */
  private answered(node: Statement, at: StatementPlace): void {
    this.menu = null;
    this.begin(node, at);
  }

  /** The value being asked for is chosen: ask the next, or put the finished block in. */
  private answerPending(value: Expression): void {
    const pending = this.pending;
    this.menu = null;
    if (!pending) return;
    const next = answerSlot(pending, value);
    if (isPending(next)) {
      this.pending = next;
      this.render();
      return;
    }
    this.pending = null;
    this.apply(next);
  }

  private cancelPending(): void {
    this.pending = null;
    this.menu = null;
    this.host?.announce(t('nothingAdded'));
    this.refocus = true;
    this.render();
  }

  /** Opens the cascade for the value a pending block is waiting for, on its pill. */
  private askPending(): void {
    const pending = this.pending;
    if (!pending || this.menu || this.picking || !this.element) return;
    const slot = pending.slots[pending.step]!;
    const holder = (nodeIn(pending.node, slot.node) ?? pending.node) as unknown as Record<
      string,
      unknown
    >;
    const values = holder[slot.slot] as Record<string, { id: string }> | { id: string } | undefined;
    const value = (
      slot.param === undefined ? values : (values as Record<string, { id: string }>)?.[slot.param]
    ) as { id: string } | undefined;
    const find = (id?: string) =>
      id ? this.element!.querySelector<HTMLElement>(`[data-key="${CSS.escape(id)}"]`) : null;
    const anchor =
      find(value?.id) ?? find(pending.node.id) ?? this.element.querySelector('.tl-tree');
    if (!anchor) return;
    anchor.scrollIntoView({ block: 'nearest' });
    const label =
      slot.param !== undefined
        ? slot.slot === 'items'
          ? t('slot.itemAt', { n: slot.param })
          : word(`param.${slot.param}`)
        : pending.node.kind === 'local'
          ? pending.node.name
          : t(`slot.${slot.slot}`);
    this.menu = { kind: 'value', place: slot, label, anchor, pending: true };
    this.render();
  }

  private addEvent(event: string): void {
    const program = this.host!.program();
    const type = this.ownerType(program);
    if (!type) return;
    const change = addListener(program, type, event);
    if (this.apply(change) && change.ok && change.focus) this.openMethod(change.focus);
  }

  /** A drag from the palette or the control bar: where it would go, and putting it there. */
  private freshDrag() {
    return {
      onOver: (x: number, y: number) => {
        const tree = this.element?.querySelector<HTMLElement>('.tl-tree');
        const node = this.fresh;
        if (!tree || !node) return;
        // A question goes into a value, not between statements (spec 14, 3c.1).
        if (!isStatement(node))
          return this.dragOver(
            valuePlaceAt(tree, x, y),
            (at) => canDrop(this.host!.program(), at, node).ok,
          );
        const over =
          placeAt(tree, x, y, null) ??
          hintedPlaceAt(tree, this.hint, x, y) ??
          gapPlaceAt(tree, x, y, null);
        this.dragOver(over, (at) => {
          const program = this.host!.program();
          return canDrop(program, at, readyFor(program, at, node)).ok;
        });
      },
      onEnd: (drop: boolean) => {
        this.settle();
        const node = this.fresh;
        const ask = this.freshAsk;
        const at = this.moving?.at ?? this.moving?.value;
        const fits = this.moving?.fits;
        this.fresh = null;
        this.freshAsk = null;
        this.moving = null;
        if (drop && node && at) {
          if (ask && at.kind === 'statement') this.askFirst(ask, at);
          else this.begin(node, at);
        } else if (drop && node && !isStatement(node)) {
          // A question dropped where it can't go goes back, and says why (the owner's choice of
          // 30 Nov): before, nothing on screen did, and it looked broken.
          this.say(word(fits && fits.size > 0 ? 'drop.questionHere' : 'drop.questionNowhere'));
        } else if (drop && node && this.method && inEventAlone(this.host!.program(), this.method)) {
          // There's no place for it to be over, so nothing on screen would say why it went back.
          this.say(word('drop.eventAlone'));
        } else this.render();
      },
    };
  }

  private startFresh(node: Statement | Expression): void {
    this.fresh = node;
    this.startDrag(node.id);
    if (!isStatement(node)) this.markFits(node);
  }

  /**
   * A question being dragged: every value in the method it fits is marked (the owner's choice of
   * 30 Nov). Worked out after the drag's first frame, so the ghost starts at once, and the
   * answers are kept as each place's verdict, so the one under the pointer lights up at once too.
   */
  private markFits(question: Expression): void {
    setTimeout(() => {
      const host = this.host;
      if (!host || this.fresh !== question || !this.moving || this.method === null) return;
      const program = host.program();
      const places = questionPlaces(program, this.method, question, this.options);
      const fits = new Set(places.map(valueKey));
      for (const at of valuePlacesIn(program, this.method))
        this.verdicts.set(anyKey(at), fits.has(valueKey(at)));
      this.moving = { ...this.moving, fits };
      this.render();
    }, 0);
  }

  /** Shows `words` over the code for a while and says them, or puts them away with `null`. */
  private say(words: string | null): void {
    if (this.noteTimer) clearTimeout(this.noteTimer);
    this.noteTimer = null;
    this.note = words;
    if (words === null) return;
    this.host?.announce(words);
    this.noteTimer = setTimeout(() => {
      this.noteTimer = null;
      this.note = null;
      this.render();
    }, NOTE_MS);
    this.render();
  }

  private startDrag(node: NodeId): void {
    this.say(null);
    this.moving = { node, at: null, stops: [] };
    this.over = null;
    this.verdicts = new Map();
    this.checking = null;
    this.render();
  }

  /**
   * The pointer is over `at` during a drag. Each place is checked once, when the pointer has
   * stayed on it for a moment (`SETTLE_MS`), so sweeping across rows checks nothing and the ghost
   * keeps up with the pointer: in a long method a check takes most of a frame (spec 14, 3h).
   * Until a place has passed, it doesn't light up (3c.4).
   */
  private dragOver<P extends Place>(at: P | null, fits: (at: P) => boolean): void {
    if (!this.moving) return;
    const key = at && anyKey(at);
    if (key === this.over) return;
    this.over = key;
    this.checking = null;
    const known = key === null ? false : this.verdicts.get(key);
    if (known !== undefined || !at || key === null) return this.showDrop(known ? at : null);
    this.showDrop(null);
    const check = () => {
      if (this.checking !== check) return;
      this.checking = null;
      const ok = fits(at);
      this.verdicts.set(key, ok);
      if (this.over === key) this.showDrop(ok ? at : null);
    };
    this.checking = check;
    setTimeout(check, SETTLE_MS);
  }

  /** A drop can't wait: a check still waiting is done now. */
  private settle(): void {
    this.checking?.();
  }

  private showDrop(at: Place | null): void {
    const moving = this.moving;
    if (!moving) return;
    const was = moving.at ?? moving.value ?? null;
    if ((at && anyKey(at)) === (was && anyKey(was))) return;
    this.moving =
      at?.kind === 'value' ? { ...moving, at: null, value: at } : { ...moving, at, value: null };
    this.render();
  }

  // ---- Menus --------------------------------------------------------------------------------

  private openValue(pill: ValuePill, anchor: Element): void {
    const detail = pill.place.slot === 'details' ? pill.place.param : undefined;
    // An item there now, not "or ▾" past the last.
    const item = pill.place.slot === 'items' && !pill.empty;
    this.menu = {
      kind: 'value',
      place: pill.place,
      label: pill.label,
      anchor,
      ...(detail ? { detail } : {}),
      ...(item ? { item: true as const } : {}),
      ...(pill.empty ? {} : { current: pill.text }),
    };
    this.render();
  }

  private closeMenu(): void {
    this.menu = null;
    this.refocus = true;
    this.render();
  }

  /** Whether a place is in the open event's heading: a value of its own, or an item of its list. */
  private inHeading(program: Program, at: ValuePlace): boolean {
    if (indexOf(program).get(at.node)?.node.kind === 'listener') return true;
    return at.slot === 'items' && listenerListOf(program, at.node) !== null;
  }

  private chose(value: Expression, at: ValuePlace): void {
    this.menu = null;
    // "??? + ???" and the other maths and tests ask for their sides first, as a block put in
    // does (7.18); anything else goes straight in.
    if (emptySlots(value).length > 0) return this.begin(value, at);
    const program = this.host!.program();
    this.toHeading = this.inHeading(program, at);
    this.apply(setValue(program, at, value, this.options));
  }

  /**
   * "From the shelf…": the studio's picker gives a reference's id, which goes in the slot as text,
   * one undo step as any choice is. Cancelled, nothing changes, or a block being put in isn't put
   * in, as Escape would. If the slot has gone by the time the picker closes, nothing is set.
   */
  private async pickReference(
    type: ReferenceType,
    at: ValuePlace,
    pending: boolean,
  ): Promise<void> {
    const picker = this.options.pickReference;
    const waiting = this.pending;
    this.menu = null;
    this.picking = true;
    this.render();
    // A picker that fails is a cancel.
    const id = picker ? await picker(type).catch(() => null) : null;
    this.picking = false;
    const host = this.host;
    if (!host) return;
    if (pending && this.pending !== waiting) return this.render();
    if (id === null) {
      if (pending) return this.cancelPending();
      this.refocus = true;
      return this.render();
    }
    const program = host.program();
    const value: Expression = { id: idMinter(program)(), kind: 'text', value: id };
    if (pending) return this.answerPending(value);
    if (!indexOf(program).has(at.node)) return this.render();
    this.chose(value, at);
  }

  private renderMenu(program: Program) {
    const menu = this.menu;
    if (!menu) return null;
    const close = () => this.closeMenu();
    const nothing = () => {
      this.menu = null;
      this.host?.announce(t('nothingAdded'));
      this.refocus = true;
      this.render();
    };
    if (menu.kind === 'variable')
      return (
        <NewVariable
          anchor={menu.anchor}
          taken={menu.taken}
          onClose={nothing}
          onMake={(name: string, type: VariableType) =>
            this.answered(newLocal(name, { kind: 'story', name: type }, idMinter(program)), menu.at)
          }
        />
      );
    if (menu.kind === 'assign')
      return (
        <ChooseVariable
          anchor={menu.anchor}
          names={menu.names}
          offerItems
          onClose={nothing}
          onChoose={(variable, item) => {
            // It says whose it is: the method's, the scene's (7.18) or the film's (27.1).
            const held = menu.names.find((v) => v.id === variable);
            this.answered(
              item && held ? this.setOne(held) : newAssign(variable, idMinter(program), held),
              menu.at,
            );
          }}
        />
      );
    if (menu.kind === 'setItem')
      return (
        <ChooseVariable
          anchor={menu.anchor}
          names={menu.names}
          title={t('setItem.title')}
          onClose={nothing}
          onChoose={(list) => {
            const held = menu.names.find((v) => v.id === list);
            if (held) this.answered(this.setOne(held), menu.at);
          }}
        />
      );
    if (menu.kind === 'row')
      return (
        <RowMenu
          program={program}
          node={menu.node}
          anchor={menu.anchor}
          onClose={close}
          onChoose={(action) => this.rowAction(menu.node, action, menu.anchor)}
        />
      );
    if (menu.kind === 'details')
      return (
        <DetailMenu
          program={program}
          node={menu.node}
          anchor={menu.anchor}
          onClose={close}
          onChoose={(detail) => {
            this.menu = {
              kind: 'value',
              place: { kind: 'value', node: menu.node, slot: 'details', param: detail },
              label: word(`detail.${detail}`),
              anchor: menu.anchor,
            };
            this.render();
          }}
        />
      );
    const pending = menu.pending ? this.pending : null;
    const shown = pending ? pending.preview : program;
    const chosen = (value: Expression) =>
      pending
        ? this.answerPending(value)
        : this.chose(value, (menu as { place: ValuePlace }).place);
    // React Aria closes a menu after its action, by which time the next one may be open: a close
    // counts only while this menu is still the one showing.
    const closed = () => {
      if (this.menu !== menu) return;
      if (pending) this.cancelPending();
      else close();
    };
    if (menu.kind === 'ask')
      return (
        <AskValue
          program={shown}
          place={menu.place}
          ask={menu.ask}
          label={menu.label}
          anchor={menu.anchor}
          onClose={closed}
          onAnswer={chosen}
        />
      );
    // Keyed by the place, so the next question is a fresh menu that opens on its own suggestion.
    const key = [menu.place.node, menu.place.slot, menu.place.param ?? ''].join('/');
    return (
      <ValueMenu
        key={key}
        program={shown}
        place={menu.place}
        label={menu.label}
        anchor={menu.anchor}
        options={this.options}
        offerMaths
        {...(menu.current === undefined ? {} : { current: menu.current })}
        onClose={closed}
        onChoose={chosen}
        onAsk={(ask) => {
          this.menu = {
            kind: 'ask',
            place: menu.place,
            label: menu.label,
            anchor: menu.anchor,
            ask,
            ...(pending ? { pending: true as const } : {}),
          };
          this.render();
        }}
        {...(this.options.pickReference
          ? { onPick: (type) => void this.pickReference(type, menu.place, Boolean(pending)) }
          : {})}
        {...(menu.item
          ? {
              onRemoveItem: () => {
                this.menu = null;
                this.toHeading = this.inHeading(program, menu.place);
                this.apply(removeItem(program, menu.place, this.options));
              },
            }
          : {})}
        {...(menu.detail
          ? {
              detail: menu.detail,
              onRemoveDetail: () => {
                this.menu = null;
                this.apply(removeDetail(program, menu.place.node, menu.detail!, this.options));
              },
            }
          : {})}
      />
    );
  }

  // ---- Drawing ------------------------------------------------------------------------------

  /**
   * The methods panel's and the control bar's handlers, made once. They read the editor's state
   * when called, so they never go stale, and the panel and the bar, being memoised, aren't drawn
   * again when only the code changes (spec 14, 3h).
   */
  private readonly handlers = (() => {
    const drag = this.freshDrag();
    const program = () => this.host!.program();
    return {
      panel: {
        onTarget: (key: string) => {
          this.target = key;
          this.render();
        },
        onTab: (tab: PaletteTab) => {
          this.tab = tab;
          this.render();
        },
        onInsert: (item: PaletteItem) => this.insertFromPalette(item),
        drag: {
          ...drag,
          onStart: () => undefined,
          item: (item: PaletteItem) => {
            const node = this.fromPalette(program(), item);
            if (node) this.startFresh(node);
          },
        },
      },
      bar: {
        onInsert: (kind: BarKind) => this.insertControl(kind),
        drag: {
          ...drag,
          onStart: (kind: string) => {
            const mint = idMinter(program());
            if (asksFirst(kind as BarKind)) {
              // Dragged as a note, which goes wherever a statement can; the question comes after.
              this.freshAsk = kind as AskingKind;
              this.startFresh({ id: mint(), kind: 'comment', text: '' });
            } else this.startFresh(newControl(kind as ControlKind, mint));
          },
        },
      },
    };
  })();

  /** Whether the open method can change a list: a scene's own, which it sees wherever it is. */
  private hasLists(program: Program): boolean {
    return (
      this.method !== null &&
      scopeAt(program, this.method).some((v) => v.assignable && v.type.kind === 'array')
    );
  }

  private render(): void {
    const host = this.host;
    if (!host || !this.root) return;
    const program = host.program();
    this.shownJoints = this.jointed();
    const type = this.ownerType(program);
    const shown = this.pending?.preview ?? program;
    const { panel, bar } = this.handlers;
    flushSync(() =>
      this.root!.render(
        <div className="tl-root tl-layout" style={tileVariables()}>
          {type ? (
            <MethodsPanel
              program={program}
              type={type}
              targets={targets(program, type)}
              target={this.target}
              tab={this.tab}
              lines={this.lines}
              controls={!this.options.studio}
              {...panel}
            />
          ) : null}
          <div className="tl-main">
            <MethodTabs
              program={program}
              method={this.method}
              tabs={!this.options.studio}
              onOpen={(method) => this.openMethod(method)}
              onAddEvent={(event) => this.addEvent(event)}
            >
              <ControlBar {...bar} lists={this.hasLists(program)} />
              <TilesView
                program={shown}
                words={this.options}
                method={this.method}
                focus={this.focusKey}
                highlights={this.highlights}
                hint={this.hint}
                note={this.note}
                {...(this.options.onRowDrawn ? { onRowDrawn: this.options.onRowDrawn } : {})}
                moving={this.moving}
                onFocus={(key, pill) => {
                  this.focusKey = key;
                  this.pill = pill ?? null;
                  this.render();
                }}
                onAction={(action, key) => void this.act(action, key)}
                onOpenValue={(pill, anchor) => this.openValue(pill, anchor)}
                onOpenDetails={(node, anchor) => {
                  this.menu = { kind: 'details', node, anchor };
                  this.render();
                }}
                onOpenRowMenu={(node, anchor) => {
                  this.focusKey = node;
                  this.menu = { kind: 'row', node, anchor };
                  this.render();
                }}
                onDragStart={(node) => this.startDrag(node)}
                onDragOver={(at) => {
                  const node = this.moving?.node;
                  if (!node) return;
                  this.dragOver(
                    at,
                    (p) =>
                      isWhereItIs(program, node, p) || canDrop(program, p, { existing: node }).ok,
                  );
                }}
                onDragEnd={(drop) => {
                  this.settle();
                  void (drop ? this.putDown() : this.cancelMove());
                }}
              />
            </MethodTabs>
          </div>
          {this.renderMenu(program)}
        </div>,
      ),
    );
    // A block being put in shows first, so its menu can open on the pill it asks about. It opens a
    // frame later, once the last menu has handed focus back: opened at once, the new menu would
    // keep focus on itself rather than on its suggestion.
    if (this.pending && !this.menu && !this.picking) {
      requestAnimationFrame(() => this.askPending());
      return;
    }
    if (this.refocus && !this.menu && !this.picking) {
      this.refocus = false;
      const key = this.focusKey;
      const target = key
        ? this.element?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)
        : null;
      // A choice in an event's heading leaves focus there, at its last pill, where another object
      // is added, not up at its tab (24 Nov 2026's "or ▾"; spec 23).
      const header = this.toHeading
        ? [...(this.element?.querySelectorAll<HTMLElement>('.tl-title .tl-pill') ?? [])].at(-1)
        : undefined;
      this.toHeading = false;
      (header ?? target ?? this.element?.querySelector<HTMLElement>('[tabindex="0"]'))?.focus();
    }
  }
}
