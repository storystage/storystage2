import {
  IDENTITY,
  jointName,
  micros,
  objectId,
  type JointName,
  type Quat,
  type SceneSetup,
  type StageCommand,
  type Transform,
  type Vec3,
} from '@storystage/story-api';
import { beforeAll, describe, expect, it } from 'vitest';
import { Body } from './humanoid/body.ts';
import { loadHumanLibrary, type HumanLibrary } from './humanoid/library.ts';
import { modelTurns } from './humanoid/pose.ts';
import { add, conjugate, length, mul, rotate, sub, v } from './math.ts';
import { loadNavigation, type NavigationMaker } from './navigation.ts';
import { cmd } from './testing/conformance.ts';
import { STAND_IN_BOX, Timeline, type Shape } from './timeline.ts';

/** Where a small person's joints rest, facing +Z with +X on its left. */
const joints = (more: readonly [string, number, number, number][] = []) =>
  new Map<JointName, Vec3>(
    (
      [
        ['hips', 0, 1, 0],
        ['spine', 0, 1.1, 0],
        ['chest', 0, 1.3, 0],
        ...more,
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
      ] as const
    ).map(([j, x, y, z]) => [jointName(j), v(x, y, z)]),
  );
const person = (places = joints()): Shape => ({
  joints: [...places.keys()],
  box: { min: v(-0.8, 0, -0.2), max: v(0.8, 1.8, 0.2) },
  jointPlaces: places,
});
const left = jointName('leftWingShoulder');
const right = jointName('rightWingShoulder');
const TIP = v(0.8, 0.3, 0);
const wings: Shape = {
  joints: [jointName('spineBase'), left, right],
  box: { min: v(-0.8, -0.3, -0.2), max: v(0.8, 0.5, 0) },
  jointPlaces: new Map([
    [left, v(0.02, 0, 0)],
    [right, v(-0.02, 0, 0)],
  ]),
};
const plain: Shape = { joints: [], box: STAND_IN_BOX, jointPlaces: new Map() };

const ann = objectId('ann');
const bob = objectId('bob');
const pair = objectId('wings');
const boat = objectId('boat');
const ON_BACK = v(0, 1.35, -0.12);
const at = (position: Vec3): Transform => ({ ...IDENTITY, position });
const scene = (vehicle: typeof ann | null = ann): SceneSetup => ({
  backdrop: {},
  objects: [
    { id: ann, model: { standIn: 'ann' }, class: 'Biped', transform: IDENTITY },
    { id: bob, model: { standIn: 'bob' }, class: 'Biped', transform: at(v(3, 0, 0)) },
    { id: boat, model: { standIn: 'boat' }, class: 'Transport', transform: at(v(0, 0, 5)) },
    {
      id: pair,
      model: { standIn: 'wings' },
      class: 'Flyer',
      transform: at(ON_BACK),
      ...(vehicle ? { vehicle } : {}),
    },
  ],
  camera: { transform: at(v(0, 1.5, -8)) },
  markers: [],
});

let library: HumanLibrary;
let navigation: NavigationMaker;
beforeAll(async () => {
  [library, navigation] = await Promise.all([loadHumanLibrary(), loadNavigation()]);
});
const timeline = (commands: StageCommand[], setup = scene(), wearer = person()) => {
  const t = new Timeline();
  t.load(setup, (o) => (o.id === pair ? wings : o.class === 'Biped' ? wearer : plain));
  t.useHumanoids(library, navigation);
  t.schedule(commands);
  return t;
};
/** The learner bends someone over from the waist, `turns` of the way round, over `long` seconds. */
const bend = (start: number, long: number, turns = 0.2, object = ann) =>
  cmd(start, long, { object, kind: 'joint', joint: jointName('spine'), axis: v(1, 0, 0), turns });
const seek = (t: Timeline, seconds: number) => {
  t.seek(micros(seconds));
  return t.drawn(pair);
};
/** Ann's chest in the scene, by her own pose with the spine's turn on it. */
const chest = (t: Timeline, joint = 'chest', wearer = person()) => {
  const spine = jointName('spine');
  const pose = t.shown(ann).human!;
  const turns = new Map(pose.turns);
  const bent = t.current().get(ann)!.joints.get(spine);
  if (bent) turns.set(spine, mul(turns.get(spine) ?? IDENTITY.rotation, bent));
  const whole = { turns, hips: pose.hips };
  const { position, rotation, scale } = t.transform(ann);
  const p = Body.of(wearer.jointPlaces)!.places(whole).get(jointName(joint))!;
  return {
    position: add(position, rotate(rotation, v(p.x * scale.x, p.y * scale.y, p.z * scale.z))),
    rotation: mul(rotation, modelTurns(whole).get(jointName(joint))!),
  };
};
interface Place {
  readonly position: Vec3;
  readonly rotation: Quat;
}
/** Where the wings are from the chest, which mustn't change while they're worn. */
const from = (chestNow: Place, wingsNow: Place) => ({
  position: rotate(conjugate(chestNow.rotation), sub(wingsNow.position, chestNow.position)),
  rotation: mul(conjugate(chestNow.rotation), wingsNow.rotation),
});
/** The same, `seconds` in. */
const wornAt = (t: Timeline, seconds: number) => {
  const now = seek(t, seconds);
  return from(chest(t), now);
};
const near = (a: Place, b: Place, digits = 9) => {
  expect(length(sub(a.position, b.position))).toBeCloseTo(0, digits);
  const { x, y, z, w } = mul(conjugate(a.rotation), b.rotation);
  expect(Math.hypot(x, y, z)).toBeCloseTo(0, digits);
  expect(Math.abs(w)).toBeCloseTo(1, digits);
};

describe("worn wings on their wearer's body", () => {
  it('stay on the back of someone who bends, sits, lies down, waves and walks', () => {
    const t = timeline([
      bend(1, 1),
      bend(3, 1, -0.2),
      cmd(4, 1, { object: ann, kind: 'posture', posture: 'sit' }),
      cmd(6, 1, { object: ann, kind: 'posture', posture: 'lie' }),
      cmd(8, 1, { object: ann, kind: 'posture', posture: 'stand' }),
      cmd(10, 2, { object: ann, kind: 'gesture', gesture: 'wave' }),
      cmd(12, 3, { object: ann, kind: 'walk', to: bob, gait: 'walk' }),
    ]);
    const start = seek(t, 0);
    near(start, at(ON_BACK));
    const worn = from(chest(t), start);
    let lowest = Infinity;
    for (let s = 0; s <= 16; s += 0.25) {
      const now = seek(t, s);
      near(from(chest(t), now), worn);
      lowest = Math.min(lowest, now.position.y);
    }
    expect(lowest).toBeLessThan(0.6);
  });

  it('stay where they were put when put on in the middle of a bow, played or sought (S1)', () => {
    const commands = [
      bend(0, 2),
      cmd(1, 0, { object: pair, kind: 'vehicle', vehicle: ann }),
      bend(4, 1, -0.2),
    ];
    const played = timeline(commands, scene(null));
    near(seek(played, 0.999), at(ON_BACK));
    // Nothing jumps as they're put on, and from then on they go with the back.
    near(seek(played, 1), at(ON_BACK));
    const worn = wornAt(played, 1);
    const end: Place[] = [];
    for (let s = 1; s <= 6; s += 0.125) end.push(seek(played, s));
    near(wornAt(played, 2), worn);
    near(wornAt(played, 6), worn);
    // Straight past the end of the bow, on a timeline that has shown nothing of it.
    for (const s of [6, 2, 1.5]) {
      const sought = timeline(commands, scene(null));
      near(seek(sought, s), end[(s - 1) * 8]!);
    }
  });

  it('beat about the bent back, not about the scene (S1)', () => {
    const across = (bent: boolean) => {
      const t = timeline([
        ...(bent ? [bend(0, 0, 0.25)] : []),
        cmd(1, 4, { object: ann, kind: 'translate', by: v(4, 0, 0), space: 'scene' }),
      ]);
      const tips: Vec3[] = [];
      for (let s = 2; s <= 4; s += 0.05) {
        const { position, rotation } = seek(t, s);
        const turn = t.shown(pair).turns!.get(left)!;
        const back = chest(t);
        const tip = add(position, rotate(mul(rotation, turn), TIP));
        tips.push(rotate(conjugate(back.rotation), sub(tip, back.position)));
      }
      return tips;
    };
    const upright = across(false);
    const bent = across(true);
    expect(
      Math.max(...upright.map((p) => p.y)) - Math.min(...upright.map((p) => p.y)),
    ).toBeGreaterThan(0.2);
    // The same beat, as the back feels it, but for how the wings sat on it to begin with.
    const start = upright.map((p, i) => length(sub(p, bent[i]!)));
    expect(Math.max(...start)).toBeLessThan(1e-6);
  });

  it('stay where they are as they come off in a bow, or go on to somebody else', () => {
    for (const vehicle of [null, bob]) {
      const t = timeline([
        bend(0, 1),
        cmd(2, 0, { object: pair, kind: 'vehicle', vehicle }),
        bend(3, 1, 0.1, bob),
      ]);
      const before = seek(t, 1.999999);
      near(seek(t, 2), before, 4);
      const moved = length(sub(seek(t, 4).position, seek(t, 2).position));
      if (vehicle) expect(moved).toBeGreaterThan(0.1);
      else expect(moved).toBeCloseTo(0, 9);
    }
  });

  it("aren't moved by getting on again, or by a ride that would loop", () => {
    for (const again of [
      cmd(2, 0, { object: pair, kind: 'vehicle', vehicle: ann }),
      cmd(2, 0, { object: ann, kind: 'vehicle', vehicle: pair }),
    ]) {
      const [with_, without] = [
        timeline([bend(0, 1), again, bend(3, 1)]),
        timeline([bend(0, 1), bend(3, 1)]),
      ];
      for (const s of [1, 2, 3.5, 5]) near(seek(with_, s), seek(without, s));
    }
  });

  it('go with the highest part of the back there is, at the size of whoever wears them', () => {
    const tall = joints([['upperChest', 0, 1.4, 0]]);
    const setup = scene();
    const big = {
      ...setup,
      objects: setup.objects.map((o) =>
        o.id === ann ? { ...o, transform: { ...IDENTITY, scale: v(2, 2, 2) } } : o,
      ),
    };
    const t = timeline([bend(0, 1)], big, person(tall));
    seek(t, 0);
    const worn = from(chest(t, 'upperChest', person(tall)), t.drawn(pair));
    seek(t, 2);
    near(from(chest(t, 'upperChest', person(tall)), t.drawn(pair)), worn);
  });

  it('follow a wearer in a boat, and leave looking and reaching out of it', () => {
    const quiet = [
      cmd(0, 0, { object: ann, kind: 'vehicle', vehicle: boat }),
      cmd(1, 2, { object: boat, kind: 'translate', by: v(3, 0, 0), space: 'scene' }),
      bend(1, 1),
    ];
    const t = timeline(quiet);
    const busy = timeline([
      ...quiet,
      cmd(1, 1, { object: ann, kind: 'lookAt', target: bob }),
      cmd(1, 1, { object: ann, kind: 'reach', target: bob, then: 'stay' }),
    ]);
    seek(t, 0);
    const worn = from(chest(t), t.drawn(pair));
    for (const s of [1.5, 2, 4]) {
      seek(t, s);
      near(from(chest(t), t.drawn(pair)), worn);
      near(seek(busy, s), t.drawn(pair));
    }
  });

  it('change only the picture: everything else is where it was, and so is what blocks are told', () => {
    const t = timeline([bend(0, 1)]);
    seek(t, 2);
    near(t.transform(pair), at(ON_BACK));
    expect(length(sub(t.drawn(pair).position, ON_BACK))).toBeGreaterThan(0.1);
    for (const id of [ann, bob, boat]) expect(t.drawn(id)).toEqual(t.transform(id));
    const told = t.answer({ kind: 'transform', object: pair, at: micros(2) }, () => false);
    near((told as { value: Transform }).value, at(ON_BACK));
  });

  it('leave a bird on a shoulder, and wings on something with no body, as they were', () => {
    const bird: Shape = { ...wings, joints: [...wings.joints, jointName('head')] };
    const t = new Timeline();
    t.load(scene(), (o) => (o.id === pair ? bird : o.class === 'Biped' ? person() : plain));
    t.useHumanoids(library, navigation);
    t.schedule([bend(0, 1)]);
    near(seek(t, 2), at(ON_BACK));
    const onBoat = timeline([], scene(boat));
    near(seek(onBoat, 2), at(ON_BACK));
  });
});
