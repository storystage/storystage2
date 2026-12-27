/**
 * Sliding a thing along its level with the pointer (spec 23, section 3): where along the ground the
 * pointer's line of sight puts it, from where the camera is.
 */
import type { Quat, Vec3 } from '@storystage/story-api';
import type { Ray } from './editing.ts';
import { length, rotate, unit, v } from './math.ts';

/**
 * Below this angle to the level, in radians (6°), the level tilts towards the camera, as Alice's
 * does. Looking along it, a pixel would otherwise be many metres, and at the horizon endless. It's
 * no more than 6° because the object is then no longer exactly under the pointer: at 15°, from a new
 * scene's camera, a cup on a table 5 m away slipped half a drag behind.
 */
export const LEAST_ANGLE = Math.PI / 30;

/** Level, the way a camera looks; looking straight down or up, the way the picture's top is. */
export function levelAhead(rotation: Quat): Vec3 {
  const level = (p: Vec3) => v(p.x, 0, p.z);
  const looks = level(rotate(rotation, v(0, 0, 1)));
  if (length(looks) > 0.05) return unit(looks)!;
  return unit(level(rotate(rotation, v(0, 1, 0)))) ?? v(0, 0, 1);
}

/** How far a line of sight goes ahead, the way the camera looks, and towards the level. */
function going({ direction: d }: Ray, forward: Vec3, above: boolean) {
  return { ahead: d.x * forward.x + d.z * forward.z, down: above ? -d.y : d.y };
}

/**
 * How far ahead of the camera the pointer is, for a level 1 m from the camera's height. Past
 * `LEAST_ANGLE` it's exactly where the line of sight meets the level. Nearer the horizon each degree
 * goes on multiplying the distance as it did there, so it neither jumps nor runs away.
 */
function reachAt(angle: number): number {
  if (angle >= LEAST_ANGLE) return 1 / Math.tan(angle);
  const rate = 1 / (Math.sin(LEAST_ANGLE) * Math.cos(LEAST_ANGLE));
  return Math.exp((LEAST_ANGLE - angle) * rate) / Math.tan(LEAST_ANGLE);
}

/**
 * How a slide began: whether the camera is above the foot of what's slid, so that down in the
 * picture is nearer, and metres for each of `reachAt`'s.
 */
export interface Slide {
  /** The way the camera looks, level, 1 m long: something slid straight across stays as far ahead. */
  readonly forward: Vec3;
  readonly above: boolean;
  readonly metres: number;
  /** Whether it's exactly under the pointer, rather than on a level that has been tilted. */
  readonly exact: boolean;
}

/** Level with the camera is as good as below it, whatever the rounding. */
const LEVEL = 1e-6;

/**
 * Starts a slide of `point`, which `ray` passes through. `foot` is the height of the lowest part of
 * the thing it's on. If the camera is above that, down in the picture is nearer wherever it's taken
 * hold of. Otherwise a tree would come nearer held by its trunk, and go away held by its top.
 */
export function slideFrom(ray: Ray, point: Vec3, forward: Vec3, foot = point.y): Slide {
  const { origin } = ray;
  const height = origin.y - point.y;
  const above = origin.y >= foot - LEVEL;
  const { ahead, down } = going(ray, forward, above);
  const angle = Math.atan2(down, ahead);
  if (angle >= LEAST_ANGLE) return { forward, above, metres: Math.abs(height), exact: true };
  const along = (point.x - origin.x) * forward.x + (point.z - origin.z) * forward.z;
  return { forward, above, metres: along / reachAt(angle), exact: false };
}

/** Where along the ground the pointer is now, at the height `level`. */
export function slideTo(slide: Slide, ray: Ray, level: number): Vec3 {
  const { origin, direction: d } = ray;
  const { ahead, down } = going(ray, slide.forward, slide.above);
  const angle = Math.atan2(down, ahead);
  const by =
    angle >= LEAST_ANGLE
      ? slide.metres / down
      : (slide.metres * reachAt(angle)) / Math.max(ahead, 1e-6);
  return v(origin.x + d.x * by, level, origin.z + d.z * by);
}
