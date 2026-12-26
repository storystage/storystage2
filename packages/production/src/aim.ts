/**
 * Which way a thing in the set-up faces, and a placed light's start and values (spec 21 section 5):
 * shared by the studio's boxes and keys (S5) and the Prompter's tools (S7), so both turn a thing
 * without losing its tilt, and both put a new light in the same place.
 */
import type { LightChange, LightKind, LightLook, Quat, Transform } from '@storystage/story-api';

/** How far round an object faces, about the vertical: 0 to just under 1 turn. */
export function turnOf(rotation: Quat): number {
  const turns = (2 * Math.atan2(rotation.y, rotation.w)) / (2 * Math.PI);
  const wrapped = ((turns % 1) + 1) % 1;
  // Round away floating-point dust, so a quarter turn reads 0.25.
  return Math.round(wrapped * 1e6) / 1e6;
}

/** A rotation of `turns` about the vertical. */
export function rotationOf(turns: number): Quat {
  const half = turns * Math.PI;
  return { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
}

/** One turn and then another: `a` after `b`. */
const after = (a: Quat, b: Quat): Quat => ({
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
});

/**
 * A rotation turned to `turns` about the vertical, keeping any tilt it has (a spotlight's, or one
 * from an Alice world), as the stage's ring does.
 */
export const turnedTo = (rotation: Quat, turns: number): Quat =>
  rotation.x === 0 && rotation.z === 0
    ? rotationOf(turns)
    : after(rotationOf(turns - turnOf(rotation)), rotation);

/** How far down a spotlight points, in degrees: -90 straight up, 0 level, 90 straight down. */
export function tiltOf(rotation: Quat): number {
  const down = -(2 * (rotation.y * rotation.z - rotation.w * rotation.x));
  const degrees = (Math.asin(Math.min(1, Math.max(-1, down))) * 180) / Math.PI;
  // Asin loses digits near straight up and down, so a thousandth of a degree is as fine as it goes.
  return Math.round(degrees * 1e3) / 1e3 + 0;
}

/** The way a spotlight points: a turn about the vertical, and then the tilt (spec 21 section 5). */
export const aimedAt = (turns: number, tilt: number): Quat => {
  const half = (tilt * Math.PI) / 360;
  return after(rotationOf(turns), { x: Math.sin(half), y: 0, z: 0, w: Math.cos(half) });
};

/**
 * A marker's place put on the ground (WP7.21): straight down to height 0 and level, still facing
 * the same way. One that faces straight up or down has no way to face, so it keeps its turn.
 */
export function onTheGround(t: Transform): Transform {
  const { x, y, z, w } = t.rotation;
  // The way it faces is its +Z, seen from above.
  const [east, north] = [2 * (x * z + w * y), 1 - 2 * (x * x + y * y)];
  const turns =
    Math.hypot(east, north) < 1e-6
      ? turnOf(t.rotation)
      : Math.round((Math.atan2(east, north) / (2 * Math.PI)) * 1e6) / 1e6;
  return { ...t, position: { ...t.position, y: 0 }, rotation: rotationOf(turns) };
}

/** How far up a new light goes, in metres, and how far down a new spotlight points, in degrees. */
export const LIGHT_UP = 2;
export const SPOT_TILT = 45;

/**
 * Where a new light goes, from where a model would (spec 21 section 5): 2 m up. A spotlight points
 * down and away from the camera, so it lights the side the audience sees.
 */
export function asNewLight(t: Transform, kind: LightKind): Transform {
  const position = { ...t.position, y: t.position.y + LIGHT_UP };
  if (kind === 'point') return { ...t, position };
  return { ...t, position, rotation: aimedAt(turnOf(t.rotation) + 0.5, SPOT_TILT) };
}

/** A spotlight's cone when its item doesn't say, as the stage has it. */
export const CONE_DEGREES = 40;

/** What a light gives out: its item's values, and the set-up's over them. */
export const lightShown = (item: LightLook, own: LightChange = {}): Required<LightLook> => ({
  coneDegrees: CONE_DEGREES,
  ...item,
  ...own,
});

/**
 * A light's own values with some changed, for `withObject`: only where they differ from its
 * item's, so a value put back leaves nothing in the film.
 */
export function changedLight(
  item: LightLook,
  own: LightChange | undefined,
  change: LightChange,
): LightChange {
  const from = lightShown(item);
  return Object.fromEntries(
    Object.entries({ ...own, ...change }).filter(([k, v]) => from[k as keyof LightChange] !== v),
  );
}
