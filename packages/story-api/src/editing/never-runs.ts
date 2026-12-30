/**
 * What can never run in an event, or never show, said beside it by both editors in the same words (spec 23,
 * sections 3 and 9; the words are D's): blocks in an event that holds none, and a drop that
 * nothing can cause. A click in a linear film is the studio's own note, as only it knows the film.
 */
import type { Expression, ListenerDecl, NodeId, Program } from '@storystage/ast';
import { holdsNoBlocks } from '../catalog/interactive.ts';
import { wordsOnButton, wordsOnButtons } from '../button-words.ts';
import { indexOf } from './cache.ts';
import { describer, fill, listenerWords, word, type WordsOptions } from './words.ts';

const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/** The event whose blocks do run at the same moment, where there is one. */
const RUNS_INSTEAD: Readonly<Record<string, string>> = { moveWithArrowKeys: 'arrowKeyPress' };

/** Whether a statement at or in `node` would be in an event that holds no blocks. */
export function inEventAlone(program: Program, node: NodeId): boolean {
  const index = indexOf(program);
  for (let at = index.get(node); at; at = at.parent ? index.get(at.parent) : undefined)
    if (at.node.kind === 'listener') return holdsNoBlocks(at.node.event);
  return false;
}

/** The scene's objects in a list, or null when it isn't written out in full. */
function objectsIn(list: Expression | undefined): readonly NodeId[] | null {
  if (list?.kind !== 'arrayOf') return null;
  const fields = list.items.flatMap((x) =>
    x.kind === 'fieldRef' && x.target.kind === 'this' ? [x.field] : [],
  );
  return fields.length === list.items.length ? fields : null;
}

/**
 * "The viewer can’t move key, so this never runs…": for a drop of things that none of the scene's
 * "let the viewer move" events lets the viewer move. Null when one can be moved, or when a list is
 * in a variable, so it can't be told.
 */
function neverDropped(
  program: Program,
  listener: ListenerDecl,
  options: WordsOptions,
): string | null {
  const dropped = objectsIn(listener.args['objects']);
  if (!dropped || dropped.length === 0) return null;
  const index = indexOf(program);
  const holder = index.get(index.get(listener.id)?.parent ?? ('' as NodeId))?.node;
  if (holder?.kind !== 'type') return null;
  for (const other of holder.listeners) {
    if (other.event !== 'letViewerMove') continue;
    const given = other.args['objects'];
    if (!given || given.kind === 'none') continue;
    const movable = objectsIn(given);
    if (!movable || movable.some((id) => dropped.includes(id))) return null;
  }
  const describe = describer(program, options);
  const list = listener.args['objects'] as Expression & { kind: 'arrayOf' };
  const names = list.items
    .map((x) => describe(x))
    .reduce((left, right) => fill(word('words.or'), { left, right }));
  return fill(word('never.dropped'), { names });
}

/**
 * "Button 1 already says “Jump”, so these words won’t show…": for the second event in a scene to put
 * words on a button. One button says one thing, and the first event's words win.
 */
function neverNamed(program: Program, listener: ListenerDecl): string | null {
  const own = wordsOnButton(listener);
  if (own === null) return null;
  const index = indexOf(program);
  const holder = index.get(index.get(listener.id)?.parent ?? ('' as NodeId))?.node;
  const button = listener.args['button'];
  if (holder?.kind !== 'type' || button?.kind !== 'enum') return null;
  const says = wordsOnButtons(holder.listeners).get(button.value);
  if (says === undefined || says === own) return null;
  const which = word(`value.JoystickButton.${button.value}`);
  return fill(word('never.named'), { button: capital(which), words: says });
}

/** Why some or all of an event never runs, in one line to show beside it; null when it can. */
export function neverRuns(
  program: Program,
  listener: ListenerDecl,
  options: WordsOptions = {},
): string | null {
  if (holdsNoBlocks(listener.event)) {
    if (listener.body.length === 0) return null;
    const instead = Object.hasOwn(RUNS_INSTEAD, listener.event)
      ? RUNS_INSTEAD[listener.event]
      : undefined;
    return instead
      ? fill(word('never.insideMove'), { event: listenerWords(instead) })
      : word('never.inside');
  }
  if (listener.event === 'buttonPress') return neverNamed(program, listener);
  return listener.event === 'droppedOn' ? neverDropped(program, listener, options) : null;
}
