/**
 * WP26.4: where a joint is as its object is drawn, for the particles it gives out: a waving hand's
 * sparkles start at the hand. (A joint as a target rests where the model has it: `timeline.ts`.)
 *
 * It follows a person's whole pose, an animal's walk in code, and every turn the learner made. It
 * doesn't follow a model's own clips, which only its view can play: there, the joint is where the
 * learner's turns alone put it.
 */
import { JOINT_MAP, skeletonOf } from '@storystage/backstage';
import type { JointName, Quat, StoryClass, Vec3 } from '@storystage/story-api';
import type { Shown } from './actions.ts';
import type { Body } from './humanoid/body.ts';
import { modelTurns, type HumanPose } from './humanoid/pose.ts';
import { restCorrections } from './humanoid/rest.ts';
import { IDENTITY_Q, add, conjugate, mul, rotate, sub } from './math.ts';
import type { Rod } from './rods.ts';

type Turns = ReadonlyMap<JointName, Quat>;

export interface JointsNow {
  readonly cls: StoryClass;
  /** Where each joint rests, and which way it faces there, in the model's axes at scale 1. */
  readonly rest: ReadonlyMap<JointName, Vec3>;
  readonly facing: Turns;
  /** The learner's turns so far, each in the joint's own axes. */
  readonly turned: Turns;
  readonly body: Body | null;
  readonly shown: Shown;
}

/** A turn in a joint's own axes, in the model's. */
const inModel = (facing: Quat, turn: Quat) => mul(facing, mul(turn, conjugate(facing)));

/** A person's whole pose with the learner's own turns on it, or null for anything else. */
function wholePose({ rest, facing, turned, body, shown }: JointsNow): HumanPose | null {
  if (!body || !shown.human) return null;
  const straight = restCorrections(rest);
  const turns = new Map(shown.human.turns);
  for (const [j, turn] of turned) {
    const f = mul(straight.get(j) ?? IDENTITY_Q, facing.get(j) ?? IDENTITY_Q);
    turns.set(j, mul(turns.get(j) ?? IDENTITY_Q, inModel(f, turn)));
  }
  return { turns, hips: shown.human.hips };
}

/** The joint that a worn pair of wings goes with: the highest of these that the wearer has. */
const BACK = ['upperChest', 'chest', 'spine'] as JointName[];

/**
 * Where a person's upper back is in its model's axes, at scale 1, and how far it has turned from
 * a T-pose; null for anyone the stage doesn't pose.
 */
export function backNow(now: JointsNow): { position: Vec3; rotation: Quat } | null {
  const pose = wholePose(now);
  const joint = BACK.find((j) => now.rest.has(j));
  if (!pose || !joint) return null;
  const position = now.body!.places(pose).get(joint);
  return position ? { position, rotation: modelTurns(pose).get(joint)! } : null;
}

/** Where a joint is, and how it's turned from its rest, in its model's axes at scale 1. */
interface Frame {
  readonly at: Vec3;
  readonly turn: Quat;
}

type Frames = (joint: JointName) => Frame | null;
/** Two people hugging ask for each other's joints several times a frame. */
const known = new WeakMap<JointsNow, Frames>();

/** Where each joint is, worked out as it's asked for. */
function frames(now: JointsNow): Frames {
  let all = known.get(now);
  if (!all) known.set(now, (all = placed(now)));
  return all;
}

function placed(now: JointsNow): Frames {
  const pose = wholePose(now);
  if (!pose) return swung(now);
  const straight = restCorrections(now.rest);
  const places = now.body!.places(pose);
  const model = modelTurns(pose);
  return (joint) => {
    const at = places.get(joint);
    if (!at) return swung(now)(joint);
    const turn = mul(model.get(joint) ?? IDENTITY_Q, straight.get(joint) ?? IDENTITY_Q);
    return { at, turn };
  };
}

/** From the joint up: each one above it that has turned swings it round. */
function swung(now: JointsNow): Frames {
  const { cls, rest, facing, turned, shown } = now;
  const skeleton = skeletonOf(cls);
  const parents = new Map((skeleton ? JOINT_MAP[skeleton] : []).map((d) => [d.id, d.parent]));
  return (joint) => {
    const here = rest.get(joint);
    if (!here) return null;
    let at = here;
    let turn = IDENTITY_Q;
    const seen = new Set<JointName>();
    for (let above: JointName | null = joint; above; above = parents.get(above) ?? null) {
      if (seen.has(above)) break;
      seen.add(above);
      const pivot = rest.get(above);
      if (!pivot) continue;
      const own = turned.get(above);
      const coded = shown.turns?.get(above);
      if (!own && !coded) continue;
      const by = mul(
        coded ?? IDENTITY_Q,
        own ? inModel(facing.get(above) ?? IDENTITY_Q, own) : IDENTITY_Q,
      );
      at = add(pivot, rotate(by, sub(at, pivot)));
      turn = mul(by, turn);
    }
    return { at, turn };
  };
}

/** Where `joint` is in its model's axes, at scale 1. */
export function jointNow(joint: JointName, now: JointsNow): Vec3 | null {
  return frames(now)(joint)?.at ?? null;
}

/** A model's rods as its joints are now, in its axes at scale 1. */
export function rodsNow(rods: readonly Rod[], now: JointsNow): Rod[] {
  const frame = frames(now);
  return rods.flatMap((rod) => {
    if (rod.joint === null) return [rod];
    const rest = now.rest.get(rod.joint);
    const f = frame(rod.joint);
    if (!rest || !f) return [];
    const place = (p: Vec3) => add(f.at, rotate(f.turn, sub(p, rest)));
    return [{ ...rod, from: place(rod.from), to: place(rod.to) }];
  });
}
