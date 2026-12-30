/** Going along a track in a scene (spec 24, section 3), through the timeline both stages use. */
import {
  CAMERA,
  IDENTITY,
  jointName,
  micros,
  objectId,
  type JointName,
  type SceneObjectSetup,
  type SceneSetup,
  type StageCommand,
  type StoryClass,
  type TrackSetup,
  type Vec3,
} from '@storystage/story-api';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Box } from './hull.ts';
import { Body } from './humanoid/body.ts';
import { loadHumanLibrary, type HumanLibrary } from './humanoid/library.ts';
import { add, axisTurns, dot, length, rotate, sub, v } from './math.ts';
import { RAILS, railTop } from './rails.ts';
import { cmd } from './testing/conformance.ts';
import { Timeline, type Shape } from './timeline.ts';
import { newTrack, trackCurve } from './track.ts';

let library: HumanLibrary;
beforeAll(async () => {
  library = await loadHumanLibrary();
});

const GAUGE = 2.02;
const who = objectId('who');
const rider = objectId('rider');
const FRONT = v(0, 0, 1);
const track = (shape: 'straight' | 'circle' | 'eight', rails = true): TrackSetup => ({
  id: 'line',
  ...newTrack(shape, v(0, 0, 0), { rails }),
  ...(rails ? { rails: { gauge: GAUGE } } : {}),
});
const circle = track('circle');
const eight = track('eight');
const round = trackCurve(circle);

/** S4's measure of Alice's engine: 9.57 m long, its origin 2.5 m behind its middle. */
const ENGINE: Box = { min: v(-1.2, 0.1, -2.24), max: v(1.2, 4, 7.33) };
const PERSON: readonly [string, number, number, number][] = [
  ['hips', 0, 1, 0],
  ['spine', 0, 1.1, 0],
  ['chest', 0, 1.3, 0],
  ['neck', 0, 1.5, 0],
  ['head', 0, 1.6, 0],
  ['leftUpperLeg', 0.1, 0.95, 0],
  ['leftLowerLeg', 0.1, 0.5, 0],
  ['leftFoot', 0.1, 0.08, 0],
  ['rightUpperLeg', -0.1, 0.95, 0],
  ['rightLowerLeg', -0.1, 0.5, 0],
  ['rightFoot', -0.1, 0.08, 0],
  ['leftUpperArm', 0.2, 1.45, 0],
  ['leftLowerArm', 0.5, 1.45, 0],
  ['leftHand', 0.75, 1.45, 0],
  ['rightUpperArm', -0.2, 1.45, 0],
  ['rightLowerArm', -0.5, 1.45, 0],
  ['rightHand', -0.75, 1.45, 0],
];
const places = new Map<JointName, Vec3>(PERSON.map(([j, x, y, z]) => [jointName(j), v(x, y, z)]));
const person: Shape = {
  joints: [...places.keys()],
  box: { min: v(-0.3, 0, -0.2), max: v(0.3, 1.8, 0.2) },
  jointPlaces: places,
};
const thing = (box: Box): Shape => ({ joints: [], box, jointPlaces: new Map() });

interface Options {
  readonly tracks?: readonly TrackSetup[];
  readonly at?: Vec3;
  readonly turns?: number;
  readonly cls?: StoryClass;
  readonly shape?: Shape;
  readonly more?: readonly SceneObjectSetup[];
  readonly scale?: number;
}
function scene({
  tracks = [circle],
  at = v(0, 0, -6),
  turns = 0,
  cls = 'Transport',
  shape = thing(ENGINE),
  more = [],
  scale = 1,
}: Options = {}) {
  const setup: SceneSetup = {
    backdrop: {},
    objects: [
      {
        id: who,
        model: { standIn: 'who' },
        class: cls,
        transform: {
          position: at,
          rotation: axisTurns(v(0, 1, 0), turns),
          scale: v(scale, scale, scale),
        },
      },
      ...more,
    ],
    camera: { transform: { ...IDENTITY, position: v(0, 2, -10) } },
    markers: [],
    tracks,
  };
  const t = new Timeline();
  t.load(setup, (o) => (o.id === who ? shape : thing({ min: v(-1, 0, -1), max: v(1, 1, 1) })));
  t.useHumanoids(library, null);
  return t;
}
type Go = Extract<StageCommand, { kind: 'goAlong' }>;
type Details = Partial<Pick<Go, 'speed' | 'backwards' | 'laps' | 'faceAlong'>>;
const action = (more: Details = {}, object = who) =>
  ({ object, kind: 'goAlong', track: objectId('line'), ...more }) as const;
const natural = (t: Timeline, a: ReturnType<typeof action>, at = 0) =>
  (t.answer({ kind: 'naturalDuration', action: a, at: micros(at) }, () => false).value as number) /
  1e6;
/** Schedules it at a steady speed for as long as it takes, and gives when it ends. */
function go(t: Timeline, start: number, a: ReturnType<typeof action>): number {
  const seconds = natural(t, a, start);
  t.schedule([{ ...cmd(start, seconds, a), style: 'beginAndEndAbruptly' }]);
  return start + seconds;
}
const poseAt = (t: Timeline, at: number, id = who) => {
  t.seek(micros(at));
  return t.transform(id);
};
const from = (a: Vec3, b: Vec3) => length(sub(a, b));

describe('go along a track', () => {
  it('goes to its start, then round once at 2 m a second, on top of the rails', () => {
    const t = scene();
    const seconds = go(t, 0, action());
    const start = add(round.at(0).position, v(0, railTop(GAUGE) - ENGINE.min.y, 0));
    // Its middle is what goes to the line, 2.5 m in front of its origin.
    expect(seconds).toBeGreaterThan(round.length / 2);
    const end = poseAt(t, seconds);
    expect(end.position.y).toBeCloseTo(start.y, 3);
    const middle = add(end.position, rotate(end.rotation, v(0, 0, 2.545)));
    expect(from(middle, start)).toBeLessThan(0.4);
    expect(dot(rotate(end.rotation, FRONT), round.at(0).forward)).toBeGreaterThan(0.999);
    // Steady: the same distance in every second.
    const places = [40, 41, 42, 43].map((s) => poseAt(t, s).position);
    for (let i = 1; i < 4; i++) expect(from(places[i]!, places[i - 1]!)).toBeCloseTo(2, 1);
  });

  it('takes as long as its speed says, the way there too, and as long as it is given', () => {
    const t = scene();
    expect(natural(t, action({ speed: 4 }))).toBeCloseTo(natural(t, action()) / 2, 4);
    t.schedule([cmd(0, 10, action())]);
    const [half, done] = [poseAt(t, 5).position, poseAt(t, 10).position];
    expect(from(half, done)).toBeGreaterThan(20);
    expect(poseAt(t, 12).position).toEqual(done);
  });

  it('makes a lap out of four quarters, even where the track crosses itself', () => {
    for (const faceAlong of [true, false])
      for (const backwards of [false, true])
        for (const [cls, shape] of [
          ['Transport', thing(ENGINE)],
          ['Biped', person],
        ] as const) {
          const options = { tracks: [eight], cls, shape, turns: 0.1 };
          const [once, quarters] = [scene(options), scene(options)];
          const whole = go(once, 0, action({ backwards, faceAlong }));
          let end = 0;
          for (let i = 0; i < 4; i++)
            end = go(quarters, end, action({ backwards, faceAlong, laps: 0.25 }));
          expect(end).toBeCloseTo(whole, 2);
          for (let s = 0; s <= whole; s += 7.3)
            expect(from(poseAt(once, s).position, poseAt(quarters, s).position)).toBeLessThan(0.02);
        }
  });

  it('is the same however the film is played: straight through, back, or from part-way', () => {
    const make = () => {
      const t = scene({ tracks: [eight] });
      let end = 0;
      for (let i = 0; i < 4; i++) end = go(t, end, action({ faceAlong: false, laps: 0.25 }));
      return { t, end };
    };
    const { t, end } = make();
    const times = Array.from({ length: 20 }, (_, i) => (end * i) / 19);
    const played = times.map((s) => poseAt(t, s));
    expect([...times].reverse().map((s) => poseAt(t, s))).toEqual([...played].reverse());
    expect(poseAt(make().t, times[17]!)).toEqual(played[17]);
  });

  it('adds to another move at the same time', () => {
    const [alone, both] = [scene(), scene()];
    for (const t of [alone, both]) t.schedule([cmd(0, 10, action())]);
    both.schedule([cmd(2, 1, { object: who, kind: 'translate', by: v(0, 3, 0), space: 'scene' })]);
    const [a, b] = [poseAt(alone, 8), poseAt(both, 8)];
    expect(sub(b.position, a.position).y).toBeCloseTo(3, 6);
    expect(b.rotation).toEqual(a.rotation);
  });

  it('carries a rider, and a thing that rides goes along it in the scene', () => {
    const on: SceneObjectSetup = {
      id: rider,
      model: { standIn: 'rider' },
      class: 'Prop',
      // A rider's place in the set-up is in the scene, not on what carries it.
      transform: { ...IDENTITY, position: v(0, 1, -4) },
      vehicle: who,
    };
    const t = scene({ more: [on] });
    const end = go(t, 0, action());
    const [cart, seat] = [poseAt(t, end / 2), poseAt(t, end / 2, rider)];
    expect(from(seat.position, add(cart.position, rotate(cart.rotation, v(0, 1, 2))))).toBeLessThan(
      1e-6,
    );
    // The rider itself, while what it rides stands still, turned a quarter.
    const [still, free] = [scene({ more: [on], turns: 0.25 }), scene({ turns: 0.25 })];
    const start = poseAt(still, 0, rider);
    go(still, 0, action({}, rider));
    const there = poseAt(still, 60, rider);
    expect(there.position.y).toBeCloseTo(railTop(GAUGE), 3);
    expect(from(there.position, start.position)).toBeGreaterThan(5);
    expect(poseAt(still, 60).position).toEqual(poseAt(free, 0).position);
  });

  it('grows with what has been made bigger: it still stands on the rails', () => {
    const t = scene({ scale: 0.5 });
    const end = go(t, 0, action());
    expect(poseAt(t, end).position.y).toBeCloseTo(railTop(GAUGE) - 0.05, 3);
  });

  it('takes the camera at the height it was, looking along', () => {
    const t = scene();
    const end = go(t, 0, action({}, CAMERA));
    const { position, rotation } = poseAt(t, end / 2, CAMERA);
    expect(position.y).toBeCloseTo(2, 6);
    expect(rotate(rotation, FRONT).y).toBeCloseTo(0, 6);
  });
});

describe('somebody on foot along a track', () => {
  const body = Body.of(places)!;
  const foot = (t: Timeline, at: number, joint: string) => {
    const { position, rotation } = poseAt(t, at);
    const pose = t.shown(who).human!;
    return add(position, rotate(rotation, body.places(pose).get(jointName(joint))!));
  };
  const walker = (rails = false) =>
    scene({ tracks: [track('circle', rails)], cls: 'Biped', shape: person });

  it('walks at their own pace, or runs if they are taken faster, on the sleepers', () => {
    const t = walker(true);
    const slow = natural(t, action());
    expect(natural(t, action({ speed: 1 }))).toBeGreaterThan(slow * 0.8);
    const clips = (speed?: number) => {
      const one = walker(true);
      const end = go(one, 0, action(speed ? { speed } : {}));
      expect(poseAt(one, end / 2).position.y).toBeCloseTo(RAILS.sleeperHigh * GAUGE, 6);
      return one
        .current()
        .get(who)!
        .body!.layers.map((l) => l.weight);
    };
    expect(clips()).toHaveLength(1);
    expect(clips(6).length).toBeGreaterThan(0);
    // Running: the run shows more than the walk.
    expect(clips(6).at(-1)!).toBeGreaterThan(0.9);
  });

  /** How fast the foot that's down slides, as a part of how fast they go, over 3 seconds. */
  function sliding(t: Timeline, start: number): number {
    let [slid, planted] = [0, 0];
    for (let s = start; s < start + 3; s += 0.02)
      for (const [joint, other] of [
        ['leftFoot', 'rightFoot'],
        ['rightFoot', 'leftFoot'],
      ] as const) {
        const [a, b] = [foot(t, s, joint), foot(t, s + 0.02, joint)];
        // The lower foot carries the weight.
        if (a.y > foot(t, s, other).y - 0.03) continue;
        planted++;
        slid += Math.hypot(b.x - a.x, b.z - a.z) / 0.02;
      }
    expect(planted).toBeGreaterThan(40);
    const pace = from(poseAt(t, start + 0.1).position, poseAt(t, start).position) / 0.1;
    return slid / planted / pace;
  }

  it('slides its feet no more than on a walk in a straight line', () => {
    const plain = new Timeline();
    plain.useHumanoids(library, null);
    const walk = { object: who, kind: 'walk', to: rider, gait: 'walk' } as const;
    plain.load(
      {
        backdrop: {},
        objects: [{ id: who, model: { standIn: 'who' }, class: 'Biped', transform: IDENTITY }],
        camera: { transform: IDENTITY },
        markers: [{ id: rider, transform: { ...IDENTITY, position: v(0, 0, 12) } }],
      },
      () => person,
    );
    const long =
      (plain.answer({ kind: 'naturalDuration', action: walk, at: 0 }, () => false)
        .value as number) / 1e6;
    plain.schedule([{ ...cmd(0, long, walk), style: 'beginAndEndAbruptly' }]);
    const straight = sliding(plain, 1);
    const t = scene({ tracks: [track('circle')], cls: 'Biped', shape: person });
    const end = go(t, 0, action());
    expect(sliding(t, end / 2)).toBeLessThan(straight * 1.1);
  });

  it('stands still again at the end', () => {
    const t = walker();
    const end = go(t, 0, action());
    poseAt(t, end + 1);
    expect(t.current().get(who)!.body?.layers ?? []).toEqual([]);
  });
});

describe('a bird and a fish along a track', () => {
  const [left, right] = [jointName('leftWingShoulder'), jointName('rightWingShoulder')];
  const wings = (turns: number) =>
    new Map([
      [left, axisTurns(FRONT, turns)],
      [right, axisTurns(FRONT, -turns)],
    ]);
  const joints = new Map([
    [left, v(0.1, 0.4, 0)],
    [right, v(-0.1, 0.4, 0)],
    [jointName('leftHip'), v(0.05, 0.2, 0)],
    [jointName('leftKnee'), v(0.05, 0.1, 0)],
    [jointName('rightHip'), v(-0.05, 0.2, 0)],
    [jointName('rightKnee'), v(-0.05, 0.1, 0)],
  ]);
  const bird: Shape = {
    joints: [...joints.keys()],
    box: { min: v(-0.2, 0, -0.2), max: v(0.2, 0.6, 0.2) },
    jointPlaces: joints,
    wings: { spread: wings(0.2), folded: wings(-0.1) },
  };
  const tail = new Map(
    ['spine', 'tail', 'tail2'].map((j, i) => [jointName(j), v(0, 0.2, 0.1 - i * 0.2)] as const),
  );
  const fish: Shape = {
    joints: [...tail.keys()],
    box: { min: v(-0.1, 0, -0.5), max: v(0.1, 0.4, 0.5) },
    jointPlaces: tail,
  };
  /** A hidden line that climbs 4 m. */
  const climb = (from: number): TrackSetup => ({
    id: 'line',
    points: [
      { position: v(0, from, 0) },
      { position: v(0, from + 2, 6) },
      { position: v(0, from + 4, 12) },
    ],
    looped: false,
  });
  const clips = (t: Timeline, at: number) => {
    t.seek(micros(at));
    return (t.current().get(who)!.body?.layers ?? []).map((l) => l.clip);
  };
  const tip = (t: Timeline, at: number) => rotate(poseAt(t, at).rotation, FRONT).y;

  it('flies a bird along a line up in the air, or up to it, tipped with the line', () => {
    for (const from of [0, 3]) {
      const t = scene({ tracks: [climb(from)], cls: 'Flyer', shape: bird, at: v(0, from, -1) });
      const end = go(t, 0, action());
      expect(clips(t, end / 2)).toEqual(['trail', 'fly']);
      expect(tip(t, end / 2)).toBeGreaterThan(0.2);
      expect(poseAt(t, end).position.y).toBeCloseTo(from + 4, 3);
      expect(clips(t, end + 2)).toEqual([]);
    }
  });

  it('walks a bird along a line on the ground', () => {
    const t = scene({ tracks: [track('circle', false)], cls: 'Flyer', shape: bird });
    const end = go(t, 0, action());
    const now = clips(t, end / 2);
    expect(now).not.toEqual([]);
    expect(now).not.toContain('fly');
  });

  it('tips a fish with the line, swimming if it has a clip of its own, as on any move', () => {
    const own: Shape = { ...fish, gaits: { move: { clip: 'swim', speed: null } } };
    for (const [shape, expected] of [
      [fish, []],
      [own, ['swim']],
    ] as const) {
      const t = scene({ tracks: [climb(1)], cls: 'Swimmer', shape, at: v(0, 1, -1) });
      const end = go(t, 0, action());
      expect(clips(t, end / 2)).toEqual(expected);
      expect(tip(t, end / 2)).toBeGreaterThan(0.2);
    }
  });
});

describe('what cannot be gone along', () => {
  it('is a track that is not there, no laps, no speed, or the scene itself', () => {
    const t = scene();
    const bad = (a: object) => () => t.schedule([cmd(0, 1, a as never)]);
    expect(bad({ ...action(), track: objectId('other') })).toThrow(/no track called other/);
    expect(bad(action({ laps: 0 }))).toThrow(/Laps/);
    expect(bad(action({ laps: Infinity }))).toThrow(/finite/);
    expect(bad(action({ speed: 0 }))).toThrow(/speed/);
    expect(() => scene({ tracks: [] }).schedule([cmd(0, 1, action())])).toThrow(/no track/);
  });
});
