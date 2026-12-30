/**
 * A block dragged out of the palette (`14-editors.md` sections 2.2, 2.3 and 3i.6). When it lands,
 * it is the one node in the method the program doesn't have yet. It gets the program's own ids,
 * the shared drop rule (`canDrop`) places it, and the shared cascade asks for each of its empty
 * values in order, through `ask`. The drop and the answers are then one undo step, with the drop's
 * label; Escape at any question cancels the whole drop, and nothing changes.
 */
import {
  childrenOf,
  idsOf,
  indexProgram,
  isStatement,
  mintId,
  type EditOperation,
  type Expression,
  type NodeId,
  type Program,
  type Statement,
  type StatementSlot,
  walk,
  withChild,
} from '@storystage/ast';
import {
  canDrop,
  emptySlots,
  fill,
  readyFor,
  type Place,
  type ValuePlace,
  type WordsOptions,
} from '@storystage/story-api/editing';
import { STORY_WORDS } from '@storystage/story-api';
import blockWords from './strings/en-GB.json' with { type: 'json' };
import { listsOf, valuesOf } from './gestures.ts';
import type { FromBlocks } from './mapping.ts';
import { withNewIds } from './toolbox.ts';

/** A node the blocks have and the program doesn't, and where it landed. */
export interface Fresh {
  readonly place: Place;
  readonly node: Statement | Expression;
}

/**
 * The new nodes in the blocks, outermost only: a palette drop gives exactly one. It may be in a
 * value inside a value, or in one of an event's own values ("every 2 seconds").
 */
export function freshIn(program: Program, read: FromBlocks): Fresh[] {
  const known = indexProgram(program);
  const found: Fresh[] = [];
  const value = (node: NodeId, slot: string, param: string | undefined, held: Expression) => {
    if (known.has(held.id)) {
      for (const c of childrenOf(held))
        value(held.id, c.slot, c.key === null ? undefined : String(c.key), c.node as Expression);
      return;
    }
    const place = { kind: 'value', node, slot, ...(param ? { param } : {}) } as const;
    found.push({ place, node: held });
  };
  const list = (parent: NodeId, slot: StatementSlot, items: readonly Statement[]) => {
    items.forEach((s, index) => {
      if (!known.has(s.id)) {
        found.push({ place: { kind: 'statement', parent, slot, index }, node: s });
        return;
      }
      for (const v of valuesOf(s)) if (v.value) value(s.id, v.slot, v.param, v.value);
      for (const [inner, l] of listsOf(s)) list(s.id, inner, l);
    });
  };
  for (const slot of ['args', 'details'] as const)
    for (const [param, held] of Object.entries(read[slot])) value(read.owner, slot, param, held);
  list(read.owner, 'body', read.body);
  return found;
}

/**
 * Whether a new node holds nodes the program has already. That's two gestures read as one, such as
 * a drag begun before a drop from the palette was a step, landing in the dropped block: made a
 * step, those nodes would be copied with new ids. The editor puts the blocks back instead.
 */
export function holdsKnown(program: Program, fresh: Fresh): boolean {
  const known = idsOf(program);
  let held = false;
  walk(fresh.node, (node) => {
    if (node !== fresh.node && known.has(node.id)) held = true;
  });
  return held;
}

/** What the editor asks the learner, and where. */
export interface AskRequest {
  /** The program as it would be with the drop and the answers so far. */
  readonly program: Program;
  readonly place: ValuePlace;
  /** What the value is for, in words ("direction"). */
  readonly label: string;
  /** The words of the value there now, which the menu marks as chosen, when it has one. */
  readonly current?: string;
}

/** The learner's answer, or `null` for Escape. */
export type Ask = (request: AskRequest) => Promise<Expression | null>;

export type DropOutcome =
  | { readonly kind: 'edits'; readonly edits: readonly EditOperation[]; readonly label: string }
  | { readonly kind: 'refused'; readonly reason: string }
  | { readonly kind: 'cancelled' };

const STORY = STORY_WORDS as Readonly<Record<string, string>>;
const BLOCK_WORDS = blockWords as Readonly<Record<string, string>>;

/** The words for what a value slot is for. */
export function slotWords(place: ValuePlace, node: Statement | Expression): string {
  // As Tiles names its question (spec 14, 2.3): a parameter's or detail's words, a variable's
  // own name for what it starts as, or else the slot's words ("how many times").
  // A list counts from 0, as Python and Java do (the owner's choice of 30 Dec 2026; spec 22, 2.2).
  if (place.slot === 'items' && place.param !== undefined)
    return fill(BLOCK_WORDS['slot.itemAt']!, { n: place.param });
  if (place.param !== undefined)
    return STORY[`param.${place.param}`] ?? STORY[`detail.${place.param}`] ?? place.param;
  if (node.kind === 'local') return node.name;
  return BLOCK_WORDS[`slot.${place.slot}`] ?? place.slot;
}

/** The node `id` in `root`, the root itself included. */
function within(root: Statement | Expression, id: NodeId): Statement | Expression | undefined {
  let found: Statement | Expression | undefined;
  walk(root, (n) => {
    if (!found && n.id === id) found = n as Statement | Expression;
  });
  return found;
}

/** `root` with the node of `by`'s id in it (or itself) replaced by `by`. */
function replaced<T>(root: T, id: NodeId, by: Statement | Expression): T {
  if (root === null || typeof root !== 'object') return root;
  if (!Array.isArray(root) && (root as { id?: unknown }).id === id) return by as T;
  if (Array.isArray(root)) {
    const out = root.map((x: unknown) => replaced(x, id, by));
    return out.some((x, i) => x !== root[i]) ? (out as T) : root;
  }
  let out: Record<string, unknown> | null = null;
  for (const [key, value] of Object.entries(root)) {
    const next = replaced(value, id, by);
    if (next !== value) (out ??= { ...(root as Record<string, unknown>) })[key] = next;
  }
  return (out ?? root) as T;
}

/** The node with one of its empty values filled. */
function filled(node: Statement | Expression, slot: ValuePlace, value: Expression) {
  const holder = node as unknown as Record<string, unknown>;
  if (slot.param === undefined) return { ...node, [slot.slot]: value } as typeof node;
  if (slot.slot === 'items') return withChild(node, 'items', Number(slot.param), value);
  const values = holder[slot.slot] as Record<string, Expression>;
  return { ...node, [slot.slot]: { ...values, [slot.param]: value } } as typeof node;
}

/**
 * The next empty value of the node `id` in `root`, and the node that holds it: "set item ??? of
 * squares to ???" asks first for a value inside its own target (27.9).
 */
function nextEmpty(root: Statement | Expression, id: NodeId) {
  const node = within(root, id);
  const place = node && emptySlots(node)[0];
  const holder = place && within(root, place.node);
  return place && holder ? { place, holder } : null;
}

/**
 * An answer from a value menu, with its own empty values asked for in its place: "??? + ???"
 * (7.18) asks "first value", then "second value", and a side that is itself "??? × ???" has its
 * sides asked before the next, as a drop's are. `preview` gives the program with the answer so far
 * where it goes, for the menus to offer what fits there; `null` if it can't go, which ends it.
 * Answers take ids from `mint`. A value with no empty values comes back as it is; Escape at any
 * side gives `null`.
 */
export async function askSides(
  answer: Expression,
  preview: (value: Expression) => Program | null,
  ask: Ask,
  mint: () => NodeId,
): Promise<Expression | null> {
  let value = answer;
  const open: NodeId[] = [value.id];
  while (open.length > 0) {
    const next = nextEmpty(value, open.at(-1)!);
    if (!next) {
      open.pop();
      continue;
    }
    const { place, holder } = next;
    const program = preview(value);
    if (!program) return null;
    const side = await ask({ program, place, label: slotWords(place, holder) });
    if (side === null) return null;
    const given = withNewIds(side, mint);
    value = replaced(value, holder.id, filled(holder, place, given)) as Expression;
    if (emptySlots(given).length > 0) open.push(given.id);
  }
  return value;
}

/**
 * Places a block from the palette, then asks for its values one by one. As in Tiles, each answer
 * goes into the block itself and the drop is checked again, so the step is one insert, named for
 * the finished block ("Make cat say Hello").
 */
export async function dropFromPalette(
  program: Program,
  fresh: Fresh,
  ask: Ask | null,
  words: WordsOptions = {},
): Promise<DropOutcome> {
  const taken = idsOf(program);
  const mint = () => {
    const id = mintId(taken);
    taken.add(id);
    return id;
  };
  let node = withNewIds(fresh.node, mint);
  // A loop dropped inside a loop gets an item name nothing there has ("item2"), as in Tiles,
  // rather than being refused for two `item`s.
  if (fresh.place.kind === 'statement' && isStatement(node))
    node = readyFor(program, fresh.place, node);
  let drop = canDrop(program, fresh.place, node, words);
  if (!drop.ok) return { kind: 'refused', reason: drop.reason };
  if (ask) {
    // The block's values in order. An answer that has empty values of its own, such as "??? + ???"
    // (7.18), goes in first and has them asked for in its place, before the block's next, as in
    // Tiles: "first value", then that side's "first value" and "second value", and so on.
    const open: NodeId[] = [node.id];
    while (open.length > 0) {
      const next = nextEmpty(node, open.at(-1)!);
      if (!next) {
        open.pop();
        continue;
      }
      const { place, holder } = next;
      const value = await ask({ program: drop.program, place, label: slotWords(place, holder) });
      if (value === null) return { kind: 'cancelled' };
      // The answer takes the program's own ids too, whoever made it.
      const answer = withNewIds(value, mint);
      node = replaced(node, holder.id, filled(holder, place, answer));
      drop = canDrop(program, fresh.place, node, words);
      if (!drop.ok) return { kind: 'refused', reason: drop.reason };
      if (emptySlots(answer).length > 0) open.push(answer.id);
    }
  }
  return { kind: 'edits', edits: drop.edits, label: drop.label };
}
