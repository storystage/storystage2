import {
  IDENTITY,
  jointName,
  micros,
  objectId,
  type JointName,
  type SceneSetup,
  type Transform,
  type Vec3,
} from '@storystage/story-api';
import { beforeAll, describe, expect, it } from 'vitest';
import { Body } from './humanoid/body.ts';
import { loadHumanLibrary, type HumanLibrary } from './humanoid/library.ts';
import { modelTurns } from './humanoid/pose.ts';
import { add, axisTurns, rotate, v } from './math.ts';
import { loadNavigation, type NavigationMaker } from './navigation.ts';
import { cmd } from './testing/conformance.ts';
import { STAND_IN_BOX, Timeline, type Shape } from './timeline.ts';

/** Where a small person's joints rest, facing +Z with +X on its left, as `tinyHumanUrl`'s do. */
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
const places = new Map<JointName, Vec3>(PERSON.map(([j, x, y, z]) => [jointName(j), v(x, y, z)]));
const person: Shape = {
  joints: [...places.keys()],
  box: { min: v(-0.8, 0, -0.2), max: v(0.8, 1.8, 0.2) },
  jointPlaces: places,
};

const ann = objectId('ann');
const wall = objectId('wall');
const spot = objectId('spot');
const at = (x: number, y = 0, z = 0): Transform => ({ ...IDENTITY, position: { x, y, z } });
const scene: SceneSetup = {
  backdrop: {},
  objects: [
    { id: ann, model: { standIn: 'ann' }, class: 'Biped', transform: at(-3) },
    // A block stretched into a wall 4 m long.
    {
      id: wall,
      model: { standIn: 'wall' },
      class: 'Prop',
      transform: { ...at(0), scale: v(2, 2, 8) },
    },
  ],
  camera: { transform: at(0, 1.5, -8) },
  markers: [{ id: spot, transform: at(3) }],
};

let library: HumanLibrary;
let navigation: NavigationMaker;
beforeAll(async () => {
  [library, navigation] = await Promise.all([loadHumanLibrary(), loadNavigation()]);
});

function timeline() {
  const t = new Timeline();
  t.load(scene, (o) =>
    o.id === ann ? person : { joints: [], box: STAND_IN_BOX, jointPlaces: new Map() },
  );
  t.useHumanoids(library, navigation);
  return t;
}
const where = (t: Timeline) => t.transform(ann).position;
const body = Body.of(places)!;
/** A joint's place in the scene, as the timeline poses it. */
const jointAt = (t: Timeline, joint: string) => {
  const pose = t.shown(ann).human!;
  const { position, rotation } = t.transform(ann);
  return add(position, rotate(rotation, body.places(pose).get(jointName(joint))!));
};

describe('walking', () => {
  it('goes round a wall, at a walking pace, and stops where it was going', () => {
    const t = timeline();
    const seconds = t.answer(
      {
        kind: 'naturalDuration',
        action: { object: ann, kind: 'walk', to: spot, gait: 'walk' },
        at: 0,
      },
      () => false,
    ).value as number;
    // Further than straight across, and at about a person's walking pace.
    expect(seconds).toBeGreaterThan(micros(6 / 2));
    t.schedule([cmd(0, seconds / 1e6, { object: ann, kind: 'walk', to: spot, gait: 'walk' })]);
    for (let s = 0; s <= seconds; s += micros(0.25)) {
      t.seek(s);
      const p = where(t);
      // Never through the wall (1 m thick, 4 m long).
      expect(Math.abs(p.x) < 0.5 && Math.abs(p.z) < 2).toBe(false);
    }
    t.seek(seconds);
    expect(where(t).x).toBeCloseTo(3, 1);
    expect(where(t).z).toBeCloseTo(0, 1);
  });

  it('swings its legs as it goes, and runs faster than it walks', () => {
    const t = timeline();
    const walk = t.answer(
      {
        kind: 'naturalDuration',
        action: { object: ann, kind: 'walk', to: spot, gait: 'walk' },
        at: 0,
      },
      () => false,
    ).value as number;
    const run = t.answer(
      {
        kind: 'naturalDuration',
        action: { object: ann, kind: 'walk', to: spot, gait: 'run' },
        at: 0,
      },
      () => false,
    ).value as number;
    expect(run).toBeLessThan(walk * 0.7);
    t.schedule([cmd(0, walk / 1e6, { object: ann, kind: 'walk', to: spot, gait: 'walk' })]);
    const feet = [];
    for (const s of [0.4, 0.6, 0.8, 1.0]) {
      t.seek(micros(s));
      feet.push(jointAt(t, 'leftFoot').z - where(t).z);
    }
    expect(Math.max(...feet) - Math.min(...feet)).toBeGreaterThan(0.05);
  });
});

describe('ways of going (Story API 0.14.0)', () => {
  const natural = (t: Timeline, way?: string, gait: 'walk' | 'run' = 'walk') =>
    t.answer(
      {
        kind: 'naturalDuration',
        action: { object: ann, kind: 'walk', to: spot, gait, ...(way ? { way } : {}) } as never,
        at: 0,
      },
      () => false,
    ).value as number;

  it('take as long as the way goes: brisk, slow, sneaking and crawling', () => {
    const t = timeline();
    const usual = natural(t);
    expect(natural(t, 'usual')).toBe(usual);
    expect(natural(t, 'briskly')).toBeLessThan(usual);
    expect(natural(t, 'slowly')).toBeGreaterThan(usual);
    expect(natural(t, 'sneaking')).toBeGreaterThan(usual);
    expect(natural(t, 'crawling')).toBeGreaterThan(usual);
    // Running briskly is faster than running; sneaking is the same walked or run.
    expect(natural(t, 'briskly', 'run')).toBeLessThan(natural(t, undefined, 'run'));
    expect(natural(t, 'sneaking', 'run')).toBe(natural(t, 'sneaking'));
  });

  /** Which way it goes, against its front and its left, a moment into the walk's last stretch. */
  const going = (way: string) => {
    const t = timeline();
    const seconds = natural(t, way);
    t.schedule([
      cmd(0, seconds / 1e6, { object: ann, kind: 'walk', to: spot, gait: 'walk', way } as never),
    ]);
    const at = seconds * 0.8;
    t.seek(at);
    const a = where(t);
    const { rotation } = t.transform(ann);
    t.seek(at + micros(0.1));
    const b = where(t);
    const n = Math.hypot(b.x - a.x, b.z - a.z);
    const step = v((b.x - a.x) / n, 0, (b.z - a.z) / n);
    const front = rotate(rotation, v(0, 0, 1));
    const left = rotate(rotation, v(1, 0, 0));
    return {
      front: front.x * step.x + front.z * step.z,
      left: left.x * step.x + left.z * step.z,
      end: where((t.seek(seconds), t)),
    };
  };

  it('backwards and sideways keep facing their way, and still get there', () => {
    expect(going('usual').front).toBeGreaterThan(0.9);
    expect(going('backwards').front).toBeLessThan(-0.9);
    expect(going('sidewaysLeft').left).toBeGreaterThan(0.9);
    expect(going('sidewaysRight').left).toBeLessThan(-0.9);
    for (const way of ['backwards', 'sidewaysLeft', 'crawling']) {
      expect(going(way).end.x).toBeCloseTo(3, 1);
      expect(going(way).end.z).toBeCloseTo(0, 1);
    }
  });
});

describe('a clip that repeats', () => {
  it('goes round at its own pace for the time given, where one without repeat is stretched', () => {
    const cycle = library.get('pushUps')!.duration;
    const hipsAt = (repeat: boolean, s: number) => {
      const t = timeline();
      t.schedule([
        cmd(0, 6 * cycle, {
          object: ann,
          kind: 'clip',
          clip: 'pushUps',
          ...(repeat ? { repeat } : {}),
        } as never),
      ]);
      t.seek(micros(s));
      return jointAt(t, 'head').y;
    };
    // A whole cycle apart, a repeating clip is where it was.
    expect(hipsAt(true, 1.5 * cycle)).toBeCloseTo(hipsAt(true, 2.5 * cycle), 3);
    expect(Math.abs(hipsAt(false, 1.5 * cycle) - hipsAt(false, 2.5 * cycle))).toBeGreaterThan(0.01);
  });
});

describe('leaving the ground', () => {
  const feetAt = (clip: string, s: number) => {
    const t = timeline();
    const length = library.get(clip)!.duration;
    t.schedule([cmd(0, length, { object: ann, kind: 'clip', clip })]);
    t.seek(micros(s));
    return Math.min(jointAt(t, 'leftFoot').y, jointAt(t, 'rightFoot').y);
  };

  it('a jump goes up off the ground and comes down again', () => {
    const length = library.get('jump')!.duration;
    const highest = Math.max(...[0.3, 0.4, 0.5, 0.6].map((f) => feetAt('jump', f * length)));
    expect(highest).toBeGreaterThan(0.2);
    expect(feetAt('jump', length * 0.98)).toBeLessThan(0.15);
  });

  it('appearing from the air starts high up at once, with no fade from standing', () => {
    expect(feetAt('appearFromAir', 0.02)).toBeGreaterThan(1.5);
    // And from the ground, below it.
    expect(feetAt('appearFromGround', 0.02)).toBeLessThan(-0.1);
  });
});

describe('standing still', () => {
  const bob = objectId('bob');
  const crowd: SceneSetup = {
    ...scene,
    objects: [...scene.objects, { ...scene.objects[0]!, id: bob, transform: at(-3, 0, 2) }],
  };
  const standingAt = (s: number, id = ann, commands: Parameters<Timeline['schedule']>[0] = []) => {
    const t = timeline();
    t.load(crowd, (o) =>
      o.class === 'Biped' ? person : { joints: [], box: STAND_IN_BOX, jointPlaces: new Map() },
    );
    t.useHumanoids(library, navigation);
    t.schedule(commands);
    t.seek(micros(s));
    return body.places(t.shown(id).human!);
  };
  const apart = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  /** Where a joint goes over 40 s: how far from end to end on each axis. */
  const range = (joint: string) => {
    const at = Array.from({ length: 200 }, (_, i) => standingAt(i / 5).get(jointName(joint))!);
    return (['x', 'y', 'z'] as const).map(
      (k) => Math.max(...at.map((p) => p[k])) - Math.min(...at.map((p) => p[k])),
    );
  };

  it('moves only very slightly: breathing, and its weight from side to side', () => {
    const [across, up, along] = range('head') as [number, number, number];
    expect(across).toBeGreaterThan(0.004);
    expect(across).toBeLessThan(0.02);
    expect(up).toBeLessThan(0.003);
    expect(along).toBeLessThan(0.005);
    // It breathes: the arms rise with the shoulders.
    expect(range('leftUpperArm')[1]).toBeGreaterThan(0.002);
    for (const hand of ['leftHand', 'rightHand'])
      for (const far of range(hand)) expect(far).toBeLessThan(0.02);
  });

  it('keeps its feet where they are', () => {
    for (const foot of ['leftFoot', 'rightFoot'])
      for (const [i, far] of range(foot).entries())
        // One foot is wider than the other, so they rock a hair up and down.
        expect(far).toBeLessThan(i === 1 ? 0.002 : 0.0005);
  });

  it('keeps its elbows beside it, not behind its back', () => {
    const p = standingAt(3);
    for (const side of ['left', 'right']) {
      const behind = p.get(jointName('chest'))!.z - p.get(jointName(`${side}LowerArm`))!.z;
      expect(behind).toBeLessThan(0.03);
    }
  });

  it('isn’t in step with anyone else, and is the same every time', () => {
    const sway = (id: typeof ann, s: number) => standingAt(s, id).get(jointName('hips'))!.x;
    const times = Array.from({ length: 40 }, (_, i) => i / 2);
    const [one, other] = [ann, bob].map((id) => times.map((s) => sway(id, s)));
    expect(times.map((s) => sway(ann, s))).toEqual(one);
    expect(Math.max(...one!.map((x, i) => Math.abs(x - other![i]!)))).toBeGreaterThan(0.003);
  });

  it('goes into and out of everything else without a jump', () => {
    const c = (at: number, length: number, action: object) =>
      cmd(at, length, { object: ann, ...action } as Parameters<typeof cmd>[2]);
    const acts = [
      c(1, 2, { kind: 'gesture', gesture: 'wave' }),
      c(4, 1.5, { kind: 'posture', posture: 'sit' }),
      c(6, 1.5, { kind: 'posture', posture: 'stand' }),
      c(8, 0.5, { kind: 'posture', posture: 'stand' }),
      c(9, 1.5, { kind: 'clip', clip: 'cheer', own: false }),
      c(11, 2, { kind: 'posture', posture: 'lie' }),
      c(14, 2.5, { kind: 'posture', posture: 'stand' }),
      c(18, 1, { kind: 'reach', target: spot, then: 'touch' }),
    ];
    const step = 1 / 60;
    const joins = acts.flatMap((a) => [a.start, a.start + a.duration!].map((x) => x / 1_000_000));
    for (const join of joins) {
      let before = standingAt(join - 3 * step, ann, acts);
      for (let k = -2; k <= 3; k++) {
        const now = standingAt(join + k * step, ann, acts);
        const furthest = Math.max(...[...now].map(([j, p]) => apart(p, before.get(j)!)));
        // KayKit's elbows are 14 cm behind the back, so a jump there would be far more than this.
        expect([join, k, furthest < 0.05]).toEqual([join, k, true]);
        before = now;
      }
    }
  });
});

describe('a person', () => {
  it('stands at rest, with its arms down', () => {
    const t = timeline();
    expect(t.shown(ann).human).not.toBeNull();
    expect(jointAt(t, 'leftHand').y).toBeLessThan(1.2);
  });

  it('lies on the ground, not above it', () => {
    const t = timeline();
    t.schedule([cmd(0, 3, { object: ann, kind: 'posture', posture: 'lie' })]);
    t.seek(micros(4));
    const ys = [...body.places(t.shown(ann).human!).values()].map((p) => p.y);
    expect(Math.min(...ys)).toBeCloseTo(body.clearance, 3);
    // And it's lying: the head is low.
    expect(jointAt(t, 'head').y).toBeLessThan(0.5);
  });

  it('falls over and gets up again', () => {
    const t = timeline();
    t.schedule([
      cmd(0, 0.9, { object: ann, kind: 'posture', posture: 'fall' }),
      cmd(2, 2.4, { object: ann, kind: 'posture', posture: 'stand' }),
    ]);
    t.seek(micros(1.5));
    expect(jointAt(t, 'head').y).toBeLessThan(0.5);
    t.seek(micros(5));
    expect(jointAt(t, 'head').y).toBeGreaterThan(1.4);
  });

  it('puts its hand on what it reaches for, with the nearer hand', () => {
    const t = timeline();
    const target = v(-2.6, 1.2, 0.4);
    t.load(
      { ...scene, markers: [{ id: spot, transform: { ...IDENTITY, position: target } }] },
      (o) => (o.id === ann ? person : { joints: [], box: STAND_IN_BOX, jointPlaces: new Map() }),
    );
    t.useHumanoids(library, navigation);
    t.schedule([cmd(0, 0.8, { object: ann, kind: 'reach', target: spot, then: 'stay' })]);
    t.seek(micros(1));
    const hand = jointAt(t, 'leftHand');
    for (const k of ['x', 'y', 'z'] as const) expect(hand[k]).toBeCloseTo(target[k], 2);
  });

  it('turns its head to look, while its body stays where it is', () => {
    const t = timeline();
    t.schedule([cmd(0, 0.5, { object: ann, kind: 'lookAt', target: wall })]);
    t.seek(micros(1));
    const turns = modelTurns(t.shown(ann).human!);
    const facing = rotate(turns.get(jointName('head'))!, v(0, 0, 1));
    // The wall is on its left (+X).
    expect(facing.x).toBeGreaterThan(0.5);
    expect(t.transform(ann).rotation).toEqual(IDENTITY.rotation);
  });

  it('waves with its right hand, and its legs stay as they would have', () => {
    const still = timeline();
    still.seek(micros(0.7));
    const foot = jointAt(still, 'leftFoot');
    const t = timeline();
    t.schedule([cmd(0, 2, { object: ann, kind: 'gesture', gesture: 'wave' })]);
    t.seek(micros(0.7));
    expect(jointAt(t, 'rightHand').y).toBeGreaterThan(1.6);
    const now = jointAt(t, 'leftFoot');
    for (const k of ['x', 'y', 'z'] as const) expect(now[k]).toBeCloseTo(foot[k], 2);
  });

  it('has the five gestures and the fall in the library', () => {
    for (const name of ['wave', 'nod', 'shrug', 'clap', 'point', 'fall'])
      expect(library.has(name)).toBe(true);
    void axisTurns;
  });
});

describe('faces', () => {
  const face = (expression: string, start: number) =>
    cmd(start, 1, { object: ann, kind: 'expression', expression: expression as never });

  it('fade the old face out as a new one comes in', () => {
    const t = timeline();
    t.schedule([face('happy', 0), face('sad', 2)]);
    t.seek(micros(2.5));
    const { face: now, fading } = t.shown(ann);
    expect(now?.expression).toBe('sad');
    expect(fading?.expression).toBe('happy');
    expect(now!.amount + fading!.amount).toBeCloseTo(1, 6);
    t.seek(micros(3));
    expect(t.shown(ann).fading).toBeNull();
    expect(t.shown(ann).face).toEqual({ expression: 'sad', amount: 1 });
  });

  it('tip the head back a little for a surprise, and only then (S3, as S4 suggested)', () => {
    const t = timeline();
    t.schedule([face('surprised', 0), face('happy', 2)]);
    const plain = timeline();
    /** How far up the face looks at a moment, a metre ahead of the head: more than with no face. */
    const lifted = (s: number) => {
      const [up, usual] = [t, plain].map((one) => {
        one.seek(micros(s));
        const head = modelTurns(one.shown(ann).human!).get(jointName('head'))!;
        return rotate(head, v(0, 0, 1)).y;
      });
      return up! - usual!;
    };
    // About 9 degrees up.
    expect(lifted(1)).toBeCloseTo(Math.sin(0.025 * 2 * Math.PI), 2);
    expect(lifted(3)).toBeCloseTo(0, 6);
  });

  it('go back to plain with neutral, over its duration (S6, #220)', () => {
    const t = timeline();
    t.schedule([face('happy', 0), face('neutral', 2)]);
    t.seek(micros(2.5));
    expect(t.shown(ann).face).toBeNull();
    expect(t.shown(ann).fading?.amount).toBeCloseTo(0.5, 6);
    t.seek(micros(3));
    expect(t.shown(ann).fading).toBeNull();
    expect(t.shown(ann).face).toBeNull();
  });
});
