/** Joints that go by Alice's axes, on a model made with others (spec 25). */
import {
  IDENTITY,
  STORY_LIBRARY,
  backstageId,
  jointName,
  micros,
  objectId,
  type DrawnPlace,
  type JointName,
  type Quat,
  type SceneObjectSetup,
  type StageCommand,
  type StageQuery,
  type StoryCall,
  type StoryContext,
  type Value,
  type Vec3,
} from '@storystage/story-api';
import { jointsOf, skeletonOf } from '@storystage/backstage';
import { describe, expect, it } from 'vitest';
import { aliceJoints, posedAsAlice, type AliceTurn } from './alice-joints.ts';
import { axisTurns, conjugate, mul, rotate, sub, unit, v } from './math.ts';
import { parentsOf } from './moved-joints.ts';
import { cmd } from './testing/conformance.ts';
import { STAND_IN_BOX, Timeline, hashState, type Shape } from './timeline.ts';

const pat = objectId('pat');
const ball = objectId('ball');
const J = jointName;

/** Somebody with their arms out to the sides, or hanging part of the way down, palms down. */
function body(armsDown = 0): Map<JointName, Vec3> {
  const places: [string, Vec3][] = [
    ['hips', v(0, 1, 0)],
    ['spine', v(0, 1.1, 0)],
    ['chest', v(0, 1.25, 0)],
    ['neck', v(0, 1.5, 0)],
    ['head', v(0, 1.6, 0)],
  ];
  for (const [side, out] of [
    ['left', 1],
    ['right', -1],
  ] as const) {
    const at = (part: string, x: number, y: number, z: number) =>
      places.push([side + part, v(out * x, y, z)]);
    const [c, s] = [Math.cos(armsDown), Math.sin(armsDown)];
    const arm = (part: string, far: number, z = 0) => at(part, 0.2 + far * c, 1.45 - far * s, z);
    at('Shoulder', 0.05, 1.45, 0);
    arm('UpperArm', 0);
    arm('LowerArm', 0.3);
    arm('Hand', 0.55);
    arm('IndexProximal', 0.65, 0.03);
    arm('IndexIntermediate', 0.68, 0.03);
    arm('IndexDistal', 0.7, 0.03);
    arm('LittleProximal', 0.65, -0.03);
    arm('LittleIntermediate', 0.67, -0.03);
    arm('LittleDistal', 0.68, -0.03);
    at('UpperLeg', 0.1, 0.95, 0);
    at('LowerLeg', 0.1, 0.5, 0);
    at('Foot', 0.1, 0.1, 0);
    at('Toes', 0.1, 0.02, 0.12);
  }
  return new Map(places.map(([joint, at]) => [J(joint), at]));
}
const PARENTS = parentsOf('Biped', undefined);
const DIRECTIONS = { up: v(0, 1, 0), forward: v(0, 0, 1) };
/** Odd axes at every joint, all different, as real models have. */
const odd = (rest: ReadonlyMap<JointName, Vec3>, by = 0.37): Map<JointName, Quat> =>
  new Map(
    [...rest.keys()].map((joint, i) => [
      joint,
      axisTurns(unit(v(Math.sin(i + 1), Math.cos(i * 1.3), 0.5))!, 0.2 + i * by),
    ]),
  );
/** The axes Alice would have at each joint, in the model's. */
const alices = (rest: ReadonlyMap<JointName, Vec3>, turns: ReadonlyMap<JointName, Quat>) => {
  const by = aliceJoints(rest, turns, PARENTS)!;
  return new Map([...by].map(([joint, turn]) => [joint, mul(turns.get(joint)!, turn)]));
};
const near = (a: Vec3, b: Vec3, what = '', digits = 6) => {
  for (const k of ['x', 'y', 'z'] as const) expect(a[k], `${what} ${k}`).toBeCloseTo(b[k], digits);
};

describe('Alice’s axes at each joint', () => {
  const rest = body();
  const all = alices(rest, odd(rest));
  const [UP, DOWN, AHEAD, BACK, LEFT, RIGHT] = [
    ...[v(0, 1, 0), v(0, -1, 0), v(0, 0, 1)],
    ...[v(0, 0, -1), v(1, 0, 0), v(-1, 0, 0)],
  ] as [Vec3, Vec3, Vec3, Vec3, Vec3, Vec3];

  it.each([
    // The joint, where its forward goes, and its up, on somebody with their arms straight out.
    ['hips', DOWN, AHEAD],
    ['spine', UP, BACK],
    ['chest', null, BACK],
    ['neck', UP, BACK],
    ['head', AHEAD, UP],
    ['leftShoulder', LEFT, UP],
    ['rightShoulder', RIGHT, UP],
    ['leftUpperArm', LEFT, UP],
    ['rightUpperArm', RIGHT, UP],
    ['leftLowerArm', LEFT, UP],
    ['rightLowerArm', RIGHT, UP],
    ['leftHand', LEFT, UP],
    ['rightHand', RIGHT, UP],
    ['leftIndexProximal', LEFT, UP],
    ['rightLittleDistal', RIGHT, UP],
    ['leftUpperLeg', DOWN, AHEAD],
    ['rightUpperLeg', DOWN, AHEAD],
    ['leftLowerLeg', DOWN, AHEAD],
    ['rightLowerLeg', DOWN, AHEAD],
    ['leftFoot', null, null],
    ['leftToes', AHEAD, UP],
  ])('%s', (joint, forward, up) => {
    const turn = all.get(J(joint))!;
    if (forward) near(rotate(turn, DIRECTIONS.forward), forward, 'forward');
    if (up)
      expect(
        rotate(turn, DIRECTIONS.up).y * up.y + rotate(turn, DIRECTIONS.up).z * up.z,
      ).toBeGreaterThan(0.97);
    // A foot points to its toes, and its top is up.
    if (joint === 'leftFoot') {
      near(rotate(turn, DIRECTIONS.forward), unit(v(0, -0.08, 0.12))!);
      expect(rotate(turn, DIRECTIONS.up).y).toBeGreaterThan(0.8);
    }
  });

  it('follow an arm that hangs, whose up is then out to its side', () => {
    const hanging = body(Math.PI / 3);
    const turns = alices(hanging, odd(hanging));
    for (const [side, out] of [
      ['left', 1],
      ['right', -1],
    ] as const)
      for (const part of ['UpperArm', 'LowerArm', 'Hand', 'IndexProximal']) {
        const turn = turns.get(J(side + part))!;
        near(rotate(turn, DIRECTIONS.forward), v(out * 0.5, -Math.sqrt(3) / 2, 0), side + part);
        near(rotate(turn, DIRECTIONS.up), v(out * (Math.sqrt(3) / 2), 0.5, 0), side + part);
      }
  });

  it('are the model’s own where it’s made as Alice’s are, or has no arms or legs to tell by', () => {
    const own = alices(rest, odd(rest));
    expect(aliceJoints(rest, own, PARENTS)).toBeNull();
    const head = new Map([[J('head'), v(0, 1, 0)]]);
    expect(aliceJoints(head, new Map(), PARENTS)).toBeNull();
    // A block that stands in for somebody has every joint in one place.
    const block = new Map([...rest.keys()].map((joint) => [joint, v(0, 1, 0)]));
    expect(aliceJoints(block, new Map(), PARENTS)).toBeNull();
  });
});

describe('a mark that stayed when another model was chosen', () => {
  const placed = (ids: readonly string[]) =>
    new Map(ids.map((id, i) => [J(id), v(Math.sin(i), 0.1 * i, Math.cos(i))]));

  it.each(['Quadruped', 'Flyer', 'Swimmer', 'Slitherer'] as const)(
    'means nothing on a %s',
    (cls) => {
      const rest = placed(jointsOf(skeletonOf(cls)!).map(({ id }) => id));
      expect(aliceJoints(rest, odd(rest), parentsOf(cls, undefined))).toBeNull();
    },
  );

  it('means nothing on a prop, which has no joints', () => {
    expect(aliceJoints(new Map(), new Map(), parentsOf('Prop', undefined))).toBeNull();
  });

  it('counts on any person whose limbs go another way from Alice’s, whoever made them', () => {
    // As our people have them, along the bone is up; a school's own may have it any way at all.
    const rest = body(0.6);
    const made = alices(rest, odd(rest));
    for (const by of [axisTurns(v(1, 0, 0), 0.25), axisTurns(v(0, 1, 0), 0.25)]) {
      const own = new Map([...made].map(([joint, q]) => [joint, mul(q, by)]));
      const table = aliceJoints(rest, own, PARENTS)!;
      for (const [joint, q] of made)
        for (const way of Object.values(DIRECTIONS))
          near(rotate(mul(own.get(joint)!, table.get(joint)!), way), rotate(q, way), joint);
    }
  });
});

function timeline(
  rest: ReadonlyMap<JointName, Vec3>,
  jointTurns: ReadonlyMap<JointName, Quat>,
  given: Partial<SceneObjectSetup> = {},
) {
  const shape: Shape = {
    ...{ joints: [...rest.keys()], box: STAND_IN_BOX, jointPlaces: rest, jointTurns },
    jointParents: PARENTS,
  };
  const t = new Timeline();
  const model = backstageId('test/Biped/person');
  t.load(
    {
      backdrop: {},
      objects: [
        { id: pat, class: 'Biped', model, transform: IDENTITY, ...given },
        {
          ...{ id: ball, class: 'Prop', model },
          transform: { ...IDENTITY, position: v(1.5, 2, 2.5) },
        },
      ],
      camera: { transform: { ...IDENTITY, position: v(0, 1.5, -8) } },
      markers: [],
    },
    () => shape,
  );
  return t;
}
const ask = (t: Timeline, query: StageQuery) => t.answer(query, () => false);
const drawn = (t: Timeline, joint: JointName, s: number): DrawnPlace => {
  t.seek(micros(s));
  const object = { object: pat, joint };
  return (ask(t, { kind: 'drawn', object, at: micros(s) }) as { value: DrawnPlace }).value;
};

const turn = (start: number, seconds: number, joint: string, axis: Vec3, turns: number) =>
  cmd(start, seconds, { object: pat, kind: 'joint', joint: J(joint), axis, turns });
const move = (start: number, seconds: number, joint: string, by: Vec3, along = 'joint') =>
  cmd(start, seconds, { object: pat, kind: 'jointMove', joint: J(joint), by, along } as never);
const [X, Y, Z] = [v(1, 0, 0), v(0, 1, 0), v(0, 0, 1)];
/** Turns, rolls and moves of both sides, the back, the neck and the head, some at once. */
const BUSY: readonly StageCommand[] = [
  turn(0, 1, 'leftLowerArm', Y, 0.25),
  turn(0, 1, 'rightLowerArm', X, -0.2),
  turn(0.5, 1, 'leftLowerArm', Z, 0.1),
  turn(0, 1, 'spine', Y, 0.05),
  turn(0.2, 1, 'neck', X, 0.06),
  turn(0.2, 1, 'head', Y, 0.1),
  turn(1, 1, 'rightUpperLeg', X, 0.2),
  turn(1, 1, 'rightLowerLeg', X, -0.2),
  turn(1, 1, 'leftHand', Y, 0.1),
  turn(1.5, 0, 'leftIndexProximal', X, 0.2),
  move(1, 1, 'leftUpperArm', v(0, 0, -0.0725)),
  move(1.2, 1, 'rightUpperArm', v(0.05, 0.02, -0.1)),
  turn(1.2, 1, 'rightUpperArm', Y, 0.15),
  move(1.5, 1, 'leftFoot', v(0, 0.1, 0.1), 'straight'),
];

describe('a model marked to go by Alice’s axes', () => {
  const rest = body(0.6);
  // The same person with the joints Alice would have made, whom every other should match.
  const made = alices(rest, odd(rest));

  it('does as one that Alice made does, whatever its own axes are', () => {
    const alice = timeline(rest, made);
    alice.schedule(BUSY);
    for (const turns of [odd(rest), odd(rest, 0.11), new Map<JointName, Quat>()]) {
      const marked = timeline(rest, turns, { jointAxes: 'alice' });
      marked.schedule(BUSY);
      for (const s of [0.4, 1.3, 1.7, 3])
        for (const joint of rest.keys()) {
          const [is, should] = [drawn(marked, joint, s), drawn(alice, joint, s)];
          near(is.position, should.position, `${joint} at ${s}`);
          for (const way of [X, Y, Z])
            near(rotate(is.axes, way), rotate(should.axes, way), `${joint}'s axes at ${s}`);
        }
    }
  });

  it('bends an elbow left and lifts a shoulder backwards, where its own axes wouldn’t', () => {
    // Up along each limb, as most makers have them.
    const own = new Map([...made].map(([joint, q]) => [joint, mul(q, axisTurns(X, 0.25))]));
    for (const side of ['left', 'right']) {
      const [elbow, hand, shoulder] = ['LowerArm', 'Hand', 'UpperArm'].map((p) => J(side + p)) as [
        JointName,
        JointName,
        JointName,
      ];
      const went = (given: Partial<SceneObjectSetup>, c: StageCommand, joint: JointName) => {
        const t = timeline(rest, own, given);
        const was = drawn(t, joint, 0).position;
        t.schedule([c]);
        return sub(drawn(t, joint, 2).position, was);
      };
      const bend = turn(0, 1, elbow, Y, 0.25);
      const far = Math.hypot(...Object.values(went({ jointAxes: 'alice' }, bend, hand)));
      expect(far).toBeCloseTo(0.25 * Math.SQRT2, 6);
      expect(Math.hypot(...Object.values(went({}, bend, hand)))).toBeCloseTo(0, 6);
      const shrug = move(0, 1, shoulder, v(0, 0, -0.0725));
      expect(went({ jointAxes: 'alice' }, shrug, shoulder).y).toBeCloseTo(0.0725 * Math.sin(0.6));
      expect(went({}, shrug, shoulder).y).not.toBeCloseTo(0.0725 * Math.sin(0.6), 2);
    }
  });

  it('changes nothing on one that Alice made, and nothing in a pose that was set by hand', () => {
    const joints = { [J('leftLowerArm')]: axisTurns(v(0.6, 0, 0.8), 0.2) };
    const [plain, marked] = [
      timeline(rest, made, { joints }),
      timeline(rest, made, { joints, jointAxes: 'alice' }),
    ];
    for (const t of [plain, marked]) t.schedule(BUSY);
    for (const s of [0, 1.3, 3])
      for (const joint of rest.keys())
        expect(drawn(marked, joint, s)).toEqual(drawn(plain, joint, s));
    const turns = odd(rest);
    const [as, is] = [
      timeline(rest, turns, { joints }),
      timeline(rest, turns, { joints, jointAxes: 'alice' }),
    ];
    for (const joint of rest.keys())
      expect(drawn(is, joint, 0).position).toEqual(drawn(as, joint, 0).position);
  });
});

describe('a marked object whose new model has no elbows', () => {
  const ids = (cls: 'Quadruped' | 'Flyer') => jointsOf(skeletonOf(cls)!).map(({ id }) => id);
  const spread = (all: readonly string[]) =>
    new Map(all.map((id, i) => [J(id), v(Math.sin(i), 0.1 * i, Math.cos(i))]));
  const blocks = [
    turn(0, 1, 'neck', Y, 0.1),
    turn(0.5, 1, 'head', X, 0.1),
    move(1, 1, 'neck', v(0, 0, -0.05)),
  ];
  const elbow = [turn(0, 1, 'leftLowerArm', Y, 0.25)];

  it.each([
    ['a four-legged animal', 'Quadruped', spread(ids('Quadruped'))],
    ['a bird', 'Flyer', spread(ids('Flyer'))],
    [
      'a school’s own model with no elbows or knees',
      'Biped',
      new Map([...body()].filter(([joint]) => !/Arm|Hand|Leg|Foot|Toes|Index|Little/.test(joint))),
    ],
  ] as const)('%s does as it would without the mark', (_, cls, rest) => {
    const turns = odd(rest);
    const [plain, marked] = [
      timeline(rest, turns, { class: cls }),
      timeline(rest, turns, { class: cls, jointAxes: 'alice' }),
    ];
    expect(marked.turnsToAlices(pat)).toBeNull();
    for (const t of [plain, marked]) {
      t.schedule(blocks);
      // A block for a joint it hasn't got stops with the message it always has.
      expect(() => t.schedule(elbow)).toThrow('pat has no joint called leftLowerArm');
    }
    for (const s of [0, 0.7, 1.5, 3]) {
      for (const joint of rest.keys())
        expect(drawn(marked, joint, s), `${joint} at ${s}`).toEqual(drawn(plain, joint, s));
      expect(hashState(marked.current())).toBe(hashState(plain.current()));
    }
  });

  it('a person with knees and no elbows still has the joints there are go by Alice’s', () => {
    const rest = new Map([...body()].filter(([joint]) => !/Arm|Hand|Index|Little/.test(joint)));
    const marked = timeline(rest, odd(rest), { jointAxes: 'alice' });
    const alice = timeline(rest, alices(rest, odd(rest)));
    for (const t of [marked, alice]) t.schedule([...blocks, turn(0, 1, 'leftLowerLeg', X, -0.2)]);
    for (const joint of rest.keys())
      near(drawn(marked, joint, 3).position, drawn(alice, joint, 3).position, joint);
  });
});

describe('a marked person with only some of the joints', () => {
  const whole = body(0.6);
  const without = (gone: (joint: JointName, i: number) => boolean) =>
    new Map([...whole].filter(([joint], i) => !gone(joint, i)));
  /** Turns and moves every joint there is, and expects a real place and a whole turn for each. */
  const works = (rest: ReadonlyMap<JointName, Vec3>, what: string) => {
    const t = timeline(rest, odd(rest), { jointAxes: 'alice' });
    for (const q of t.turnsToAlices(pat)?.values() ?? [])
      expect(Math.hypot(q.x, q.y, q.z, q.w), what).toBeCloseTo(1, 6);
    t.schedule(
      [...rest.keys()].flatMap((joint) => [
        turn(0, 1, joint, Y, 0.1),
        move(0.5, 1, joint, v(0.02, 0.01, -0.05)),
      ]),
    );
    for (const joint of rest.keys()) {
      const { position, rotation, axes } = drawn(t, joint, 2);
      const all = [position, rotation, axes].flatMap((part) => Object.values(part) as number[]);
      expect(all.every(Number.isFinite), `${what}: ${joint}`).toBe(true);
    }
    return t;
  };

  it('works with any one of them missing', () => {
    for (const joint of whole.keys())
      works(
        without((j) => j === joint),
        `no ${joint}`,
      );
  });

  it.each([
    ['no fingers', /Index|Little/],
    ['no separate neck', /^neck$/],
    ['no neck or head', /^(neck|head)$/],
    ['no back', /^(spine|chest)$/],
    ['no hands', /Hand|Index|Little/],
    ['no collar bones or upper arms', /Shoulder|UpperArm/],
    ['no feet', /Foot|Toes/],
    ['elbows and nothing else', /^(?!.*LowerArm)/],
    ['one arm', /^right.*(Shoulder|Arm|Hand|Index|Little)/],
  ])('works with %s', (what, gone) => {
    works(
      without((joint) => gone.test(joint)),
      what,
    );
  });

  it('works with any few of them, and with some in one place', () => {
    for (let n = 1; n <= 60; n++) {
      const some = without((_, i) => Math.sin(n * 12.9898 + i * 78.233) > (n % 5) / 4 - 0.5);
      if (some.size > 0) works(some, `some ${n}`);
      // Every third joint is where the one before it is, as a maker's spare bone can be.
      let last = v(0, 1, 0);
      const rest = [...whole].map(([joint, at], i) => {
        if (i % 3 !== n % 3) last = at;
        return [joint, last] as const;
      });
      works(new Map(rest), `together ${n}`);
    }
  });

  it('leaves a joint it can’t work out with its own axes', () => {
    // A hand with nothing beyond it or above it has no bone to go along.
    const rest = without((joint) =>
      /^left(Shoulder|UpperArm|LowerArm|Index.*|Little.*)$/.test(joint),
    );
    const t = works(rest, 'a hand alone');
    const hand = J('leftHand');
    const table = t.turnsToAlices(pat)!;
    expect(table.has(J('rightHand'))).toBe(true);
    expect(table.has(hand)).toBe(false);
    const [plain, marked] = [
      timeline(rest, odd(rest)),
      timeline(rest, odd(rest), { jointAxes: 'alice' }),
    ];
    for (const one of [plain, marked]) one.schedule([turn(0, 1, hand, Y, 0.1)]);
    expect(drawn(marked, hand, 2)).toEqual(drawn(plain, hand, 2));
  });
});

/** Runs one block on a joint to its end, as the runtime would. */
function drive(t: Timeline, name: string, joint: string, args: Record<string, Value>) {
  let seq = 1000;
  const context: StoryContext = {
    now: micros(0),
    emit: (command) =>
      t.schedule([{ ...command, seq: seq++, start: micros(0) } as unknown as StageCommand]),
    random: () => 0,
    sounds: {},
  };
  const target: Value = { kind: 'joint', object: pat, joint };
  const call = { node: 'n', target, name, args, details: {} } as unknown as StoryCall;
  const steps = STORY_LIBRARY[name]!(call, context);
  let input: unknown;
  for (;;) {
    const step = steps.next(input);
    if (step.done) return;
    input = step.value.kind === 'sleep' ? undefined : ask(t, step.value.query);
  }
}

describe('blocks that read which way a joint goes', () => {
  const rest = body(0.6);
  const target = { target: { kind: 'object', id: ball } as unknown as Value };
  const after = (
    turns: ReadonlyMap<JointName, Quat>,
    mark: boolean,
    name: string,
    joint: string,
  ) => {
    // Not from rest, and not upright. A pose goes by the model's axes, marked or not.
    const lean = mul(
      mul(conjugate(turns.get(J('spine'))!), axisTurns(X, 0.04)),
      turns.get(J('spine'))!,
    );
    const joints = { [J('spine')]: lean };
    const t = timeline(rest, turns, mark ? { joints, jointAxes: 'alice' } : { joints });
    drive(t, name, joint, name === 'orientToUpright' ? {} : target);
    return drawn(t, J(joint), 2);
  };
  const same = (a: DrawnPlace, b: DrawnPlace, by: 'rotation' | 'axes', what: string) => {
    for (const way of [X, Y, Z]) near(rotate(a[by], way), rotate(b[by], way), what, 5);
  };
  const BLOCKS = ['pointAt', 'turnToFace', 'orientToUpright', 'orientTo'];

  it.each(BLOCKS)('%s: a head, a neck and a back end up as they always did', (name) => {
    for (const joint of ['head', 'neck', 'spine'])
      same(
        after(odd(rest), true, name, joint),
        after(odd(rest), false, name, joint),
        'rotation',
        joint,
      );
  });

  it.each(BLOCKS)('%s: a limb ends up as on a model that Alice made', (name) => {
    for (const joint of ['leftHand', 'rightLowerArm', 'leftUpperLeg'])
      same(
        after(odd(rest), true, name, joint),
        after(alices(rest, odd(rest)), false, name, joint),
        'axes',
        joint,
      );
  });
});

describe('a pose Alice saved of somebody who has one of our models', () => {
  const rest = body(1);
  const turns = odd(rest);
  /** As a model's own are: what each joint it has hangs from, of those it has. */
  const parents = new Map(
    [...rest.keys()].map((joint) => {
      let above = PARENTS.get(joint) ?? null;
      while (above && !rest.has(above)) above = PARENTS.get(above) ?? null;
      return [joint, above] as const;
    }),
  );
  const alices = aliceJoints(rest, turns, parents)!;
  /** How far the stage's own way of standing is from rest, at some joints. */
  const back = new Map([
    [J('leftUpperArm'), axisTurns(v(1, 0, 0), 0.1)],
    [J('leftLowerArm'), axisTurns(v(0, 0, 1), 0.07)],
    [J('spine'), axisTurns(v(0, 1, 0), 0.05)],
  ]);
  /** Which way a joint's axes are turned in the end, in the model's. */
  const axes = (joint: JointName, pose: ReadonlyMap<JointName, Quat>): Quat => {
    const above = parents.get(joint) ?? null;
    const own = mul(above ? conjugate(turns.get(above)!) : IDENTITY.rotation, turns.get(joint)!);
    const stands = mul(own, conjugate(back.get(joint) ?? IDENTITY.rotation));
    const now = mul(stands, pose.get(joint) ?? IDENTITY.rotation);
    return above ? mul(axes(above, pose), now) : now;
  };
  const inAlice = (joint: JointName, pose: ReadonlyMap<JointName, Quat>) =>
    mul(axes(joint, pose), alices.get(joint)!);
  const same = (a: Quat, b: Quat) =>
    expect(Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w)).toBeCloseTo(1, 9);
  const turn = (by: number): AliceTurn => ({ turn: axisTurns(unit(v(1, by, 0.3))!, by) });
  const posed = (saved: ReadonlyMap<JointName, AliceTurn>) =>
    posedAsAlice(saved, alices, turns, parents, back);

  it('has each joint turned within the one above it as it was in Alice', () => {
    const joints = ['leftUpperArm', 'leftLowerArm', 'leftHand', 'rightUpperLeg', 'head'].map(J);
    const saved = new Map(joints.map((joint, i) => [joint, turn(0.11 + i / 20)]));
    const pose = posed(saved);
    expect([...pose.keys()].sort()).toEqual([...joints].sort());
    for (const joint of joints) {
      const above = inAlice(parents.get(joint)!, pose);
      same(inAlice(joint, pose), mul(above, saved.get(joint)!.turn));
    }
  });

  it('turns the hips and the back each by the whole person, as both hang from it in Alice', () => {
    const saved = new Map([
      [J('spine'), turn(0.2)],
      [J('hips'), turn(0.13)],
    ]);
    const pose = posed(saved);
    for (const [joint, { turn }] of saved) same(inAlice(joint, pose), turn);
    // The hips alone leave the back where it stood.
    const sat = posed(new Map([[J('hips'), turn(0.13)]]));
    same(axes(J('spine'), sat), axes(J('spine'), new Map()));
    expect(Math.abs(sat.get(J('spine'))!.w)).toBeLessThan(0.99);
  });

  it('turns a joint from where it is when it’s told to, and leaves out one it hasn’t got', () => {
    const hand = J('leftHand');
    const by = turn(0.1).turn;
    const pose = posed(
      new Map([
        [hand, { turn: by, onItself: true }],
        [J('jaw'), turn(0.1)],
      ]),
    );
    expect([...pose.keys()]).toEqual([hand]);
    same(inAlice(hand, pose), mul(inAlice(hand, new Map()), by));
  });
});
