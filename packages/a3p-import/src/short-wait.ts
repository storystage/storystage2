/**
 * The report's "Add a short wait" (9.8; spec 19, section 5.5), for a loop that would stop the film.
 *
 * Light: the page can load it (`@storystage/a3p-import/short-wait`) without the importer.
 */
import { idMinter, type Insert, type NodeId, type Program } from '@storystage/ast';
import { endlessLoops } from './loops.ts';

/**
 * How long, in seconds: the loop goes round ten times a second. That's soon enough for "if the cat
 * is touching the dog" to seem to happen at once, and the film can still be played and exported.
 */
export const SHORT_WAIT = 0.1;

/**
 * The loops that `shortWait` has an edit for. It looks through the whole program, so the page asks
 * once for each program, not once for each loop: a file can name hundreds.
 */
export const loopsToMend = (program: Program): ReadonlySet<NodeId> =>
  new Set(endlessLoops(program).map((f) => f.loop.id));

/**
 * The edit that puts a short wait last in this loop, so what's already there still comes first. Null
 * when there's nothing to do: the loop isn't there any more, or the learner has already changed it
 * so that it wouldn't stop the film. `label` is the edit's name, for Undo.
 */
export function shortWait(
  program: Program,
  loop: NodeId,
  label: string,
  mint: () => NodeId = idMinter(program),
): Insert | null {
  const found = endlessLoops(program).find((f) => f.loop.id === loop);
  if (!found) return null;
  return {
    kind: 'insert',
    label,
    parent: loop,
    slot: 'body',
    index: found.loop.body.length,
    node: {
      id: mint(),
      kind: 'call',
      target: { id: mint(), kind: 'this' },
      callee: { kind: 'story', name: 'delay' },
      args: { duration: { id: mint(), kind: 'number', value: SHORT_WAIT } },
      details: {},
    },
  };
}
