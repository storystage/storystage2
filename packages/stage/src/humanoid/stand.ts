/**
 * How a person stands (the owner, 27 Dec 2026: people standing should "remain still/ show very
 * slight movement"). KayKit's idle moves the whole body up and down 5 cm a second, everyone in
 * step, so a person holds that clip's first pose, which is where its sitting, lying and falling
 * clips start and end, with:
 *
 * - **the arms beside the body,** where KayKit's elbows are well behind the back;
 * - **breathing:** the shoulders and chest rise a few millimetres;
 * - **weight:** the hips go slowly from side to side, under a centimetre, over feet that stay put.
 *
 * When each person breathes and shifts comes from their id, never from chance or the clock, so
 * people aren't in step, and a film is the same in Rehearse, an export and on another device.
 */
import type { JointName, ObjectId, Quat } from '@storystage/story-api';
import { axisTurns, conjugate, IDENTITY_Q, mul, v } from '../math.ts';
import { ARMS_HELD, type Body } from './body.ts';
import { between, modelTurns, type HumanClip, type HumanPose } from './pose.ts';

const J = (name: string) => name as JointName;
const X = v(1, 0, 0);
const Y = v(0, 1, 0);
const Z = v(0, 0, 1);
const TAU = 2 * Math.PI;

/** How long the arms take to come to a person's sides after they stand up, in seconds. */
const ARRIVE = 0.6;
/** How far below level a forearm hangs, nearly straight down, whatever the arm above it has room for. */
const FOREARM = (84 * Math.PI) / 180;
/** The most an elbow bends in towards the body for that, in radians. */
const ELBOW_IN = (32 * Math.PI) / 180;
/** At the top of a breath, in turns: how far the shoulders lift, and the chest tips back. */
const SHOULDERS = 0.003;
const CHEST = 0.001;
/** The furthest the legs lean to one side as the weight shifts, in turns: about 7 mm at the hips. */
const LEAN = 0.0013;
/** How far the head turns to each side, in turns: under a degree. */
const HEAD = 0.002;

/** Numbers from 0 to 1 of an object's own, always the same for its id (FNV-1a, then mixed). */
export function ownNumbers(id: ObjectId, count: number): number[] {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193);
  return Array.from({ length: count }, (_, i) => {
    let x = Math.imul(h ^ (i + 1), 0x9e3779b1);
    x = Math.imul(x ^ (x >>> 15), 0x85ebca6b);
    x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
    return ((x ^ (x >>> 16)) >>> 0) / 2 ** 32;
  });
}

/** Each body's still pose, worked out once: a crowd stands for a whole film. */
const stills = new WeakMap<Body, HumanPose>();

/** The pose a person holds: the idle's first, its arms beside the body. */
function still(idle: HumanClip, body: Body): HumanPose {
  const known = stills.get(body);
  if (known) return known;
  const start = idle.keys[0]!.pose;
  const model = modelTurns(start);
  const turns = new Map(start.turns);
  const elbow = Math.max(0, Math.min(ELBOW_IN, FOREARM - body.armHang)) / TAU;
  for (const side of ['left', 'right'] as const) {
    // A model faces +Z with +X on its left: the left arm hangs by a negative turn about Z, and
    // its forearm comes forward by one about Y, and in towards the body by one about Z.
    const k = side === 'left' ? -1 : 1;
    const upper = J(`${side}UpperArm`);
    // As low as KayKit holds an arm; `settleArms` lets it down as far as the body has room.
    const hangs = axisTurns(Z, (k * ARMS_HELD) / TAU);
    turns.set(upper, mul(conjugate(model.get(J(`${side}Shoulder`)) ?? IDENTITY_Q), hangs));
    const forward = axisTurns(Y, k * (side === 'left' ? 0.045 : 0.035));
    turns.set(J(`${side}LowerArm`), mul(axisTurns(Z, k * elbow), forward));
    turns.set(J(`${side}Hand`), IDENTITY_Q);
  }
  const pose = body.settleArms({ turns, hips: start.hips });
  stills.set(body, pose);
  return pose;
}

/** Turns a bone a little further, about an axis of its own parent's. */
const further = (turns: Map<JointName, Quat>, joint: JointName, by: Quat) =>
  turns.set(joint, mul(by, turns.get(joint) ?? IDENTITY_Q));

/**
 * A person standing, `t` seconds into the scene, having stood for `stood` seconds since they last
 * got up; `Infinity` for one who's stood since it began.
 */
export function standing(
  idle: HumanClip,
  body: Body,
  id: ObjectId,
  t: number,
  stood: number,
): HumanPose {
  let pose = still(idle, body);
  if (stood < ARRIVE) {
    // From how the clips that get up leave the arms.
    const x = Math.max(0, stood / ARRIVE);
    pose = between(body.settleArms(idle.keys[0]!.pose), pose, x * x * (3 - 2 * x));
  }
  const [pace, inhale, slow, slower, turn] = ownNumbers(id, 5) as [
    number,
    number,
    number,
    number,
    number,
  ];
  const wave = (seconds: number, from: number) => Math.sin(TAU * (t / seconds + from));
  const breath = (1 + wave(3.6 + pace, inhale)) / 2;
  const turns = new Map(pose.turns);
  further(turns, J('chest'), axisTurns(X, -CHEST * breath));
  for (const side of ['left', 'right'] as const) {
    const lift = axisTurns(Z, (side === 'left' ? 1 : -1) * SHOULDERS * breath);
    further(turns, J(`${side}Shoulder`), lift);
    // The arm hangs as it did from the shoulder that lifts it.
    further(turns, J(`${side}UpperArm`), conjugate(lift));
  }
  further(turns, J('head'), axisTurns(Y, HEAD * wave(13 + 2 * slow, turn)));
  // Two slow waves together, so it isn't plainly a rocking from side to side.
  const lean = LEAN * (0.6 * wave(9 + 2 * pace, slow) + 0.4 * wave(16 + 3 * pace, slower));
  return body.lean({ turns, hips: pose.hips }, lean);
}
