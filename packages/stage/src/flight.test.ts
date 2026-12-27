import {
  IDENTITY,
  jointName,
  micros,
  objectId,
  type SceneSetup,
  type StageCommand,
} from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import type { Gaits } from './gaits.ts';
import { axisTurns, v } from './math.ts';
import { cmd } from './testing/conformance.ts';
import { Timeline, type Shape } from './timeline.ts';
import { BEAT_OUT } from './worn-wings.ts';

/** Birds that walk on the ground and fly up in the air (the owner's choice, 25 Dec 2026). */
const bird = objectId('bird');
const near = objectId('near');
const far = objectId('far');
const [left, right] = [jointName('leftWingShoulder'), jointName('rightWingShoulder')];
const hip = jointName('leftHip');
const FRONT = v(0, 0, 1);
const wings = (turns: number) =>
  new Map([
    [left, axisTurns(FRONT, turns)],
    [right, axisTurns(FRONT, -turns)],
  ]);
const places = new Map([
  [left, v(0.1, 0.4, 0)],
  [right, v(-0.1, 0.4, 0)],
  [hip, v(0.05, 0.2, 0)],
  [jointName('leftKnee'), v(0.05, 0.1, 0)],
  [jointName('rightHip'), v(-0.05, 0.2, 0)],
  [jointName('rightKnee'), v(-0.05, 0.1, 0)],
]);
const shape = (gaits: Gaits = {}): Shape => ({
  joints: [...places.keys()],
  box: { min: v(-0.2, 0, -0.2), max: v(0.2, 0.6, 0.2) },
  jointPlaces: places,
  wings: { spread: wings(0.2), folded: wings(-0.1) },
  gaits,
});
const timeline = (
  height: number,
  gaits: Gaits = {},
  cls: 'Flyer' | 'Quadruped' = 'Flyer',
  its: Shape = shape(gaits),
) => {
  const at = (x: number) => ({ ...IDENTITY, position: v(x, height, 0) });
  const setup: SceneSetup = {
    backdrop: {},
    objects: [{ id: bird, model: { standIn: 'bird' }, class: cls, transform: at(0) }],
    camera: { transform: { ...IDENTITY, position: v(0, 1.5, -8) } },
    markers: [
      { id: near, transform: at(2) },
      { id: far, transform: at(4) },
    ],
  };
  const t = new Timeline();
  t.load(setup, () => its);
  return t;
};
const go = (to = near) => ({ object: bird, kind: 'walk', to, gait: 'walk' }) as const;
const layers = (t: Timeline, at: number) => {
  t.seek(micros(at));
  return (t.current().get(bird)!.body?.layers ?? []).map((l) => [l.clip, l.weight] as const);
};
const weight = (t: Timeline, at: number, clip: string) =>
  layers(t, at).find(([name]) => name === clip)?.[1] ?? 0;
/** How far a joint is turned about the way the model faces, in turns, with the beat's own part. */
const roll = (q: { z: number; w: number } | undefined) => (q ? Math.atan2(q.z, q.w) / Math.PI : 0);

describe('a bird that walks on the ground', () => {
  it('flies up in the air: wings spread and beating, legs trailing', () => {
    const t = timeline(3);
    t.schedule([{ ...cmd(0, 3, go()), style: 'beginAndEndAbruptly' }]);
    expect(layers(t, 1.5)).toEqual([
      ['trail', 1],
      ['fly', 1],
    ]);
    expect(roll(t.shown(bird).joints!.get(left))).toBeCloseTo(0.2, 5);
    // The legs go back: a turn about the sideways axis, held still.
    const trail = t.shown(bird).turns!.get(hip)!;
    expect(Math.abs(trail.x)).toBeGreaterThan(0.4);
    // The wings go both up and down from spread.
    const beats = Array.from({ length: 50 }, (_, i) => {
      t.seek(micros(1 + i * 0.02));
      return roll(t.shown(bird).turns!.get(left));
    });
    expect(Math.max(...beats)).toBeGreaterThan(0.08);
    expect(Math.min(...beats)).toBeLessThan(-0.08);
    expect(t.current().get(bird)!.position.y).toBe(3);
    // Its own joints are the learner's: only what's shown changes.
    expect(t.current().get(bird)!.joints.size).toBe(0);
    // Arrived, its wings close and its legs come down.
    t.seek(micros(3 + BEAT_OUT + 0.01));
    expect(t.shown(bird)).toMatchObject({ turns: null, joints: null });
  });

  it('comes on and goes off flying too', () => {
    for (const c of [
      { object: bird, kind: 'enter', from: 'left', gait: 'walk' },
      { object: bird, kind: 'walk', to: { edge: 'right' }, gait: 'run' },
    ] as const) {
      const t = timeline(3);
      t.schedule([cmd(0, 3, c)]);
      expect(weight(t, 1.5, 'fly')).toBe(1);
    }
  });

  it('does so with four legs too, its raised wings coming down first (a dragon, 25 Dec)', () => {
    const legs = (['front', 'back'] as const).flatMap((end) =>
      (['Left', 'Right'] as const).flatMap((side) => {
        const x = side === 'Left' ? 0.1 : -0.1;
        const z = end === 'front' ? 0.3 : -0.3;
        const top = jointName(`${end}${side}${end === 'front' ? 'Shoulder' : 'Hip'}`);
        return [
          [top, v(x, 0.3, z)] as const,
          [jointName(`${end}${side}Knee`), v(x, 0.15, z)] as const,
        ];
      }),
    );
    const jointPlaces = new Map([...legs, [left, v(0.1, 0.5, 0)], [right, v(-0.1, 0.5, 0)]]);
    const dragon: Shape = {
      ...shape(),
      joints: [...jointPlaces.keys()],
      jointPlaces,
      wings: { spread: wings(0), folded: wings(-0.3), flying: wings(-0.1) },
    };
    const t = timeline(3, {}, 'Quadruped', dragon);
    t.schedule([cmd(0, 3, go())]);
    expect(weight(t, 1.5, 'fly')).toBe(1);
    expect(roll(t.shown(bird).joints!.get(left))).toBeCloseTo(-0.1, 5);
    for (const [hip] of legs.filter(([joint]) => !joint.endsWith('Knee')))
      expect(Math.abs(t.shown(bird).turns!.get(hip)!.x)).toBeGreaterThan(0.4);
    const grounded = timeline(0, {}, 'Quadruped', dragon);
    grounded.schedule([cmd(0, 3, go())]);
    expect(weight(grounded, 1.5, 'fly')).toBe(0);
  });

  it('walks on the ground, and on anything lower than its legs are long', () => {
    for (const height of [0, 0.15]) {
      const t = timeline(height);
      t.schedule([cmd(0, 3, go())]);
      expect(weight(t, 1.5, 'walk')).toBeGreaterThan(0.9);
      expect(weight(t, 1.5, 'fly')).toBe(0);
      expect(t.shown(bird).joints).toBeNull();
    }
  });

  it('goes at least as fast as a flyer with no legs', () => {
    const seconds = (t: Timeline) =>
      Number(t.answer({ kind: 'naturalDuration', action: go(), at: 0 }, () => false).value) / 1e6;
    expect(seconds(timeline(3))).toBeCloseTo(2 / 1.2, 5);
    expect(seconds(timeline(0))).toBeGreaterThan(2 / 1.2);
  });

  it('is one flight from one go to to the next', () => {
    const t = timeline(3);
    t.schedule([cmd(0, 2, go()), cmd(2, 2, go(far))]);
    for (const at of [1.99, 2, 2.01]) expect(weight(t, at, 'fly')).toBe(1);
  });

  it("leaves its wings to the learner's own spread, fold or turn, legs still trailing", () => {
    const t = timeline(3);
    t.schedule([cmd(0, 0.5, { object: bird, kind: 'pose', pose: 'wingsSpread' }), cmd(1, 3, go())]);
    expect(weight(t, 2.5, 'fly')).toBe(0);
    expect(weight(t, 2.5, 'trail')).toBe(1);
    expect(roll(t.current().get(bird)!.joints.get(left))).toBeCloseTo(0.2, 5);
    // A spread that starts in mid flight ends spread, not twice as far.
    const during = timeline(3);
    during.schedule([
      cmd(0, 3, go()),
      cmd(1, 1, { object: bird, kind: 'pose', pose: 'wingsSpread' }),
    ]);
    during.seek(micros(4));
    expect(roll(during.current().get(bird)!.joints.get(left))).toBeCloseTo(0.2, 5);
  });

  it('flies in place of a walk of its own, and with a fly of its own if it has one', () => {
    const walk = { clip: 'walk', speed: null };
    const idle = { clip: 'idle', speed: null };
    const waddler = timeline(3, { walk, idle });
    waddler.schedule([cmd(0, 3, go())]);
    expect(weight(waddler, 1.5, 'fly')).toBe(1);
    expect(weight(waddler, 1.5, 'walk')).toBe(0);
    // Its idle doesn't show through.
    expect(waddler.shown(bird).own).toEqual([]);
    const owl = timeline(3, { walk, idle, move: { clip: 'fly', speed: null } });
    owl.schedule([cmd(0, 3, go())]);
    owl.seek(micros(1.5));
    expect(owl.shown(bird).own).toEqual([{ name: 'fly', time: 1.5, weight: 1 }]);
    expect(owl.shown(bird).turns).toBeNull();
    const grounded = timeline(0, { walk, idle, move: { clip: 'fly', speed: null } });
    grounded.schedule([cmd(0, 3, go())]);
    grounded.seek(micros(1.5));
    expect(grounded.shown(bird).own.map((c) => c.name)).toEqual(['walk']);
  });
});

describe('a move that takes a bird through the air (issue 1477)', () => {
  const branch = objectId('branch');
  const ship = objectId('ship');
  /** A bird at `height`, which rides on a ship if it's `aboard`, and a branch 2.5 m up. */
  const world = (height = 0, its: Shape = shape(), aboard = false, t = new Timeline()) => {
    const plain = { joints: [], box: shape().box, jointPlaces: new Map() };
    t.load(
      {
        backdrop: {},
        objects: [
          {
            ...{ id: ship, model: { standIn: 'ship' }, class: 'Transport' },
            transform: { ...IDENTITY, position: v(0, height, 0) },
          },
          {
            ...{ id: bird, model: { standIn: 'bird' }, class: 'Flyer' },
            transform: { ...IDENTITY, position: v(0, height, 0) },
            ...(aboard ? { vehicle: ship } : {}),
          },
        ],
        camera: { transform: { ...IDENTITY, position: v(0, 1.5, -8) } },
        markers: [{ id: branch, transform: { ...IDENTITY, position: v(2, 2.5, 0) } }],
      },
      (o) => (o.id === bird ? its : plain),
    );
    return t;
  };
  type Command = Parameters<typeof cmd>[2];
  const up = { object: bird, kind: 'moveTo', target: branch } as const;
  const by = (x: number, y: number, object = bird): Command => ({
    ...{ object, kind: 'translate', by: v(x, y, 0), space: 'scene' as const },
  });
  /** How strongly it flies and its legs trail, half way through one move of 2 s. */
  const flying = (t: Timeline, command: Command) => {
    t.schedule([cmd(0, 2, command)]);
    return [weight(t, 1, 'fly'), weight(t, 1, 'trail')];
  };

  it('flies up to a branch, whichever block it is, and settles there', () => {
    for (const command of [
      up,
      { object: bird, kind: 'moveAndOrientTo', target: branch },
      { object: bird, kind: 'moveToward', target: branch, amount: 1 },
      { object: bird, kind: 'place', relation: 'above', target: branch, gap: 0 },
      by(0, 1),
    ] as Command[])
      expect(flying(world(), command), command.kind).toEqual([1, 1]);
    const t = world();
    t.schedule([cmd(0, 2, up)]);
    // It gets there just as it did.
    t.seek(micros(2 + BEAT_OUT + 0.01));
    expect(t.current().get(bird)!.position).toEqual(v(2, 2.5, 0));
    expect(t.shown(bird)).toMatchObject({ turns: null, joints: null });
  });

  it('flies along or down when it is up in the air, and down from there to the ground', () => {
    expect(flying(world(3), by(2, 0))).toEqual([1, 1]);
    expect(flying(world(3), by(0, -3))).toEqual([1, 1]);
  });

  it("doesn't for a move along the ground, a nudge, a move that takes no time or a turn", () => {
    for (const command of [by(2, 0), by(0.1, 0.15)])
      expect(flying(world(), command)).toEqual([0, 0]);
    // The bird's legs are 0.2 m long, and twice that at twice the size.
    const big = world();
    big.schedule([
      cmd(0, 0, { object: bird, kind: 'resize', factor: v(2, 2, 2) }),
      cmd(1, 2, by(0, 0.3)),
    ]);
    expect(weight(big, 2, 'fly')).toBe(0);
    const jumped = world();
    jumped.schedule([cmd(1, 0, up)]);
    expect(layers(jumped, 1.1)).toEqual([]);
    const turned = { object: bird, kind: 'rotate', axis: v(0, 1, 0), turns: 1, space: 'self' };
    expect(flying(world(3), turned as Command)).toEqual([0, 0]);
  });

  it('rests on what carries it, and flies off it by a move of its own', () => {
    expect(flying(world(3, shape(), true), by(5, 2, ship))).toEqual([0, 0]);
    const t = world(0, shape(), true);
    t.schedule([cmd(0, 4, by(4, 0, ship)), { ...cmd(1, 2, up), seq: 2 }]);
    expect(weight(t, 0.9, 'fly')).toBe(0);
    expect(weight(t, 2, 'fly')).toBe(1);
    // Up is up in the scene, though what carries it lies on its side.
    const tipped = world(0, shape(), true);
    tipped.schedule([
      cmd(0, 0, { object: ship, kind: 'rotate', axis: FRONT, turns: 0.25, space: 'scene' }),
      { ...cmd(1, 2, by(0, 1)), seq: 2 },
    ]);
    expect(weight(tipped, 2, 'fly')).toBe(1);
  });

  it("leaves its wings to the learner's own fold in the same do together", () => {
    const t = world();
    t.schedule([
      cmd(0, 2, up),
      { ...cmd(0, 1, { object: bird, kind: 'pose', pose: 'wingsFolded' }), seq: 2 },
    ] as StageCommand[]);
    expect(weight(t, 1.5, 'fly')).toBe(0);
    expect(weight(t, 1.5, 'trail')).toBe(1);
    // Folded, though what's shown is its own joints or the learner's.
    const at = t.shown(bird).joints ?? t.current().get(bird)!.joints;
    expect(roll(at.get(left))).toBeCloseTo(-0.1, 5);
  });

  it('is one flight with the go to before it, and the same after any seek', () => {
    const t = world(3);
    t.schedule([
      cmd(0, 2, { object: bird, kind: 'walk', to: branch, gait: 'walk' }),
      { ...cmd(2, 2, by(1, 0)), seq: 2 },
    ]);
    for (const at of [1.99, 2, 2.01]) expect(weight(t, at, 'fly')).toBe(1);
    const there = layers(t, 3);
    t.seek(micros(0.5));
    expect(layers(t, 3)).toEqual(there);
  });

  it('is one flight when another move comes in part-way, and none in the next scene', () => {
    const t = world();
    t.schedule([cmd(0, 2, up), { ...cmd(1.5, 2, by(1, 1)), seq: 2 }]);
    for (const at of [1.4, 1.6, 2.1, 3.4]) expect(weight(t, at, 'fly')).toBe(1);
    // Cut part-way to a scene it's in too: nothing is left beating.
    t.seek(micros(1));
    world(0, shape(), false, t);
    expect(layers(t, 1)).toEqual([]);
    expect(t.shown(bird)).toMatchObject({ turns: null, joints: null });
  });

  it('never jumps: its wings and legs turn a little at a time', () => {
    const t = world();
    t.schedule([cmd(0.2, 1.5, up)]);
    let last: number[] | null = null;
    let most = 0;
    for (let i = 0; i < 180; i++) {
      t.seek(micros(i / 60));
      const { turns, joints } = t.shown(bird);
      const now = [
        roll(joints?.get(left)) + roll(turns?.get(left)),
        Math.asin(turns?.get(hip)?.x ?? 0) / Math.PI,
      ];
      last?.forEach((was, k) => (most = Math.max(most, Math.abs(now[k]! - was))));
      last = now;
    }
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThan(0.05);
  });

  it('beats the wings of a flyer with no legs too, once if it goes to somewhere meanwhile', () => {
    const wingsOnly = new Map([...places].filter(([j]) => j === left || j === right));
    // With a head, or it would be a pair of wings to wear.
    wingsOnly.set(jointName('head'), v(0, 0.5, 0.1));
    const ladybird: Shape = { ...shape(), joints: [...wingsOnly.keys()], jointPlaces: wingsOnly };
    const own = { ...cmd(0, 2, by(0, 1)), seq: 2 };
    const t = world(0, { ...ladybird, wings: undefined });
    t.schedule([own]);
    expect(layers(t, 1)).toEqual([['walk', 1]]);
    expect(t.shown(bird).turns!.size).toBeGreaterThan(0);
    t.schedule([cmd(0, 2, { object: bird, kind: 'walk', to: branch, gait: 'walk' }), own]);
    expect(layers(t, 1)).toHaveLength(1);
  });
});
