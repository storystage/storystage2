/**
 * Whether the camera can see any part of somebody who may not be standing (S4's report, 27 Dec
 * 2026).
 */
import type { Vec3 } from '@storystage/story-api';
import { dot } from '../math.ts';

/** One side of what the camera sees: a point is on the inner side where `normal · p + d` is 0 or more. */
export interface Side {
  readonly normal: Vec3;
  readonly d: number;
}

/** How far out somebody must be before they've left the picture, as a share of their hips' height. */
const SLACK = 0.4;

/** From 0 at `from` to 1 at `to`, gently. */
const between = (x: number, from: number, to: number) => {
  const k = Math.max(0, Math.min(1, (x - from) / (to - from)));
  return k * k * (3 - 2 * k);
};

/** A ball round part of a model as it stands: what Babylon goes by, and so do we for most things. */
export interface Ball {
  readonly middle: Vec3;
  readonly radius: number;
}

/** How far in the picture a ball is, in metres. Below 0, it's out of it. */
const ballIn = (sides: readonly Side[], { middle, radius }: Ball): number =>
  Math.min(...sides.map(({ normal, d }) => dot(normal, middle) + d + radius));

/** The same for a box, by its corners. */
const boxIn = (sides: readonly Side[], corners: readonly Vec3[]): number =>
  Math.min(...sides.map(({ normal, d }) => Math.max(...corners.map((p) => dot(normal, p) + d))));

/** How somebody's hips are, next to where standing has them. */
export interface HipsOff {
  /** How far forwards, back or to a side, as a share of the hips' height. */
  readonly along: number;
  /** How far over they lean, in turns. */
  readonly lean: number;
  /** The hips' height when standing, in metres. */
  readonly tall: number;
}

/**
 * How far somebody is from standing, from 0 to 1. A walk, a run and every gesture lean the hips by
 * less than 0.04 turns and leave them over the feet. Sitting, lying and falling take them at least
 * 0.29 of their height away. Hips that only go down don't count: the body is still where it's looked for.
 */
export const unlikeStanding = ({ along, lean }: HipsOff): number =>
  Math.max(between(along, 0.05, 0.29), between(lean, 0.05, 0.14));

/**
 * Whether any of somebody is in the picture. A model is measured as it stands, so for somebody lying
 * down that's mostly empty air above them. Standing, walking or running goes by it alone, as it
 * always has. As they leave it, the boxes round what each joint carries come in first, then the
 * balls round them standing go, a little at a time, so that the answer doesn't flick as they sit.
 *
 * `held` is for the events: somebody already in the picture stays in it until they're clearly out,
 * or an arm that swings over its edge as they lie down would fire "comes into view" twice.
 */
export function showsInView(
  sides: readonly Side[],
  standing: readonly Ball[],
  joints: readonly (readonly Vec3[])[],
  off: HipsOff,
  held = false,
): boolean {
  const unlike = unlikeStanding(off);
  const missing = 2 * off.tall;
  const slack = held ? SLACK * off.tall * between(unlike, 0, 0.3) : 0;
  const balls = missing * between(unlike, 0.3, 1);
  const boxes = missing * (1 - between(unlike, 0, 0.3));
  return (
    standing.some((ball) => ballIn(sides, ball) > balls) ||
    joints.some((corners) => boxIn(sides, corners) >= boxes - slack)
  );
}
