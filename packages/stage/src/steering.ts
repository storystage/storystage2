/**
 * Steering with the joystick (spec 22, section 5.2): one push holds until the next, so where it takes
 * its object is worked out exactly, and the same pushes at the same times always give the same film.
 */
import type { Vec3 } from '@storystage/story-api';
import { v } from './math.ts';

/** How far round all the way across takes something in a second, in turns. */
export const STEER_TURN = 0.25;
/** How long somebody's steps take to come in as they set off and to go as they stop, in seconds. */
const EASE = 0.2;
/** The same, in microseconds. */
export const STEPS_EASE = EASE * 1_000_000;

/** Where a push takes its object in `seconds`: level, from facing `facing` turns round from +Z. */
export function steered(
  push: { readonly speed: number; readonly turns: number; readonly facing: number },
  seconds: number,
): { readonly by: Vec3; readonly turns: number } {
  const turns = push.turns * seconds;
  // Part of a circle: as far as its chord is long, halfway between how it faced and how it faces.
  const half = turns * Math.PI;
  const chord = push.speed * seconds * (Math.abs(half) < 1e-9 ? 1 : Math.sin(half) / half);
  const way = push.facing * 2 * Math.PI + half;
  return { by: v(chord * Math.sin(way), 0, chord * Math.cos(way)), turns };
}

/**
 * One push, with what the ones before it came to, so a frame needs only the last of them however
 * long somebody has played. Each push ends as the next begins. Times are in seconds.
 */
export interface Push {
  readonly start: number;
  /** How fast it goes, backwards below 0. */
  readonly speed: number;
  readonly previous: Push | null;
  /** How far it had gone forwards and backwards, and how long it had been moving, as this began. */
  readonly ahead: number;
  readonly back: number;
  readonly moving: number;
  /** Until when its steps from before go on. */
  readonly settles: number;
}

/** The push at `start`, which ends the one before. */
export function pushAfter(previous: Push | null, start: number, speed: number): Push {
  if (!previous)
    return { start, speed, previous, ahead: 0, back: 0, moving: 0, settles: -Infinity };
  const { ahead, back, moving } = totals(previous, start);
  const settles = previous.speed === 0 ? previous.settles : start + EASE;
  return { start, speed, previous, ahead, back, moving, settles };
}

/** What a push and all before it come to by `t`, while it holds. */
function totals(push: Push, t: number): Pick<Gone, 'ahead' | 'back' | 'moving'> {
  const { start, speed } = push;
  const until = speed === 0 ? Math.min(t, push.settles) : t;
  return {
    ahead: push.ahead + Math.max(0, speed) * (t - start),
    back: push.back + Math.max(0, -speed) * (t - start),
    moving: push.moving + Math.max(0, until - start),
  };
}

/** What steps need of the pushes so far. */
export interface Gone {
  /** How far it has gone forwards and backwards. */
  readonly ahead: number;
  readonly back: number;
  /**
   * What `of` makes of its speed, on average over the last moment, so steps come in and go out, and
   * turn from a walk to a run, without a jump. Standing still counts as 0.
   */
  readonly lately: (of: (speed: number) => number) => number;
  /** How long it has been moving, for a clip that plays at its own pace. */
  readonly moving: number;
}

/** How far a push and the ones before it have taken something by `t`, while it holds. */
export function gone(push: Push, t: number): Gone {
  return {
    ...totals(push, t),
    lately: (of) => {
      let sum = 0;
      let end = t;
      for (let p: Push | null = push; p && end > t - EASE; end = p.start, p = p.previous)
        if (p.speed !== 0) sum += of(p.speed) * (end - Math.max(t - EASE, p.start));
      return sum / EASE;
    },
  };
}
