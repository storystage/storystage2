/**
 * Names for the learner's variables (spec 14, section 2.3): what's in scope where a new block
 * would go, a fresh name that clashes with none of it, and new loops that take one, so a loop
 * inside a loop isn't refused for both items being called `item`.
 */
import { applyAll, EditRefused, nodeId } from '@storystage/ast';
import type { NodeId, Program, Statement, TypeRef } from '@storystage/ast';
import { indexOf } from './cache.ts';
import { scopeAt } from './cascade.ts';
import type { StatementPlace } from './drop.ts';

export interface NameInScope {
  readonly id: NodeId;
  readonly name: string;
  readonly type: TypeRef;
  /** Whether "set … to" may change it: not a loop's item or a constant. */
  readonly assignable: boolean;
  /** A scene variable (7.18): read and set as `this`'s field, not a variable of the method's. */
  readonly field?: true;
  /** One of the film's own variables (27.1), which any scene reads and sets. */
  readonly film?: true;
}

/** An id no program has, for a statement that's put in only to look around it. */
const PROBE = nodeId('zprobe');

/**
 * The variables a statement at `at` would see: earlier locals in its lists, the items of the
 * loops around it, its method's parameters, and the scene's and film's variables, innermost first. Empty if `at` isn't a place.
 */
export function namesAt(program: Program, at: StatementPlace): readonly NameInScope[] {
  const probe: Statement = { id: PROBE, kind: 'comment', text: '' };
  let looked: Program;
  try {
    looked = applyAll(program, [
      { kind: 'insert', parent: at.parent, slot: at.slot, index: at.index, node: probe, label: '' },
    ]).program;
  } catch (e) {
    if (e instanceof EditRefused) return [];
    throw e;
  }
  return scopeAt(looked, PROBE);
}

/** The lists a block at `at` could change an item of: "set item … of … to …" (27.9). */
export const listsToSetAt = (program: Program, at: StatementPlace): readonly NameInScope[] =>
  namesAt(program, at).filter((v) => v.assignable && v.type.kind === 'array');

/**
 * Whether the blocks of `owner`, a method or a listener, can set an item of any list: a scene's, or
 * one of its own. It's when an editor offers "set item … of … to …" (spec 14, 2.7.1). Asked at
 * every draw, so it looks at the program as it is, and puts no block in to look around (`namesAt`).
 */
export function listInReach(program: Program, owner: NodeId): boolean {
  const node = indexOf(program).get(owner)?.node;
  if (node?.kind !== 'method' && node?.kind !== 'listener') return false;
  return (
    scopeAt(program, owner).some((v) => v.assignable && v.type.kind === 'array') ||
    node.body.some((s) => s.kind === 'local' && s.type.kind === 'array' && !s.constant)
  );
}

/** `base` if nothing in `taken` has it, whatever its capitals, else `base2`, `base3` and so on. */
export function freshName(base: string, taken: Iterable<string>): string {
  const names = new Set([...taken].map((name) => name.toLowerCase()));
  const free = (name: string) => !names.has(name.toLowerCase());
  if (free(base)) return base;
  for (let n = 2; ; n++) if (free(`${base}${n}`)) return `${base}${n}`;
}

/**
 * A new block made ready for `at`: a loop's item takes a name nothing in scope there has. Anything
 * else is returned as it is (a variable's name is the learner's, checked where it's asked for).
 */
export function readyFor<T extends Statement>(program: Program, at: StatementPlace, node: T): T {
  if (node.kind !== 'forEach' && node.kind !== 'eachTogether') return node;
  const taken = namesAt(program, at).map((v) => v.name);
  const name = freshName(node.item.name, taken);
  return name === node.item.name ? node : { ...node, item: { ...node.item, name } };
}
