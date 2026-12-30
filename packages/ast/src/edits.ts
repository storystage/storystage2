/**
 * Edit operations, the only way to change a program (`docs/spec/01-ast.md`, section 4). Each is
 * plain JSON, invertible and labelled. Each is validated as it's applied; a refusal carries a
 * reason in plain words.
 */
import type { NodeId } from './ids.ts';
import type {
  AiMark,
  AstNode,
  Declaration,
  Expression,
  FieldDecl,
  Program,
  Statement,
  TypeDecl,
  TypeRef,
} from './nodes.ts';
import { isStatement } from './nodes.ts';
import { addsTooDeep, rulesStillHold } from './cheap.ts';
import { aiChanges, isMarkable } from './mark.ts';
import { validateSchemaPart } from './schema.ts';
import {
  TOO_DEEP,
  addedProblems,
  nameOf,
  shapeProblems,
  validateProgram,
  validateRules,
  type Problem,
  type ValidateOptions,
} from './validate.ts';
import { indexProgram, shapeOf, walk, withChild, type Location, type SlotKey } from './walk.ts';

export type StatementSlot = 'body' | 'then' | 'else';

interface Labelled {
  /** Plain words, also the undo label: "Add cat", "Make cat say Hello". */
  readonly label: string;
}

export interface Insert extends Labelled {
  readonly kind: 'insert';
  readonly parent: NodeId;
  readonly slot: StatementSlot;
  readonly index: number;
  readonly node: Statement;
}
export interface Remove extends Labelled {
  readonly kind: 'remove';
  readonly node: NodeId;
}
export interface Move extends Labelled {
  readonly kind: 'move';
  readonly node: NodeId;
  readonly parent: NodeId;
  readonly slot: StatementSlot;
  /** Where it ends up, counted after it has left its old place. */
  readonly index: number;
}
export interface SetArgument extends Labelled {
  readonly kind: 'setArgument';
  readonly node: NodeId;
  /** A slot holding one expression, or `args` or `details` with `param`. */
  readonly slot: string;
  readonly param?: string;
  readonly value: Expression | null;
}
export interface Declare extends Labelled {
  readonly kind: 'declare';
  /** `null` for a type or one of the film's own variables, which the program holds. */
  readonly parent: NodeId | null;
  readonly index: number;
  readonly node: Declaration;
}
export interface Rename extends Labelled {
  readonly kind: 'rename';
  readonly node: NodeId;
  readonly name: string;
}
export interface SetEnabled extends Labelled {
  readonly kind: 'setEnabled';
  readonly node: NodeId;
  readonly enabled: boolean;
}
export interface SetComment extends Labelled {
  readonly kind: 'setComment';
  readonly node: NodeId;
  readonly text: string;
}
/**
 * A field of another type: a character's objects becoming the learner's class for it, so it can
 * be taught moves (decision 0074). Or a loop's item, when the loop is given a list of another kind
 * (27.9; spec 22, section 2.2). Whether every use of it still fits is the Story API's
 * check, which every session runs after each edit (`ValidateOptions.check`); here the type only
 * has to be one the program has.
 */
export interface Retype extends Labelled {
  readonly kind: 'retype';
  readonly node: NodeId;
  readonly type: TypeRef;
}
/**
 * Marks a node as made with AI, as changed since, or as neither (spec section 4.7). The sessions
 * add these themselves after a change (`aiChanges`), so an editor never has to.
 */
export interface SetAi extends Labelled {
  readonly kind: 'setAi';
  readonly node: NodeId;
  readonly ai: AiMark | null;
}

/**
 * Shows a variable to the viewer while an interactive film plays, with these words beside its value,
 * or stops showing it (`null`). Spec 22, section 2.1.
 */
export interface SetShown extends Labelled {
  readonly kind: 'setShown';
  readonly node: NodeId;
  readonly words: string | null;
}

export type EditOperation =
  | Insert
  | Remove
  | Move
  | SetArgument
  | Declare
  | Rename
  | SetEnabled
  | SetComment
  | Retype
  | SetAi
  | SetShown;

// ---- Refusals --------------------------------------------------------------------------------

export type RefusalCode =
  | 'gone'
  | 'name_taken'
  | 'bad_name'
  | 'in_use'
  | 'not_here'
  | 'into_itself'
  | 'too_big'
  | 'would_break';

const REASONS: Readonly<Record<RefusalCode, (name: string) => string>> = {
  gone: () => 'That block isn’t there any more.',
  name_taken: (name) => `There’s already something called ${name} here. Try another name.`,
  bad_name: () => 'Names start with a letter and use only letters, numbers and _.',
  in_use: (name) => `${name} is still used in your code. Take those blocks out first.`,
  not_here: () => 'That can’t go here.',
  into_itself: () => 'A block can’t go inside itself.',
  too_big: () => 'That’s too big to fit in your program.',
  would_break: () => 'That change would stop your program working, so it wasn’t made.',
};

/** An edit that wasn't made. `reason` is in plain words for the learner. */
export class EditRefused extends Error {
  readonly code: RefusalCode;
  readonly reason: string;

  constructor(code: RefusalCode, name = 'That', reason?: string) {
    const text = reason ?? REASONS[code](name);
    super(text);
    this.name = 'EditRefused';
    this.code = code;
    this.reason = text;
  }
}

function refusalFor(
  edit: EditOperation,
  problems: readonly Problem[],
  before: Program,
): EditRefused {
  const problem = problems[0]!;
  if (problem.reason !== undefined)
    return new EditRefused('would_break', undefined, problem.reason);
  switch (problem.code) {
    case 'duplicate_name':
      return new EditRefused('name_taken', problem.name);
    case 'too_deep':
    case 'too_long':
      return new EditRefused('too_big');
    case 'missing_reference':
    case 'out_of_scope':
      if (edit.kind === 'remove') {
        const removed = indexProgram(before).get(edit.node)?.node;
        return new EditRefused('in_use', (removed && nameOf(removed)) ?? undefined);
      }
      return new EditRefused(problem.code === 'out_of_scope' ? 'not_here' : 'would_break');
    case 'bad_return':
    case 'bad_assign':
      return new EditRefused('not_here');
    default:
      return new EditRefused('would_break');
  }
}

// ---- Applying --------------------------------------------------------------------------------

type Index = ReadonlyMap<NodeId, Location>;

const STATEMENT_SLOTS: ReadonlySet<string> = new Set(['body', 'then', 'else']);
const NAME = /^\p{L}[\p{L}\p{N}_]*$/u;
const RENAMEABLE: ReadonlySet<string> = new Set([
  'type',
  'field',
  'method',
  'parameter',
  'local',
  'loopItem',
]);

const found = (index: Index, id: NodeId): Location => {
  const at = index.get(id);
  if (!at) throw new EditRefused('gone');
  return at;
};

const listAt = (node: AstNode, slot: string): readonly AstNode[] =>
  (node as unknown as Record<string, readonly AstNode[]>)[slot]!;

const isIndex = (index: unknown, length: number): index is number =>
  Number.isInteger(index) && (index as number) >= 0 && (index as number) <= length;

const inserted = <T>(list: readonly T[], at: number, item: T): T[] => [
  ...list.slice(0, at),
  item,
  ...list.slice(at),
];
const removed = <T>(list: readonly T[], at: number): T[] => [
  ...list.slice(0, at),
  ...list.slice(at + 1),
];

const without = <T extends object>(object: T, key: string): T =>
  Object.fromEntries(Object.entries(object).filter(([k]) => k !== key)) as T;

/** The lists the program holds itself. */
type OwnSlot = 'types' | 'variables';
const ownList = (program: Program, slot: string): readonly (TypeDecl | FieldDecl)[] =>
  program[slot as OwnSlot] ?? [];

/** The program with one of its own lists replaced. One with no film variables has no list of them. */
function withOwnList(program: Program, slot: string, list: readonly AstNode[]): Program {
  if (slot === 'variables' && list.length === 0) return without(program, 'variables');
  return { ...program, [slot]: list };
}

/** The program with the node at `id` replaced, copying only the path down to it. */
function update(
  program: Program,
  index: Index,
  id: NodeId,
  change: (node: AstNode) => AstNode,
): Program {
  const at = index.get(id)!;
  const next = change(at.node);
  if (at.parent === null) {
    const list: AstNode[] = [...ownList(program, at.slot)];
    list[at.key as number] = next;
    return withOwnList(program, at.slot, list);
  }
  return update(program, index, at.parent, (parent) => withChild(parent, at.slot, at.key, next));
}

/**
 * As `update`, in a program made from the indexed one by taking a statement out, as a move does
 * first: each node on the way down is read from `program` itself and found in its list by its
 * id, since places in a list after the one taken out have moved up. Saves indexing the program
 * again in the middle of a move.
 */
function updateFound(
  program: Program,
  index: Index,
  id: NodeId,
  change: (node: AstNode) => AstNode,
): Program {
  const chain: Location[] = [];
  for (let at = index.get(id)!; ; at = index.get(at.parent)!) {
    chain.unshift(at);
    if (at.parent === null) break;
  }
  const typeAt = program.types.findIndex((t) => t.id === chain[0]!.node.id);
  const nodes: AstNode[] = [program.types[typeAt]!];
  const keys: SlotKey[] = [];
  for (const { node, slot, key } of chain.slice(1)) {
    const parent = nodes.at(-1)!;
    const held = (parent as unknown as Record<string, unknown>)[slot];
    const place =
      typeof key === 'number'
        ? (held as readonly AstNode[]).findIndex((n) => n.id === node.id)
        : key;
    keys.push(place);
    nodes.push(
      place === null
        ? (held as AstNode)
        : (held as Record<string | number, AstNode>)[place as string | number]!,
    );
  }
  let next = change(nodes.at(-1)!);
  for (let i = nodes.length - 2; i >= 0; i--)
    next = withChild(nodes[i]!, chain[i + 1]!.slot, keys[i]!, next);
  const types = [...program.types];
  types[typeAt] = next as TypeDecl;
  return { ...program, types };
}

function placeInList(
  program: Program,
  index: Index,
  parent: NodeId,
  slot: string,
  at: number,
  node: AstNode,
): Program {
  return update(program, index, parent, (p) => ({
    ...p,
    [slot]: inserted(listAt(p, slot), at, node),
  }));
}

function takeOut(program: Program, index: Index, at: Location): Program {
  if (at.parent === null)
    return withOwnList(program, at.slot, removed(ownList(program, at.slot), at.key as number));
  return update(program, index, at.parent, (p) => ({
    ...p,
    [at.slot]: removed(listAt(p, at.slot), at.key as number),
  }));
}

const checkStatementSlot = (parent: Location, slot: string) => {
  if (!STATEMENT_SLOTS.has(slot) || !shapeOf(parent.node.kind).lists?.includes(slot))
    throw new EditRefused('not_here');
};

function insert(program: Program, index: Index, edit: Insert) {
  const parent = found(index, edit.parent);
  checkStatementSlot(parent, edit.slot);
  if (typeof edit.node !== 'object' || edit.node === null || !isStatement(edit.node))
    throw new EditRefused('not_here');
  if (!isIndex(edit.index, listAt(parent.node, edit.slot).length))
    throw new EditRefused('not_here');
  const { label } = edit;
  return {
    program: placeInList(program, index, edit.parent, edit.slot, edit.index, edit.node),
    inverse: { kind: 'remove', label, node: edit.node.id } as EditOperation,
  };
}

function remove(program: Program, index: Index, edit: Remove) {
  const at = found(index, edit.node);
  const { label } = edit;
  const { node, parent } = at;
  if (isStatement(node))
    return {
      program: takeOut(program, index, at),
      inverse: {
        kind: 'insert',
        label,
        parent: parent!,
        slot: at.slot as StatementSlot,
        index: at.key as number,
        node,
      } as EditOperation,
    };
  if (!DECLARATION_HOMES.has(node.kind)) throw new EditRefused('not_here');
  return {
    program: takeOut(program, index, at),
    inverse: {
      kind: 'declare',
      label,
      parent,
      index: at.key as number,
      node: node as Declaration,
    } as EditOperation,
  };
}

function move(program: Program, index: Index, edit: Move) {
  const at = found(index, edit.node);
  const parent = found(index, edit.parent);
  if (!isStatement(at.node)) throw new EditRefused('not_here');
  checkStatementSlot(parent, edit.slot);
  walk(at.node, (inside) => {
    if (inside.id === edit.parent) throw new EditRefused('into_itself');
  });
  // The list it goes into, counted after it has left: one shorter if it's the one it leaves.
  const leaves = at.parent === edit.parent && at.slot === edit.slot ? 1 : 0;
  const length = listAt(parent.node, edit.slot).length - leaves;
  if (!isIndex(edit.index, length)) throw new EditRefused('not_here');
  const out = takeOut(program, index, at);
  const { label } = edit;
  return {
    program: updateFound(out, index, edit.parent, (p) => ({
      ...p,
      [edit.slot]: inserted(listAt(p, edit.slot), edit.index, at.node),
    })),
    inverse: {
      kind: 'move',
      label,
      node: edit.node,
      parent: at.parent!,
      slot: at.slot as StatementSlot,
      index: at.key as number,
    } as EditOperation,
  };
}

function setArgument(program: Program, index: Index, edit: SetArgument) {
  const { node } = found(index, edit.node);
  const { slot, param, value, label } = edit;
  const shape = shapeOf(node.kind);
  const fields = node as unknown as Record<string, unknown>;
  const back = (old: unknown) =>
    ({ ...edit, value: (old ?? null) as Expression | null, label }) as EditOperation;

  if (shape.maps?.includes(slot)) {
    if (typeof param !== 'string') throw new EditRefused('not_here');
    const map = fields[slot] as Record<string, Expression>;
    const old = Object.hasOwn(map, param) ? map[param] : null;
    const next = value === null ? without(map, param) : { ...map, [param]: value };
    return {
      program: update(program, index, edit.node, (n) => ({ ...n, [slot]: next })),
      inverse: back(old),
    };
  }
  if (!shape.singles?.includes(slot) || slot === 'item' || param !== undefined)
    throw new EditRefused('not_here');
  return {
    program: update(program, index, edit.node, (n) => ({ ...n, [slot]: value }) as AstNode),
    inverse: back(fields[slot]),
  };
}

/** The list each kind of declaration goes in, by the kind of its parent: `film` is the program. */
const DECLARATION_HOMES: ReadonlyMap<string, Readonly<Record<string, string>>> = new Map<
  string,
  Readonly<Record<string, string>>
>([
  ['type', { film: 'types' }],
  ['field', { type: 'fields', film: 'variables' }],
  ['method', { type: 'methods' }],
  ['listener', { type: 'listeners' }],
  ['parameter', { method: 'params', listener: 'params' }],
]);

function declare(program: Program, index: Index, edit: Declare) {
  const home =
    typeof edit.node === 'object' && edit.node !== null
      ? DECLARATION_HOMES.get(edit.node.kind)
      : undefined;
  if (!home) throw new EditRefused('not_here');
  const parent = edit.parent === null ? null : found(index, edit.parent);
  const slot = home[parent?.node.kind ?? 'film'];
  if (slot === undefined) throw new EditRefused('not_here');
  const list = parent ? listAt(parent.node, slot) : ownList(program, slot);
  if (!isIndex(edit.index, list.length)) throw new EditRefused('not_here');
  const inverse = { kind: 'remove', label: edit.label, node: edit.node.id } as EditOperation;
  if (edit.parent === null)
    return {
      program: withOwnList(program, slot, inserted(list, edit.index, edit.node)),
      inverse,
    };
  return {
    program: placeInList(program, index, edit.parent, slot, edit.index, edit.node),
    inverse,
  };
}

function rename(program: Program, index: Index, edit: Rename) {
  const { node } = found(index, edit.node);
  if (!RENAMEABLE.has(node.kind)) throw new EditRefused('not_here');
  if (typeof edit.name !== 'string' || !NAME.test(edit.name)) throw new EditRefused('bad_name');
  return {
    program: update(program, index, edit.node, (n) => ({ ...n, name: edit.name }) as AstNode),
    inverse: { ...edit, name: nameOf(node)! } as EditOperation,
  };
}

function setEnabled(program: Program, index: Index, edit: SetEnabled) {
  const { node } = found(index, edit.node);
  if (!isStatement(node)) throw new EditRefused('not_here');
  return {
    program: update(program, index, edit.node, (n) =>
      edit.enabled ? without(n, 'enabled') : ({ ...n, enabled: false } as AstNode),
    ),
    inverse: { ...edit, enabled: node.enabled !== false } as EditOperation,
  };
}

function retype(program: Program, index: Index, edit: Retype) {
  const { node } = found(index, edit.node);
  if (node.kind !== 'field' && node.kind !== 'loopItem') throw new EditRefused('not_here');
  return {
    program: update(program, index, edit.node, (n) => ({ ...n, type: edit.type }) as AstNode),
    inverse: { ...edit, type: node.type } as EditOperation,
  };
}

function setComment(program: Program, index: Index, edit: SetComment) {
  const { node } = found(index, edit.node);
  if (node.kind !== 'comment') throw new EditRefused('not_here');
  return {
    program: update(program, index, edit.node, (n) => ({ ...n, text: edit.text }) as AstNode),
    inverse: { ...edit, text: node.text } as EditOperation,
  };
}

function setAi(program: Program, index: Index, edit: SetAi) {
  const { node } = found(index, edit.node);
  if (!isMarkable(node)) throw new EditRefused('not_here');
  return {
    program: update(program, index, edit.node, (n) =>
      edit.ai === null ? without(n, 'ai') : ({ ...n, ai: edit.ai } as AstNode),
    ),
    inverse: { ...edit, ai: node.ai ?? null } as EditOperation,
  };
}

function setShown(program: Program, index: Index, edit: SetShown) {
  const { node } = found(index, edit.node);
  if (node.kind !== 'field' || node.initial === null) throw new EditRefused('not_here');
  return {
    program: update(program, index, edit.node, (n) =>
      edit.words === null ? without(n, 'shown') : ({ ...n, shown: edit.words } as AstNode),
    ),
    inverse: { ...edit, words: node.shown ?? null } as EditOperation,
  };
}

function perform(program: Program, index: Index, edit: EditOperation) {
  switch (edit.kind) {
    case 'insert':
      return insert(program, index, edit);
    case 'remove':
      return remove(program, index, edit);
    case 'move':
      return move(program, index, edit);
    case 'setArgument':
      return setArgument(program, index, edit);
    case 'declare':
      return declare(program, index, edit);
    case 'rename':
      return rename(program, index, edit);
    case 'setEnabled':
      return setEnabled(program, index, edit);
    case 'setComment':
      return setComment(program, index, edit);
    case 'retype':
      return retype(program, index, edit);
    case 'setAi':
      return setAi(program, index, edit);
    case 'setShown':
      return setShown(program, index, edit);
    default:
      throw new EditRefused('would_break');
  }
}

export interface Applied {
  readonly program: Program;
  readonly inverse: EditOperation;
}

export interface ApplyOptions extends ValidateOptions {
  /**
   * Check the whole program's shape after the edit, not only what the edit adds. The two agree
   * (a property test holds them to it); this is for that test.
   */
  readonly checkWholeShape?: boolean;
}

/** What an edit adds, each with the part of the schema it must match. */
function newParts(edit: EditOperation, index: Index): [unknown, string, string?][] {
  switch (edit.kind) {
    case 'insert':
      return [[edit.node, 'statement']];
    case 'declare':
      return [[edit.node, edit.node.kind]];
    case 'setArgument': {
      const { node } = index.get(edit.node)!;
      if (!shapeOf(node.kind).maps?.includes(edit.slot))
        return [[edit.value, node.kind, edit.slot]];
      return edit.value === null
        ? []
        : [
            [edit.param, 'name'],
            [edit.value, 'expression'],
          ];
    }
    case 'rename':
      return [[edit.name, 'name']];
    case 'setComment':
      return [[edit.text, 'textValue']];
    case 'retype':
      return [[edit.type, 'typeRef']];
    case 'setAi':
      return edit.ai === null ? [] : [[edit.ai, 'aiMark']];
    case 'setShown':
      return edit.words === null ? [] : [[edit.words, 'textValue']];
    default:
      return [];
  }
}

/**
 * The program after an edit, checked as `validateProgram` checks it, but only where the edit adds
 * or takes away: the rest is the same objects, which were valid (spec section 4.2). The schema
 * and the depth are checked against what the edit adds. The rules a schema can't state are
 * checked over the whole program unless what the edit changed can't break one (`cheap.ts`); the
 * check from outside always is (`madeOutside`), but for a mark, which it may not read.
 */
function validateEdited(program: Program, edit: EditOperation, index: Index): Problem[] {
  if (addsTooDeep(edit, index)) return [TOO_DEEP];
  const shape = newParts(edit, index).flatMap(([value, def, property]) =>
    validateSchemaPart(value, def, property),
  );
  if (shape.length > 0) return shapeProblems(shape);
  return rulesStillHold(edit, index) ? [] : validateRules(program);
}

/**
 * The problems the check from outside finds that this edit made. One that was there before never
 * refuses an edit, or a film holding one could never be changed, not even to put it right (issue
 * 1394). The program before is checked only if the one after has a problem. It was usually the last
 * edit's program after, so a check that keeps its answers (`checkProgram`) has that one already.
 */
function madeOutside(
  before: Program,
  after: Program,
  edit: EditOperation,
  check: ValidateOptions['check'],
): readonly Problem[] {
  // A step can mark many blocks, and each would check the whole film again (spec section 4.7).
  if (edit.kind === 'setAi') return [];
  const found = check?.(after) ?? [];
  return found.length === 0 ? [] : addedProblems(check!(before), found, edit.kind === 'rename');
}

/**
 * Each edit made on each program, so the same edit made again (tried by a drop, then made by the
 * session) gives back the same program, and whatever was worked out for it carries over.
 */
const performed = new WeakMap<Program, WeakMap<object, Applied>>();

function performOnce(program: Program, index: Index, edit: EditOperation): Applied {
  if (typeof edit !== 'object' || edit === null) return perform(program, index, edit);
  let made = performed.get(program);
  const kept = made?.get(edit);
  if (kept) return kept;
  const result = perform(program, index, edit);
  if (!made) performed.set(program, (made = new WeakMap()));
  made.set(edit, result);
  return result;
}

/**
 * Applies one edit and returns the new program with the edit that undoes it. `program` must be
 * valid, as every program a session holds is. The same edit object on the same program gives the
 * same program each time, still checked each time with the `options` given.
 */
export function applyEdit(
  program: Program,
  edit: EditOperation,
  options: ApplyOptions = {},
): Applied {
  const index = indexProgram(program);
  const result = performOnce(program, index, edit);
  const broken = options.checkWholeShape
    ? validateProgram(result.program)
    : validateEdited(result.program, edit, index);
  const problems =
    broken.length > 0 ? broken : madeOutside(program, result.program, edit, options.check);
  if (problems.length > 0) throw refusalFor(edit, problems, program);
  return result;
}

/** Applies several edits, all or nothing, and returns the inverses in the order they ran. */
export function applyAll(
  program: Program,
  edits: readonly EditOperation[],
  options: ValidateOptions = {},
): { readonly program: Program; readonly inverses: readonly EditOperation[] } {
  let current = program;
  const inverses: EditOperation[] = [];
  for (const edit of edits) {
    const applied = applyEdit(current, edit, options);
    current = applied.program;
    inverses.push(applied.inverse);
  }
  return { program: current, inverses };
}

/**
 * One step, as a session makes it: the edits asked for, then the marks they need on blocks made
 * with AI that they changed (spec section 4.7). All or nothing. `edits` and `inverses` hold the
 * marks too, last, so that undo takes them back first and redo never works them out afresh.
 */
export function applyStep(
  program: Program,
  edits: readonly EditOperation[],
  options: ValidateOptions = {},
): {
  readonly program: Program;
  readonly edits: readonly EditOperation[];
  readonly inverses: readonly EditOperation[];
} {
  const asked = applyAll(program, edits, options);
  const marks = aiChanges(program, asked.program, edits);
  if (marks.length === 0) return { ...asked, edits };
  const marked = applyAll(asked.program, marks);
  return {
    program: marked.program,
    edits: [...edits, ...marks],
    inverses: [...asked.inverses, ...marked.inverses],
  };
}

/** Applies several edits, all or nothing. Throws `EditRefused` if any is refused. */
export const applyEdits = (program: Program, edits: readonly EditOperation[]): Program =>
  applyAll(program, edits).program;

// ---- Labels ----------------------------------------------------------------------------------

const BLOCK_WORDS: Readonly<Partial<Record<AstNode['kind'], string>>> = {
  doInOrder: 'do in order',
  doTogether: 'do together',
  count: 'count',
  while: 'while',
  forEach: 'for each',
  eachTogether: 'each together',
  if: 'if',
  assign: 'set',
  comment: 'comment',
  return: 'return',
  listener: 'when',
};

const SLOT_WORDS: Readonly<Record<string, string>> = {
  condition: 'condition',
  default: 'starting value',
  initial: 'starting value',
  items: 'list',
  target: 'who',
  times: 'times',
};

function spoken(expression: Expression | undefined, index: Index): string {
  switch (expression?.kind) {
    case 'this':
      return 'the scene';
    case 'fieldRef':
    case 'filmRef': {
      const field = index.get(expression.field)?.node;
      return (field && nameOf(field)) ?? 'it';
    }
    case 'variableRef': {
      const variable = index.get(expression.variable)?.node;
      return (variable && nameOf(variable)) ?? 'it';
    }
    case 'text':
      return expression.value;
    default:
      return 'it';
  }
}

function calleeName(statement: Statement & { kind: 'call' }, index: Index): string {
  if (statement.callee.kind === 'story') return statement.callee.name;
  const method = index.get(statement.callee.method)?.node;
  return (method && nameOf(method)) ?? 'it';
}

function spokenNode(node: AstNode | undefined, index: Index): string {
  if (!node) return 'it';
  if (node.kind === 'call') return `${spoken(node.target, index)} ${calleeName(node, index)}`;
  return nameOf(node) ?? BLOCK_WORDS[node.kind] ?? 'it';
}

function addedLabel(node: Statement, index: Index): string {
  if (node.kind !== 'call') return `Add ${spokenNode(node, index)}`;
  const words = node.args.text?.kind === 'text' ? ` ${node.args.text.value}` : '';
  return `Make ${spokenNode(node, index)}${words}`;
}

/** Plain words for an edit, naming what changed: "Add cat", "Make cat say Hello". */
export function defaultLabel(program: Program, edit: EditOperation): string {
  const index = indexProgram(program);
  const target = (id: NodeId) => spokenNode(index.get(id)?.node, index);
  switch (edit.kind) {
    case 'insert':
      return addedLabel(edit.node, index);
    case 'declare':
      return `Add ${spokenNode(edit.node, index)}`;
    case 'remove':
      return `Remove ${target(edit.node)}`;
    case 'move':
      return `Move ${target(edit.node)}`;
    case 'setArgument':
      return `Change ${edit.param ?? SLOT_WORDS[edit.slot] ?? 'value'}`;
    case 'rename':
      return `Rename ${target(edit.node)} to ${edit.name}`;
    case 'setEnabled':
      return `Switch ${edit.enabled ? 'on' : 'off'} ${target(edit.node)}`;
    case 'setComment':
      return 'Change comment';
    case 'retype':
      return `Change ${target(edit.node)}'s type`;
    case 'setAi':
      if (edit.ai === null) return `Take the AI mark off ${target(edit.node)}`;
      return `Mark ${target(edit.node)} as ${edit.ai === 'made' ? 'made with AI' : 'changed'}`;
    case 'setShown':
      return `${edit.words === null ? 'Stop showing' : 'Show'} ${target(edit.node)} to the viewer`;
  }
}
