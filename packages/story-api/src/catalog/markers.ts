/**
 * What a program can do with a marker (spec 02, section 2a; issue 1393): it's a place to go to or
 * face. It never acts, it's never asked a question, and it's never a vehicle. This is the one rule:
 * `checkProgram`, the editors' menus, the Alice import and the Prompter all ask here.
 *
 * The catalogue gives `Marker` all that `MovableTurnable` has, as Alice does, and lets it be any
 * `Thing`. The stage refuses it in most of those places, which would stop the film.
 */
import type { ApiClass } from './types.ts';

/** The blocks that go to their `target`, face it or reach for it. */
const GOES_TO: ReadonlySet<string> = new Set([
  'turnToFace',
  'pointAt',
  'orientTo',
  'moveToward',
  'moveAwayFrom',
  'moveTo',
  'moveAndOrientTo',
  'place',
  'walkTo',
  'runTo',
  'lookAt',
  'reachFor',
  'touch',
  'focusOn',
]);

/** The questions about an `other` that need only its place. The rest need its size too. */
const ASKS_ABOUT: ReadonlySet<string> = new Set(['getDistanceTo', 'isFacing']);

/**
 * Whether blocks and questions can be on something of this class. A marker does nothing, and nor
 * does a track, which has none in the catalogue (spec 24).
 */
export const canAct = (cls: ApiClass): boolean => cls !== 'Marker' && cls !== 'Track';

/**
 * Whether a Story API block or question takes a marker in this input or detail. For a Story API
 * name: a learner's own block takes one only in an input of type `Marker` (`typeFits`). No event
 * takes one, nor any list of things.
 */
export const takesMarker = (name: string, param: string): boolean =>
  param === 'asSeenBy' ||
  param === 'upAsSeenBy' ||
  (param === 'target' && GOES_TO.has(name)) ||
  (param === 'other' && ASKS_ABOUT.has(name));
