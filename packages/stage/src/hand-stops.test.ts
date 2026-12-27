/**
 * A hand reaching for somebody stops at their body (the owner's choice, 27 Dec), whoever moves, and
 * never jumps from one picture to the next.
 */
import {
  IDENTITY,
  jointName,
  micros,
  objectId,
  type JointName,
  type Quat,
  type SceneSetup,
  type StageCommand,
  type Vec3,
} from '@storystage/story-api';
import { beforeAll, describe, expect, it } from 'vitest';
import { Body } from './humanoid/body.ts';
import { loadHumanLibrary, type HumanLibrary } from './humanoid/library.ts';
import { modelTurns } from './humanoid/pose.ts';
import { add, axisTurns, length, rotate, sub, v } from './math.ts';
import { loadNavigation, type NavigationMaker } from './navigation.ts';
import type { Rod } from './rods.ts';
import { cmd } from './testing/conformance.ts';
import { Timeline, type Shape } from './timeline.ts';

const PERSON: readonly [string, number, number, number][] = [
  ['hips', 0, 1, 0],
  ['spine', 0, 1.1, 0],
  ['chest', 0, 1.3, 0],
  ['neck', 0, 1.5, 0],
  ['head', 0, 1.6, 0],
  ['leftUpperArm', 0.2, 1.45, 0],
  ['leftLowerArm', 0.5, 1.45, 0],
  ['leftHand', 0.75, 1.45, 0],
  ['rightUpperArm', -0.2, 1.45, 0],
  ['rightLowerArm', -0.5, 1.45, 0],
  ['rightHand', -0.75, 1.45, 0],
  ['leftUpperLeg', 0.1, 0.95, 0],
  ['leftLowerLeg', 0.1, 0.5, 0],
  ['leftFoot', 0.1, 0.08, 0],
  ['rightUpperLeg', -0.1, 0.95, 0],
  ['rightLowerLeg', -0.1, 0.5, 0],
  ['rightFoot', -0.1, 0.08, 0],
];
const J = jointName;
const places = new Map<JointName, Vec3>(PERSON.map(([j, x, y, z]) => [J(j), v(x, y, z)]));
const body = Body.of(places)!;
const rod = (joint: string, from: Vec3, to: Vec3, thick: number): Rod => ({
  ...{ joint: J(joint), from, to },
  ...{ thick, skin: thick },
});
const RODS: Rod[] = [
  rod('hips', v(-0.05, 1, 0), v(0.05, 1, 0), 0.14),
  rod('spine', v(0, 1.05, 0), v(0, 1.2, 0), 0.13),
  rod('chest', v(-0.05, 1.3, 0), v(0.05, 1.3, 0), 0.15),
  rod('neck', v(0, 1.48, 0), v(0, 1.52, 0), 0.06),
  rod('head', v(0, 1.65, 0), v(0, 1.75, 0), 0.1),
  ...[1, -1].flatMap((s) => {
    const side = s > 0 ? 'left' : 'right';
    return [
      rod(`${side}LowerArm`, v(s * 0.5, 1.45, 0), v(s * 0.75, 1.45, 0), 0.04),
      rod(`${side}Hand`, v(s * 0.75, 1.45, 0), v(s * 0.9, 1.45, 0), 0.02),
    ];
  }),
];
/** From its middle to its palm, half way to its arm's. */
const PALM = 0.03;
const box = { min: v(-0.8, 0, -0.2), max: v(0.8, 1.8, 0.2) };
const plain: Shape = { joints: [...places.keys()], box, jointPlaces: places };
const person: Shape = { ...plain, rods: () => RODS };

const [ann, ben, spot, goal] = ['ann', 'ben', 'spot', 'goal'].map(objectId) as [
  ReturnType<typeof objectId>,
  ReturnType<typeof objectId>,
  ReturnType<typeof objectId>,
  ReturnType<typeof objectId>,
];
const ROUND: Quat = axisTurns(v(0, 1, 0), 0.5);

let library: HumanLibrary;
let navigation: NavigationMaker;
beforeAll(async () => {
  [library, navigation] = await Promise.all([loadHumanLibrary(), loadNavigation()]);
});

/** Ann at the middle, facing Ben, who faces her. */
function scene(
  benAt: Vec3,
  shape: Shape,
  commands: StageCommand[],
  goalAt: Vec3 = v(0, 0, 0),
): Timeline {
  const setup: SceneSetup = {
    backdrop: {},
    objects: [
      { id: ann, model: { standIn: 'ann' }, class: 'Biped', transform: IDENTITY },
      {
        id: ben,
        model: { standIn: 'ben' },
        class: 'Biped',
        transform: { ...IDENTITY, position: benAt, rotation: ROUND },
      },
    ],
    camera: { transform: { ...IDENTITY, position: v(0, 1.5, -8) } },
    markers: [
      { id: spot, transform: { ...IDENTITY, position: v(0.2, 1.3, 0.35) } },
      { id: goal, transform: { ...IDENTITY, position: goalAt } },
    ],
  };
  const t = new Timeline();
  t.load(setup, () => shape);
  t.useHumanoids(library, navigation);
  t.schedule(commands);
  return t;
}
const reach = (joint: string | null = 'chest', from = ann, to = ben) =>
  cmd(0, 0.4, {
    ...{ object: from, kind: 'reach', then: 'stay' },
    target: joint ? { object: to, joint: J(joint) } : to,
  });

const jointAt = (t: Timeline, who: typeof ann, joint: string) => {
  const { position, rotation } = t.transform(who);
  return add(position, rotate(rotation, body.places(t.shown(who).human!).get(J(joint))!));
};
/** How far a point is from the skin of somebody's body, upright; less than 0 inside. */
const off = (t: Timeline, who: typeof ann, p: Vec3) => {
  const joints = ['hips', 'spine', 'chest', 'neck', 'head'];
  const at = new Map(joints.map((j) => [j, jointAt(t, who, j)]));
  return Math.min(
    ...RODS.filter((r) => at.has(r.joint!)).map((r) => {
      const move = sub(at.get(r.joint!)!, places.get(r.joint!)!);
      const [a, b] = [add(r.from, move), add(r.to, move)];
      const d = sub(b, a);
      const k = ((p.x - a.x) * d.x + (p.y - a.y) * d.y + (p.z - a.z) * d.z) / length(d) ** 2;
      const s = Math.max(0, Math.min(1, k));
      return length(sub(p, v(a.x + s * d.x, a.y + s * d.y, a.z + s * d.z))) - r.skin;
    }),
  );
};
/** The furthest any joint of Ann's arms goes in a sixtieth of a second, in metres. */
const quickest = (t: Timeline, from: number, to: number) => {
  let most = 0;
  let last: Vec3[] | null = null;
  for (let i = Math.round(from * 60); i <= to * 60; i++) {
    t.seek(micros(i / 60));
    const now = ['leftLowerArm', 'leftHand', 'rightLowerArm', 'rightHand'].map((j) =>
      jointAt(t, ann, j),
    );
    last?.forEach((p, k) => (most = Math.max(most, length(sub(now[k]!, p)))));
    last = now;
  }
  return most;
};
/** In a straight line to the goal, in 2 seconds. */
const go = (who: typeof ann): StageCommand => ({
  ...cmd(0.5, 2.5, { object: who, kind: 'moveTo', target: goal }),
  ...{ seq: 3, style: 'beginAndEndAbruptly' },
});

describe('a hand reaching for somebody', () => {
  it('stops at their chest, with its palm on it', () => {
    const t = scene(v(0, 0, 0.5), person, [reach('chest')]);
    t.seek(micros(0.6));
    const gap = off(t, ben, jointAt(t, ann, 'leftHand'));
    expect(gap).toBeGreaterThan(PALM - 0.02);
    expect(gap).toBeLessThan(PALM + 0.02);
    const hand = modelTurns(t.shown(ann).human!).get(J('leftHand'))!;
    // A palm faces down in a T-pose, and the fingers point out.
    expect(rotate(hand, v(0, -1, 0)).z).toBeGreaterThan(0.8);
    expect(rotate(hand, v(1, 0, 0)).y).toBeGreaterThan(0.5);
  });

  it('went into them before', () => {
    const t = scene(v(0, 0, 0.5), plain, [reach('chest')]);
    t.seek(micros(0.6));
    expect(off(t, ben, jointAt(t, ann, 'leftHand'))).toBeLessThan(-0.05);
  });

  it("goes where it's told if it's for a place, or its own body", () => {
    for (const target of [spot, { object: ann, joint: J('head') }]) {
      const command = cmd(0, 0.4, { object: ann, kind: 'reach', target, then: 'stay' } as never);
      const [now, before] = [person, plain].map((s) => {
        const t = scene(v(0, 0, 0.5), s, [command]);
        t.seek(micros(0.6));
        return t.shown(ann).human!;
      });
      expect(now).toEqual(before);
    }
  });

  it('works when both reach for each other', () => {
    const t = scene(v(0, 0, 0.45), person, [
      reach('chest'),
      { ...reach('chest', ben, ann), seq: 2 } as StageCommand,
    ]);
    t.seek(micros(0.6));
    expect(off(t, ben, jointAt(t, ann, 'leftHand'))).toBeGreaterThan(0);
    expect(off(t, ann, jointAt(t, ben, 'leftHand'))).toBeGreaterThan(0);
  });

  /** Ben's place, who goes, and to where. */
  const runs: readonly [string, Vec3, typeof ann, Vec3][] = [
    ['they go past', v(-1, 0, 0.4), ben, v(1, 0, 0.4)],
    ['they come right up', v(0, 0, 1), ben, v(0, 0, 0)],
    ['they come right through', v(0, 0, 1), ben, v(0, 0, -1)],
    ['it goes past them', v(0, 0, 0.4), ann, v(1, 0, 0)],
    ['it comes right up', v(0, 0, 1), ann, v(0, 0, 1)],
    ['it starts inside them', v(0, 0, 0.05), ben, v(0, 0, 1)],
    ['it leaves from inside them', v(0, 0, 0), ann, v(1, 0, 0)],
  ];
  it.each(runs)("doesn't jump as %s", (_, benAt, who, to) => {
    for (const joint of ['chest', 'head', null]) {
      const [now, before] = [person, plain].map(
        (s) => 60 * quickest(scene(benAt, s, [reach(joint), go(who)], to), 0.4, 2.6),
      );
      // In metres a second. Little quicker than when it went straight in.
      expect(now).toBeLessThan(before! * 1.3 + 0.8);
    }
  });

  it('is never inside them, once its arm has room, as they come right up', () => {
    const t = scene(v(0, 0, 1), person, [reach('chest'), go(ben)], v(0, 0, 0.3));
    for (let i = 30; i <= 160; i++) {
      t.seek(micros(i / 60));
      expect(off(t, ben, jointAt(t, ann, 'leftHand'))).toBeGreaterThan(-0.005);
    }
  });

  describe('who reaches for them too', () => {
    const both = (joint = 'chest') => [
      reach(joint),
      { ...reach(joint, ben, ann), seq: 2 } as StageCommand,
    ];
    /** How far past Ben's middle Ann's hands are, or how far past Ann's middle Ben's are. */
    const past = (t: Timeline, who: typeof ann) => {
      const other = t.transform(who === ann ? ben : ann).position;
      return ['leftHand', 'rightHand'].map(
        (j) => (who === ann ? 1 : -1) * (jointAt(t, who, j).z - other.z),
      );
    };

    it('puts both arms round them, outside them, one pair over the other', () => {
      const t = scene(v(0, 0, 0.32), person, both());
      t.seek(micros(0.6));
      for (const who of [ann, ben])
        for (const far of past(t, who)) expect(far).toBeGreaterThan(0.03);
      for (const joint of ['leftHand', 'rightHand', 'leftLowerArm', 'rightLowerArm']) {
        expect(off(t, ben, jointAt(t, ann, joint))).toBeGreaterThan(0);
        expect(off(t, ann, jointAt(t, ben, joint))).toBeGreaterThan(0);
      }
      // The two of a height: the first of them by name goes over.
      const least = Math.min(jointAt(t, ann, 'leftHand').y, jointAt(t, ann, 'rightHand').y);
      const most = Math.max(jointAt(t, ben, 'leftHand').y, jointAt(t, ben, 'rightHand').y);
      expect(least - most).toBeGreaterThan(0.03);
    });

    it("doesn't if they're too far, or reach for a hand or a face", () => {
      const none = (t: Timeline) => {
        t.seek(micros(0.6));
        for (const far of past(t, ann)) expect(far).toBeLessThan(0);
      };
      none(scene(v(0, 0, 0.9), person, both()));
      none(scene(v(0, 0, 0.32), person, both('head')));
      none(scene(v(0, 0, 0.32), person, [reach('chest')]));
    });

    it.each(runs)("doesn't jump as %s", (_, benAt, who, to) => {
      const now = 60 * quickest(scene(benAt, person, [...both(), go(who)], to), 0.4, 2.6);
      expect(now).toBeLessThan(7);
    });
  });
});
