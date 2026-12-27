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
import { modelTurns } from './humanoid/pose.ts';
import { restCorrections } from './humanoid/rest.ts';
import { IDENTITY_Q, add, conjugate, mul, rotate, sub } from './math.ts';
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

/** Where a joint is, and how it's turned from its rest, in its model's axes at scale 1. */
export interface Frame {
  readonly at: Vec3;
  readonly turn: Quat;
}

/** Where each joint is, worked out as it's asked for. */
function frames(now: JointsNow): (joint: JointName) => Frame | null {
  const { cls, rest, facing, turned, body, shown } = now;
  if (body && shown.human) {
    const straight = restCorrections(rest);
    const turns = new Map(shown.human.turns);
    for (const [j, turn] of turned) {
      const f = mul(straight.get(j) ?? IDENTITY_Q, facing.get(j) ?? IDENTITY_Q);
      turns.set(j, mul(turns.get(j) ?? IDENTITY_Q, inModel(f, turn)));
    }
    const pose = { turns, hips: shown.human.hips };
    const places = body.places(pose);
    const model = modelTurns(pose);
    const posed = (joint: JointName): Frame | null => {
      const at = places.get(joint);
      if (!at) return null;
      const turn = mul(model.get(joint) ?? IDENTITY_Q, straight.get(joint) ?? IDENTITY_Q);
      return { at, turn };
    };
    return swung(cls, now, posed);
  }
  return swung(cls, now);
}

/**
 * From the joint up: each one above it that has turned swings it round, as far as one that's already
 * `posed`. A person's mouth goes where their head has gone.
 */
function swung(
  cls: StoryClass,
  now: JointsNow,
  posed: (joint: JointName) => Frame | null = () => null,
): (joint: JointName) => Frame | null {
  const { rest, facing, turned, shown } = now;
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
