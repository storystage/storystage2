/**
 * The scene view's geometry (07-ux section 7.2), pure, so both stages agree on it: the ray
 * through a point of the view, where it meets the ground, what it hits, and whether a point is in
 * the camera's view. A camera with no rotation looks along +Z with +Y up, so +X is on the
 * picture's left (the contract's directions).
 */
import type { Quat, Transform, Vec3 } from '@storystage/story-api';
import type { Box } from './hull.ts';
import { add, conjugate, length, rotate, scale, sub, v } from './math.ts';

/**
 * Where the camera can see from and to, in metres: Alice's clipping distances. The stage sees
 * further when the scene reaches further (`reachFrom`).
 */
export const NEAR = 0.125;
export const FAR = 256;

/** How much further than the scene's furthest point the camera sees, so nothing at its edge is cut. */
const REACH_SPARE = 1.1;
/**
 * The furthest the camera ever sees, in metres: past every Backstage model's good view (the Great
 * Pyramid's is about 1.1 km), and near enough that the depth buffer keeps a part in 32,768 of it,
 * so distant surfaces on the ground don't flicker (S4's note on #1053). Further is out of sight.
 */
export const REACH_MOST = 4096;

/**
 * How far a camera at `from` sees: Alice's `FAR`, or past the furthest of `points` when the scene
 * reaches further, so a life-size Great Pyramid (452 m across) is drawn whole (the owner's choice
 * of 5 Dec). A scene within `FAR` is drawn as it always was.
 */
export function reachFrom(from: Vec3, points: Iterable<Vec3>): number {
  let reach = FAR;
  for (const p of points) reach = Math.max(reach, length(sub(p, from)) * REACH_SPARE);
  return Math.min(reach, REACH_MOST);
}

export interface Ray {
  readonly origin: Vec3;
  /** A unit vector. */
  readonly direction: Vec3;
}

export interface Pose {
  readonly position: Vec3;
  readonly rotation: Quat;
}

/**
 * The ray through the point (`x`, `y`) of a view `width` by `height` (pixels from its top left),
 * from a camera at `pose` whose vertical viewing angle is `lens` turns.
 */
export function viewRay(
  pose: Pose,
  lens: number,
  width: number,
  height: number,
  x: number,
  y: number,
): Ray {
  const up = Math.tan(lens * Math.PI);
  const across = up * (width / height);
  const right = (x / width) * 2 - 1;
  const raised = 1 - (y / height) * 2;
  // Screen-right is the camera's -X.
  const local = v(-right * across, raised * up, 1);
  const direction = rotate(pose.rotation, local);
  return {
    origin: pose.position,
    direction: scale(direction, 1 / Math.hypot(local.x, local.y, 1)),
  };
}

/** Where a ray meets the ground at height `ground`, within the camera's reach; null if it doesn't. */
export function groundPoint(ray: Ray, ground: number): Vec3 | null {
  if (ray.direction.y >= 0) return null;
  const distance = (ground - ray.origin.y) / ray.direction.y;
  if (!(distance > 0) || distance > FAR) return null;
  return add(ray.origin, scale(ray.direction, distance));
}

/** How far along a ray it first meets a box placed by `t` (scaled, turned, moved); null if never. */
export function rayHitsBox(ray: Ray, box: Box, t: Transform): number | null {
  // Into the box's own axes, where it's a plain box.
  const back = conjugate(t.rotation);
  const s = t.scale;
  const local = (p: Vec3) => {
    const r = rotate(back, p);
    return v(r.x / s.x, r.y / s.y, r.z / s.z);
  };
  const origin = local(sub(ray.origin, t.position));
  const direction = local(ray.direction);
  let near = -Infinity;
  let far = Infinity;
  for (const k of ['x', 'y', 'z'] as const) {
    const d = direction[k];
    const o = origin[k];
    if (Math.abs(d) < 1e-12) {
      if (o < box.min[k] || o > box.max[k]) return null;
      continue;
    }
    const a = (box.min[k] - o) / d;
    const b = (box.max[k] - o) / d;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  if (near > far || far < 0) return null;
  // The same step along the ray in both axes, and the ray's direction is a unit vector.
  return Math.max(near, 0);
}

/**
 * Whether a point is in the view of a camera at `pose`, `lens` turns tall, at `aspect`. The camera
 * sees as far as the scene reaches (`reachFrom`), so only past `REACH_MOST` is too far.
 */
export function inViewOf(pose: Pose, lens: number, aspect: number, point: Vec3): boolean {
  const p = rotate(conjugate(pose.rotation), sub(point, pose.position));
  if (p.z < NEAR || p.z > REACH_MOST) return false;
  const up = Math.tan(lens * Math.PI);
  return Math.abs(p.y) <= p.z * up && Math.abs(p.x) <= p.z * up * aspect;
}

/** The corners and middle of a box placed by `t`: what `inShot` looks for. */
export function boxPoints(box: Box, t: Transform): Vec3[] {
  const place = (p: Vec3) =>
    add(t.position, rotate(t.rotation, v(p.x * t.scale.x, p.y * t.scale.y, p.z * t.scale.z)));
  const out: Vec3[] = [];
  for (const x of [box.min.x, box.max.x])
    for (const y of [box.min.y, box.max.y])
      for (const z of [box.min.z, box.max.z]) out.push(place(v(x, y, z)));
  out.push(place(scale(add(box.min, box.max), 0.5)));
  return out;
}

/** What a marker is, to pick and to draw while editing: a box 30 cm across. */
export const MARKER_BOX: Box = { min: v(-0.15, -0.15, -0.15), max: v(0.15, 0.15, 0.15) };
/** How big a marker's nose is, on the front of its box: which way it faces. */
export const MARKER_NOSE = 0.12;
const NOSE_BOX: Box = {
  min: v(-MARKER_NOSE / 2, -MARKER_NOSE / 2, MARKER_BOX.max.z),
  max: v(MARKER_NOSE / 2, MARKER_NOSE / 2, MARKER_BOX.max.z + MARKER_NOSE),
};

/** How far along a ray a marker is, by its box and its nose, as drawn; null if it misses both. */
export function rayHitsMarker(ray: Ray, marker: Pose): number | null {
  const at = { position: marker.position, rotation: marker.rotation, scale: v(1, 1, 1) };
  const box = rayHitsBox(ray, MARKER_BOX, at);
  const nose = rayHitsBox(ray, NOSE_BOX, at);
  return box === null ? nose : nose === null ? box : Math.min(box, nose);
}

/** The nearest of the markers shown along a ray. */
export function nearestMarker(
  ray: Ray,
  markers: Iterable<readonly [string, Pose]>,
): { readonly marker: string; readonly distance: number } | null {
  let nearest: { marker: string; distance: number } | null = null;
  for (const [marker, pose] of markers) {
    const distance = rayHitsMarker(ray, pose);
    if (distance !== null && (!nearest || distance < nearest.distance))
      nearest = { marker, distance };
  }
  return nearest;
}

/**
 * Whether a marker at `at` is so near a view that it would fill it, top to bottom, or the view is
 * inside it, as a marker added where the view is always is. It then isn't drawn, picked or taken
 * hold of, or it would hide the scene and take every click.
 */
export function markerFillsView(view: Pose, lens: number, at: Vec3): boolean {
  const size = MARKER_BOX.max.y - MARKER_BOX.min.y;
  const { x, y, z } = sub(at, view.position);
  const face = Math.hypot(x, y, z) - size / 2;
  return face * 2 * Math.tan(lens * Math.PI) <= size;
}

/**
 * Where a point of the scene is on the view, in pixels from its top left: `viewRay` the other
 * way. Null if it's behind the camera or nearer than it can see.
 */
export function toView(
  pose: Pose,
  lens: number,
  width: number,
  height: number,
  point: Vec3,
): { readonly x: number; readonly y: number } | null {
  const p = rotate(conjugate(pose.rotation), sub(point, pose.position));
  if (!(p.z >= NEAR)) return null;
  const up = Math.tan(lens * Math.PI);
  const across = up * (width / height);
  // Screen-right is the camera's -X.
  const right = -p.x / (p.z * across);
  const raised = p.y / (p.z * up);
  return { x: ((right + 1) / 2) * width, y: ((1 - raised) / 2) * height };
}
