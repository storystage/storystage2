/**
 * WP26.3: the part of the scene its shadow map covers, for one frame. The map has a fixed number
 * of pixels, so it covers no more than it must: where things that cast are, as far as the camera
 * sees shadows. It depends only on the frame, and it's kept to whole pixels of the map and to a
 * few sizes, so the edges of shadows don't crawl while the camera or a character moves.
 */
import type { Transform, Vec3 } from '@storystage/story-api';
import type { Box } from './hull.ts';
import { boxPoints } from './editing.ts';
import { add, cross, dot, rotate, scale, unit, v } from './math.ts';

/** How far from the camera a shadow is drawn, in metres. */
export const SHADOW_REACH = 60;
/**
 * The same for what lies low, as rails on the ground do. A long railway would have the map cover all
 * of the 60 m, and soften every shadow, for shadows a few centimetres wide.
 */
export const LOW_REACH = 25;
/** The least the map covers, in metres, so shadows are no sharper close up. */
const LEAST = 12;
/** Room left round what casts, as a share, so no shadow touches the map's edge. */
const ROOM = 1.05;
/** Each size of the map is this many times the one before. */
const STEP = Math.SQRT2;

/** What the camera sees: its place and axes, half its height at one metre, and its shape. */
export interface Seen {
  readonly at: Vec3;
  readonly forward: Vec3;
  readonly up: Vec3;
  readonly right: Vec3;
  readonly tall: number;
  readonly wide: number;
}

/** A box looked along the light: where the light's camera stands, and the box's size. */
export interface Region {
  readonly eye: Vec3;
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  /**
   * The most a pixel should be, in metres. It grows smoothly with what the map has to cover, where
   * the map's own pixels grow in steps, so an edge as soft as this never jumps.
   */
  readonly pixel: number;
}

/** The first of the map's sizes that's at least `size`. */
const sizeFor = (size: number) =>
  LEAST * STEP ** Math.max(0, Math.ceil(Math.log(size / LEAST) / Math.log(STEP) - 1e-9));

/** The light's own axes, as Babylon.js's left-handed look-at has them: across, up and along it. */
function axesOf(direction: Vec3) {
  const along = unit(direction)!;
  const across = unit(cross(v(0, 1, 0), along))!;
  return { across, upward: cross(along, across), along };
}

/**
 * Of points given as x, y, z after one another, those furthest each way along the light's axes. The
 * region that `fitShadow` finds for these is the one for them all, so what stands still can be
 * measured once.
 */
export function farthest(direction: Vec3, positions: ArrayLike<number>): readonly Vec3[] {
  const { across, upward, along } = axesOf(direction);
  const point = (i: number) => v(positions[i]!, positions[i + 1]!, positions[i + 2]!);
  if (positions.length < 3) return [];
  return [across, upward, along].flatMap((axis) => {
    let [low, high] = [0, 0];
    let [least, most] = [Infinity, -Infinity];
    for (let i = 0; i + 2 < positions.length; i += 3) {
      const at = positions[i]! * axis.x + positions[i + 1]! * axis.y + positions[i + 2]! * axis.z;
      if (at < least) [least, low] = [at, i];
      if (at > most) [most, high] = [at, i];
    }
    return [point(low), point(high)];
  });
}

/**
 * The region for a frame, or null when nothing that casts can shade what the camera sees. What's
 * `low` counts only as far as `LOW_REACH`.
 */
export function fitShadow(
  direction: Vec3,
  casters: readonly Vec3[],
  seen: Seen,
  pixels: number,
  low: readonly Vec3[] = [],
): Region | null {
  const all = [...casters, ...low];
  if (all.length === 0) return null;
  const { across, upward, along } = axesOf(direction);
  const span = (points: readonly Vec3[], axis: Vec3) => {
    const at = points.map((p) => dot(p, axis));
    return [at.reduce((a, b) => Math.min(a, b)), at.reduce((a, b) => Math.max(a, b))] as const;
  };
  const seenTo = (reach: number) => {
    const corners = [seen.at];
    for (const x of [-1, 1])
      for (const y of [-1, 1]) {
        const side = scale(seen.right, x * seen.tall * seen.wide);
        const ray = add(seen.forward, add(side, scale(seen.up, y * seen.tall)));
        corners.push(add(seen.at, scale(ray, reach)));
      }
    return corners;
  };
  const groups = [
    { points: casters, corners: seenTo(SHADOW_REACH) },
    { points: low, corners: seenTo(LOW_REACH) },
  ].filter(({ points }) => points.length > 0);
  const fit = (axis: Vec3) => {
    const parts = groups.map(({ points, corners }) => {
      const [least, most] = span(points, axis);
      const slack = ((most - least) * (ROOM - 1)) / 2;
      const [from, to] = span(corners, axis);
      return { from, to, least: least - slack, most: most + slack };
    });
    if (!parts.some((p) => Math.min(p.most, p.to) > Math.max(p.least, p.from))) return null;
    // One that's out of the picture counts as being at its edge, so that the map grows smoothly as
    // it comes in, and no edge jumps.
    const inside = (p: (typeof parts)[number], at: number) => Math.min(Math.max(at, p.from), p.to);
    const start = Math.min(...parts.map((p) => inside(p, p.least)));
    const end = Math.max(...parts.map((p) => inside(p, p.most)));
    let size = sizeFor(end - start);
    // Kept to whole pixels, which can push an edge out by one.
    let middle = Math.round((start + end) / 2 / (size / pixels)) * (size / pixels);
    if (middle - size / 2 > start || middle + size / 2 < end) {
      size *= STEP;
      middle = Math.round((start + end) / 2 / (size / pixels)) * (size / pixels);
    }
    return { size, middle, pixel: (Math.max(LEAST, end - start) * STEP) / pixels };
  };
  const x = fit(across);
  const y = fit(upward);
  if (!x || !y) return null;
  const [near, far] = span(all, along);
  const depth = far - near + 2;
  const eye = add(add(scale(across, x.middle), scale(upward, y.middle)), scale(along, near - 1));
  return { eye, width: x.size, height: y.size, depth, pixel: Math.max(x.pixel, y.pixel) };
}

/** A soft patch of shade on the ground (`low` quality), in metres, turned by `turn` radians. */
export interface Patch {
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
  readonly turn: number;
  /** 0 to 1: fainter as its object rises. */
  readonly strength: number;
}

/** How high an object is when its patch has gone, in metres. */
const GONE = 6;
/** How much smaller the patch is by then. */
const SHRUNK = 0.5;
/** A thing flatter than this, in metres, lies on the ground, and its patch would be hidden. */
const FLAT = 0.03;

/** The patch under an object, or null when it has none: too high, flat, or below the ground. */
export function patchUnder(box: Box, at: Transform): Patch | null {
  const points = boxPoints(box, at);
  const heights = points.map((p) => p.y);
  const [low, high] = [Math.min(...heights), Math.max(...heights)];
  const rise = Math.max(0, low);
  if (rise >= GONE || high < FLAT) return null;
  // Round its middle, and as wide and as deep as it is, turned the way it faces.
  const middle = points[points.length - 1]!;
  const ahead = rotate(at.rotation, v(0, 0, 1));
  const flat = unit(v(ahead.x, 0, ahead.z)) ?? v(0, 0, 1);
  const reach = (axis: Vec3) =>
    2 * Math.max(...points.map((p) => Math.abs(dot(p, axis) - dot(middle, axis))));
  const size = 1 - (1 - SHRUNK) * (rise / GONE);
  // The disc fades out towards its edge, so it's drawn a little bigger than its object.
  const over = 1.5 * size;
  return {
    x: middle.x,
    z: middle.z,
    width: over * reach(v(flat.z, 0, -flat.x)),
    depth: over * reach(flat),
    turn: Math.atan2(flat.x, flat.z),
    strength: 1 - rise / GONE,
  };
}
