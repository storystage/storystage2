/**
 * What to record for each move, way of walking and gesture: when, from where, and what plays.
 * Plain sums on the stage's own clips, so it can be tested without a browser.
 */
import type { Quat, Transform, Vec3 } from '@storystage/story-api';
import { ENUMS } from '@storystage/story-api';
import { WAYS, type Way } from '@storystage/stage';
import { moveClip, type BodyMove } from '../../../packages/story-api/src/catalog/moves.ts';

/** Pictures a second, or a little either side, so a loop is a whole number of them. */
export const RATE = 15;
/** How long the character stands still before and after a move that plays once, in seconds. */
export const STILL = 0.3;

/** A stage command's own part: what it does, without when or to whom. */
interface Command {
  readonly kind: string;
  readonly [detail: string]: unknown;
}

export interface Shot {
  /** The menu's entry, and the file's name: `BodyMove.chop`. */
  readonly key: string;
  /** What the character does; the page adds the rest of each command. */
  readonly commands: readonly (Command & { readonly start: number; readonly duration: number })[];
  /** When each frame is, in microseconds, and how long the whole scene is. */
  readonly times: readonly number[];
  readonly length: number;
  /** How long the frames last, in seconds. */
  readonly seconds: number;
  /** How far round from the camera the character faces, as a rotation. */
  readonly facing: Quat;
  /** The way it's going, for a walk: pebbles pass by the other way, as it walks on the spot. */
  readonly going: { readonly way: Way; readonly to: Vec3; readonly cycle: number } | null;
  /**
   * What to close in on: the whole character, however far it moves (`all`); where it lands, for
   * one that comes out of the air or the ground, and so starts outside the picture (`landing`);
   * or its head and shoulders (`head`).
   */
  readonly on: 'all' | 'landing' | 'head';
  readonly camera: Transform;
  readonly lens: number;
}

/** A clip as the stage's library has it: its length in seconds, and whether it loops. */
export interface Clip {
  readonly duration: number;
  readonly loop: boolean;
}

const micros = (seconds: number) => Math.round(seconds * 1_000_000);
const about = (axis: 'x' | 'y', turns: number): Quat => {
  const s = Math.sin(turns * Math.PI);
  return { x: axis === 'x' ? s : 0, y: axis === 'y' ? s : 0, z: 0, w: Math.cos(turns * Math.PI) };
};
const times = (a: Quat, b: Quat): Quat => ({
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
});

/** In front of the character, a little above its waist, looking slightly down at it. */
const AWAY = 9;
const LENS = 30;
const DOWN = 0.03;
const MIDDLE = 1.05;
const CAMERA: Transform = {
  position: {
    x: 0,
    y: MIDDLE + AWAY * Math.sin(DOWN * 2 * Math.PI),
    z: AWAY * Math.cos(DOWN * 2 * Math.PI),
  },
  rotation: times(about('y', 0.5), about('x', DOWN)),
  scale: { x: 1, y: 1, z: 1 },
};

/** Whole frames across `seconds`, starting at `from`; the last is one frame before the end. */
function frames(from: number, seconds: number): number[] {
  const n = Math.max(2, Math.round(seconds * RATE));
  return Array.from({ length: n }, (_, i) => micros(from + (seconds * i) / n));
}

function shot(
  key: string,
  turned: number,
  rest: Omit<Shot, 'key' | 'facing' | 'on' | 'camera' | 'lens'>,
) {
  const on = APPEARS.has(key) ? 'landing' : key === 'Gesture.nod' ? 'head' : 'all';
  return {
    key,
    facing: about('y', turned),
    on,
    camera: CAMERA,
    lens: LENS,
    ...rest,
  } satisfies Shot;
}

/** A clip that loops: three times round, recording the middle one, so it begins as it ends. */
function looped(key: string, turned: number, clip: string, cycle: number, going: Shot['going']) {
  return shot(key, turned, {
    commands: [{ kind: 'clip', clip, repeat: true, start: 0, duration: micros(cycle * 3) }],
    times: frames(cycle, cycle),
    length: micros(cycle * 3),
    seconds: cycle,
    going,
  });
}

/**
 * Something that plays once, with a moment of standing still each side; none before it for a
 * character that appears, which isn't there until then.
 */
function once(key: string, turned: number, seconds: number, command: Command) {
  const before = APPEARS.has(key) ? 0 : STILL;
  return shot(key, turned, {
    commands: [{ ...command, start: micros(before), duration: micros(seconds) }],
    times: frames(0, before + seconds + STILL),
    length: micros(before + seconds + STILL),
    seconds: before + seconds + STILL,
    going: null,
  });
}

/** The moves that begin with nobody there. */
const APPEARS: ReadonlySet<string> = new Set([
  'BodyMove.appearFromAir',
  'BodyMove.appearFromGround',
]);

/** Turned from the camera for a move, so an arm in front of the body can be seen. */
const TURNED = 0.13;
/** Turned only a little for a gesture, which is made to someone. */
const TO_CAMERA = 0.06;
/** A walker is seen from its side, mostly, as its legs show how it goes. */
const SIDE_ON = 0.17;

export function shots(clip: (name: string) => Clip): readonly Shot[] {
  const moves = ENUMS.BodyMove.map((move: BodyMove) => {
    const plays = moveClip(move, false).clip;
    const { duration, loop } = clip(plays);
    return loop
      ? looped(`BodyMove.${move}`, TURNED, plays, duration, null)
      : once(`BodyMove.${move}`, TURNED, duration, { kind: 'clip', clip: plays });
  });
  const ways = ENUMS.Way.map((way: Way) => {
    const { walk, facing } = WAYS[way];
    // Going sideways it faces the camera; every other way it's seen from the side.
    const turned = Math.abs(facing) === 0.25 ? 0 : SIDE_ON;
    const angle = (turned - facing) * 2 * Math.PI;
    const { duration } = clip(walk);
    const to = { x: Math.sin(angle), y: 0, z: Math.cos(angle) };
    return looped(`Way.${way}`, turned, walk, duration, { way, to, cycle: duration });
  });
  const gestures = ENUMS.Gesture.map((gesture) =>
    once(`Gesture.${gesture}`, gesture === 'point' ? SIDE_ON : TO_CAMERA, clip(gesture).duration, {
      kind: 'gesture',
      gesture,
    }),
  );
  return [...moves, ...ways, ...gestures];
}
