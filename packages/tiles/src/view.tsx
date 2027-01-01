/**
 * The open method's code as tiles (spec 14, sections 3b–3g). The view draws and turns keys and
 * pointer gestures into requests ("pick up", "delete", "open this value"); the editor carries
 * them out through the shared model and the host.
 *
 * Rows are render functions keyed by node id, never components defined inside the editor, so
 * an update doesn't remount them and lose keyboard focus (spike 1.5, finding 7). The program is
 * an ARIA tree with roving focus: one row or pill has `tabIndex` 0, and the arrow keys move it.
 * The drop line is an overlay, so nothing moves under the pointer while dragging (finding 5).
 */
import { walkProgram } from '@storystage/ast';
import type { AstNode, NodeId, Program, Statement, StatementSlot } from '@storystage/ast';
import type { DropHint, DropPlace, HighlightKind } from '@storystage/editor-contract';
import {
  AI_PENCIL,
  aiWords,
  describer,
  detailsToAdd,
  methodTitleIn,
  neverRuns,
  parameterWords,
  type CascadeOptions,
  type Describer,
  type StatementPlace,
  type ValuePlace,
  word,
  type WordsOptions,
} from '@storystage/story-api/editing';
import { holdsNoBlocks } from '@storystage/story-api';
import {
  Fragment,
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { partsOf, type Part } from './parts.ts';
import { Arrow } from './arrow.tsx';
import { indexOf, place } from './places.ts';
import { t } from './words.ts';

/** Where keyboard focus can be: a statement, a value pill, "add detail", or an empty list. */
export type FocusKey = string;
export const emptyKey = (parent: NodeId, slot: StatementSlot) => `${parent}/${slot}`;
export const detailKey = (node: NodeId) => `${node}/detail`;

/** For each kind, the highlighted nodes and, for an error, the words to show beside each. */
export type Highlights = Readonly<Record<HighlightKind, ReadonlyMap<NodeId, string | undefined>>>;

export type ValuePill = Part & { readonly kind: 'value' };
/** A pill's own key: its value's, or one of its own ("add ▾"). */
const pillKey = (pill: ValuePill): FocusKey => pill.key ?? pill.node;

/** What the keyboard asks for (spec 14, 3d). */
export type KeyAction =
  | 'pickUp'
  | 'delete'
  | 'duplicate'
  | 'copy'
  | 'paste'
  | 'toggle'
  | 'moveUp'
  | 'moveDown'
  | 'next'
  | 'previous'
  | 'putDown'
  | 'cancel';

export interface ViewHandlers {
  /** Focus moved: to a value pill (`pill` is it), or to a row, button or empty list. */
  readonly onFocus: (key: FocusKey, pill?: ValuePill) => void;
  readonly onAction: (action: KeyAction, key: FocusKey) => void;
  readonly onOpenValue: (pill: ValuePill, anchor: Element) => void;
  readonly onOpenDetails: (node: NodeId, anchor: Element) => void;
  /** A row's menu: by right-click, a long press, or the Menu key or Shift+F10 (section 3c.7). */
  readonly onOpenRowMenu: (node: NodeId, anchor: Element) => void;
  /** A drag has begun on a statement. */
  readonly onDragStart: (node: NodeId) => void;
  /** The pointer is over a place, or over nowhere a statement can go. */
  readonly onDragOver: (at: StatementPlace | null) => void;
  readonly onDragEnd: (drop: boolean) => void;
}

/** How long a touch or pen is held still on a row to open its menu, as Blockly's long press. */
const LONG_PRESS_MS = 500;
/** How far it may wander and still be held still, in pixels. */
const LONG_PRESS_SLOP = 10;
/** After a long press opens a menu, how long the click and menu event that follow are ignored. */
const LONG_PRESS_QUIET_MS = 700;
/** The click that ends a drag comes at once: a later one is the learner's next. */
const DRAG_CLICK_MS = 50;

interface LongPress {
  readonly timer: ReturnType<typeof setTimeout>;
  readonly x: number;
  readonly y: number;
}

export interface Moving {
  readonly node: NodeId;
  /** Where the drop line is, or null when the pointer is somewhere a statement can't go. */
  readonly at: StatementPlace | null;
  /** A question dragged from the palette: the value it would replace, outlined, or null. */
  readonly value?: ValuePlace | null;
  /**
   * A question dragged from the palette: every value it fits (`valueKey`s), each marked while it's
   * dragged so it's plain where it can go (the owner's choice of 30 Nov). Null until worked out.
   */
  readonly fits?: ReadonlySet<string> | null;
}

/** A value place as one string, for the pill that shows it (`data-place`). */
export const valueKey = (p: ValuePlace) => `${p.node}/${p.slot}/${p.param ?? ''}`;

/**
 * The value place a dragged question is over (spec 14, 3c): the innermost pill under the
 * pointer, as a question can go into a value inside a value too. Null if none is.
 */
export function valuePlaceAt(tree: HTMLElement, x: number, y: number): ValuePlace | null {
  for (const el of document.elementsFromPoint(x, y)) {
    if (!(el instanceof HTMLElement) || !tree.contains(el)) continue;
    const pill = el.closest<HTMLElement>('[data-place]');
    if (!pill) continue;
    const [node, slot, param] = pill.dataset['place']!.split('/');
    return {
      kind: 'value',
      node: node as NodeId,
      slot: slot!,
      ...(param ? { param } : {}),
    };
  }
  return null;
}

export interface ViewProps extends ViewHandlers {
  readonly program: Program;
  /**
   * The studio's words for joints and references: a sound's label for its id (7.17). And each
   * object's joints, for the menu on a block's object.
   */
  readonly words?: WordsOptions & Pick<CascadeOptions, 'jointsOf'>;
  readonly method: NodeId | null;
  readonly focus: FocusKey | null;
  readonly highlights: Highlights;
  readonly moving: Moving | null;
  /** Learn's "Show me where": drawn as a dashed drop line with its words, unless moving. */
  readonly hint?: DropHint | null;
  /**
   * Why a question went back (it goes into a value) or a change wasn't made, shown over the code
   * for a while. Drawing only: the editor announces the same words.
   */
  readonly note?: string | null;
  /** Told each time a row is drawn, not when one is skipped (spec 14, 3h). */
  readonly onRowDrawn?: (node: NodeId) => void;
}

/** "Change the words to", which can show a score. */
const SETS_WORDS = 'setValue';

const CONTAINERS = new Set([
  'doInOrder',
  'doTogether',
  'count',
  'while',
  'forEach',
  'eachTogether',
  'if',
]);

/** What every row shares: the program, its words, and a key that changes when any name does. */
interface Shared {
  readonly program: Program;
  readonly describe: Describer;
  /**
   * The program's declarations, as text, and which objects have joints: a row's words and menus
   * depend on these beyond its own node.
   */
  readonly names: string;
  /** The scene's objects that have joints. */
  readonly jointed: ReadonlySet<NodeId>;
}

/**
 * The focus order, the pills of each row and what each is for, worked out before drawing, so a
 * row that's skipped (spec 14, 3h) still has its pills known to the keyboard.
 */
interface Layout {
  /** Where focus is: the one tab stop. */
  readonly focus: FocusKey | null;
  /** Every focusable row in reading order. */
  readonly order: FocusKey[];
  /** The pills and buttons of each row, in order. */
  readonly pills: Map<FocusKey, FocusKey[]>;
  /** The row each pill and button is on. */
  readonly rows: Map<FocusKey, FocusKey>;
  readonly values: Map<FocusKey, ValuePill>;
  /** What each pill is for ("amount"), referred to by `aria-describedby`. */
  readonly descriptions: { id: string; text: string }[];
  /**
   * For each statement, what its drawing depends on beyond its node, for it and everything
   * inside it: focus, being lifted, highlights. A row whose node and marks are the same as last
   * time isn't drawn again.
   */
  readonly marks: Map<NodeId, string>;
}

interface Drawing {
  readonly shared: Shared;
  readonly layout: Layout;
  readonly highlights: Highlights;
  /** The statement being moved, drawn lifted. */
  readonly moving: NodeId | null;
  readonly onRowDrawn: ((node: NodeId) => void) | undefined;
}

const DECLARATIONS = new Set(['type', 'field', 'method', 'parameter', 'local', 'loopItem']);
const namesKept = new WeakMap<Program, string>();

/** Every declaration's id, name and type, so a rename redraws the rows that show it. */
export function namesOf(program: Program): string {
  const kept = namesKept.get(program);
  if (kept !== undefined) return kept;
  const names: string[] = [];
  walkProgram(program, (node) => {
    if (!DECLARATIONS.has(node.kind)) return;
    const { id, name, type, returns } = node as {
      id: NodeId;
      name?: string;
      type?: unknown;
      returns?: unknown;
    };
    names.push(`${id}:${name ?? ''}:${JSON.stringify(type ?? returns ?? null)}`);
  });
  const made = names.join('|');
  namesKept.set(program, made);
  return made;
}

interface RowParts {
  readonly names: string;
  readonly parts: readonly Part[];
  /** Whether the row has an "add detail ▾" button. */
  readonly detail: boolean;
}
const partsKept = new WeakMap<AstNode, RowParts>();

/** A row's parts, kept with its node while the program's names stay the same. */
function rowParts(node: AstNode, shared: Shared): RowParts {
  const kept = partsKept.get(node);
  if (kept && kept.names === shared.names) return kept;
  const made = {
    names: shared.names,
    parts: partsOf(node, shared.describe, shared.jointed),
    detail: node.kind === 'call' && detailsToAdd(shared.program, node.id).length > 0,
  };
  partsKept.set(node, made);
  return made;
}

/** The statement lists inside a statement, in reading order. */
function listsIn(s: Statement): { slot: StatementSlot; list: readonly Statement[] }[] {
  if (!CONTAINERS.has(s.kind)) return [];
  if (s.kind === 'if')
    return [
      { slot: 'then', list: s.then },
      { slot: 'else', list: s.else },
    ];
  return [{ slot: 'body', list: (s as { body: readonly Statement[] }).body }];
}

function highlightClasses(id: NodeId, highlights: Highlights): string {
  return (['rehearse', 'error', 'prompter', 'link'] as const)
    .filter((kind) => highlights[kind].has(id))
    .map((kind) => ` tl-hl-${kind}`)
    .join('');
}

function layOut(
  body: readonly Statement[],
  method: NodeId,
  shared: Shared,
  focus: FocusKey | null,
  highlights: Highlights,
  moving: NodeId | null,
): Layout {
  const layout: Layout = {
    focus,
    order: [],
    pills: new Map(),
    rows: new Map(),
    values: new Map(),
    descriptions: [],
    marks: new Map(),
  };
  const list = (statements: readonly Statement[], parent: NodeId, slot: StatementSlot) => {
    if (statements.length === 0) {
      const key = emptyKey(parent, slot);
      layout.order.push(key);
      return focus === key ? `|${key}` : '';
    }
    let marks = '';
    for (const s of statements) marks += statement(s);
    return marks;
  };
  const statement = (s: Statement): string => {
    layout.order.push(s.id);
    const keys: FocusKey[] = [];
    layout.pills.set(s.id, keys);
    const { parts, detail } = rowParts(s, shared);
    // A value made of others is reached at its own words, where they're drawn, and at each
    // value inside it, in reading order (spec 14, 3b.1).
    const value = (part: Part) => {
      if (part.kind !== 'value') return;
      const key = pillKey(part);
      if (!part.inner) keys.push(key);
      for (const inner of part.inner ?? []) {
        if (inner.kind === 'whole') keys.push(inner.node);
        else value(inner);
      }
      layout.rows.set(key, s.id);
      layout.values.set(key, part);
      layout.descriptions.push({ id: `tl-for-${key}`, text: part.label });
    };
    parts.forEach(value);
    if (detail) {
      const key = detailKey(s.id);
      keys.push(key);
      layout.rows.set(key, s.id);
    }
    let marks = '';
    if (focus === s.id || (focus !== null && layout.rows.get(focus) === s.id)) marks += `|${focus}`;
    if (moving === s.id) marks += '|lifted';
    marks += highlightClasses(s.id, highlights);
    const words = highlights.error.get(s.id);
    if (words) marks += `|error:${words}`;
    for (const inner of listsIn(s)) marks += list(inner.list, s.id, inner.slot);
    layout.marks.set(s.id, marks);
    return marks;
  };
  list(body, method, 'body');
  return layout;
}

const tab = (layout: Layout, key: FocusKey) => (layout.focus === key ? 0 : -1);

function pill(part: Part, layout: Layout): ReactNode {
  if (part.kind === 'text') return <span className="tl-words">{part.text}</span>;
  if (part.kind === 'name') return <span className="tl-name">{part.text}</span>;
  if (part.kind === 'object') return <span className="tl-object">{part.text}</span>;
  // A value's own words are drawn by its pill, below, which knows the value's place.
  if (part.kind === 'whole') return null;
  const kind = part.subject
    ? 'tl-pill tl-pill-subject'
    : part.empty
      ? 'tl-pill tl-pill-empty'
      : part.question
        ? 'tl-pill tl-pill-question'
        : 'tl-pill';
  // A value made of others is a pill holding its own words, which change the whole value, and
  // a pill for each value in it (spec 14, 3b.1). Only those are buttons, as a button can't hold
  // another, and the row's name is still the words it shows.
  if (part.inner)
    return (
      <span className={`${kind} tl-pill-compound`} data-value={part.node}>
        {part.inner.flatMap((inner, i) => [
          i > 0 ? ' ' : null,
          <Fragment key={i}>
            {inner.kind === 'whole'
              ? valueButton(part, 'tl-whole', layout, inner.text)
              : pill(inner, layout)}
          </Fragment>,
        ])}
      </span>
    );
  return valueButton(
    part,
    kind,
    layout,
    <>
      {part.text}
      <Arrow arrow={part.arrow} />
    </>,
  );
}

/**
 * A value's button: named by the words it shows and described by what the value is for, so a
 * speech-control user can say what they see (WCAG 2.5.3). Enter or a click opens the menu of
 * values that fit; a question dragged from the palette can be dropped on it (`data-place`).
 */
function valueButton(part: ValuePill, className: string, layout: Layout, shows: ReactNode) {
  const key = pillKey(part);
  return (
    <span
      role="button"
      aria-haspopup="menu"
      className={className}
      data-key={key}
      data-pill=""
      data-place={valueKey(part.place)}
      data-subject={part.subject ? '' : undefined}
      tabIndex={tab(layout, key)}
      aria-describedby={`tl-for-${key}`}
    >
      {shows}
    </span>
  );
}

function addDetail(node: AstNode, layout: Layout): ReactNode {
  const key = detailKey(node.id);
  return (
    <span
      role="button"
      aria-haspopup="menu"
      className="tl-add-detail"
      data-key={key}
      data-detail={node.id}
      tabIndex={tab(layout, key)}
    >
      {t('addDetail')}
      <span aria-hidden="true"> ▾</span>
    </span>
  );
}

function row(node: AstNode, drawing: Drawing, off: boolean): ReactNode {
  const { parts, detail } = rowParts(node, drawing.shared);
  const words = parts.flatMap((part, i) => [
    i > 0 ? ' ' : null,
    <span key={i} className="tl-part">
      {pill(part, drawing.layout)}
    </span>,
  ]);
  const note = off
    ? [
        <span key="off" className="tl-sr">
          {' '}
          {t('offNote')}
        </span>,
      ]
    : [];
  return detail
    ? [
        ...words,
        ...note,
        ' ',
        <span key="detail" className="tl-part">
          {addDetail(node, drawing.layout)}
        </span>,
      ]
    : [...words, ...note];
}

/**
 * The AI badge after a row's words, and after the title (spec 14, 3j). One badge for two marks:
 * solid while the node is what the Prompter has just built (3g), and outlined in the row's own text
 * colour from then on, for the mark that's saved with the film. A small pencil follows "AI" once
 * somebody has changed the node. It's only to read, and its words are part of the row's name.
 */
function badge(node: AstNode, highlights: Highlights): ReactNode {
  const fresh = highlights.prompter.has(node.id);
  const saved = aiWords(node);
  if (!fresh && !saved) return null;
  return (
    <>
      {saved ? <span className="tl-visually-hidden">, {saved.words}</span> : null}{' '}
      <span
        className={`tl-ai-badge${fresh ? '' : ' tl-ai-saved'}`}
        title={saved?.words}
        aria-hidden={saved ? true : undefined}
      >
        {t('aiBadge')}
        {saved?.pencil ? (
          <svg className="tl-ai-pencil" viewBox={AI_PENCIL.viewBox}>
            <path d={AI_PENCIL.path} />
          </svg>
        ) : null}
      </span>
    </>
  );
}

/**
 * An error's words beside its statement (spec 14, 3g), in the stop colour. They're part of the
 * row's name, so a screen reader hears what's wrong with the statement it's on.
 */
function errorWords(id: NodeId, drawing: Drawing): ReactNode {
  const words = drawing.highlights.error.get(id);
  if (!words) return null;
  return (
    <>
      {' '}
      <span className="tl-error-words">{words}</span>
    </>
  );
}

function statementList(
  list: readonly Statement[],
  drawing: Drawing,
  level: number,
  parent: NodeId,
  slot: StatementSlot,
  where: string,
): ReactNode {
  if (list.length === 0) {
    const key = emptyKey(parent, slot);
    return (
      <li
        key={key}
        role="treeitem"
        aria-level={level}
        aria-setsize={1}
        aria-posinset={1}
        aria-selected={drawing.layout.focus === key}
        aria-label={where ? t('emptyIn', { where }) : t('empty')}
        className="tl-empty"
        data-key={key}
        data-parent={parent}
        data-slot={slot}
        data-index={0}
        tabIndex={tab(drawing.layout, key)}
      >
        {t('empty')}
      </li>
    );
  }
  return list.map((s) => (
    <Row
      key={s.id}
      s={s}
      level={level}
      parent={parent}
      slot={slot}
      marks={drawing.layout.marks.get(s.id) ?? ''}
      names={drawing.shared.names}
      drawing={drawing}
    />
  ));
}

interface RowProps {
  readonly s: Statement;
  readonly level: number;
  readonly parent: NodeId;
  readonly slot: StatementSlot;
  readonly marks: string;
  readonly names: string;
  /** Not compared: everything in it that this row shows is in `s`, `marks` or `names`. */
  readonly drawing: Drawing;
}

const sameRow = (a: RowProps, b: RowProps) =>
  a.s === b.s &&
  a.level === b.level &&
  a.parent === b.parent &&
  a.slot === b.slot &&
  a.marks === b.marks &&
  a.names === b.names;

/**
 * One statement, and for a container everything inside it. Defined once, here, and keyed by
 * node id, so an update never remounts a row and loses focus (spike 1.5, finding 7); and skipped
 * when its node and marks are unchanged, so an edit redraws only what changed (spec 14, 3h). Its
 * place in its list isn't a prop: the list sets it (`usePlaces`), so a statement put in at the
 * top doesn't redraw the 500 rows after it.
 */
const Row = memo(function Row({ s, level, parent, slot, drawing }: RowProps) {
  drawing.onRowDrawn?.(s.id);
  const { layout, shared } = drawing;
  const key = s.id;
  const off = s.enabled === false;
  const common = {
    role: 'treeitem',
    'aria-level': level,
    'aria-selected': layout.focus === key,
    'data-key': key,
    'data-parent': parent,
    'data-slot': slot,
    'data-statement': '',
    tabIndex: tab(layout, key),
  } as const;
  const marks = `${off ? ' tl-off' : ''}${drawing.moving === key ? ' tl-lifted' : ''}${highlightClasses(s.id, drawing.highlights)}`;

  if (!CONTAINERS.has(s.kind)) {
    const kind = s.kind === 'comment' ? 'tl-comment' : s.kind === 'call' ? 'tl-tile' : 'tl-box-row';
    // Learn's tip about scores is drawn beside this row (`learn/tips.ts`).
    const setsWords =
      s.kind === 'call' && s.callee.kind === 'story' && s.callee.name === SETS_WORDS;
    return (
      <li {...common} className={`tl-row ${kind}${setsWords ? ' tl-sets-words' : ''}${marks}`}>
        <span className="tl-grip" aria-hidden="true" data-grip="" />
        {row(s, drawing, off)}
        {badge(s, drawing.highlights)}
        {errorWords(s.id, drawing)}
      </li>
    );
  }

  // The box is only drawing: its header row is the tree item, so the item's name is the words it
  // shows and not its children's too (WCAG 2.5.3). The children's group sits beside the header,
  // and `aria-level` says how deep each row is.
  const inner = shared.describe.short(s);
  const firstSlot: StatementSlot = s.kind === 'if' ? 'then' : 'body';
  const group = (list: readonly Statement[], groupSlot: StatementSlot, label: string) => (
    <Group list={list} label={label}>
      {statementList(list, drawing, level + 1, s.id, groupSlot, inner)}
    </Group>
  );
  return (
    <li role="none" className={`tl-box${marks}`}>
      <div {...common} data-into={firstSlot} aria-expanded={true} className="tl-row tl-box-header">
        <span className="tl-grip" aria-hidden="true" data-grip="" />
        {row(s, drawing, off)}
        {badge(s, drawing.highlights)}
        {errorWords(s.id, drawing)}
      </div>
      {s.kind === 'if' ? (
        <>
          {group(s.then, 'then', inner)}
          <div className="tl-else" aria-hidden="true">
            {t('else')}
          </div>
          {group(s.else, 'else', t('else'))}
        </>
      ) : (
        group((s as { body: readonly Statement[] }).body, 'body', inner)
      )}
    </li>
  );
}, sameRow);

/** A container's statements: a group in the tree, which sets its rows' places (`usePlaces`). */
function Group({
  list,
  label,
  children,
}: {
  readonly list: readonly Statement[];
  readonly label: string;
  readonly children: ReactNode;
}) {
  const ref = useRef<HTMLUListElement>(null);
  usePlaces(ref, list);
  return (
    <ul ref={ref} role="group" className="tl-group" aria-label={label}>
      {children}
    </ul>
  );
}

/**
 * Each row's place in its list, set on the page once the list is drawn: `aria-posinset` and
 * `aria-setsize` for screen readers (3f.1), and `data-index` for moving. Kept out of a row's
 * props, so a row whose place changes isn't drawn again (3h.2), and set only where it changed. A
 * list's rows are its items, or a container's header inside its box.
 */
function usePlaces(
  ref: { readonly current: HTMLElement | null },
  list: readonly Statement[] | undefined,
) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !list || list.length === 0) return;
    const set = (row: Element, name: string, value: string) => {
      if (row.getAttribute(name) !== value) row.setAttribute(name, value);
    };
    const size = String(list.length);
    let index = 0;
    for (const item of el.children) {
      const row = item.hasAttribute('data-statement')
        ? item
        : item.querySelector(':scope > [data-statement]');
      if (!row) continue;
      set(row, 'aria-posinset', String(index + 1));
      set(row, 'aria-setsize', size);
      set(row, 'data-index', String(index));
      index++;
    }
  }, [ref, list]);
}

/** The hidden words each pill is described by: redrawn only when they change. */
const Descriptions = memo(
  function Descriptions({ list }: { readonly list: readonly { id: string; text: string }[] }) {
    return (
      <div hidden>
        {list.map((d) => (
          <span key={d.id} id={d.id}>
            {d.text}
          </span>
        ))}
      </div>
    );
  },
  (a, b) =>
    a.list.length === b.list.length &&
    a.list.every((d, i) => d.id === b.list[i]!.id && d.text === b.list[i]!.text),
);

const ARROWS = new Set(['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End']);

/** The keys that edit (spec 14, 3d), for a row in focus. */
function editKey(e: KeyboardEvent): KeyAction | null {
  const ctrl = e.ctrlKey || e.metaKey;
  if (e.key === ' ' && !ctrl) return 'pickUp';
  if (e.key === 'Delete' || e.key === 'Backspace') return 'delete';
  if (ctrl && e.key.toLowerCase() === 'd') return 'duplicate';
  if (ctrl && e.key.toLowerCase() === 'c') return 'copy';
  if (ctrl && e.key.toLowerCase() === 'v') return 'paste';
  if (ctrl && e.key === '/') return 'toggle';
  if (e.altKey && e.key === 'ArrowUp') return 'moveUp';
  if (e.altKey && e.key === 'ArrowDown') return 'moveDown';
  return null;
}

/** The box a row draws: the row itself, or a container's whole box. */
const boxOf = (el: Element) => (el.closest('li') ?? el) as HTMLElement;

/** Where in the program the pointer is over; `dragged` is left out, being what moves. */
export function placeAt(
  tree: HTMLElement,
  x: number,
  y: number,
  dragged: NodeId | null,
): StatementPlace | null {
  const draggedBox = dragged ? tree.querySelector(`[data-key="${CSS.escape(dragged)}"]`) : null;
  const lifted = draggedBox ? boxOf(draggedBox) : null;
  let best: { el: HTMLElement; box: DOMRect } | null = null;
  for (const el of tree.querySelectorAll<HTMLElement>('[data-parent]')) {
    if (lifted?.contains(el)) continue;
    const box = boxOf(el).getBoundingClientRect();
    if (y < box.top || y > box.bottom || x < box.left || x > box.right) continue;
    if (!best || box.height < best.box.height) best = { el, box };
  }
  if (!best) return null;
  const { el } = best;
  const parent = el.dataset['parent'] as NodeId;
  const slot = el.dataset['slot'] as StatementSlot;
  const index = Number(el.dataset['index']);
  if (!('statement' in el.dataset)) return place(parent, slot, 0);
  const own = el.getBoundingClientRect();
  if (y < own.top || y > own.bottom) return null;
  const upper = y < own.top + own.height / 2;
  if (el.dataset['into'] && !upper)
    return place(el.dataset['key'] as NodeId, el.dataset['into'] as StatementSlot, 0);
  return place(parent, slot, upper ? index : index + 1);
}

/**
 * The nearest place, when the pointer is in the method's panel but on no row: between two rows,
 * round a box's inner rows, on the title or under the last row. A tile let go there was lost, with
 * nothing said (S5's find, 25 Dec 2026). `null` over the tile being moved, which stays where it is,
 * and outside the panel, where a drag still cancels.
 */
export function gapPlaceAt(
  tree: HTMLElement,
  x: number,
  y: number,
  dragged: NodeId | null,
): StatementPlace | null {
  const panel = (tree.closest('.tl-code') ?? tree).getBoundingClientRect();
  if (x < panel.left || x > panel.right || y < panel.top || y > panel.bottom) return null;
  let list: Element = tree;
  for (;;) {
    const items = [...list.children];
    const on = items.find((li) => {
      const box = li.getBoundingClientRect();
      return y >= box.top && y <= box.bottom;
    });
    const groups = on ? [...on.querySelectorAll('.tl-group')].filter((g) => boxOf(g) === on) : [];
    if (on && dragged && keyed(on)?.dataset['key'] === dragged) return null;
    // On a box's top edge it goes above the box, as on the upper half of its header.
    if (on && groups.length > 0 && y > keyed(on)!.getBoundingClientRect().top) {
      // In a box, but on none of its rows: the nearer of its lists, as an "if" has two.
      const away = (g: Element) => {
        const box = g.getBoundingClientRect();
        return Math.max(box.top - y, y - box.bottom, 0);
      };
      list = groups.reduce((a, b) => (away(b) < away(a) ? b : a));
      continue;
    }
    const first = items[0] && keyed(items[0]);
    if (!first) return null;
    const above = (li: Element) => {
      const box = li.getBoundingClientRect();
      return y > box.top + box.height / 2;
    };
    // An empty list's own row is a statement to nothing, so its place is the first.
    const index = 'statement' in first.dataset ? items.filter(above).length : 0;
    return place(first.dataset['parent'] as NodeId, first.dataset['slot'] as StatementSlot, index);
  }
}

/** The part of a list's item that says its place: itself, or a box's header. */
const keyed = (li: Element): HTMLElement | null =>
  li.matches('[data-parent]') ? (li as HTMLElement) : li.querySelector(':scope > [data-parent]');

type Line = { readonly top: number; readonly left: number; readonly width: number };

const sameLine = (a: Line | null, b: Line | null): boolean =>
  a === b || (!!a && !!b && a.top === b.top && a.left === b.left && a.width === b.width);

/** Where the drop line goes for a place, relative to the code area. */
function lineFor(
  tree: HTMLElement,
  code: HTMLElement,
  at: DropPlace,
): { top: number; left: number; width: number } | null {
  const q = (index: number) =>
    tree.querySelector<HTMLElement>(
      `[data-parent="${CSS.escape(at.parent)}"][data-slot="${at.slot}"][data-index="${index}"]`,
    );
  const before = q(at.index);
  const last = at.index > 0 ? q(at.index - 1) : null;
  const target = before ?? last;
  if (!target) return null;
  const box = boxOf(target).getBoundingClientRect();
  const area = code.getBoundingClientRect();
  const empty = !('statement' in target.dataset);
  const top =
    (before && !empty ? box.top : empty ? box.top + box.height / 2 : box.bottom) - area.top;
  return { top: top - 2, left: box.left - area.left, width: box.width };
}

/** How far from Learn's drop line a new tile can be let go and still go there: its words' height. */
const HINT_REACH = 16;

/**
 * The place Learn's hint marks, when the pointer is beside its line. Its words lie half above the
 * row, where `placeAt` finds none, and the nearest place can be another: inside a box, when one
 * ends just above the line (S6, 25 Dec 2026).
 */
export function hintedPlaceAt(
  tree: HTMLElement,
  hint: DropHint | null,
  x: number,
  y: number,
): StatementPlace | null {
  const line = hint && lineFor(tree, tree, hint.at);
  if (!line) return null;
  const area = tree.getBoundingClientRect();
  const across = x - area.left - line.left;
  if (across < 0 || across > line.width) return null;
  if (Math.abs(y - area.top - line.top) > HINT_REACH) return null;
  return place(hint.at.parent, hint.at.slot, hint.at.index);
}

interface Pending {
  readonly node: NodeId;
  readonly x: number;
  readonly y: number;
  readonly words: string;
}

/** The objects with joints in the scene the method is in. */
export function jointedIn(
  program: Program,
  method: NodeId | null,
  jointsOf: CascadeOptions['jointsOf'],
): readonly NodeId[] {
  if (!jointsOf || method === null) return [];
  const scene = program.types.find(
    (type) =>
      type.methods.some((m) => m.id === method) || type.listeners.some((l) => l.id === method),
  );
  return (scene?.fields ?? []).filter((f) => jointsOf(f.id).length > 0).map((f) => f.id);
}

/** The open method, or a note when none is open. */
export function TilesView(props: ViewProps) {
  const { program, method, focus, highlights, moving, hint, note } = props;
  const { words } = props;
  const describe = useMemo(() => describer(program, words), [program, words]);
  // Asked for each time, not kept with the program: a model's joints may arrive after it opens.
  const withJoints = jointedIn(program, method, words?.jointsOf).join(',');
  const shared = useMemo(
    (): Shared => ({
      program,
      describe,
      names: `${namesOf(program)}|joints:${withJoints}`,
      jointed: new Set(withJoints.split(',') as NodeId[]),
    }),
    [program, describe, withJoints],
  );
  const tree = useRef<HTMLUListElement>(null);
  const code = useRef<HTMLDivElement>(null);
  const [line, setLine] = useState<{ top: number; left: number; width: number } | null>(null);
  const [hinted, setHinted] = useState<{ top: number; left: number; width: number } | null>(null);
  const hintLabel = useRef<HTMLSpanElement>(null);
  /** The hint last brought into view: a new one is, once, and not again on each resize. */
  const scrolledTo = useRef<DropHint | null>(null);
  const [ghost, setGhost] = useState<{ x: number; y: number; words: string } | null>(null);
  const pending = useRef<Pending | null>(null);
  const dragging = useRef(false);
  /** When a drag was last let go, by the event's own clock: its click has the same time. */
  const droppedAt = useRef(-Infinity);
  const press = useRef<LongPress | null>(null);
  /**
   * When a long press last opened a row's menu, so the click and menu event after it don't. Never,
   * to begin with: 0 would swallow every click in the page's first 700 ms, as an event's time
   * counts from when the page opened (found by CI, 17 Nov).
   */
  const pressedAt = useRef(-Infinity);
  const handlers = useRef(props);
  useLayoutEffect(() => {
    handlers.current = props;
  });
  // A long press still waiting when the view goes opens nothing.
  useEffect(
    () => () => {
      if (press.current) clearTimeout(press.current.timer);
    },
    [],
  );

  const found = useMemo(() => {
    for (const type of program.types) {
      const m = type.methods.find((x) => x.id === method);
      if (m) return { node: m, body: m.body, title: methodTitleIn(type, m), params: m.params };
      const l = type.listeners.find((x) => x.id === method);
      if (l) return { node: l, body: l.body, title: describe(l), listener: l };
    }
    return null;
  }, [program, method, describe]);
  // The top level's places, before the drop line below reads them.
  usePlaces(tree, found?.body);

  // The drop line follows wherever moving puts it, by keyboard or by pointer.
  useLayoutEffect(() => {
    const at = moving?.at;
    setLine(at && tree.current && code.current ? lineFor(tree.current, code.current, at) : null);
  }, [moving, program]);

  // Learn's hint (decision 0077): hidden while moving, as the drop line shows then. It stays up
  // for as long as the step does, so it's placed again when the code changes size, too.
  useLayoutEffect(() => {
    const place = () => {
      const next =
        hint && !moving && tree.current && code.current
          ? lineFor(tree.current, code.current, hint.at)
          : null;
      // Only when it moved: a resize that leaves it where it was draws nothing again.
      setHinted((was) => (sameLine(was, next) ? was : next));
    };
    place();
    if (!hint || moving || !code.current || typeof ResizeObserver === 'undefined') return;
    // Border boxes: the code area's and the tree's, so a row that wraps or grows moves it too.
    const watch = new ResizeObserver(place);
    watch.observe(code.current, { box: 'border-box' });
    if (tree.current) watch.observe(tree.current, { box: 'border-box' });
    return () => watch.disconnect();
  }, [hint, moving, program, method]);

  // A new hint is scrolled into view once it's drawn, so in a long method "Show me where" never
  // points below the fold (S5's ask): to the nearest edge, and at once, since a smooth scroll can
  // start late and slide the palette from under a press (27 Dec 2026).
  useLayoutEffect(() => {
    if (!hint) scrolledTo.current = null;
    const label = hintLabel.current;
    if (!hint || !hinted || !label || scrolledTo.current === hint) return;
    scrolledTo.current = hint;
    label.scrollIntoView?.({ block: 'nearest' });
  }, [hint, hinted]);

  // A dragged question outlines the value it would replace: drawn over the pill, so nothing
  // moves under the pointer (3c.2).
  const value = moving?.value ? valueKey(moving.value) : null;
  useLayoutEffect(() => {
    if (!value || !tree.current) return;
    const pill = tree.current.querySelector(`[data-place="${CSS.escape(value)}"]`);
    pill?.classList.add('tl-drop-target');
    return () => pill?.classList.remove('tl-drop-target');
  }, [value, program]);

  // A dragged question marks every value it fits, so it's plain where it can go, not only once
  // the pointer is on one (the owner's choice of 30 Nov).
  const fits = moving?.fits;
  useLayoutEffect(() => {
    if (!fits || fits.size === 0 || !tree.current) return;
    const marked = [...tree.current.querySelectorAll<HTMLElement>('[data-place]')].filter((pill) =>
      fits.has(pill.dataset['place']!),
    );
    for (const pill of marked) pill.classList.add('tl-drop-fits');
    return () => {
      for (const pill of marked) pill.classList.remove('tl-drop-fits');
    };
  }, [fits, program]);

  // Dragging: a pointer pressed on a row (or a touch on its grip) becomes a drag once it moves.
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const start = pending.current;
      if (!start) return;
      if (!dragging.current) {
        if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < 5) return;
        dragging.current = true;
        handlers.current.onDragStart(start.node);
      }
      setGhost({ x: e.clientX, y: e.clientY, words: start.words });
      const [x, y, code] = [e.clientX, e.clientY, tree.current];
      const at = code
        ? (placeAt(code, x, y, start.node) ?? gapPlaceAt(code, x, y, start.node))
        : null;
      handlers.current.onDragOver(at);
    };
    const end = (drop: boolean) => (e?: Event) => {
      const was = dragging.current;
      if (was && e) droppedAt.current = e.timeStamp;
      pending.current = null;
      dragging.current = false;
      setGhost(null);
      if (was) handlers.current.onDragEnd(drop);
    };
    const up = end(true);
    const cancel = end(false);
    const escape = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && dragging.current) cancel();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', escape);
    };
  }, []);

  if (!found || method === null) return <p className="tl-note">{t('noMethod')}</p>;

  const movingNode = moving?.node ?? null;
  // Laid out with the focus asked for; if that's gone (deleted, or in another method), laid out
  // again with the first row taking it, so there's always one tab stop.
  let layout = layOut(found.body, method, shared, focus, highlights, movingNode);
  if (focus === null || !(layout.rows.has(focus) || layout.order.includes(focus)))
    layout = layOut(found.body, method, shared, layout.order[0] ?? null, highlights, movingNode);
  const items = statementList(
    found.body,
    { shared, layout, highlights, moving: movingNode, onRowDrawn: props.onRowDrawn },
    1,
    method,
    'body',
    '',
  );
  const current = layout.focus;

  const go = (key: FocusKey | undefined) => {
    if (!key) return;
    props.onFocus(key, layout.values.get(key));
    tree.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)?.focus();
  };
  const rowOf = (key: FocusKey) => layout.rows.get(key) ?? key;

  const onKeyDown = (e: KeyboardEvent) => {
    if (current === null) return;
    if (moving) {
      const action: KeyAction | null =
        e.key === 'ArrowDown'
          ? 'next'
          : e.key === 'ArrowUp'
            ? 'previous'
            : e.key === ' ' || e.key === 'Enter'
              ? 'putDown'
              : e.key === 'Escape'
                ? 'cancel'
                : null;
      if (action) {
        e.preventDefault();
        props.onAction(action, current);
      }
      return;
    }
    const target = e.target as HTMLElement;
    if (e.key === 'Enter' || (e.key === ' ' && target !== null && 'pill' in target.dataset)) {
      const value = layout.values.get(current);
      if (value) {
        e.preventDefault();
        return props.onOpenValue(value, target);
      }
      const detail = target.dataset['detail'];
      if (detail) {
        e.preventDefault();
        return props.onOpenDetails(detail as NodeId, target);
      }
    }
    // The row's menu from the keyboard: the Menu key or Shift+F10, as a context menu opens.
    if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      const row = rowElement(rowOf(current));
      if (row) {
        e.preventDefault();
        return props.onOpenRowMenu(row.dataset['key'] as NodeId, row);
      }
    }
    const edit = editKey(e);
    if (edit) {
      e.preventDefault();
      return props.onAction(edit, rowOf(current));
    }
    if (!ARROWS.has(e.key)) return;
    e.preventDefault();
    const rowKey = rowOf(current);
    const pills = layout.pills.get(rowKey) ?? [];
    const i = layout.order.indexOf(rowKey);
    switch (e.key) {
      case 'ArrowDown':
        return go(layout.order[i + 1]);
      case 'ArrowUp':
        return go(layout.order[i - 1]);
      case 'Home':
        return go(layout.order[0]);
      case 'End':
        return go(layout.order.at(-1));
      case 'ArrowRight':
        return go(current === rowKey ? pills[0] : pills[pills.indexOf(current) + 1]);
      case 'ArrowLeft':
        return go(current === rowKey ? undefined : (pills[pills.indexOf(current) - 1] ?? rowKey));
    }
  };

  /** A statement's row, by its key, if it's a statement (not an empty list). */
  const rowElement = (key: FocusKey) => {
    const el = tree.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`);
    return el && 'statement' in el.dataset ? el : null;
  };

  /** A right-click on a row opens its menu (section 3c.7), unless a long press just did. */
  const onContextMenu = (e: MouseEvent) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-statement]');
    if (!row || dragging.current) return;
    e.preventDefault();
    if (e.timeStamp - pressedAt.current < LONG_PRESS_QUIET_MS) return;
    endPress();
    props.onOpenRowMenu(row.dataset['key'] as NodeId, row);
  };

  const endPress = () => {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  };

  /** A long press on a row, by touch or pen, opens its menu: held still, it isn't a drag. */
  const startPress = (e: ReactPointerEvent) => {
    endPress();
    if (e.pointerType === 'mouse') return;
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-statement]');
    if (!row) return;
    const { clientX: x, clientY: y } = e;
    const timer = setTimeout(() => {
      press.current = null;
      pending.current = null;
      pressedAt.current = performance.now(); // the same clock as an event's timeStamp
      props.onOpenRowMenu(row.dataset['key'] as NodeId, row);
    }, LONG_PRESS_MS);
    press.current = { timer, x, y };
  };

  const onPointerMoveForPress = (e: ReactPointerEvent) => {
    const p = press.current;
    if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > LONG_PRESS_SLOP) endPress();
  };

  const onClick = (e: MouseEvent) => {
    // The click that ends a long press isn't a tap on what's under it.
    if (e.timeStamp - pressedAt.current < LONG_PRESS_QUIET_MS) return;
    // Nor is the click that ends a drag let go where it began: a row dragged by its object and
    // put back doesn't open the object's menu (S5, 24 Dec 2026).
    if (e.timeStamp - droppedAt.current < DRAG_CLICK_MS) return;
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-pill],[data-detail]');
    if (!target || dragging.current) return;
    const key = target.dataset['key']!;
    props.onFocus(key, layout.values.get(key));
    const value = layout.values.get(key);
    if (value) props.onOpenValue(value, target);
    else if (target.dataset['detail'])
      props.onOpenDetails(target.dataset['detail'] as NodeId, target);
  };

  const onPointerDown = (e: ReactPointerEvent) => {
    const el = e.target as HTMLElement;
    if (e.button === 0) startPress(e);
    // A row can still be dragged by its object, menu or not: a press that doesn't move opens it.
    if (e.button !== 0 || el.closest('[data-pill]:not([data-subject]),[data-detail]')) return;
    // A touch drags only from the grip, so the rest of a row still scrolls (spec 14, 3c).
    if (e.pointerType === 'touch' && !('grip' in el.dataset)) return;
    const rowEl = el.closest<HTMLElement>('[data-statement]');
    if (!rowEl) return;
    const node = rowEl.dataset['key'] as NodeId;
    const statementNode = indexOf(program).get(node)?.node;
    if (!statementNode) return;
    pending.current = { node, x: e.clientX, y: e.clientY, words: describe(statementNode) };
  };

  /** An event's header: its words, with a pill to fill for each thing it needs. */
  const header = (listener: AstNode) =>
    partsOf(listener, describe).flatMap((part, i) => [
      i > 0 ? ' ' : null,
      part.kind === 'value' ? (
        <button
          key={i}
          type="button"
          className={part.empty ? 'tl-pill tl-pill-empty' : 'tl-pill'}
          aria-label={`${part.text}, ${part.label}`}
          onClick={(e) => props.onOpenValue(part, e.currentTarget)}
        >
          {part.text}
          <Arrow arrow={part.arrow} />
        </button>
      ) : (
        <span key={i}>{part.text}</span>
      ),
    ]);
  // A listener's details, such as which keys, are added after its words, as at the end of a row,
  // outside what names the code (24 Nov 2026).
  const listener = 'listener' in found ? found.listener : undefined;
  const addListenerDetail =
    listener && detailsToAdd(program, listener.id).length > 0 ? (
      <>
        {' '}
        <button
          type="button"
          aria-haspopup="menu"
          className="tl-add-detail"
          onClick={(e) => props.onOpenDetails(listener.id, e.currentTarget)}
        >
          {t('addDetail')}
          <span aria-hidden="true"> ▾</span>
        </button>
      </>
    ) : null;
  const titleId = `tl-title-${method}`;
  const neverId = `tl-never-${method}`;
  const never = listener ? neverRuns(program, listener, words) : null;
  return (
    <div className="tl-code" ref={code}>
      {note ? (
        // Over the title, so nothing moves when it comes or goes, and kept in sight when the code
        // is scrolled.
        <div className="tl-drop-note-place">
          <p className="tl-drop-note" aria-hidden="true">
            {note}
          </p>
        </div>
      ) : null}
      <div className="tl-title">
        <span id={titleId}>
          {listener ? header(listener) : found.title}
          {found.params && found.params.length > 0 ? (
            // A method's inputs (0074): "height: number", in the learner's word (7.14).
            <span className="tl-inputs">
              <span className="tl-visually-hidden">, {word('parameter.words')}: </span>
              {found.params.map((p) => (
                <span key={p.id} className="tl-input">
                  {parameterWords(program, p)}
                </span>
              ))}
            </span>
          ) : null}
          {badge(found.node, highlights)}
        </span>
        {addListenerDetail}
      </div>
      {never ? (
        <p id={neverId} className="tl-never">
          {never}
        </p>
      ) : null}
      {/* An event that holds no blocks has no place for one (spec 23, section 3). */}
      {listener && holdsNoBlocks(listener.event) && listener.body.length === 0 ? null : (
        <ul
          ref={tree}
          role="tree"
          aria-labelledby={titleId}
          aria-describedby={never ? neverId : undefined}
          className="tl-tree"
          onKeyDown={onKeyDown}
          onClick={onClick}
          onContextMenu={onContextMenu}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMoveForPress}
          onPointerUp={endPress}
          onPointerCancel={endPress}
          onFocus={(e) => {
            // Against the editor's focus, not the layout's: with none asked for, the first row takes
            // the tab stop, and landing there must still tell the editor (so a switch hands it on).
            const key = (e.target as HTMLElement).dataset['key'];
            if (key && key !== focus) props.onFocus(key, layout.values.get(key));
          }}
        >
          {items}
        </ul>
      )}
      {line ? (
        <div
          className="tl-drop-line"
          aria-hidden="true"
          style={{ top: line.top, left: line.left, width: line.width }}
        >
          <span className="tl-drop-label">{t('dropsHere')}</span>
        </div>
      ) : null}
      {hint && hinted ? (
        <div
          className="tl-drop-line tl-drop-hint"
          aria-hidden="true"
          style={{ top: hinted.top, left: hinted.left, width: hinted.width }}
        >
          <span className="tl-drop-label" ref={hintLabel}>
            {hint.words}
          </span>
        </div>
      ) : null}
      {ghost ? (
        <div
          className="tl-ghost"
          aria-hidden="true"
          style={{ left: ghost.x + 12, top: ghost.y + 8 }}
        >
          {ghost.words}
        </div>
      ) : null}
      <Descriptions list={layout.descriptions} />
    </div>
  );
}
