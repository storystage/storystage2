/** Steering with the joystick (spec 22, section 5.2), through the timeline both stages use. */
import {
  CAMERA,
  IDENTITY,
  jointName,
  micros,
  objectId,
  type JointName,
  type ObjectId,
  type SceneObjectSetup,
  type StageCommand,
  type StoryClass,
  type Transform,
  type Vec3,
} from '@storystage/story-api';
import { beforeAll, describe, expect, it } from 'vitest';
import { Body } from './humanoid/body.ts';
import { loadHumanLibrary, type HumanLibrary } from './humanoid/library.ts';
import { add, axisTurns, length, mul, rotate, scale, sub, v } from './math.ts';
import { gone, pushAfter, steered } from './steering.ts';
import { cmd } from './testing/conformance.ts';
import { Timeline, type Shape } from './timeline.ts';

let library: HumanLibrary;
beforeAll(async () => {
  library = await loadHumanLibrary();
});

const who = objectId('who');
const cart = objectId('cart');
const UP = v(0, 1, 0);
const PERSON: readonly [string, number, number, number][] = [
  ['hips', 0, 1, 0],
  ['spine', 0, 1.1, 0],
  ['chest', 0, 1.3, 0],
  ['neck', 0, 1.5, 0],
  ['head', 0, 1.6, 0],
  ...(['left', 'right'] as const).flatMap((side): [string, number, number, number][] => {
    const s = side === 'left' ? 1 : -1;
    return [
      [`${side}UpperArm`, s * 0.2, 1.45, 0],
      [`${side}LowerArm`, s * 0.5, 1.45, 0],
      [`${side}Hand`, s * 0.75, 1.45, 0],
      [`${side}UpperLeg`, s * 0.1, 0.95, 0],
      [`${side}LowerLeg`, s * 0.1, 0.5, 0],
      [`${side}Foot`, s * 0.1, 0.08, 0],
    ];
  }),
];
const places = new Map<JointName, Vec3>(PERSON.map(([j, x, y, z]) => [jointName(j), v(x, y, z)]));
const person: Shape = {
  joints: [...places.keys()],
  box: { min: v(-0.3, 0, -0.2), max: v(0.3, 1.8, 0.2) },
  jointPlaces: places,
};
const block: Shape = {
  joints: [],
  box: { min: v(-0.5, 0, -0.5), max: v(0.5, 0.6, 0.5) },
  jointPlaces: new Map(),
};

interface Options {
  readonly cls?: StoryClass;
  readonly shape?: Shape;
  readonly at?: Partial<Transform>;
  readonly vehicle?: ObjectId;
  readonly more?: readonly SceneObjectSetup[];
  readonly camera?: Partial<Transform>;
}
function scene({
  cls = 'Prop',
  shape = block,
  at = {},
  vehicle,
  more = [],
  camera = {},
}: Options = {}) {
  const t = new Timeline();
  const riding = vehicle ? { vehicle } : {};
  t.load(
    {
      backdrop: {},
      objects: [
        {
          id: who,
          model: { standIn: 'who' },
          class: cls,
          transform: { ...IDENTITY, ...at },
          ...riding,
        },
        ...more,
      ],
      camera: { transform: { ...IDENTITY, position: v(0, 1.5, -8), ...camera } },
      markers: [],
    },
    (o) => (o.id === who ? shape : block),
  );
  t.useHumanoids(library, null);
  return t;
}
type Push = Partial<
  Pick<Extract<StageCommand, { kind: 'steer' }>, 'forwards' | 'across' | 'speed'>
>;
const push = (start: number, { forwards = 0, across = 0, speed }: Push, object: ObjectId = who) =>
  cmd(start, 0, {
    ...{ object, kind: 'steer', forwards, across },
    ...(speed === undefined ? {} : { speed }),
  });
const poseAt = (t: Timeline, at: number, id: ObjectId = who) => {
  t.seek(micros(at));
  return t.transform(id);
};
const near = (a: Vec3, b: Vec3, within = 1e-6) => expect(length(sub(a, b))).toBeLessThan(within);

describe('one push', () => {
  it('goes round part of a circle exactly, as many short steps would', () => {
    const one = { speed: 1.7, turns: -0.2, facing: 0.1 };
    let at = v(0, 0, 0);
    const n = 20_000;
    for (let i = 0; i < n; i++) {
      const way = (0.1 - 0.2 * 3 * ((i + 0.5) / n)) * 2 * Math.PI;
      at = add(at, scale(v(Math.sin(way), 0, Math.cos(way)), (1.7 * 3) / n));
    }
    near(steered(one, 3).by, at, 1e-6);
    expect(steered(one, 3).turns).toBeCloseTo(-0.6, 9);
    near(steered({ ...one, turns: 0, facing: 0 }, 2).by, v(0, 0, 3.4));
  });

  it('counts forwards and backwards apart, and how long it has moved', () => {
    const first = pushAfter(null, 0, 1);
    const went = gone(pushAfter(pushAfter(first, 2, 0), 3, -2), 5);
    expect([went.ahead, went.back]).toEqual([2, 4]);
    expect(went.lately((speed) => speed)).toBeCloseTo(-2, 9);
    // Half of the last moment, just after it set off.
    expect(gone(first, 0.1).lately((speed) => speed)).toBeCloseTo(0.5, 9);
    // The fifth of a second its steps take to go counts too.
    expect(went.moving).toBeCloseTo(2.2 + 2, 9);
  });
});

describe('steering', () => {
  it('goes 2 m a second pushed all the way, and holds until the next push', () => {
    const t = scene();
    t.schedule([push(1, { forwards: 1 }), push(4, { forwards: 0.5 }), push(6, {})]);
    near(poseAt(t, 1).position, v(0, 0, 0));
    near(poseAt(t, 3).position, v(0, 0, 4));
    near(poseAt(t, 5).position, v(0, 0, 7));
    near(poseAt(t, 6).position, v(0, 0, 8));
    near(poseAt(t, 60).position, v(0, 0, 8));
  });

  it('turns to its right, a quarter turn a second, on the spot or as it goes', () => {
    const t = scene();
    t.schedule([push(0, { across: 1 }), push(1, { forwards: 1, speed: 3 }), push(2, {})]);
    // Facing +Z, its right is -X.
    near(rotate(poseAt(t, 1).rotation, v(0, 0, 1)), v(-1, 0, 0));
    near(poseAt(t, 1).position, v(0, 0, 0));
    near(poseAt(t, 2).position, v(-3, 0, 0));
    const round = scene();
    round.schedule([push(0, { forwards: 1, across: -1 })]);
    // Four seconds of it is a whole circle.
    near(poseAt(round, 4).position, v(0, 0, 0));
    expect(poseAt(round, 2).position.x).toBeGreaterThan(2);
  });

  it('goes backwards, the way it faces still', () => {
    const t = scene();
    t.schedule([push(0, { forwards: -1 })]);
    near(poseAt(t, 2).position, v(0, 0, -4));
    near(rotate(t.transform(who).rotation, v(0, 0, 1)), v(0, 0, 1));
  });

  it('gives the same film whether pushes come as it plays, all at once, or are sought back to', () => {
    const pushes = Array.from({ length: 60 }, (_, i) =>
      push(i / 10, { forwards: Math.sin(i / 7), across: Math.cos(i / 5) }),
    );
    const [live, whole] = [scene(), scene()];
    whole.schedule(pushes);
    pushes.forEach((p, i) => {
      live.seek(micros(i / 10));
      live.schedule([p]);
      expect(poseAt(live, i / 10 + 0.05)).toEqual(poseAt(whole, i / 10 + 0.05));
    });
    const third = poseAt(whole, 3.3);
    poseAt(whole, 6);
    expect(poseAt(whole, 3.3)).toEqual(third);
  });

  it('gives the same film when other blocks, late ones too, come between the pushes', () => {
    const more = [{ id: cart, model: { standIn: 'cart' }, class: 'Prop', transform: IDENTITY }];
    const make = () => scene({ cls: 'Biped', shape: person, more: more as never });
    const pushes = Array.from({ length: 40 }, (_, i) =>
      push(i / 10, { forwards: 1, across: (i % 5) / 5 }, i % 2 ? cart : who),
    );
    const others = [
      cmd(0.55, 1, { object: who, kind: 'rotate', axis: UP, turns: 0.3, space: 'self' }),
      cmd(1.05, 0, { object: who, kind: 'moveTo', target: v(3, 0, 1) }),
      cmd(1.65, 0.5, { object: who, kind: 'pickUp', target: cart } as never),
      cmd(2.65, 0.5, { object: who, kind: 'putDown', target: cart } as never),
    ];
    const live = make();
    for (const p of pushes) {
      live.seek(p.start);
      live.schedule([p]);
      // Each of the others comes after what follows it has been shown.
      const late = others.filter((c) => c.start < p.start && c.start > p.start - 100_000);
      live.schedule(late);
    }
    const whole = make();
    whole.schedule([...others, ...pushes]);
    for (let at = 5; at >= 0; at -= 0.07)
      for (const id of [who, cart]) {
        const [a, b] = [poseAt(live, at, id), poseAt(whole, at, id)];
        near(a.position, b.position, 1e-9);
        near(rotate(a.rotation, v(0, 0, 1)), rotate(b.rotation, v(0, 0, 1)), 1e-9);
      }
  });

  it('leaves something where the hand that picked it up has it', () => {
    const more = [{ id: cart, model: { standIn: 'cart' }, class: 'Prop', transform: IDENTITY }];
    const held = (pushes: readonly StageCommand[]) => {
      const t = scene({ cls: 'Biped', shape: person, more: more as never });
      t.schedule([...pushes, cmd(1, 1, { object: who, kind: 'pickUp', target: cart } as never)]);
      t.seek(micros(3));
      return t.ownPose(cart).position;
    };
    // The first is over by then, and the second says to stop.
    near(held([push(0, { forwards: 1 }, cart), push(1.2, {}, cart)]), held([]), 1e-9);
  });

  it('works out five minutes of pushes at once, exactly', () => {
    // Without each push keeping what came before it, this takes longer than a test may.
    const t = scene({ cls: 'Biped', shape: person });
    t.schedule(
      Array.from({ length: 3000 }, (_, i) => push(i / 10, { forwards: 1, across: -1, speed: 2 })),
    );
    // Four seconds of it is a whole circle.
    near(poseAt(t, 300).position, v(0, 0, 0));
    near(rotate(t.transform(who).rotation, v(0, 0, 1)), v(0, 0, 1));
    expect(poseAt(t, 298).position.x).toBeCloseTo(8 / Math.PI, 6);
  });

  it('keeps a camera that looks down at its height, and never leans it', () => {
    const down = axisTurns(v(1, 0, 0), 15 / 360);
    const t = scene({ camera: { rotation: down } });
    t.schedule([push(0, { forwards: 1, across: 0.5 }, CAMERA)]);
    for (const s of [1, 2, 5]) {
      const { position, rotation } = poseAt(t, s, CAMERA);
      expect(position.y).toBeCloseTo(1.5, 9);
      // Its own across axis stays level, and it looks down as far as it did.
      expect(rotate(rotation, v(1, 0, 0)).y).toBeCloseTo(0, 9);
      expect(rotate(rotation, v(0, 0, 1)).y).toBeCloseTo(-Math.sin((15 * Math.PI) / 180), 9);
    }
  });

  it('goes the way it faces in the scene when it rides on something turned round', () => {
    const t = scene({
      vehicle: cart,
      more: [
        {
          id: cart,
          model: { standIn: 'cart' },
          class: 'Transport',
          transform: { ...IDENTITY, position: v(5, 0, 0), rotation: axisTurns(UP, 0.25) },
        },
      ],
    });
    const before = poseAt(t, 0);
    t.schedule([push(0, { forwards: 1 })]);
    const way = rotate(before.rotation, v(0, 0, 1));
    near(poseAt(t, 1).position, add(before.position, scale(way, 2)));
    // Steering the cart takes its rider along.
    t.schedule([push(1, {}), push(1, { forwards: 1 }, cart)]);
    const [cartAt, riderAt] = [poseAt(t, 1, cart), poseAt(t, 1)];
    const [cartThen, riderThen] = [poseAt(t, 3, cart), poseAt(t, 3)];
    expect(length(sub(cartThen.position, cartAt.position))).toBeCloseTo(4, 6);
    near(sub(riderThen.position, cartThen.position), sub(riderAt.position, cartAt.position));
  });

  it('adds to a block that moves it at the same time', () => {
    const t = scene();
    t.schedule([
      push(0, { forwards: 1 }),
      {
        ...cmd(0, 1, { object: who, kind: 'translate', by: v(0, 1, 0), space: 'scene' }),
        style: 'beginAndEndAbruptly',
      },
    ]);
    near(poseAt(t, 2).position, v(0, 1, 4));
  });

  it('stops something that isn’t being steered without changing anything', () => {
    const walk = cmd(0, 2, { object: who, kind: 'translate', by: v(0, 0, 3), space: 'scene' });
    const [without, with0] = [0, 1].map(() => scene({ cls: 'Biped', shape: person }));
    without!.schedule([walk]);
    with0!.schedule([walk, push(1, {}), push(3, {})]);
    for (const s of [0.5, 1, 1.5, 2, 3.5]) {
      expect(poseAt(with0!, s)).toEqual(poseAt(without!, s));
      expect(with0!.current().get(who)!.body).toEqual(without!.current().get(who)!.body);
    }
    expect(with0!.movedByBlock(who, micros(2.5))).toBe(false);
  });

  it('is refused past the joystick’s end, with no speed, or with a length', () => {
    const t = scene();
    for (const wrong of [{ forwards: 1.1 }, { across: -2 }, { forwards: NaN }, { speed: 0 }])
      expect(() => t.schedule([push(0, wrong)])).toThrow();
    expect(() => t.schedule([{ ...push(0, { forwards: 1 }), duration: micros(1) }])).toThrow();
  });

  it('counts as a block that moved it, for as long as it is pushed', () => {
    const t = scene();
    t.schedule([push(1, { forwards: 1 }), push(3, {})]);
    t.seek(micros(4));
    expect(t.movedByBlock(who, micros(2))).toBe(true);
    expect(t.movedByBlock(who, micros(3.5))).toBe(false);
  });
});

describe('somebody steered', () => {
  const body = Body.of(places)!;
  const walker = () => scene({ cls: 'Biped', shape: person });
  const foot = (t: Timeline, at: number, joint: string) => {
    const { position, rotation } = poseAt(t, at);
    return add(position, rotate(rotation, body.places(t.shown(who).human!).get(jointName(joint))!));
  };
  const clips = (t: Timeline, at: number) => {
    t.seek(micros(at));
    return (t.current().get(who)!.body?.layers ?? []).map((l) => l.clip);
  };
  /** How fast the foot that's down slides, as a part of how fast they go. */
  function sliding(t: Timeline, start: number): number {
    let [slid, planted] = [0, 0];
    for (let s = start; s < start + 3; s += 0.02)
      for (const [joint, other] of [
        ['leftFoot', 'rightFoot'],
        ['rightFoot', 'leftFoot'],
      ] as const) {
        const [a, b] = [foot(t, s, joint), foot(t, s + 0.02, joint)];
        if (a.y > foot(t, s, other).y - 0.03) continue;
        planted++;
        slid += Math.hypot(b.x - a.x, b.z - a.z) / 0.02;
      }
    expect(planted).toBeGreaterThan(40);
    const pace = length(sub(poseAt(t, start + 0.1).position, poseAt(t, start).position)) / 0.1;
    return slid / planted / pace;
  }

  /** An ordinary walk to a place 30 m off, forwards or backwards. */
  const ordinary = (way: 'usual' | 'backwards') => {
    const t = new Timeline();
    const spot = objectId('spot');
    const z = way === 'usual' ? 30 : -30;
    t.load(
      {
        backdrop: {},
        objects: [{ id: who, model: { standIn: 'who' }, class: 'Biped', transform: IDENTITY }],
        camera: { transform: IDENTITY },
        markers: [{ id: spot, transform: { ...IDENTITY, position: v(0, 0, z) } }],
      },
      () => person,
    );
    t.useHumanoids(library, null);
    const action = { object: who, kind: 'walk', to: spot, gait: 'walk', way } as const;
    const { value } = t.answer({ kind: 'naturalDuration', action, at: micros(0) }, () => false);
    t.schedule([
      { ...cmd(0, (value as number) / 1e6, action), style: 'beginAndEndAbruptly' } as StageCommand,
    ]);
    return t;
  };

  it('walks as an ordinary walk does, forwards and backwards, its feet sliding no more', () => {
    for (const [forwards, way, clip] of [
      [1, 'usual', 'walk'],
      [-1, 'backwards', 'walkBackwards'],
    ] as const) {
      const t = walker();
      t.schedule([push(0, { forwards })]);
      expect(clips(t, 2)).toEqual([clip]);
      expect(sliding(t, 1)).toBeLessThan(sliding(ordinary(way), 1) * 1.02);
    }
    const t = walker();
    t.schedule([push(0, { forwards: 1 })]);
    expect(poseAt(t, 2).position.z).toBeCloseTo(poseAt(ordinary('usual'), 2).position.z, 3);
  });

  it('runs when they go much faster than their walk', () => {
    const t = walker();
    t.schedule([push(0, { forwards: 1, speed: 6 })]);
    expect(clips(t, 2)).toEqual(['run']);
  });

  it('has no steps on the spot, and stands again soon after stopping', () => {
    const t = walker();
    t.schedule([push(0, { across: 1 }), push(1, { forwards: 1 }), push(2, {})]);
    expect(clips(t, 0.9)).toEqual([]);
    expect(clips(t, 1.5)).toEqual(['walk']);
    expect(clips(t, 2.1)).toEqual(['walk']);
    expect(clips(t, 2.25)).toEqual([]);
  });

  it('never jumps from one pose to another, however the joystick is pushed', () => {
    const t = walker();
    const wild = [1, 0.3, -1, -0.4, 0, 1, 0, -1, 1, 0.5, 0];
    t.schedule(wild.map((forwards, i) => push(i * 0.3, { forwards, speed: 3 })));
    const hand = (s: number) => {
      t.seek(micros(s));
      return body.places(t.shown(who).human!);
    };
    let most = 0;
    let before = hand(0);
    for (let s = 1 / 60; s < 4; s += 1 / 60) {
      const now = hand(s);
      for (const joint of ['leftFoot', 'rightHand', 'head'])
        most = Math.max(
          most,
          length(sub(now.get(jointName(joint))!, before.get(jointName(joint))!)),
        );
      before = now;
    }
    // An ordinary run's foot moves 20 cm in a sixtieth of a second.
    expect(most).toBeLessThan(0.2);
  });

  it('jumps as they go, and sits still if they’re steered sitting down', () => {
    const t = walker();
    t.schedule([
      push(0, { forwards: 1 }),
      cmd(1, 1, { object: who, kind: 'clip', clip: 'jump', repeat: false }),
    ]);
    // The jump is over the walk, so it's the one that shows.
    expect(clips(t, 1.5).at(-1)).toBe('jump');
    const sitting = walker();
    sitting.schedule([
      cmd(0, 1, { object: who, kind: 'posture', posture: 'sit' }),
      push(2, { forwards: 1 }),
    ]);
    expect(clips(sitting, 3)).toEqual([]);
    expect(sitting.transform(who).position.z).toBeGreaterThan(0.5);
  });
});

describe('an animal steered', () => {
  const animal = (more: Partial<Shape>): Shape => ({ ...block, ...more });
  const speeds = { walk: { clip: 'walk', speed: 0.5 }, run: { clip: 'run', speed: 2 } };

  it('keeps its own steps in pace with the ground, the other way round backwards', () => {
    const t = scene({ cls: 'Quadruped', shape: animal({ gaits: speeds }) });
    t.schedule([push(0, { forwards: 1 }), push(4, { forwards: -1 })]);
    t.seek(micros(4));
    expect(t.transform(who).position.z).toBeCloseTo(2, 6);
    expect(t.shown(who).own).toEqual([{ name: 'walk', time: 4, weight: 1 }]);
    t.seek(micros(7));
    expect(t.shown(who).own[0]!.time).toBeCloseTo(1, 6);
  });

  it('doesn’t skip a step while it grows', () => {
    const t = scene({ cls: 'Quadruped', shape: animal({ gaits: speeds }) });
    t.schedule([
      ...Array.from({ length: 40 }, (_, i) => push(i / 10, { forwards: 1, speed: 0.5 })),
      cmd(1, 2, { object: who, kind: 'resize', factor: v(3, 3, 3) }),
    ]);
    let before = 0;
    for (let s = 0.05; s < 4; s += 0.05) {
      t.seek(micros(s));
      const { time } = t.shown(who).own.find((l) => l.name === 'walk')!;
      expect(time - before).toBeGreaterThan(0);
      expect(time - before).toBeLessThan(0.06);
      before = time;
    }
  });

  it('hops, and is never left in mid-air', () => {
    const hopper = () => scene({ cls: 'Quadruped', shape: animal({ hop: true }) });
    const highest = (t: Timeline, from: number, to: number) => {
      let top = 0;
      for (let s = from; s < to; s += 0.01) top = Math.max(top, poseAt(t, s).position.y);
      return top;
    };
    for (let stop = 1; stop < 3; stop += 0.13) {
      const t = hopper();
      t.schedule([push(0, { forwards: 1 }), push(stop, {})]);
      expect(highest(t, 0, stop)).toBeGreaterThan(0.1);
      expect(poseAt(t, stop + 0.21).position.y).toBeCloseTo(0, 9);
      expect(rotate(t.transform(who).rotation, UP).y).toBeCloseTo(1, 9);
    }
    // One whose push keeps changing never jerks up or down, nor goes higher than a steady one.
    const steady = hopper();
    steady.schedule([push(0, { forwards: 1, speed: 4 })]);
    const t = hopper();
    const wild = [1, 0.3, -1, 0, 1, 0.5, -0.4, 1, 0, 0.8];
    t.schedule(wild.map((forwards, k) => push(k * 0.3, { forwards, speed: 4 })));
    const fastest = (one: Timeline) => {
      let most = 0;
      for (let s = 0; s < 4; s += 0.01)
        most = Math.max(
          most,
          Math.abs(poseAt(one, s + 0.01).position.y - poseAt(one, s).position.y),
        );
      return most;
    };
    expect(highest(t, 0, 4)).toBeLessThan(highest(steady, 0, 4) * 1.01);
    expect(fastest(t)).toBeLessThan(fastest(steady) * 1.01);
  });
});

describe('a bird and a fish steered', () => {
  const wings = (turns: number) =>
    new Map([
      [jointName('leftWingShoulder'), axisTurns(v(0, 0, 1), turns)],
      [jointName('rightWingShoulder'), axisTurns(v(0, 0, 1), -turns)],
    ]);
  const joints = new Map([
    [jointName('leftWingShoulder'), v(0.1, 0.4, 0)],
    [jointName('rightWingShoulder'), v(-0.1, 0.4, 0)],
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
  const fish: Shape = {
    joints: [],
    box: { min: v(-0.1, 0, -0.5), max: v(0.1, 0.4, 0.5) },
    jointPlaces: new Map(),
    gaits: { move: { clip: 'swim', speed: null } },
  };
  /** One steady push, and the same way as many, ten times a second. */
  const both = (options: Options) => {
    const [one, many] = [scene(options), scene(options)];
    one.schedule([push(0, { forwards: 1 }), push(3, {})]);
    many.schedule([
      ...Array.from({ length: 30 }, (_, i) => push(i / 10, { forwards: 1, across: 0 })),
      push(3, {}),
    ]);
    return [one, many] as const;
  };
  const layers = (t: Timeline, at: number) => {
    t.seek(micros(at));
    return t.current().get(who)!.body?.layers ?? [];
  };

  it('beats its wings, or swims, all the way, starting again at no push', () => {
    // With a walk of its own as well, a bird in the air still flies, and a fish still swims.
    const walk = { clip: 'walk', speed: 0.5 };
    const bee: Shape = { ...fish, gaits: { walk, move: { clip: 'fly', speed: null } } };
    const penguin: Shape = { ...fish, gaits: { walk, move: { clip: 'swim', speed: null } } };
    for (const [cls, shape, clip] of [
      ['Flyer', bird, 'fly'],
      ['Flyer', bee, 'fly'],
      ['Swimmer', fish, 'swim'],
      ['Swimmer', penguin, 'swim'],
    ] as const) {
      const [one, many] = both({ cls, shape, at: { position: v(0, 3, 0) } });
      for (let s = 0.05; s < 4; s += 0.05) {
        const [a, b] = [layers(one, s), layers(many, s)];
        expect(b.map((l) => l.clip)).toEqual(a.map((l) => l.clip));
        a.forEach((l, i) => {
          expect(b[i]!.time).toBeCloseTo(l.time, 6);
          expect(b[i]!.weight).toBeCloseTo(l.weight, 6);
        });
      }
      expect(layers(many, 2).find((l) => l.clip === clip)!.weight).toBeCloseTo(1, 6);
      expect(layers(many, 5)).toEqual([]);
    }
  });

  it('walks a bird that is on the ground', () => {
    const [, many] = both({ cls: 'Flyer', shape: bird });
    const clips = layers(many, 2).map((l) => l.clip);
    expect(clips).not.toEqual([]);
    expect(clips).not.toContain('fly');
  });
});

it('still turns when it has been tipped to face straight down', () => {
  const tipped = mul(axisTurns(UP, 0.1), axisTurns(v(1, 0, 0), 0.25));
  const t = scene({ at: { rotation: tipped } });
  t.schedule([push(0, { across: 1 })]);
  const { rotation } = poseAt(t, 1);
  near(rotate(rotation, v(0, 0, 1)), rotate(tipped, v(0, 0, 1)));
});
