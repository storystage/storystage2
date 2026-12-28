/**
 * The mark "made with AI" (`docs/spec/01-ast.md`, section 4.7): which nodes can have it, when a
 * marked one has been changed, and marking a whole program that AI wrote.
 */
import type { EditOperation, SetAi } from './edits.ts';
import type { NodeId } from './ids.ts';
import {
  isStatement,
  type AstNode,
  type FieldDecl,
  type ListenerDecl,
  type MethodDecl,
  type Program,
  type Statement,
} from './nodes.ts';
import { indexProgram, shapeOf, walk, type Location } from './walk.ts';

/** The nodes the editors show as code of their own, so the ones that can be marked. */
export type Markable = Statement | MethodDecl | ListenerDecl | FieldDecl;

/**
 * Whether a node can have the mark. A scene object can't: its field has no starting value, and it
 * is somebody's model, whose maker the credits name.
 */
export const isMarkable = (node: AstNode): node is Markable =>
  isStatement(node) ||
  node.kind === 'method' ||
  node.kind === 'listener' ||
  (node.kind === 'field' && node.initial !== null);

/** The program with `change` made to every node that can have the mark, sharing what's the same. */
function mapMarkable(program: Program, change: (node: Markable) => Markable): Program {
  const visit = <T extends AstNode>(node: T): T => {
    let next: T = node;
    for (const slot of shapeOf(node.kind).lists ?? []) {
      const list = (node as unknown as Record<string, readonly AstNode[]>)[slot]!;
      const changed = list.map(visit);
      if (changed.some((n, i) => n !== list[i])) next = { ...next, [slot]: changed };
    }
    return isMarkable(next) ? (change(next) as AstNode as T) : next;
  };
  const types = program.types.map(visit);
  const variables = program.variables?.map(visit);
  const same =
    types.every((t, i) => t === program.types[i]) &&
    (variables ?? []).every((v, i) => v === program.variables![i]);
  return same ? program : { ...program, types, ...(variables && { variables }) };
}

/**
 * The program with every node that can have it marked as made with AI, for a film StoryStage makes.
 * `except` holds the scenes' script methods, which every scene has, whoever makes the film.
 */
export const markAll = (program: Program, except: ReadonlySet<NodeId> = new Set()): Program =>
  mapMarkable(program, (node) =>
    node.ai === 'made' || except.has(node.id) ? node : { ...node, ai: 'made' },
  );

/** The program with `key` off the nodes `which` says: the same object if none has it. */
const leavingOut = (
  program: Program,
  key: 'ai' | 'shown',
  which: (node: FieldDecl) => boolean = () => true,
): Program =>
  mapMarkable(program, (node) => {
    if ((node as FieldDecl)[key] === undefined || !which(node as FieldDecl)) return node;
    const plain = { ...node } as { -readonly [K in keyof FieldDecl]: FieldDecl[K] };
    delete plain[key];
    return plain as AstNode as Markable;
  });

/** The program with no marks: what it does, whoever made it. The same object if it has none. */
export const withoutMarks = (program: Program): Program => leavingOut(program, 'ai');

/** Whether a variable's start value is written out, not worked out. */
const written = ({ initial }: FieldDecl): boolean =>
  !initial || ('value' in initial && typeof initial.value !== 'object');

/**
 * The program with none of its variables shown to the viewer, for what looks only at the story:
 * the score isn't part of its picture (spec 22, section 2.1). One whose start value is worked out
 * keeps it: showing it works that out as the scene starts, not when it's first used, so it can
 * change the story (S6).
 */
export const withoutShown = (program: Program): Program => leavingOut(program, 'shown', written);

// ---- What counts as a change -----------------------------------------------------------------

/** What isn't a marked node's own content: who made it, whether it's on, and the blocks inside it. */
const NOT_CONTENT: ReadonlySet<string> = new Set([
  'id',
  'copiedFrom',
  'ai',
  'enabled',
  'body',
  'then',
  'else',
]);

/** Arguments are held by name, and a parameter could be called `id` or `then`: only nodes skip. */
const isNode = (value: object): boolean =>
  typeof (value as { id?: unknown }).id === 'string' &&
  typeof (value as { kind?: unknown }).kind === 'string';

const contentKeys = (value: object): string[] =>
  Object.entries(value)
    .filter(([key, v]) => v !== undefined && !(isNode(value) && NOT_CONTENT.has(key)))
    .map(([key]) => key);

function sameContent(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b))
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((item, i) => sameContent(item, b[i]))
    );
  const keys = contentKeys(a);
  return (
    keys.length === contentKeys(b).length &&
    keys.every(
      (key) =>
        Object.hasOwn(b, key) &&
        sameContent((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
    )
  );
}

/** The node that can have a mark whose content `id` is part of, itself included. */
function ownerOf(index: ReadonlyMap<NodeId, Location>, id: NodeId): NodeId | null {
  for (let at = index.get(id); at; at = at.parent === null ? undefined : index.get(at.parent))
    if (isMarkable(at.node)) return at.node.id;
  return null;
}

/** The nodes an edit may have changed the content of, by the ids it names. */
function touched(edit: EditOperation): readonly NodeId[] {
  switch (edit.kind) {
    case 'setArgument':
    case 'rename':
    case 'setComment':
    case 'setShown':
    case 'retype':
    case 'remove':
      return [edit.node];
    case 'insert':
    case 'declare': {
      // A block taken out and put back in one step, perhaps inside another, may have changed.
      const ids: NodeId[] = [];
      if (edit.node.kind === 'parameter' && edit.parent !== null) ids.push(edit.parent);
      walk(edit.node, (node) => {
        if (isMarkable(node)) ids.push(node.id);
      });
      return ids;
    }
    default:
      // Moving a block, switching it off and marking it leave what it says alone.
      return [];
  }
}

/**
 * The marks a step needs once `edits` have taken the program from `before` to `after`: each node
 * made with AI whose own content is now different says it has been changed. Both sessions add
 * these to the end of the same step, so that undo takes them back first.
 */
export function aiChanges(
  before: Program,
  after: Program,
  edits: readonly EditOperation[],
): SetAi[] {
  const marks: SetAi[] = [];
  const looked = new Set<NodeId>();
  for (const edit of edits)
    for (const id of touched(edit)) {
      // Only the program before is asked whose content this is. A node that wasn't there came with
      // another edit of the step, which names the node it was put in.
      const was = indexProgram(before);
      const owner = ownerOf(was, id);
      if (owner === null || looked.has(owner)) continue;
      looked.add(owner);
      const old = was.get(owner)!.node as Markable;
      const now = indexProgram(after).get(owner)?.node;
      if (!now || !isMarkable(now)) continue;
      if (old.ai === 'made' && now.ai === 'made' && !sameContent(old, now))
        marks.push({ kind: 'setAi', label: edit.label, node: owner, ai: 'changed' });
    }
  return marks;
}
