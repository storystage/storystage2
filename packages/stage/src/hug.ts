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
const ROUND = /^(hips|pelvis|spine.*|chest|upperChest)$/;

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

/** Where a hand goes in a hug. */
export interface Laid {
  readonly point: Vec3;
  /** Straight into the body there. */
  readonly into: Vec3;
  /** What the elbow bends towards: outwards, clear of the body. */
  readonly pole: Vec3;
}

export interface Round {
  /** How far the arm is long enough, from 0 to 1. */
  readonly weight: number;
  /** The hand part of the way round from where it would be, `by` 0 to 1, never through the body. */
  slid(from: Vec3, by: number): Laid;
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
  // Round their shoulders or under their arms, but no higher than this arm easily lifts, nor below
  // their hips: a small child holds an adult round the waist.
  const suits = hug.chest.y + (hug.neck.y - hug.chest.y) * (hug.over ? 0.85 : 0.3);
  const lowest = Math.min(...rods.flatMap((r) => [r.from.y, r.to.y]));
  const height = Math.max(lowest, Math.min(suits, shoulder.y + 0.15 * long)) + lift;
  /** The middle of the trunk along a level way, and half its size, at that height. */
  const span = (way: Vec3) => {
    const ends = rods.flatMap((r) =>
      [r.from, r.to].map((p) => {
        // What's well above or below has less to say.
        const past = 0.35 * Math.max(0, Math.abs(p.y - height) - 2 * r.skin);
        return [dot(p, way), Math.max(0, r.skin - past)] as const;
      }),
    );
    const least = Math.min(...ends.map(([at, skin]) => at - skin));
    const most = Math.max(...ends.map(([at, skin]) => at + skin));
    return { middle: (least + most) / 2, half: (most - least) / 2 + hand.thick };
  };
  const [across, deep] = [span(out), span(hug.ahead)];
  const middle = add(
    add(scale(out, across.middle), scale(hug.ahead, deep.middle)),
    v(0, height, 0),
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
  const end = at(angle);
  const slid = (began: Vec3, by: number): Laid => {
    const p = sub(add(began, scale(sub(end, began), by)), middle);
    let [u, w] = [dot(p, out) / across.half, dot(p, hug.ahead) / deep.half];
    const off = Math.max(1e-6, Math.hypot(u, w));
    if (off < 1) [u, w] = [u / off, w / off];
    const point = add(
      add(middle, v(0, p.y, 0)),
      add(scale(out, u * across.half), scale(hug.ahead, w * deep.half)),
    );
    // The hand lies along the body where its middle is, further round than its wrist.
    const lies = Math.max(0, Math.atan2(u, w) - hand.long / (across.half + deep.half));
    const outwards = add(
      scale(out, Math.sin(lies) / across.half),
      scale(hug.ahead, Math.cos(lies) / deep.half),
    );
    return {
      point,
      into: scale(unit(outwards) ?? out, -1),
      pole: add(scale(add(shoulder, point), 0.5), add(scale(out, long), v(0, -0.2 * long, 0))),
    };
  };
  return { weight, slid };
}
