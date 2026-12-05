/**
 * Look around's camera (07-ux section 7.2), pure: it orbits a point on the scene camera's line of
 * sight, as far ahead as what's in the shot is (so turning keeps it in view), or else where the
 * line of sight meets the ground, or a few metres ahead. Dragging turns it round that point and
 * tilts it; the wheel or a pinch brings it nearer or further; panning slides it, and the point,
 * without turning it (owner, 24 Nov).
 */
import type { Quat, Transform, Vec3 } from '@storystage/story-api';
import type { ViewStep } from './contract.ts';
import { REACH_MOST, groundPoint } from './editing.ts';
import type { Box } from './hull.ts';
import { add, axisTurns, dot, mul, rotate, scale, sub, v } from './math.ts';

export interface Orbit {
  /** The point it looks at and turns round. */
  readonly target: Vec3;
  /** How far it is from the target, in metres. */
  readonly radius: number;
  /** Which way it looks, in radians about +Y: 0 looks along +Z. */
  readonly heading: number;
  /** How far it looks down, in radians: 0 is level. */
  readonly pitch: number;
  /** The camera's size, kept as it was. */
  readonly size: Vec3;
  /** The furthest it may go from the target, in metres (`furthestFor`); `FURTHEST` if not said. */
  readonly furthest?: number;
}

/** Nearest and furthest from the target, in metres, in a scene of everyday sizes. */
const NEAREST = 0.5;
export const FURTHEST = 200;
/** How many of its own sizes away the camera sees a thing whole: the timeline's good view. */
const WHOLE = 2.5;
/** Never quite straight up or down, where turning would be lost. */
const STEEPEST = Math.PI / 2 - 0.05;
/** How far ahead it looks when its line of sight meets no ground near enough. */
const AHEAD = 8;
const REACH = 40;

/** One press of an arrow key: a 24th of a turn. */
export const KEY_TURN = Math.PI / 12;
/** One press of + (or -): 1.25 times nearer (or further). */
export const KEY_NEARER = 1.25;
/** One press of Shift and an arrow: a sixth of the way to what it looks at, across or up. */
export const KEY_PAN = 1 / 6;

/**
 * How far Look around and the view buttons may take the camera from the point it turns round:
 * 200 m, or far enough back to see the biggest thing in the scene whole, as a good view does, so
 * a life-size pyramid can be framed (owner, 5 Dec). Never past what the stage draws (`REACH_MOST`).
 * `things` are each object's box at scale 1 and its scale.
 */
export function furthestFor(things: Iterable<{ box: Box; scale: Vec3 }>): number {
  let biggest = 0;
  for (const { box, scale: s } of things) {
    const size = sub(box.max, box.min);
    biggest = Math.max(biggest, size.x * s.x, size.y * s.y, size.z * s.z);
  }
  return Math.min(Math.max(FURTHEST, biggest * WHOLE), REACH_MOST);
}

/**
 * The orbit that starts where a camera is, looking where it looks. `subjects` are the middles of
 * what's in its shot; `furthest` is how far it may go from the point it turns round.
 */
export function orbitFrom(
  view: Transform,
  ground: number,
  subjects: readonly Vec3[] = [],
  furthest = FURTHEST,
): Orbit {
  const forward = rotate(view.rotation, v(0, 0, 1));
  const heading = Math.atan2(forward.x, forward.z);
  const pitch = clamp(-Math.asin(clamp(forward.y, -1, 1)), -STEEPEST, STEEPEST);
  const ahead = subjects.map((p) => dot(sub(p, view.position), forward)).filter((d) => d > 0);
  const hit = groundPoint({ origin: view.position, direction: forward }, ground);
  const distance = ahead.length
    ? ahead.reduce((a, b) => a + b, 0) / ahead.length
    : hit
      ? Math.hypot(...sides(hit, view.position))
      : Infinity;
  const radius = distance <= REACH ? Math.max(distance, NEAREST) : AHEAD;
  return {
    target: add(view.position, scale(forward, radius)),
    radius,
    heading,
    pitch,
    size: view.scale,
    furthest,
  };
}

/** Which way the orbit's camera is turned. */
function turnOf(o: Orbit): Quat {
  return mul(
    axisTurns(v(0, 1, 0), o.heading / (2 * Math.PI)),
    axisTurns(v(1, 0, 0), o.pitch / (2 * Math.PI)),
  );
}

/** Where the orbit's camera is, and which way it looks. */
export function orbitView(o: Orbit): Transform {
  const rotation = turnOf(o);
  const forward = rotate(rotation, v(0, 0, 1));
  return { position: add(o.target, scale(forward, -o.radius)), rotation, scale: o.size };
}

/**
 * Slides the orbit without turning it: the camera and the point it turns round go `right` and
 * `up` along the camera's own right and up, in lengths of the radius, so a step moves the scene
 * the same share of the picture near and far. A camera looking along +Z has +X on its left.
 */
export function orbitPan(o: Orbit, right: number, up: number): Orbit {
  const turn = turnOf(o);
  const across = scale(rotate(turn, v(-1, 0, 0)), right * o.radius);
  const lift = scale(rotate(turn, v(0, 1, 0)), up * o.radius);
  return { ...o, target: add(o.target, add(across, lift)) };
}

/**
 * A pointer dragged `dx` by `dy` pixels to pan, on a view `height` pixels tall seen through
 * `fov` radians (top to bottom): what was under the pointer at the orbit's distance stays under
 * it, as if sliding the scene by hand.
 */
export function orbitPanDrag(o: Orbit, dx: number, dy: number, height: number, fov: number): Orbit {
  const perPixel = (2 * Math.tan(fov / 2)) / height;
  return orbitPan(o, -dx * perPixel, dy * perPixel);
}

/** One step of the orbit (`ViewStep`), the same size as its key. */
export function orbitStep(o: Orbit, step: ViewStep): Orbit {
  switch (step) {
    case 'circleLeft':
      return orbitBy(o, -KEY_TURN, 0);
    case 'circleRight':
      return orbitBy(o, KEY_TURN, 0);
    case 'riseAndLookDown':
      return orbitBy(o, 0, KEY_TURN);
    case 'dropAndLookUp':
      return orbitBy(o, 0, -KEY_TURN);
    case 'zoomIn':
      return orbitBy(o, 0, 0, KEY_NEARER);
    case 'zoomOut':
      return orbitBy(o, 0, 0, 1 / KEY_NEARER);
    case 'panLeft':
      return orbitPan(o, -KEY_PAN, 0);
    case 'panRight':
      return orbitPan(o, KEY_PAN, 0);
    case 'panUp':
      return orbitPan(o, 0, KEY_PAN);
    case 'panDown':
      return orbitPan(o, 0, -KEY_PAN);
  }
}

/**
 * Turns the orbit round its target by `across` radians (positive: the camera goes to its right)
 * and tilts it by `down` (positive: it rises and looks further down), and takes it `nearer` times
 * nearer.
 */
export function orbitBy(o: Orbit, across: number, down: number, nearer = 1): Orbit {
  return {
    ...o,
    heading: o.heading + across,
    pitch: clamp(o.pitch + down, -STEEPEST, STEEPEST),
    radius: clamp(o.radius / nearer, NEAREST, o.furthest ?? FURTHEST),
  };
}

/**
 * A pointer dragged `dx` by `dy` pixels on a view `width` by `height`, as if turning the scene by
 * hand: dragged right, the scene turns right, so the camera goes to its left. Half a turn a view
 * across; a quarter turn a view down.
 */
export function orbitDrag(o: Orbit, dx: number, dy: number, width: number, height: number): Orbit {
  return orbitBy(o, -(dx / width) * Math.PI, (dy / height) * (Math.PI / 2));
}

/**
 * Where one step puts a camera at `view` (the scene's own, for Camera view's buttons), round the
 * point `orbitFrom` finds for it. Circling and tilting go round that point as Look around does,
 * so a roll is straightened; zooming and panning only move it, keeping its turn as it was, roll
 * and all, so a tilted (dutch) shot stays tilted (S5's review of #676). It goes no further than
 * `furthest` from that point.
 */
export function stepCamera(
  view: Transform,
  ground: number,
  subjects: readonly Vec3[],
  step: ViewStep,
  around?: Vec3,
  furthest = FURTHEST,
): { transform: Transform; around: Vec3 } {
  const o =
    (around && orbitAround(view, around, furthest)) || orbitFrom(view, ground, subjects, furthest);
  const own = (x: number, y: number, z: number) => rotate(view.rotation, v(x, y, z));
  // Zooming and panning move it; the point moves with a pan, and stays for a zoom.
  const moved = (by: Vec3, pan: boolean) => ({
    transform: { ...view, position: add(view.position, by) },
    around: pan ? add(o.target, by) : o.target,
  });
  switch (step) {
    case 'zoomIn':
    case 'zoomOut': {
      const nearer = step === 'zoomIn' ? KEY_NEARER : 1 / KEY_NEARER;
      return moved(scale(own(0, 0, 1), o.radius - orbitBy(o, 0, 0, nearer).radius), false);
    }
    case 'panLeft':
    case 'panRight':
      return moved(scale(own(-1, 0, 0), (step === 'panRight' ? 1 : -1) * KEY_PAN * o.radius), true);
    case 'panUp':
    case 'panDown':
      return moved(scale(own(0, 1, 0), (step === 'panUp' ? 1 : -1) * KEY_PAN * o.radius), true);
    default: {
      const next = orbitStep(o, step);
      return { transform: orbitView(next), around: next.target };
    }
  }
}

/**
 * The orbit of a camera at `view` round a point it was told: as far along its line of sight as
 * the point is ahead of it (so the camera doesn't jump if the point is a little off the line),
 * or null if the point isn't ahead.
 */
export function orbitAround(view: Transform, around: Vec3, furthest = FURTHEST): Orbit | null {
  const forward = rotate(view.rotation, v(0, 0, 1));
  const ahead = dot(sub(around, view.position), forward);
  if (!(ahead > 0)) return null;
  const radius = clamp(ahead, NEAREST, furthest);
  return {
    target: add(view.position, scale(forward, radius)),
    radius,
    heading: Math.atan2(forward.x, forward.z),
    pitch: clamp(-Math.asin(clamp(forward.y, -1, 1)), -STEEPEST, STEEPEST),
    size: view.scale,
    furthest,
  };
}

function clamp(n: number, least: number, most: number): number {
  return Math.min(Math.max(n, least), most);
}

function sides(a: Vec3, b: Vec3): [number, number, number] {
  return [a.x - b.x, a.y - b.y, a.z - b.z];
}
