/**
 * The solid parts a source list gives a thing people walk through, such as a door frame: the
 * manifest's `solid`, which the stage keeps people out of in place of the model's whole box.
 */
import type { SolidPart } from '@storystage/backstage';

/** How far outside its model a part may be, in metres. */
const SLACK = 0.01;

/**
 * What's wrong with the parts beside the model as it ships, from its `positions`, or null: one
 * outside it is in the wrong place or the wrong units.
 */
export function solidOutside(
  parts: readonly SolidPart[],
  positions: ArrayLike<number>,
): string | null {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3]!, positions[i]!);
    hi[i % 3] = Math.max(hi[i % 3]!, positions[i]!);
  }
  const n = parts.findIndex(({ min, max }) =>
    (['x', 'y', 'z'] as const).some((k, a) => min[k] < lo[a]! - SLACK || max[k] > hi[a]! + SLACK),
  );
  return n < 0 ? null : `solid part ${n + 1} is outside the model.`;
}
