/**
 * Sliding a thing along its level with the pointer (spec 23, section 3): where along the ground the
 * pointer's line of sight puts it, from where the camera is.
 */
import type { Vec3 } from '@storystage/story-api';
import type { Ray } from './editing.ts';
import { v } from './math.ts';

/**
 * Below this angle to the level, in radians (6°), the level tilts towards the camera, as Alice's
 * does. Looking along it, a pixel would otherwise be many metres, and at the horizon endless. It's
 * no more than 6° because the object is then no longer exactly under the pointer: at 15°, from a new
 * scene's camera, a cup on a table 5 m away slipped half a drag behind.
 */
export const LEAST_ANGLE = Math.PI / 30;

const angleOf = (ray: Ray, above: boolean) => {
  const down = Math.asin(Math.min(1, Math.max(-1, -ray.direction.y)));
  return above ? down : -down;
};

/**
 * How far along the ground the pointer is, for a level 1 m from the camera's height. Past
 * `LEAST_ANGLE` it's exactly where the line of sight meets the level. Nearer the horizon each degree
 * goes on multiplying the distance as it did there, so it neither jumps nor runs away.
 */
function reachAt(angle: number): number {
  if (angle >= LEAST_ANGLE) return 1 / Math.tan(angle);
  const rate = 1 / (Math.sin(LEAST_ANGLE) * Math.cos(LEAST_ANGLE));
  return Math.exp((LEAST_ANGLE - angle) * rate) / Math.tan(LEAST_ANGLE);
}

/** How a slide began: whether the camera is above the level, and metres for each of `reachAt`'s. */
export interface Slide {
  readonly above: boolean;
  readonly metres: number;
  /** Whether it's exactly under the pointer, rather than on a level that has been tilted. */
  readonly exact: boolean;
}

/** Starts a slide of `point`, which `ray` passes through. */
export function slideFrom(ray: Ray, point: Vec3): Slide {
  const { origin } = ray;
  const height = origin.y - point.y;
  const above = height >= 0;
  const angle = angleOf(ray, above);
  if (angle >= LEAST_ANGLE) return { above, metres: Math.abs(height), exact: true };
  const along = Math.hypot(point.x - origin.x, point.z - origin.z);
  return { above, metres: along / reachAt(angle), exact: false };
}

/** Where along the ground the pointer is now, at the height `level`. */
export function slideTo(slide: Slide, ray: Ray, level: number): Vec3 {
  const { origin, direction: d } = ray;
  const across = Math.hypot(d.x, d.z);
  if (across < 1e-9) return v(origin.x, level, origin.z);
  const reach = slide.metres * reachAt(angleOf(ray, slide.above));
  return v(origin.x + (d.x / across) * reach, level, origin.z + (d.z / across) * reach);
}
