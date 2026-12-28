/**
 * Blocks aimed at a joint go to where it really is, and "place" measures from the outside of both
 * things as they'll face (#1488; the owner's choices of 27 Dec 2026).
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
  type StoryClass,
  type Vec3,
} from '@storystage/story-api';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Box } from './hull.ts';
import { Body } from './humanoid/body.ts';
import { loadHumanLibrary, type HumanLibrary } from './humanoid/library.ts';
import { modelTurns } from './humanoid/pose.ts';
import { add, axisTurns, dot, length, mul, rotate, sub, unit, v } from './math.ts';
import { loadNavigation, type NavigationMaker } from './navigation.ts';
import type { Rod } from './rods.ts';
import { cmd } from './testing/conformance.ts';
import { Timeline, type Shape } from './timeline.ts';

const J = jointName;
const PERSON: readonly [string, number, number, number][] = [
  ['hips', 0, 1, 0],
  ['spine', 0, 1.1, 0],
  ['chest', 0, 1.3, 0],
  ['neck', 0, 1.5, 0],
  ['head', 0, 1.6, 0],
  ['jaw', 0, 1.62, 0.08],
  ...[1, -1].flatMap((s): [string, number, number, number][] => {
    const side = s > 0 ? 'left' : 'right';
    return [
      [`${side}UpperArm`, s * 0.2, 1.45, 0],
      [`${side}LowerArm`, s * 0.5, 1.45, 0],
      [`${side}Hand`, s * 0.75, 1.45, 0],
      [`${side}IndexProximal`, s * 0.83, 1.45, 0],
      [`${side}UpperLeg`, s * 0.1, 0.95, 0],
      [`${side}LowerLeg`, s * 0.1, 0.5, 0],
      [`${side}Foot`, s * 0.1, 0.08, 0],
    ];
  }),
];
const places = new Map<JointName, Vec3>(PERSON.map(([j, x, y, z]) => [J(j), v(x, y, z)]));
const body = Body.of(places)!;
const around = (x: [number, number], y: [number, number], z: [number, number]): Box => ({
  min: v(x[0], y[0], z[0]),
  max: v(x[1], y[1], z[1]),
});
/** The skin of the head and the right hand. The other joints move none. */
const SKIN = new Map<JointName | null, Box>([
  [J('head'), around([-0.08, 0.08], [1.58, 1.8], [-0.1, 0.09])],
  [J('jaw'), around([-0.05, 0.05], [1.58, 1.65], [0, 0.11])],
  [J('rightHand'), around([-0.83, -0.75], [1.43, 1.47], [-0.04, 0.04])],
  [J('rightIndexProximal'), around([-0.93, -0.83], [1.44, 1.46], [0.01, 0.03])],
]);
const person: Shape = {
  joints: [...places.keys()],
  box: around([-0.95, 0.95], [0, 1.8], [-0.2, 0.2]),
  jointPlaces: places,
  jointBoxes: () => SKIN,
};
const thing = (box: Box): Shape => ({ joints: [], box, jointPlaces: new Map() });
/** Its origin isn't its middle, as most things' aren't. */
const BALL = around([-0.1, 0.1], [0, 0.2], [-0.1, 0.1]);
const BENCH = around([-0.8, 0.8], [0, 0.5], [-0.2, 0.2]);
const SOFA = around([-0.9, 0.9], [0, 0.8], [-0.4, 0.4]);

const [ann, ben, ball, bench, sofa] = ['ann', 'ben', 'ball', 'bench', 'sofa'].map(objectId) as [
  ReturnType<typeof objectId>,
  ReturnType<typeof objectId>,
  ReturnType<typeof objectId>,
  ReturnType<typeof objectId>,
  ReturnType<typeof objectId>,
];
const about = (degrees: number): Quat => axisTurns(v(0, 1, 0), degrees / 360);
const [X, Y, Z] = [v(1, 0, 0), v(0, 1, 0), v(0, 0, 1)];

let library: HumanLibrary;
let navigation: NavigationMaker;
beforeAll(async () => {
  [library, navigation] = await Promise.all([loadHumanLibrary(), loadNavigation()]);
});

const SHAPES: Record<string, Shape> = {
  ...{ ann: person, ben: person },
  ...{ ball: thing(BALL), bench: thing(BENCH), sofa: thing(SOFA) },
};
type Place = { at: Vec3; turn?: number };
function scene(
  objects: Record<string, Place>,
  commands: readonly object[],
  shapes: Record<string, Shape> = {},
): Timeline {
  const setup: SceneSetup = {
    backdrop: {},
    objects: Object.entries(objects).map(([id, { at, turn = 0 }]) => ({
      id: objectId(id),
      model: { standIn: id },
      class: (SHAPES[id] === person ? 'Biped' : 'Prop') as StoryClass,
      transform: { ...IDENTITY, position: at, rotation: about(turn) },
    })),
    camera: { transform: { ...IDENTITY, position: v(0, 1.5, -8) } },
    markers: [],
  };
  const t = new Timeline();
  t.load(setup, (o) => shapes[o.id] ?? SHAPES[o.id]!);
  t.useHumanoids(library, navigation);
  t.schedule(commands.map((c, i) => ({ ...c, seq: i + 1 }) as StageCommand));
  return t;
}
/** Ann waves: her right hand is up from soon after 0 s to 4 s. */
const wave = cmd(0, 4, { object: ann, kind: 'gesture', gesture: 'wave' });
const HAND = { object: ann, joint: J('rightHand') };
const HEAD = { object: ann, joint: J('head') };
/** When the blocks start. */
const AT = 1.2;

/** Where a joint of the main skeleton is as it's drawn, and how it has turned from its rest. */
const drawn = (t: Timeline, who: typeof ann, joint: string) => {
  const { position, rotation } = t.transform(who);
  const pose = t.shown(who).human!;
  return {
    at: add(position, rotate(rotation, body.places(pose).get(J(joint))!)),
    turn: mul(rotation, modelTurns(pose).get(J(joint))!),
  };
};
const facing = (t: Timeline, id: typeof ann) => rotate(t.transform(id).rotation, Z);
const near = (a: Vec3, b: Vec3, by = 1e-6) => expect(length(sub(a, b))).toBeLessThan(by);

describe('a block aimed at a joint', () => {
  const one = (action: object, at = AT) => {
    const t = scene({ ann: { at: v(0.4, 0, 0.3), turn: 30 }, ball: { at: v(-1, 0.5, 1) } }, [
      wave,
      cmd(AT, 0, { object: ball, ...action } as never),
    ]);
    t.seek(micros(at));
    return t;
  };

  it('has a hand that is up, well away from where it rests', () => {
    const t = one({ kind: 'translate', by: v(0, 0, 0), space: 'self' });
    const rest = t.restPlace(ann, J('rightHand'))!;
    expect(length(sub(drawn(t, ann, 'rightHand').at, rest))).toBeGreaterThan(0.3);
  });

  it('moves to it', () => {
    const t = one({ kind: 'moveTo', target: HAND });
    near(t.transform(ball).position, drawn(t, ann, 'rightHand').at);
  });

  it.each([0.4, -0.4])('moves %s m toward it', (amount) => {
    const t = one({ kind: 'moveToward', target: HAND, amount });
    const from = v(-1, 0.5, 1);
    const way = unit(sub(drawn(t, ann, 'rightHand').at, from))!;
    near(t.transform(ball).position, add(from, v(way.x * amount, way.y * amount, way.z * amount)));
  });

  it('points at it', () => {
    const t = one({ kind: 'orient', to: { pointAt: HAND } });
    near(facing(t, ball), unit(sub(drawn(t, ann, 'rightHand').at, v(-1, 0.5, 1)))!);
  });

  it('turns to face it, staying upright', () => {
    const t = one({ kind: 'turnToFace', target: HAND });
    const way = sub(drawn(t, ann, 'rightHand').at, v(-1, 0.5, 1));
    near(facing(t, ball), unit(v(way.x, 0, way.z))!);
  });

  it('lines up with it, counting the whole raised arm', () => {
    const t = one({ kind: 'orient', to: { lineUpWith: HAND } });
    for (const k of [X, Y, Z])
      near(rotate(t.transform(ball).rotation, k), rotate(drawn(t, ann, 'rightHand').turn, k));
    // The hand's own turn alone is far from it.
    const theirs = t.transform(ann).rotation;
    expect(dot(rotate(t.transform(ball).rotation, X), rotate(theirs, X))).toBeLessThan(0.8);
  });

  it('moves to it and lines up with it', () => {
    const t = one({ kind: 'moveAndOrientTo', target: HAND });
    near(t.transform(ball).position, drawn(t, ann, 'rightHand').at);
    near(facing(t, ball), rotate(drawn(t, ann, 'rightHand').turn, Z));
  });

  it('goes by where it is as the block starts', () => {
    const t = one({ kind: 'moveTo', target: HAND });
    const then = t.transform(ball).position;
    t.seek(micros(AT + 0.35));
    near(t.transform(ball).position, then);
    expect(length(sub(drawn(t, ann, 'rightHand').at, then))).toBeGreaterThan(0.01);
  });

  it('leaves the questions and the camera as they were', () => {
    const t = one({ kind: 'moveTo', target: HAND });
    const answer = t.answer({ kind: 'transform', object: HAND, at: micros(AT) }, () => false);
    near((answer as { value: { position: Vec3 } }).value.position, t.restPlace(ann, HAND.joint)!);
  });

  it("finds a mouth where the head has gone, though a person's clips don't move mouths", () => {
    const tip = cmd(0, 0.5, { object: ann, kind: 'joint', joint: J('head'), axis: X, turns: 0.1 });
    const t = scene({ ann: { at: v(0, 0, 0) }, ball: { at: v(0, 0, 2) } }, [
      tip,
      cmd(AT, 0, { object: ball, kind: 'moveTo', target: { object: ann, joint: J('jaw') } }),
    ]);
    t.seek(micros(AT));
    const head = drawn(t, ann, 'head');
    // The learner's turn is on top of the pose.
    const turn = mul(head.turn, axisTurns(X, 0.1));
    const jaw = sub(places.get(J('jaw'))!, places.get(J('head'))!);
    near(t.transform(ball).position, add(head.at, rotate(turn, jaw)), 0.02);
  });
});

describe('people who go by each other', () => {
  const two = { ann: { at: v(0, 0, 0) }, ben: { at: v(0.5, 0, 0.9), turn: 180 } };
  const other = { ann: ben, ben: ann };
  const both = (kind: 'lookAt' | 'reach', joint: string) =>
    (['ann', 'ben'] as const).map((id) =>
      cmd(0.2, 0.5, {
        ...{ object: objectId(id), kind, target: { object: other[id], joint: J(joint) } },
        ...(kind === 'reach' ? { then: 'stay' } : {}),
      } as never),
    );

  it.each([
    ['look at each other’s heads', both('lookAt', 'head')],
    ['reach for each other’s hands', both('reach', 'leftHand')],
    ['do both', [...both('lookAt', 'rightHand'), ...both('reach', 'rightHand')]],
  ])('%s, and are the same whichever moment came before', (_, commands) => {
    const [played, jumped] = [scene(two, commands), scene(two, commands)];
    for (let i = 0; i <= 90; i++) played.seek(micros(i / 60));
    jumped.seek(micros(4));
    jumped.seek(micros(1.5));
    for (const id of [ann, ben]) expect(jumped.shown(id)).toEqual(played.shown(id));
  });

  it('look each other in the face, one of them lower down', () => {
    const t = scene({ ...two, ben: { ...two.ben, at: v(0.5, -0.5, 0.9) } }, both('lookAt', 'head'));
    t.seek(micros(2.5));
    const [a, b] = [drawn(t, ann, 'head'), drawn(t, ben, 'head')];
    // He's lower, so she looks down, and he looks up.
    expect(a.at.y - b.at.y).toBeGreaterThan(0.2);
    expect(rotate(a.turn, Z).y).toBeLessThan(-0.1);
    expect(rotate(b.turn, Z).y).toBeGreaterThan(rotate(a.turn, Z).y + 0.1);
  });
});

describe('walking to a joint', () => {
  it('stops on the ground beside a raised hand', () => {
    const objects = { ann: { at: v(0, 0, 0) }, ben: { at: v(-3, 0, 0), turn: 90 } };
    const t = scene(objects, [
      wave,
      cmd(AT, 2, { object: ben, kind: 'walk', to: HAND, gait: 'walk' }),
    ]);
    t.seek(micros(AT));
    const hand = drawn(t, ann, 'rightHand').at;
    t.seek(micros(AT + 2));
    const { x, y, z } = t.transform(ben).position;
    expect(y).toBeCloseTo(0, 6);
    expect(Math.hypot(x - hand.x, z - hand.z)).toBeLessThan(0.8);
    expect(Math.hypot(x - hand.x, z - hand.z)).toBeGreaterThan(0.3);
  });

  /** From a joint to the next, 12 cm thick. */
  const limb = (joint: string, to: Vec3): Rod => {
    const from = places.get(J(joint))!;
    return { joint: J(joint), from, to, thick: 0.12, skin: 0.12 };
  };
  const RODS = [
    limb('hips', v(0, 1.3, 0)),
    limb('chest', v(0, 1.5, 0)),
    limb('head', v(0, 1.75, 0)),
    ...['left', 'right'].flatMap((side) => {
      const x = side === 'left' ? 0.1 : -0.1;
      return [limb(`${side}UpperLeg`, v(x, 0.5, 0)), limb(`${side}LowerLeg`, v(x, 0.08, 0))];
    }),
  ];
  const lie = cmd(0, 0.5, { object: ann, kind: 'posture', posture: 'lie' });
  it.each([0, 45, 90, 135, 180, 225, 270, 315])(
    'stops beside somebody lying down, never on them, coming from %i degrees',
    (from) => {
      const start = rotate(axisTurns(Y, from / 360), v(0, 0, 4));
      const t = scene(
        { ann: { at: v(0, 0, 0) }, ben: { at: start } },
        [lie, cmd(AT, 2, { object: ben, kind: 'walk', to: HEAD, gait: 'walk' })],
        { ann: { ...person, rods: () => RODS } },
      );
      t.seek(micros(AT + 2));
      const { x, z } = t.transform(ben).position;
      const near = (joint: string) => {
        const { at } = drawn(t, ann, joint);
        return Math.hypot(at.x - x, at.z - z);
      };
      expect(near('head')).toBeLessThan(0.75);
      for (const [joint] of PERSON.filter(([j]) => !/Arm|Hand|Index|jaw/.test(j)))
        expect(near(joint), joint).toBeGreaterThan(0.3);
    },
  );
});

describe('"place" beside a joint', () => {
  const S = Math.SQRT1_2;
  const beside = (relation: string, target: object, before: object, gap = 0, turn = 0) => {
    const t = scene({ ann: { at: v(0, 0, 0), turn }, ball: { at: v(0, 0, 3) } }, [
      before,
      cmd(AT, 0, { object: ball, kind: 'place', relation, target, gap } as never),
    ]);
    t.seek(micros(AT));
    return t;
  };
  const middle = (t: Timeline) => add(t.transform(ball).position, v(0, 0.1, 0));

  it("goes in front of the face, by the way the head faces, clear of the jaw's skin", () => {
    const tip = cmd(0, 0.5, {
      object: ann,
      kind: 'joint',
      joint: J('head'),
      axis: X,
      turns: 1 / 8,
    });
    const t = beside('inFrontOf', HEAD, tip, 0.05);
    const { at, turn } = drawn(t, ann, 'head');
    const now = mul(turn, axisTurns(X, 1 / 8));
    const [front, up] = [rotate(now, Z), rotate(now, Y)];
    const from = sub(middle(t), at);
    // The ball's box isn't turned, so tipped, it reaches further along the way it's put.
    const reach = 0.1 * (Math.abs(front.x) + Math.abs(front.y) + Math.abs(front.z));
    expect(dot(from, front)).toBeCloseTo(0.11 + 0.05 + reach, 2);
    expect(dot(from, up)).toBeCloseTo((1.58 + 1.8) / 2 - 1.6, 2);
    expect(front.y).toBeLessThan(-S + 0.2);
  });

  it('goes straight up above a raised hand, clear of its fingers', () => {
    const t = beside('above', HAND, wave);
    const { at, turn } = drawn(t, ann, 'rightHand');
    const skin = around([-0.93, -0.75], [1.43, 1.47], [-0.04, 0.04]);
    const corners = [skin.min.x, skin.max.x].flatMap((x) =>
      [skin.min.y, skin.max.y].flatMap((y) =>
        [skin.min.z, skin.max.z].map((z) =>
          add(at, rotate(turn, sub(v(x, y, z), places.get(HAND.joint)!))),
        ),
      ),
    );
    const top = Math.max(...corners.map((p) => p.y));
    expect(t.transform(ball).position.y).toBeCloseTo(top, 6);
    const mid = (k: 'x' | 'z') =>
      (Math.max(...corners.map((p) => p[k])) + Math.min(...corners.map((p) => p[k]))) / 2;
    expect(middle(t).x).toBeCloseTo(mid('x'), 6);
    expect(middle(t).z).toBeCloseTo(mid('z'), 6);
  });

  it('goes by the way she faces beside a hand', () => {
    const t = beside('inFrontOf', HAND, wave, 0.2, 90);
    const from = sub(middle(t), drawn(t, ann, 'rightHand').at);
    expect(from.x).toBeGreaterThan(0.29);
  });

  it('measures from the joint itself if it moves no skin', () => {
    const t = beside('above', { object: ann, joint: J('chest') }, wave);
    const { at } = drawn(t, ann, 'chest');
    near(t.transform(ball).position, at);
  });
});

describe('"place" beside a whole thing', () => {
  const put = cmd(1, 0, {
    object: bench,
    kind: 'place',
    relation: 'inFrontOf',
    target: sofa,
    gap: 0,
  });
  const [square, sideOn] = [0.4 + 0.2, 0.4 + 0.8];
  const quarter = cmd(1, 0, { object: bench, kind: 'rotate', axis: Y, turns: 0.25, space: 'self' });
  const far = (commands: readonly object[], turn = 0, at = 2) => {
    const t = scene({ sofa: { at: v(0, 0, 0) }, bench: { at: v(3, 0, 3), turn } }, commands);
    t.seek(micros(at));
    return t.transform(bench).position.z;
  };

  it('touches it, square on or side on', () => {
    expect(far([put])).toBeCloseTo(square, 6);
    expect(far([put], 180)).toBeCloseTo(square, 6);
    expect(far([put], 90)).toBeCloseTo(sideOn, 6);
    // Its nearest corner, turned part way.
    expect(far([put], 45)).toBeCloseTo(0.4 + (0.8 + 0.2) * Math.SQRT1_2, 6);
  });

  it('counts a turn that starts with it, whichever was written first and however long it takes', () => {
    expect(far([quarter, put])).toBeCloseTo(sideOn, 6);
    expect(far([put, quarter])).toBeCloseTo(sideOn, 6);
    expect(far([put, { ...quarter, duration: micros(3) }], 0, 5)).toBeCloseTo(sideOn, 6);
    const lined = cmd(1, 0, { object: bench, kind: 'orient', to: { lineUpWith: sofa } });
    expect(far([put, lined], 90)).toBeCloseTo(square, 6);
  });

  it("doesn't count one that starts later, or somebody else's", () => {
    expect(far([put, { ...quarter, start: micros(1.1) }])).toBeCloseTo(square, 6);
    expect(far([put, { ...quarter, object: sofa }])).toBeCloseTo(square, 6);
  });

  it('counts one that comes to the stage after it', () => {
    const t = scene({ sofa: { at: v(0, 0, 0) }, bench: { at: v(3, 0, 3) } }, [put]);
    t.seek(micros(1));
    expect(t.transform(bench).position.z).toBeCloseTo(square, 6);
    t.schedule([{ ...quarter, seq: 2 } as StageCommand]);
    t.seek(micros(1));
    expect(t.transform(bench).position.z).toBeCloseTo(sideOn, 6);
  });

  it('counts "point at" and "turn to face" written before it, but not after it', () => {
    // The bench is at (0, 0, 3), so facing along X puts it side on.
    const from = { sofa: { at: v(0, 0, 0) }, bench: { at: v(0, 0, 3) }, ball: { at: v(5, 0, 3) } };
    for (const turn of [
      cmd(1, 0, { object: bench, kind: 'turnToFace', target: ball }),
      cmd(1, 0, { object: bench, kind: 'orient', to: { pointAt: ball } }),
    ]) {
      const [before, after] = [
        [turn, put],
        [put, turn],
      ].map((commands) => {
        const t = scene(from, commands);
        t.seek(micros(2));
        return t.transform(bench);
      });
      expect(before!.position.z).toBeCloseTo(sideOn, 6);
      expect(after!.position.z).toBeCloseTo(square, 6);
      // After it, it faces the ball from where it was put.
      const way = rotate(after!.rotation, Z);
      expect(Math.atan2(way.z, way.x)).toBeCloseTo(Math.atan2(3 - square, 5), 6);
    }
  });

  it('takes no longer for each turn that starts with it', () => {
    // As a loop might write them. Each once doubled the work, so forty would never end.
    const turns = Array.from({ length: 40 }, () => ({ ...quarter, turns: 0.25 / 40 }));
    expect(far([put, ...turns])).toBeCloseTo(sideOn, 6);
    expect(far(turns.flatMap((turn) => [put, turn]))).toBeCloseTo(sideOn, 6);
  });

  it('turns nothing itself', () => {
    const t = scene({ sofa: { at: v(0, 0, 0), turn: 40 }, bench: { at: v(3, 0, 3), turn: 90 } }, [
      put,
    ]);
    t.seek(micros(2));
    near(facing(t, bench), X);
  });
});
