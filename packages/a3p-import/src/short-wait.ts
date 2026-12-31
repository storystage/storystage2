/**
 * A short wait in each loop that could stop the film (9.8; spec 19, section 5.5).
 */
import {
  mapChildren,
  type AstNode,
  type NodeId,
  type Program,
  type Statement,
} from '@storystage/ast';
import { endlessLoops } from './loops.ts';

/**
 * How long, in seconds: the loop goes round ten times a second. That's soon enough for "if the cat
 * is touching the dog" to seem to happen at once, and the film can still be played and exported.
 */
export const SHORT_WAIT = 0.1;

const waitBlock = (mint: () => NodeId): Statement => ({
  id: mint(),
  kind: 'call',
  target: { id: mint(), kind: 'this' },
  callee: { kind: 'story', name: 'delay' },
  args: { duration: { id: mint(), kind: 'number', value: SHORT_WAIT } },
  details: {},
});

/**
 * The program an import makes, with a short wait last in each loop that could stop the film, and
 * where each of those loops is, for the report (spec 19, section 5.5).
 */
export function waitsAdded(
  program: Program,
  mint: () => NodeId,
): { readonly program: Program; readonly where: readonly string[] } {
  const found = endlessLoops(program);
  if (found.length === 0) return { program, where: [] };
  const loops = new Set(found.map((f) => f.loop.id));
  const again = <T extends AstNode>(node: T): T => {
    const made = mapChildren(node, (child) => again(child));
    return made.kind === 'while' && loops.has(made.id)
      ? { ...made, body: [...made.body, waitBlock(mint)] }
      : made;
  };
  return {
    program: { ...program, types: program.types.map((t) => again(t)) },
    where: found.map((f) => f.where),
  };
}
