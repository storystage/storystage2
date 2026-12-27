/**
 * Two people close together, each reaching for the other, put their arms round each other (the
 * owner's choice, 27 Dec). There's no hug block: each has a "reach for" at the other's body.
 *
 * Seen from above, a trunk is an ellipse. An arm goes past its side, and its hand lies as far round
 * the back as the arm is long enough for. A short arm's hand stays at the side, and one that can't
 * reach even that doesn't go round.
 */
import type { JointName, Vec3 } from '@storystage/story-api';
import { add, dot, length, scale, sub, unit, v } from './math.ts';
import type { HandSize, Rod } from './rods.ts';

/** What a hug reaches for: somebody, or their trunk or neck. A hand or a face is only touched. */
const HUGGED = /^(hips|pelvis|spine.*|chest|upperChest|neck|upperNeck)$/;
export const isHugged = (joint: JointName | null): boolean => joint === null || HUGGED.test(joint);
/** What arms go round. */
const ROUND = /^(spine.*|chest|upperChest)$/;

/** From 0 at `from` to 1 at `to`, gently. */
export function between(x: number, from: number, to: number): number {
  const k = Math.max(0, Math.min(1, (x - from) / (to - from)));
  return k * k * (3 - 2 * k);
}

/** Who somebody is hugging, in the scene. */
export interface Hug {
  /** How much the other is hugging back, facing them, and upright: 0 to 1. */
  readonly weight: number;
  /** Their head, neck and trunk. */
  readonly trunk: readonly Rod[];
  readonly chest: Vec3;
  readonly neck: Vec3;
  /** Level, the way to them. */
  readonly ahead: Vec3;
  /** The taller one's arms go over the other's, round their shoulders. */
  readonly over: boolean;
}

/** Where a hand lies in a hug. */
export interface Round {
  /** How far the arm is long enough, from 0 to 1. */
  readonly weight: number;
  readonly point: Vec3;
  /** Straight into the body there. */
  readonly into: Vec3;
  /** What the elbow bends towards: outwards, clear of the body. */
  readonly pole: Vec3;
}

/** How far round the back a hand goes at most, in radians from the back's middle. */
const BACK = 0.45;
const STEPS = 12;

export interface Arm {
  readonly shoulder: Vec3;
  /** From the shoulder to the wrist, in metres. */
  readonly long: number;
  readonly hand: HandSize;
  /** Level, out from the body on this arm's side. */
  readonly out: Vec3;
  /** Added to its height, so that two hands on a back don't share a place. */
  readonly lift: number;
}

export function armRound(hug: Hug, { shoulder, long, hand, out, lift }: Arm): Round | null {
  const rods = hug.trunk.filter((r) => r.joint !== null && ROUND.test(r.joint));
  if (rods.length === 0) return null;
  /** The middle of the trunk along a level way, and half its size. */
  const span = (way: Vec3) => {
    const ends = rods.flatMap((r) => [r.from, r.to].map((p) => [dot(p, way), r.skin] as const));
    const least = Math.min(...ends.map(([at, skin]) => at - skin));
    const most = Math.max(...ends.map(([at, skin]) => at + skin));
    return { middle: (least + most) / 2, half: (most - least) / 2 + hand.thick };
  };
  const [across, deep] = [span(out), span(hug.ahead)];
  const up = hug.over ? 0.85 : 0.3;
  const middle = add(
    add(scale(out, across.middle), scale(hug.ahead, deep.middle)),
    v(0, hug.chest.y + (hug.neck.y - hug.chest.y) * up + lift, 0),
  );
  const at = (angle: number) =>
    add(
      middle,
      add(scale(out, across.half * Math.sin(angle)), scale(hug.ahead, deep.half * Math.cos(angle))),
    );
  // The shortest way: straight to where the arm first lies along the body, then round it.
  const from = sub(shoulder, middle);
  const [x, z] = [dot(from, out) / across.half, dot(from, hug.ahead) / deep.half];
  const touches = Math.atan2(x, z) - Math.acos(1 / Math.max(1, Math.hypot(x, z)));
  const start = Math.max(BACK, touches);
  const most = 0.97 * long;
  /** How far it is to there, round from where it touches. */
  const way = (angle: number) => {
    let gone = length(sub(at(start), shoulder));
    for (let k = 0; k < STEPS && angle < start; k++) {
      const [a, b] = [k, k + 1].map((n) => at(start + ((angle - start) * n) / STEPS));
      gone += length(sub(b!, a!));
    }
    return gone;
  };
  // Its arms open a little before it's near enough.
  const weight = between(most - way(start), -0.25 * long, 0.08 * long);
  if (weight <= 0) return null;
  // As far round as it's long enough for.
  let [angle, short] = [BACK, start];
  if (way(BACK) > most) {
    let far = BACK;
    for (let k = 0; k < 20; k++) {
      angle = (far + short) / 2;
      if (way(angle) > most) far = angle;
      else short = angle;
    }
  }
  const point = at(angle);
  // The hand lies along the body where its middle is, further round than its wrist.
  const lies = Math.max(0, angle - hand.long / (across.half + deep.half));
  const outwards = add(
    scale(out, Math.sin(lies) / across.half),
    scale(hug.ahead, Math.cos(lies) / deep.half),
  );
  return {
    ...{ weight, point },
    into: scale(unit(outwards) ?? out, -1),
    pole: add(scale(add(shoulder, point), 0.5), add(scale(out, long), v(0, -0.2 * long, 0))),
  };
}
