/**
 * The sketches on an imported Alice world's first frame (spec 19, section 8): each of its models
 * once, in rows. They show what the world has, not where anything goes, so until the learner
 * moves, turns, resizes or poses one, it isn't part of their plan.
 *
 * Nothing in the film says which those are. Each is known by itself, from its place and its size:
 * so taking one off the frame, or putting another on, changes nothing for the rest.
 */
import type { BackstageId } from '@storystage/story-api';
import type { Frame, PlacedSketch, Production } from './types.ts';

/** The most sketches a frame holds (`07-ux.md` section 6.9). */
const MOST = 30;
/** A sketch's height at size 1, as a share of the frame's (`07-ux.md` section 6.5). */
const STANDARD_HEIGHT = 0.3;
const FRAME_ASPECT = 16 / 9;
/** How much of its own space each one fills, so there's white between them. */
const FILL = 0.8;
/**
 * A sketch that has to be smaller to fit is this much smaller, or this much again, and so on. The
 * learner's own steps are 1.1 times bigger or smaller, so they never land on one of these sizes.
 */
const SMALLER = 0.9;

const round = (n: number) => Math.round(n * 10000) / 10000;

/** The place of each of so many sketches, and the biggest size one has room for. */
function rowsOf(count: number) {
  const columns = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / columns);
  const places = Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / columns);
    // The last row may have fewer, and is still in the middle.
    const across = row === rows - 1 ? count - row * columns : columns;
    return { x: round(((i % columns) + 0.5) / across), y: round((row + 0.5) / rows) };
  });
  return { columns, places, biggest: FILL / rows / STANDARD_HEIGHT };
}

/** The sketches of these models, in rows across a frame, up to the most it holds. */
export function sketchesInRows(
  models: readonly {
    readonly id: BackstageId;
    /** Its front sketch's width over its height. */
    readonly aspect: number;
  }[],
): PlacedSketch[] {
  const shown = models.slice(0, MOST);
  const { columns, places, biggest } = rowsOf(shown.length);
  return shown.map(({ id, aspect }, i) => {
    const widest = ((FILL / columns / aspect) * FRAME_ASPECT) / STANDARD_HEIGHT;
    const steps = Math.max(0, Math.ceil(Math.log(widest / biggest) / Math.log(SMALLER)));
    return {
      id: `k${i + 1}`,
      item: id,
      facing: 'front',
      pose: null,
      ...places[i]!,
      scale: round(biggest * SMALLER ** steps),
      flipped: false,
      layer: i,
    };
  });
}

/** Every place in rows of any number of sketches, each with the biggest sizes it may have. */
let known: ReadonlyMap<string, readonly number[]> | null = null;
function places(): ReadonlyMap<string, readonly number[]> {
  if (known) return known;
  const all = new Map<string, number[]>();
  for (let count = 1; count <= MOST; count++) {
    const rows = rowsOf(count);
    for (const { x, y } of rows.places)
      all.set(`${x} ${y}`, [...(all.get(`${x} ${y}`) ?? []), rows.biggest]);
  }
  return (known = all);
}

/** Whether a sketch is just as `sketchesInRows` leaves one. */
function asLeft(s: PlacedSketch): boolean {
  if (typeof s.item !== 'string' || s.facing !== 'front' || s.pose !== null || s.flipped)
    return false;
  return (places().get(`${s.x} ${s.y}`) ?? []).some((biggest) => {
    const steps = Math.round(Math.log(s.scale / biggest) / Math.log(SMALLER));
    return steps >= 0 && round(biggest * SMALLER ** steps) === s.scale;
  });
}

/**
 * A frame's sketches that say where something goes: all of them, but for those that an Alice
 * import put there and nobody has changed. Whatever takes a frame for a plan asks this.
 */
export const plannedSketches = (production: Production, frame: Frame): readonly PlacedSketch[] =>
  production.manifest.origin === 'alice'
    ? frame.sketches.filter((s) => !asLeft(s))
    : frame.sketches;
