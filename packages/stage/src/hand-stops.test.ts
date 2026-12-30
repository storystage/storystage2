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
import { add, axisTurns, length, rotate, scale, sub, v } from './math.ts';
import { loadNavigation, type NavigationMaker } from './navigation.ts';
import type { Rod } from './rods.ts';
import { cmd } from './testing/conformance.ts';
import { STAND_IN_BOX, Timeline, type Shape } from './timeline.ts';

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
const FINGERS = (['left', 'right'] as const).map((side) => {
  const s = side === 'left' ? 1 : -1;
  return rod(`${side}IndexProximal`, v(s * 0.8, 1.45, 0), v(s * 0.9, 1.45, 0), 0.02);
});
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
  benSize = 1,
  t = new Timeline(),
): Timeline {
  const setup: SceneSetup = {
    backdrop: {},
    objects: [
      { id: ann, model: { standIn: 'ann' }, class: 'Biped', transform: IDENTITY },
      {
        id: ben,
        model: { standIn: 'ben' },
        class: 'Biped',
        transform: { position: benAt, rotation: ROUND, scale: v(benSize, benSize, benSize) },
      },
    ],
    camera: { transform: { ...IDENTITY, position: v(0, 1.5, -8) } },
    markers: [
      { id: spot, transform: { ...IDENTITY, position: v(0.2, 1.3, 0.35) } },
      { id: goal, transform: { ...IDENTITY, position: goalAt } },
    ],
  };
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

const things = [objectId('cup'), objectId('pot')];
/** Ann picks up a thing at each of these places, then half a second in, the commands start. */
function holding(at: readonly Vec3[], commands: readonly StageCommand[], far = 0.32): Timeline {
  const people = [
    { id: ann, position: v(0, 0, 0), rotation: IDENTITY.rotation },
    { id: ben, position: v(0, 0, far), rotation: ROUND },
  ].map(({ id, ...place }) => ({
    ...{ id, model: { standIn: id }, class: 'Biped' as const },
    transform: { ...IDENTITY, ...place },
  }));
  const held = at.map((position, i) => ({
    ...{ id: things[i]!, model: { standIn: 'thing' }, class: 'Prop' as const },
    transform: { ...IDENTITY, position },
  }));
  const t = new Timeline();
  t.load(
    {
      ...{ backdrop: {}, objects: [...people, ...held], markers: [] },
      camera: { transform: { ...IDENTITY, position: v(0, 1.5, -8) } },
    },
    (o) =>
      o.class === 'Biped' ? person : { joints: [], box: STAND_IN_BOX, jointPlaces: new Map() },
  );
  t.useHumanoids(library, navigation);
  t.schedule([
    ...at.map(
      (_, i) =>
        ({
          ...cmd(0.2 * i, 0.2, { object: ann, kind: 'pickUp', target: things[i]! }),
          seq: 1 + i,
        }) as StageCommand,
    ),
    ...commands.map((c, i) => ({ ...c, start: micros(0.5), seq: 5 + i }) as StageCommand),
  ]);
  return t;
}
const hands = (t: Timeline) => ['leftHand', 'rightHand'].map((j) => jointAt(t, ann, j));

const jointAt = (t: Timeline, who: typeof ann, joint: string, size = 1) => {
  const { position, rotation } = t.transform(who);
  const place = body.places(t.shown(who).human!).get(J(joint))!;
  return add(position, rotate(rotation, scale(place, size)));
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
/** The furthest any joint of Ann's arms goes in one step of `rate` a second, in metres. */
const quickest = (t: Timeline, from: number, to: number, rate = 60) => {
  let most = 0;
  let last: Vec3[] | null = null;
  for (let i = Math.round(from * rate); i <= to * rate; i++) {
    t.seek(micros(i / rate));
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

/** A little to Ann's left, so that her left hand is the nearer one however Ben sways. */
const LEFT = 0.03;

describe('a hand reaching for somebody', () => {
  it('stops at their chest, with its palm on it', () => {
    const t = scene(v(LEFT, 0, 0.5), person, [reach('chest')]);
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
    const t = scene(v(LEFT, 0, 0.5), plain, [reach('chest')]);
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

  it('goes where it did for a thing, one with moving parts, and a stand-in', () => {
    const lid = jointName('lid');
    const chest: Shape = {
      ...{ joints: [lid], box: STAND_IN_BOX, jointPlaces: new Map([[lid, v(0, 0.9, 0)]]) },
      rods: () => [
        { joint: null, from: v(0, 0.2, 0), to: v(0, 0.6, 0), thick: 0.2, skin: 0.25 },
        { joint: lid, from: v(0, 0.9, 0), to: v(0, 0.9, 0), thick: 0.1, skin: 0.2 },
      ],
    };
    const block: Shape = { joints: [], box: STAND_IN_BOX, jointPlaces: new Map() };
    const poses = (thing: Shape, command: Omit<StageCommand, 'seq'>, hand: Shape) => {
      const t = new Timeline();
      const box = { id: ben, model: { standIn: 'box' }, class: 'Prop' as const };
      t.load(
        {
          backdrop: {},
          objects: [
            { id: ann, model: { standIn: 'ann' }, class: 'Biped', transform: IDENTITY },
            { ...box, transform: { ...IDENTITY, position: v(0.1, 0.4, 0.5) } },
          ],
          camera: { transform: { ...IDENTITY, position: v(0, 1.5, -8) } },
          markers: [],
        },
        (o) => (o.id === ann ? hand : thing),
      );
      t.useHumanoids(library, navigation);
      t.schedule([{ ...command, seq: 1 } as StageCommand]);
      return [0.2, 0.6, 1.5].map((at) => {
        t.seek(micros(at));
        return t.shown(ann).human;
      });
    };
    const kinds = [
      reach(null),
      reach('lid'),
      cmd(0, 1, { object: ann, kind: 'pickUp', target: ben }),
    ];
    const still: Shape = {
      ...{ joints: [lid], box: STAND_IN_BOX },
      jointPlaces: chest.jointPlaces,
    };
    for (const command of kinds) {
      const before = poses(still, command, plain);
      expect(poses(chest, command, person)).toEqual(before);
    }
    expect(poses(block, reach(null), person)).toEqual(poses(block, reach(null), plain));
  });

  describe('with a full hand', () => {
    const cup = things[0]!;
    const left = v(0.3, 1, 0.3);
    const right = v(-0.3, 1, 0.3);
    /** How far each of Ann's hands goes from when she holds something to when she's reached. */
    const moves = (t: Timeline) => {
      t.seek(micros(0.49));
      const before = hands(t);
      t.seek(micros(1.2));
      return hands(t).map((p, i) => length(sub(p, before[i]!)));
    };

    it('reaches with the other, whichever is nearer', () => {
      for (const [at, full] of [
        [left, 0],
        [right, 1],
      ] as const) {
        const moved = moves(holding([at], [reach('chest')], 0.6));
        expect(moved[full]).toBeLessThan(0.02);
        expect(moved[1 - full]).toBeGreaterThan(0.1);
      }
    });

    it('reaches with the nearer, as it always did, if both are full', () => {
      const t = holding([left, right], [reach('chest')], 0.6);
      const moved = moves(t);
      expect(moved.filter((m) => m > 0.1)).toHaveLength(1);
      expect(moved.filter((m) => m < 0.02)).toHaveLength(1);
      expect(
        t
          .current()
          .get(ann)!
          .body!.holding.map((h) => h.hand)
          .sort(),
      ).toEqual(['left', 'right']);
    });

    it('brings the other to a joint of the full hand, or to what it holds', () => {
      const targets = [cup, { object: ann, joint: J('leftHand') }];
      for (const target of targets) {
        const command = cmd(0, 0.4, { object: ann, kind: 'reach', then: 'stay', target });
        const moved = moves(holding([left], [command], 0.6));
        expect(moved[0]).toBeLessThan(0.02);
        expect(moved[1]).toBeGreaterThan(0.1);
      }
    });

    it('still turns when a block turns it', () => {
      const turn = cmd(0, 0.2, {
        ...{ object: ann, kind: 'joint', joint: J('leftHand') },
        ...{ axis: v(1, 0, 0), turns: 0.2 },
      });
      const turned = (more: StageCommand[]) => {
        const t = holding([left], [reach('chest'), ...more], 0.6);
        t.seek(micros(1.2));
        return modelTurns(t.shown(ann).human!).get(J('leftHand'))!;
      };
      const joints = holding([left], [reach('chest'), turn], 0.6);
      joints.seek(micros(1.2));
      expect(joints.current().get(ann)!.joints.get(J('leftHand'))!.x).toBeCloseTo(
        axisTurns(v(1, 0, 0), 0.2).x,
        5,
      );
      expect(turned([turn])).toEqual(turned([]));
    });

    it('stops, though it has only fingers, or an arm with no hand drawn', () => {
      const without = (gone: RegExp): Shape => ({
        ...plain,
        rods: () => [...RODS, ...FINGERS].filter((r) => !gone.test(r.joint ?? '')),
      });
      for (const shape of [without(/Hand$/), without(/(Hand|Proximal)$/)]) {
        const t = scene(v(0, 0, 0.45), shape, [reach('chest')]);
        t.seek(micros(0.6));
        expect(off(t, ben, jointAt(t, ann, 'leftHand'))).toBeGreaterThan(0.015);
      }
    });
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
    // On the side of the hand that reaches: across their neck, it can jump (spec 17).
    ['it leaves from inside them', v(LEFT, 0, 0), ann, v(1, 0, 0)],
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

    it('is the same however its moment is reached, as one of them goes off part way', () => {
      const film = () => scene(v(0, 0, 0.32), person, [...both(), go(ben)], v(0, 0, 1.5));
      const look = (t: Timeline, frame: number) => {
        t.seek(micros(frame / 30));
        return [ann, ben].map((who) => [t.shown(who).human, t.transform(who)]);
      };
      const frames = Array.from({ length: 84 }, (_, i) => i);
      // Played through, as Rehearse and the check do.
      const played = film();
      const seen = frames.map((i) => look(played, i));
      // Backwards, and one at a time in a film just opened, as an export or a still may.
      const back = film();
      for (const i of [...frames].reverse()) expect(look(back, i)).toEqual(seen[i]);
      for (const i of [3, 13, 18, 24, 40, 80]) expect(look(film(), i)).toEqual(seen[i]);
    });

    describe('worked out once for each moment', () => {
      const both = () => [reach('chest'), { ...reach('chest', ben, ann), seq: 2 }];
      const near = v(0, 0, 0.32);
      const now = (t: Timeline) => [t.shown(ann).human!.turns, t.shown(ben).human!.turns];

      it('is worked out again when something changes and the time stays', () => {
        const paused = scene(near, person, both());
        paused.seek(micros(1));
        const before = now(paused);
        // As a learner moves, resizes and bends somebody while it's paused.
        const change = {
          transform: { position: v(0.03, 0, 0.36), rotation: ROUND, scale: v(0.9, 0.9, 0.9) },
          joints: { [J('chest')]: axisTurns(v(1, 0, 0), 0.04) },
        };
        paused.setObject(ben, change);
        const fresh = scene(near, person, both());
        fresh.setObject(ben, change);
        fresh.seek(micros(1));
        expect(now(paused)).toEqual(now(fresh));
        expect(now(paused)).not.toEqual(before);
        // Another block at the same moment, then another model.
        const shrug = {
          ...cmd(0.5, 0.2, { object: ben, kind: 'gesture', gesture: 'shrug' }),
          seq: 3,
        };
        for (const t of [paused, fresh]) t.schedule([shrug as StageCommand]);
        fresh.seek(micros(1.2));
        fresh.seek(micros(1));
        expect(now(paused)).toEqual(now(fresh));
        const wide = RODS.map((r) => ({ ...r, thick: r.thick * 1.3, skin: r.skin * 1.3 }));
        const other = { ...person, rods: () => wide };
        const reloaded = scene(near, other, both(), v(0, 0, 0), 1, paused);
        const wider = scene(near, other, both());
        for (const t of [reloaded, wider]) t.seek(micros(1));
        expect(now(reloaded)).toEqual(now(wider));
        expect(now(wider)).not.toEqual(before);
      });

      it('is right for any moment asked about, in any order', () => {
        const times = [0.1, 0.3, 0.9, 1.4].map(micros);
        const played = scene(near, person, both());
        const wanted = times.map((at) => (played.seek(at), now(played)));
        const asked = scene(near, person, both());
        for (const i of [3, 0, 2, 1, 0, 3]) {
          asked.seek(times[i]!);
          expect(now(asked)).toEqual(wanted[i]);
        }
      });
    });

    it.each([0.45, 0.7])('goes round somebody %s times their size, and they round it', (size) => {
      const t = scene(v(0, 0, 0.3), person, both(), v(0, 0, 0), size);
      t.seek(micros(0.6));
      for (const joint of ['leftHand', 'rightHand', 'leftLowerArm', 'rightLowerArm'])
        expect(off(t, ann, jointAt(t, ben, joint, size))).toBeGreaterThan(-0.005);
      const [left, right] = ['leftHand', 'rightHand'].map((j) => jointAt(t, ben, j, size));
      // One hand each side, and no higher than its arms easily lift, but not below the hips.
      expect(Math.abs(left!.x - right!.x)).toBeGreaterThan(0.1);
      expect(Math.max(left!.y, right!.y)).toBeLessThan(Math.max(1.45 * size, 0.85) + 0.15);
    });

    it('goes round with its free arm only, if it holds something', () => {
      const t = holding([v(-0.3, 1, 0.3)], both());
      t.seek(micros(0.49));
      const [arms, cup] = [hands(t), t.transform(things[0]!).position];
      const full = length(sub(arms[0]!, cup)) < length(sub(arms[1]!, cup)) ? 0 : 1;
      t.seek(micros(1.2));
      const after = hands(t);
      // What it holds stays in its hand, and its other hand is round their back.
      expect(length(sub(after[full]!, arms[full]!))).toBeLessThan(0.02);
      expect(after[1 - full]!.z - t.transform(ben).position.z).toBeGreaterThan(0.03);
    });

    it.each(runs)("doesn't jump as %s", (_, benAt, who, to) => {
      const t = scene(benAt, person, [...both(), go(who)], to);
      const step = quickest(t, 0.4, 2.6);
      // In metres a second: quick, as they pass, but not out of nowhere.
      expect(60 * step).toBeLessThan(8);
      // A jump is as long however short the steps are. A quick move is about a quarter as long.
      expect(quickest(t, 0.4, 2.6, 240)).toBeLessThan(0.5 * step);
    });
  });
});
