import { IDENTITY, jointName, micros, objectId, type SceneSetup } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { axisTurns, v } from './math.ts';
import { cmd } from './testing/conformance.ts';
import { Timeline, type Shape } from './timeline.ts';
import { BEAT_IN, BEAT_OUT, beatAt } from './worn-wings.ts';

const fairy = objectId('fairy');
const boat = objectId('boat');
const pair = objectId('wings');
const left = jointName('leftWingShoulder');
const right = jointName('rightWingShoulder');
const FRONT = v(0, 0, 1);
const spread = (turns: number) =>
  new Map([
    [left, axisTurns(FRONT, turns)],
    [right, axisTurns(FRONT, -turns)],
  ]);
const wings = (joints = [jointName('spineBase'), left, right]): Shape => ({
  joints,
  box: { min: v(-0.5, -0.3, -0.2), max: v(0.5, 0.5, 0) },
  jointPlaces: new Map([
    [left, v(0.02, 0, -0.1)],
    [right, v(-0.02, 0, -0.1)],
  ]),
  wings: { spread: spread(0.2), folded: spread(-0.15) },
});
const plain: Shape = {
  joints: [],
  box: { min: v(-0.3, 0, -0.3), max: v(0.3, 1.6, 0.3) },
  jointPlaces: new Map(),
};
const scene = (over: object = {}): SceneSetup => ({
  backdrop: {},
  objects: [
    { id: fairy, model: { standIn: 'fairy' }, class: 'Biped', transform: IDENTITY },
    { id: boat, model: { standIn: 'boat' }, class: 'Transport', transform: IDENTITY },
    {
      id: pair,
      model: { standIn: 'wings' },
      class: 'Flyer',
      transform: { ...IDENTITY, position: v(0, 1.3, 0) },
      vehicle: fairy,
      ...over,
    },
  ],
  camera: { transform: { ...IDENTITY, position: v(0, 1.5, -8) } },
  markers: [],
});
const timeline = (shape = wings(), setup = scene()) => {
  const t = new Timeline();
  t.load(setup, (o) => (o.id === pair ? shape : plain));
  return t;
};
const by = (x: number) => ({ kind: 'translate', by: v(x, 0, 0), space: 'scene' }) as const;
/** How far the left wing is beaten from where it would be, in turns, and the pair's strength. */
const beat = (t: Timeline, at: number) => {
  t.seek(micros(at));
  const q = t.shown(pair).turns?.get(left);
  const weight =
    t
      .current()
      .get(pair)!
      .body?.layers.find((l) => l.coded)?.weight ?? 0;
  return { turn: q ? Math.atan2(q.z, q.w) / Math.PI : 0, weight };
};
const most = (t: Timeline, from: number, to: number) => {
  let far = 0;
  for (let at = from; at <= to; at += 0.02) far = Math.max(far, Math.abs(beat(t, at).turn));
  return far;
};

describe('worn wings (#1157)', () => {
  it('beat while their wearer moves, both together, and settle when it stops', () => {
    const t = timeline();
    t.schedule([cmd(1, 2, { object: fairy, ...by(3) })]);
    expect(most(t, 0, 1)).toBe(0);
    expect(most(t, 1.3, 3)).toBeCloseTo(0.1, 2);
    t.seek(micros(1.5));
    const turns = t.shown(pair).turns!;
    expect(turns.get(left)!.z).toBeCloseTo(-turns.get(right)!.z, 9);
    // Going out, not cut off.
    expect(beat(t, 3 + BEAT_OUT / 2).weight).toBeCloseTo(0.5, 6);
    expect(most(t, 3 + BEAT_OUT, 6)).toBe(0);
  });

  it('beat for walking, running and going out of the picture', () => {
    for (const c of [
      { kind: 'walk', to: boat, gait: 'walk' },
      { kind: 'walk', to: { edge: 'left' }, gait: 'run' },
    ] as const) {
      const t = timeline(
        wings(),
        ((s) => ({
          ...s,
          objects: s.objects.map((o) =>
            o.id === boat ? { ...o, transform: { ...IDENTITY, position: v(4, 0, 0) } } : o,
          ),
        }))(scene()),
      );
      t.schedule([cmd(0, 2, { object: fairy, ...c })]);
      expect(beat(t, 1).weight).toBe(1);
    }
  });

  it('never jump: the wings turn a little at a time, starting, stopping and starting again', () => {
    const t = timeline();
    t.schedule([
      cmd(0, 1, { object: fairy, ...by(1) }),
      cmd(1, 1, { object: fairy, ...by(1) }),
      cmd(2.2, 1, { object: fairy, ...by(1) }),
      cmd(2.6, 0.5, { object: pair, kind: 'pose', pose: 'wingsFolded' }),
    ]);
    let last = 0;
    for (let at = 0; at <= 5; at += 0.01) {
      const { turn } = beat(t, at);
      // At its fastest, a full beat turns 2π × 0.1 × 1.3 turns a second: 0.008 in a hundredth.
      expect(Math.abs(turn - last)).toBeLessThan(0.012);
      last = turn;
    }
    // One move straight after another is one beat, not two.
    expect(beat(t, 1).weight).toBe(1);
  });

  it('stay still for a wearer who turns on the spot, jumps to a place, or is carried', () => {
    const t = timeline();
    t.schedule([
      cmd(0, 1, { object: fairy, kind: 'rotate', axis: v(0, 1, 0), turns: 0.5, space: 'self' }),
      cmd(1, 0, { object: fairy, ...by(2) }),
      cmd(2, 0, { object: fairy, kind: 'vehicle', vehicle: boat }),
      cmd(2, 2, { object: boat, ...by(3) }),
    ]);
    expect(most(t, 0, 5)).toBe(0);
  });

  it("stay as the learner's spread or fold leaves them, until they're straightened", () => {
    for (const pose of ['wingsSpread', 'wingsFolded'] as const) {
      const t = timeline();
      t.schedule([
        cmd(0, 8, { object: fairy, ...by(8) }),
        cmd(2, 1, { object: pair, kind: 'pose', pose }),
        cmd(5, 1, { object: pair, kind: 'pose', pose: 'straight' }),
      ]);
      expect(beat(t, 1.9).weight).toBe(1);
      expect(most(t, 2 + BEAT_OUT, 6)).toBe(0);
      expect(beat(t, 6 + BEAT_IN).weight).toBeCloseTo(1, 6);
    }
  });

  it('stay folded when folding turns nothing, as they rest folded already', () => {
    const t = timeline({ ...wings(), wings: { spread: spread(0.2), folded: spread(0) } });
    t.schedule([
      cmd(0, 8, { object: fairy, ...by(8) }),
      cmd(2, 1, { object: pair, kind: 'pose', pose: 'wingsFolded' }),
    ]);
    expect(most(t, 2 + BEAT_OUT, 8)).toBe(0);
  });

  it('beat about a pose set in the set-up, and give way to a joint the learner turns', () => {
    const t = timeline(wings(), scene({ joints: { [left]: axisTurns(FRONT, 0.05) } }));
    const turn = (at: number, turns: number) =>
      cmd(at, 1, { object: pair, kind: 'joint', joint: left, axis: FRONT, turns });
    t.schedule([cmd(0, 9, { object: fairy, ...by(9) }), turn(2, 0.1), turn(4, -0.1)]);
    expect(beat(t, 1).weight).toBe(1);
    expect(most(t, 2.5, 5)).toBe(0);
    // Turned up and back by hand, they're where they began, so they beat again.
    expect(beat(t, 6).weight).toBe(1);
  });

  it('start when put on in the middle of a move, and stop when taken off', () => {
    const t = timeline(wings(), scene({ vehicle: undefined }));
    t.schedule([
      cmd(0, 6, { object: fairy, ...by(6) }),
      cmd(2, 0, { object: pair, kind: 'vehicle', vehicle: fairy }),
      cmd(4, 0, { object: pair, kind: 'vehicle', vehicle: null }),
    ]);
    expect(most(t, 0, 2)).toBe(0);
    expect(beat(t, 3).weight).toBe(1);
    expect(most(t, 4 + BEAT_OUT, 6)).toBe(0);
  });

  it('leave a bird riding on someone as it is', () => {
    const t = timeline(wings([jointName('spineBase'), jointName('head'), left, right]));
    t.schedule([cmd(0, 2, { object: fairy, ...by(2) })]);
    expect(most(t, 0, 3)).toBe(0);
  });

  it('are part of the scene: the same after any seek, and in its hash as they settle', () => {
    const [a, b] = [timeline(), timeline()];
    const move = [cmd(0, 1, { object: fairy, ...by(1) })];
    a.schedule(move);
    b.schedule(move);
    for (let at = 0; at <= 1.2; at += 0.1) a.seek(micros(at));
    a.seek(micros(1.2));
    b.seek(micros(5));
    b.seek(micros(1.2));
    expect(a.stateHash()).toBe(b.stateHash());
    // An export that skips a frame with the same hash mustn't skip the wings going still.
    b.seek(micros(1.3));
    expect(b.stateHash()).not.toBe(a.stateHash());
  });

  it("don't know what's coming: a later move changes nothing before it", () => {
    const first = { start: 0, end: 1 };
    for (const t of [0.2, 0.9, 1.1])
      expect(beatAt([first, { start: 1.2, end: 2 }], [], t)).toEqual(beatAt([first], [], t));
  });
});
