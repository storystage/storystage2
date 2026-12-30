/**
 * WP26.4: where a joint is as its object is drawn: a waving hand's sparkles start at the hand, and a
 * block aimed at the hand goes there (#1488).
 *
 * It follows a person's whole pose, an animal's walk in code, and every turn the learner made. It
 * doesn't follow a model's own clips, which only its view can play: there, the joint is where the
 * learner's turns alone put it.
 */
import { jointsOf, skeletonOf } from '@storystage/backstage';
import type { JointName, Quat, StoryClass, Vec3 } from '@storystage/story-api';
import type { Shown } from './actions.ts';
import type { Box } from './hull.ts';
import type { Body } from './humanoid/body.ts';
import { modelTurns, type HumanPose } from './humanoid/pose.ts';
import { restCorrections } from './humanoid/rest.ts';
import { IDENTITY_Q, add, conjugate, length, mul, rotate, sub, unit } from './math.ts';
import type { Rod } from './rods.ts';

type Turns = ReadonlyMap<JointName, Quat>;

export interface JointsNow {
  readonly cls: StoryClass;
  /** Where each joint rests, and which way it faces there, in the model's axes at scale 1. */
  readonly rest: ReadonlyMap<JointName, Vec3>;
  readonly facing: Turns;
  /** What each joint hangs from in the model; as its class's joints do, if not given. */
  readonly parents?: ReadonlyMap<JointName, JointName | null>;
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
export interface Frame {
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
  return swung(now, (joint) => {
    const at = places.get(joint);
    if (!at) return null;
    const turn = mul(model.get(joint) ?? IDENTITY_Q, straight.get(joint) ?? IDENTITY_Q);
    return { at, turn };
  });
}

/**
 * From the joint up: each one above it that has turned swings it round, as far as one that's already
 * `posed`. A person's mouth goes where their head has gone.
 */
function swung(now: JointsNow, posed: Frames = () => null): Frames {
  const { cls, rest, facing, turned, shown } = now;
  const skeleton = skeletonOf(cls);
  const parents =
    now.parents ?? new Map((skeleton ? jointsOf(skeleton) : []).map((d) => [d.id, d.parent]));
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
      const known = posed(above);
      if (known)
        return {
          at: add(known.at, rotate(known.turn, sub(at, pivot))),
          turn: mul(known.turn, turn),
        };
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

/** Where `joint` is, and how it's turned from its rest, in its model's axes at scale 1. */
export function jointNow(joint: JointName, now: JointsNow): Frame | null {
  return frames(now)(joint);
}

/** A joint of an arm, a leg, a finger, a wing or a fin, by its side, and none of a face or a foot. */
const LIMB = /^(left|right|front|back)(?!.*(Eye|Ear|Horn|Bell|Plumage|[Ff]oot|Toe))|^(tail|trunk)/;

/**
 * Which way each joint points at rest, in the model's axes: an arm's, a leg's or a tail's along it,
 * to the joints that hang from it, or on from the one it hangs from; any other's as its model faces.
 * It's what Alice's own models do, whose joints were made to point (S3 measured all 476 characters).
 */
export function jointFronts(
  rest: ReadonlyMap<JointName, Vec3>,
  parents: ReadonlyMap<JointName, JointName | null>,
): Map<JointName, Quat> {
  const fronts = new Map<JointName, Quat>();
  for (const [joint, here] of rest) {
    if (!LIMB.test(joint)) continue;
    const next = [...rest].filter(([j]) => parents.get(j) === joint);
    const above = rest.get(parents.get(joint) ?? ('' as JointName));
    const on = next.reduce((sum, [, p]) => add(sum, sub(p, here)), { x: 0, y: 0, z: 0 });
    const along = length(on) > SAME_PLACE ? on : above ? sub(here, above) : null;
    if (along && length(along) > SAME_PLACE) fronts.set(joint, fromFront(unit(along)!));
  }
  return fronts;
}

/** Joints closer than this, in metres, are in one place. */
const SAME_PLACE = 1e-4;

/** The shortest turn from +Z to `way`; for straight behind, half a turn about +Y. */
function fromFront(way: Vec3): Quat {
  const n = Math.sqrt(2 * (1 + way.z));
  return n < 1e-6 ? { x: 0, y: 1, z: 0, w: 0 } : { x: -way.y / n, y: way.x / n, z: 0, w: n / 2 };
}

/** What small joints a hand, a foot or a head carries with it, and counts as its own skin. */
const CARRIED: readonly (readonly [RegExp, string])[] = [
  [/^(.*)Hand$/, '$1(Thumb|Index|Middle|Ring|Little|Pinky).*'],
  [/^(.*)Foot$/, '$1Toes?\\d*'],
  // Not long hair or a trunk, which hang far below it.
  [
    /^head$/,
    'jaw|jawTip|lowerLip|(left|right)(Eye|Eyelid|Eyebrow|Horn|HornTip|Ear((Middle|Tip)\\d*)?)',
  ],
];

/**
 * A box round the skin a joint moves, as the model rests: a hand's with its fingers, a foot's with
 * its toes, a head's with its face, ears and horns. Null if it moves none.
 */
export function skinBox(
  joint: JointName,
  boxes: ReadonlyMap<JointName | null, Box> | undefined,
): Box | null {
  const small = CARRIED.find(([of]) => of.test(joint));
  const its = small && new RegExp(`^(${joint.replace(...small)})$`);
  const all = [...(boxes ?? [])].flatMap(([j, box]) =>
    j === joint || (j !== null && its?.test(j)) ? [box] : [],
  );
  if (all.length === 0) return null;
  const by = (pick: (...n: number[]) => number, end: 'min' | 'max') => {
    const of = (k: 'x' | 'y' | 'z') => pick(...all.map((box) => box[end][k]));
    return { x: of('x'), y: of('y'), z: of('z') };
  };
  return { min: by(Math.min, 'min'), max: by(Math.max, 'max') };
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
