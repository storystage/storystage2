/**
 * Spec 14, section 2.2: whether something may go somewhere, and the edits that put it there.
 * Both editors ask while dragging, so a place that refuses never lights up, and again on drop.
 *
 * It doesn't repeat S2's rules or the Story API's: it makes the edit, then asks `ast` and
 * `checkProgram`. It refuses only for a problem the drop itself would make, so something wrong
 * elsewhere in a program never stops a learner putting a block down.
 */
import { addedProblems, applyAll, childrenOf, EditRefused, isStatement } from '@storystage/ast';
import type {
  AstNode,
  EditOperation,
  Expression,
  NodeId,
  Program,
  Statement,
  StatementSlot,
  TypeRef,
} from '@storystage/ast';
import { findEntry } from '../catalog/catalog.ts';
import { checkProgram, type ProgramCheckOptions } from '../catalog/program-check.ts';
import { storyType } from '../catalog/program-types.ts';
import { indexOf } from './cache.ts';
import { isJoint } from './cascade.ts';
import { labelFor } from './labels.ts';
import { inEventAlone } from './never-runs.ts';
import { describer, word, type WordsOptions } from './words.ts';

/**
 * A place in a list of statements: before the statement at `index`, or at the end. The list is
 * counted as it's drawn: when a statement moves within its own list, it still counts, so the
 * places just above and just below it both leave it where it is. (The AST's `move` counts after
 * the statement has left; `canDrop` turns one into the other.)
 */
export interface StatementPlace {
  readonly kind: 'statement';
  readonly parent: NodeId;
  readonly slot: StatementSlot;
  readonly index: number;
}

/** A value slot: a block's parameter or detail, or a slot holding one value (`condition`). */
export interface ValuePlace {
  readonly kind: 'value';
  readonly node: NodeId;
  readonly slot: string;
  readonly param?: string;
}

export type Place = StatementPlace | ValuePlace;

const STATEMENT_SLOTS: ReadonlySet<string> = new Set<StatementSlot>(['body', 'then', 'else']);

/** Where `node` is in its list of statements, or null if it isn't a statement in one. */
function placeOf(program: Program, node: NodeId, after: boolean): StatementPlace | null {
  const at = indexOf(program).get(node);
  if (!at || at.parent === null || !isStatement(at.node)) return null;
  if (!STATEMENT_SLOTS.has(at.slot) || typeof at.key !== 'number') return null;
  return {
    kind: 'statement',
    parent: at.parent,
    slot: at.slot as StatementSlot,
    index: after ? at.key + 1 : at.key,
  };
}

/** What holds a name, not a value: never somewhere a question goes. */
const NOT_VALUES: ReadonlySet<string> = new Set(['loopItem', 'parameter']);

function valuesIn(node: AstNode, out: ValuePlace[]): void {
  // A field is one value, "cat": the `this` it hangs from isn’t a value of its own.
  if (node.kind === 'fieldRef') return;
  for (const child of childrenOf(node)) {
    if (!isStatement(child.node) && !NOT_VALUES.has(child.node.kind))
      out.push({
        kind: 'value',
        node: node.id,
        slot: child.slot,
        ...(child.key === null ? {} : { param: String(child.key) }),
      });
    valuesIn(child.node, out);
  }
}

/**
 * Every value in a method's or event's code that a question could take the place of, in reading
 * order: each statement's values, and each value inside a value (spec 14, 3c.1). These are the
 * places the editors draw as pills or chips.
 */
export function valuePlacesIn(program: Program, method: NodeId): ValuePlace[] {
  const at = indexOf(program).get(method)?.node;
  if (!at || (at.kind !== 'method' && at.kind !== 'listener')) return [];
  const out: ValuePlace[] = [];
  for (const statement of at.body) valuesIn(statement, out);
  return out;
}

/**
 * The values in a method that `question` fits, so an editor can mark each while it's dragged
 * (the owner's choice of 30 Nov; spec 14, 3c.1). Empty if it fits none: then the editor says
 * `drop.questionNowhere` when it's dropped, and `drop.questionHere` when it's dropped
 * anywhere else.
 *
 * `question` must carry ids the program could hold, as a drop gives it (`idMinter(program)`):
 * `canDrop` checks the program it would make, so a palette's own short ids ("pal11") make every
 * value refuse it. Tiles' `newCall` mints them so; Blocks re-ids its palette block first
 * (`questionFits`).
 */
export function questionPlaces(
  program: Program,
  method: NodeId,
  question: Expression,
  options: DropOptions = {},
): ValuePlace[] {
  return valuePlacesIn(program, method).filter((at) => canDrop(program, at, question, options).ok);
}

/**
 * The place just before a statement, so Learn can say "before the penguin's say" without counting
 * (decision 0077). Null if `node` isn't a statement in a list.
 */
export const placeBefore = (program: Program, node: NodeId): StatementPlace | null =>
  placeOf(program, node, false);

/** The place just after a statement: after the last one is the end of its list. */
export const placeAfter = (program: Program, node: NodeId): StatementPlace | null =>
  placeOf(program, node, true);

/** Something new (from the palette or the control bar), or a statement already in the program. */
export type Candidate = Statement | Expression | { readonly existing: NodeId };

export type DropResult =
  | {
      readonly ok: true;
      readonly edits: readonly EditOperation[];
      /** The undo label, also on each edit. */
      readonly label: string;
      /** The program after the drop. */
      readonly program: Program;
    }
  | { readonly ok: false; readonly reason: string };

export interface DropOptions extends WordsOptions, ProgramCheckOptions {}

const refuse = (reason: string): DropResult => ({ ok: false, reason });

/** Whether two types are the same one. */
const sameType = (a: TypeRef, b: TypeRef): boolean =>
  a.kind === 'array'
    ? b.kind === 'array' && sameType(a.of, b.of)
    : a.kind === 'user'
      ? b.kind === 'user' && a.type === b.type
      : b.kind === 'story' && a.name === b.name;

function editFor(program: Program, place: Place, candidate: Candidate, options: DropOptions) {
  if ('existing' in candidate) {
    if (place.kind !== 'statement') return word('drop.valuesOnly');
    // Below its old place in the same list, one fewer comes before it once it has left.
    const from = indexOf(program).get(candidate.existing);
    const sameList = from?.parent === place.parent && from.slot === place.slot;
    const below = sameList && typeof from.key === 'number' && place.index > from.key;
    const edit = {
      kind: 'move',
      node: candidate.existing,
      parent: place.parent,
      slot: place.slot,
      index: below ? place.index - 1 : place.index,
    } as const;
    return { ...edit, label: labelFor(program, { ...edit, label: '' }, options) };
  }
  if (place.kind === 'statement') {
    if (!isStatement(candidate)) return word('drop.blocksOnly');
    const edit = {
      kind: 'insert',
      parent: place.parent,
      slot: place.slot,
      index: place.index,
      node: candidate,
    } as const;
    return { ...edit, label: labelFor(program, { ...edit, label: '' }, options) };
  }
  if (isStatement(candidate)) return word('drop.valuesOnly');
  const edit = {
    kind: 'setArgument',
    node: place.node,
    slot: place.slot,
    ...(place.param === undefined ? {} : { param: place.param }),
    value: candidate as Expression,
  } as const;
  return { ...edit, label: labelFor(program, { ...edit, label: '' }, options) };
}

/** The method or event handler a node is in, or `null` for one outside them (a field's value). */
/** What holds a value outside a statement: these are checked as a whole, with their values. */
const HOLDERS: ReadonlySet<string> = new Set(['field', 'parameter', 'listener', 'method']);

/**
 * What an edit at `place` can change the problems of (`checkProgram`'s `only`): the statement
 * put in or moved there, or the statement a value goes into (a value's fit is checked by the
 * statement it's in), or the field, parameter or event handler a value outside a statement goes
 * in. Each node is checked on its own against declared types, so nothing else can change; what a
 * statement leaving its old place could break (a variable used later) is the AST's rules, which
 * `applyAll` has already checked. `undefined`, the whole program, when it can't be told.
 */
function touched(
  program: Program,
  place: Place,
  candidate: Candidate,
): ReadonlySet<NodeId> | undefined {
  if (place.kind === 'statement') {
    const id = 'existing' in candidate ? candidate.existing : candidate.id;
    return new Set([id]);
  }
  const index = indexOf(program);
  for (
    let at = index.get(place.node);
    at;
    at = at.parent === null ? undefined : index.get(at.parent)
  )
    if (isStatement(at.node) || HOLDERS.has(at.node.kind)) return new Set([at.node.id]);
  return undefined;
}

/**
 * Whether an edit would give a joint a block that only a film from Alice can have on one
 * (`importedOnly`; spec 25, section 2.4), or take such a block off its joint. The check can't say:
 * in such a film the block is right. So "fox move" takes no joint, in any film, and "fox's left hip
 * move" takes another joint and nothing else.
 */
function jointSwapped(program: Program, edit: EditOperation): boolean {
  if (edit.kind !== 'setArgument' || edit.slot !== 'target' || !edit.value) return false;
  const on = indexOf(program).get(edit.node)?.node;
  if (on?.kind !== 'call' || on.callee.kind !== 'story') return false;
  if (!findEntry('Joint', on.callee.name)?.importedOnly) return false;
  const describe = describer(program);
  const owner = describe.ownerOf(on.id);
  const self: TypeRef = owner ? { kind: 'user', type: owner } : storyType('Scene');
  // A new joint from the palette has no object yet, so it has no type either.
  const joint = (e: Expression) =>
    isJoint(e) || describe.types.classOf(describe.types.typeOf(e, self)) === 'Joint';
  return joint(edit.value) !== joint(on.target);
}

/**
 * A loop given a list of another kind than its item (27.9; spec 22, section 2.2): the item becomes
 * what the list holds, in the same step, so "for each item in squares" gives whole numbers and the
 * item's own type is never asked for. `null` when nothing needs to change. Whether the blocks inside
 * can still use the item is the check's to say.
 */
function loopGiven(program: Program, edit: EditOperation): readonly EditOperation[] | null {
  const kindOf = (loop: Statement, at: NodeId, list: Expression) => {
    if (loop.kind !== 'forEach' && loop.kind !== 'eachTogether') return null;
    const describe = describer(program);
    const owner = describe.ownerOf(at);
    const self: TypeRef = owner ? { kind: 'user', type: owner } : storyType('Scene');
    const type = describe.types.typeOf(list, self);
    if (type?.kind !== 'array' || sameType(type.of, loop.item.type)) return null;
    return { item: loop.item, type: type.of };
  };
  if (edit.kind === 'insert') {
    const loop = edit.node;
    if (loop.kind !== 'forEach' && loop.kind !== 'eachTogether') return null;
    const given = kindOf(loop, edit.parent, loop.items);
    return given && [{ ...edit, node: { ...loop, item: { ...loop.item, type: given.type } } }];
  }
  if (edit.kind !== 'setArgument' || edit.slot !== 'items' || edit.param !== undefined) return null;
  const loop = indexOf(program).get(edit.node)?.node;
  if (!loop || !isStatement(loop) || !edit.value) return null;
  const given = kindOf(loop, loop.id, edit.value);
  if (!given) return null;
  return [{ kind: 'retype', node: given.item.id, type: given.type, label: edit.label }, edit];
}

/** Whether `candidate` may go at `place`, and if so, the edits and their label. */
export function canDrop(
  program: Program,
  place: Place,
  candidate: Candidate,
  options: DropOptions = {},
): DropResult {
  const edit = editFor(program, place, candidate, options);
  if (typeof edit === 'string') return refuse(edit);
  // It would never run there (spec 23, section 3). Taking one out, or moving it away, is allowed.
  if (place.kind === 'statement' && inEventAlone(program, place.parent))
    return refuse(word('drop.eventAlone'));

  if (jointSwapped(program, edit)) return refuse(word('check.wrongHere'));

  const loop = loopGiven(program, edit);
  const edits: readonly EditOperation[] = loop ?? [edit];
  let after: Program;
  try {
    after = applyAll(program, edits).program;
  } catch (e) {
    if (e instanceof EditRefused) return refuse(e.reason);
    throw e;
  }
  // Only where the edit can make a problem: a full check of a method of 500 statements on every
  // edit, and on every place a move passes, was much of an edit's time with the CPU slowed (3h).
  // The problems it had already are looked for in the same nodes, and only if there's one after.
  // A loop's item of another kind can break any block inside it, so then it's all of them.
  const only = edits.length > 1 ? undefined : touched(program, place, candidate);
  const found = checkProgram(after, options, only);
  const [made] =
    found.length === 0 ? [] : addedProblems(checkProgram(program, options, only), found);
  if (made) return refuse(made.reason ?? word('drop.blocksOnly'));
  return { ok: true, edits, label: edit.label, program: after };
}
