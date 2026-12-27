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

/** Where `joint` is in its model's axes, at scale 1. */
export function jointNow(joint: JointName, now: JointsNow): Vec3 | null {
  const { rest, facing, turned, body, shown } = now;
  const pose = wholePose(now);
  const posed = pose && body!.places(pose).get(joint);
  if (posed) return posed;
  const here = rest.get(joint);
  if (!here) return null;
  const skeleton = skeletonOf(now.cls);
  const parents = new Map((skeleton ? JOINT_MAP[skeleton] : []).map((d) => [d.id, d.parent]));
  // From the joint up: each one above it that has turned swings it round.
  let at = here;
  const seen = new Set<JointName>([joint]);
  for (let above = parents.get(joint) ?? null; above; above = parents.get(above) ?? null) {
    if (seen.has(above)) break;
    seen.add(above);
    const pivot = rest.get(above);
    if (!pivot) continue;
    const own = turned.get(above);
    const coded = shown.turns?.get(above);
    if (!own && !coded) continue;
    const turn = mul(
      coded ?? IDENTITY_Q,
      own ? inModel(facing.get(above) ?? IDENTITY_Q, own) : IDENTITY_Q,
    );
    at = add(pivot, rotate(turn, sub(at, pivot)));
  }
  return at;
}
