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

/** One push: from when to when, in seconds, and how fast it goes, backwards below 0. */
export interface Push {
  readonly start: number;
  readonly end: number;
  readonly speed: number;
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

/** How far the pushes, in order, have taken something by `t`. */
export function gone(pushes: readonly Push[], t: number): Gone {
  const far = (until: number, way: 1 | -1) =>
    pushes.reduce(
      (sum, p) => sum + Math.max(0, p.speed * way) * Math.max(0, Math.min(until, p.end) - p.start),
      0,
    );
  const ahead = far(t, 1);
  const back = far(t, -1);
  let moving = 0;
  let counted = 0;
  for (const p of pushes) {
    if (p.speed === 0) continue;
    const end = Math.min(t, p.end + EASE);
    moving += Math.max(0, end - Math.max(counted, p.start));
    counted = Math.max(counted, end);
  }
  return {
    ahead,
    back,
    moving,
    lately: (of) =>
      pushes.reduce((sum, p) => {
        const during = Math.min(t, p.end) - Math.max(t - EASE, p.start);
        return during > 0 && p.speed !== 0 ? sum + of(p.speed) * during : sum;
      }, 0) / EASE,
  };
}
