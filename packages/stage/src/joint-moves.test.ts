/** Joints that move as the film plays, in films from Alice (spec 25, section 2.4). */
import {
  ANIMATION_STYLES,
  IDENTITY,
  ease,
  jointName,
  micros,
  objectId,
  type AnimationStyle,
  type JointName,
  type Quat,
  type SceneObjectSetup,
  type SceneSetup,
  type StageCommand,
  type Transform,
  type Vec3,
} from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { IDENTITY_Q, add, axisTurns, mul, rotate, scale, sub, v } from './math.ts';
import { cmd } from './testing/conformance.ts';
import { STAND_IN_BOX, Timeline, hashState, type Shape } from './timeline.ts';

const fox = objectId('fox');
const [HIP, KNEE, FOOT, TAIL] = ['hip', 'knee', 'foot', 'tail'].map(jointName) as [
  JointName,
  JointName,
  JointName,
  JointName,
];
/** A leg of three joints, each with axes of its own, and a tail beside it. */
const FACING = new Map<JointName, Quat>([
  [HIP, axisTurns(v(0, 0, 1), 0.1)],
  [KNEE, axisTurns(v(1, 0, 0), 0.25)],
  [FOOT, axisTurns(v(0.6, 0, 0.8), 0.15)],
  [TAIL, axisTurns(v(0, 1, 0), 0.4)],
]);
const shape: Shape = {
  joints: [HIP, KNEE, FOOT, TAIL],
  box: STAND_IN_BOX,
  jointPlaces: new Map([
    [HIP, v(0.1, 1, 0)],
    [KNEE, v(0.1, 0.5, 0)],
    [FOOT, v(0.1, 0.1, 0.05)],
    [TAIL, v(0, 1, -0.3)],
  ]),
  jointTurns: FACING,
  jointParents: new Map([
    [HIP, null],
    [KNEE, HIP],
    [FOOT, KNEE],
    [TAIL, null],
  ]),
};
function timeline(commands: readonly StageCommand[], given: Partial<SceneObjectSetup> = {}) {
  const t = new Timeline();
  const setup: SceneSetup = {
    backdrop: {},
    objects: [
      { id: fox, class: 'Quadruped', model: { standIn: fox }, transform: IDENTITY, ...given },
    ],
    camera: { transform: { ...IDENTITY, position: v(0, 1.5, -8) } },
    markers: [],
  };
  t.load(setup, () => shape);
  t.schedule([...commands]);
  return t;
}
const moved = (t: Timeline, s: number, joint = KNEE): Vec3 => {
  t.seek(micros(s));
  return t.current().get(fox)!.moved?.get(joint) ?? v(0, 0, 0);
};
/** Where a joint is in the scene. */
const place = (t: Timeline, s: number, joint: JointName): Vec3 => {
  t.seek(micros(s));
  const answer = t.answer(
    { kind: 'drawn', object: { object: fox, joint }, at: micros(s) },
    () => false,
  );
  if (answer.kind !== 'drawn') throw new Error(answer.kind);
  return answer.value.position;
};
const near = (a: Vec3, b: Vec3, digits = 6) => {
  for (const k of ['x', 'y', 'z'] as const) expect(a[k], k).toBeCloseTo(b[k], digits);
};
const styled = (style: AnimationStyle, c: StageCommand): StageCommand => ({ ...c, style });
type Along = 'joint' | 'straight';
const move = (start: number, seconds: number, by: Vec3, joint = KNEE, along: Along = 'joint') =>
  cmd(start, seconds, { object: fox, kind: 'jointMove', joint, by, along });
const turn = (start: number, seconds: number, turns: number, axis = v(1, 0, 0), joint = KNEE) =>
  cmd(start, seconds, { object: fox, kind: 'joint', joint, axis, turns });
const straighten = (start: number, seconds: number) =>
  cmd(start, seconds, { object: fox, kind: 'pose', pose: 'straight' });

/** As Alice adds it up, in very small steps: each turn in the joint's axes, then each move. */
function addedUp(commands: readonly StageCommand[], until: number, from = IDENTITY_Q): Vec3 {
  let at = v(0, 0, 0);
  const N = 20_000;
  const done = (c: StageCommand, s: number) =>
    c.duration === 0
      ? Number(s * 1_000_000 >= c.start)
      : ease(c.style, (s * 1_000_000 - c.start) / c.duration);
  // Turns that overlap are put on one after another, as a joint's always were.
  const turned = (s: number) =>
    commands.reduce(
      (q, c) => (c.kind === 'joint' ? mul(q, axisTurns(c.axis, c.turns * done(c, s))) : q),
      from,
    );
  for (let n = 0; n < N; n++) {
    const [a, b] = [(n / N) * until, ((n + 1) / N) * until];
    const middle = turned((a + b) / 2);
    for (const c of commands)
      if (c.kind === 'jointMove')
        at = add(at, rotate(middle, scale(c.by, done(c, b) - done(c, a))));
  }
  return at;
}

const BY = v(0.1, 0.25, -0.05);

describe('a joint that moves as the film plays', () => {
  it('goes that far, as its style goes, and stays there', () => {
    for (const style of ANIMATION_STYLES) {
      const t = timeline([styled(style, move(1, 2, BY))]);
      for (const s of [0, 1, 1.5, 2.2, 3, 9])
        near(moved(t, s), scale(BY, ease(style, (s - 1) / 2)), 12);
    }
    near(moved(timeline([move(1, 0, BY)]), 1), BY, 12);
  });

  it('is as if the model were made so', () => {
    const turns = [turn(3, 1, 0.1), turn(3, 1, -0.2, v(0, 1, 0), HIP)];
    const given = { transform: { ...IDENTITY, position: v(1, 0, 2), scale: v(2, 2, 2) } };
    const film = timeline([move(0, 1, BY), ...turns], given);
    const made = timeline(turns, { ...given, jointPlaces: { [KNEE]: scale(BY, 1 / 2) } });
    for (const s of [1, 3.4, 5])
      for (const joint of shape.joints) near(place(film, s, joint), place(made, s, joint), 10);
  });

  it('takes what hangs from it, and nothing else', () => {
    const [still, t] = [timeline([]), timeline([move(0, 1, BY)])];
    const by = sub(place(t, 1, KNEE), place(still, 1, KNEE));
    near(by, rotate(FACING.get(KNEE)!, BY));
    near(sub(place(t, 1, FOOT), place(still, 1, FOOT)), by);
    for (const joint of [HIP, TAIL]) near(place(t, 1, joint), place(still, 1, joint), 12);
  });

  it('goes the way the joint was turned already, by the set-up or by a block', () => {
    const q = axisTurns(v(0, 0.6, 0.8), 0.2);
    near(moved(timeline([move(0, 1, BY)], { joints: { [KNEE]: q } }), 1), rotate(q, BY));
    const t = timeline([turn(0, 1, 0.25), move(1, 1, BY)], { joints: { [KNEE]: q } });
    near(moved(t, 2), rotate(mul(q, axisTurns(v(1, 0, 0), 0.25)), BY));
  });

  it('follows its own turn as it goes, and no other joint’s', () => {
    const q = axisTurns(v(0, 0.6, 0.8), 0.2);
    const mixtures: readonly (readonly StageCommand[])[] = [
      [move(0, 2, BY), turn(0, 2, 0.25)],
      [turn(0, 2, 0.25), move(0, 2, BY)],
      [turn(0, 1, 0.25, v(0, 1, 0)), turn(0.5, 2, -0.4), move(1, 1.5, BY)],
      [turn(0, 3, 0.25, v(0, 1, 0)), turn(0.1, 0.4, -0.4), move(1, 1.5, BY)],
      [move(0, 3, BY), turn(1, 0, 0.3), turn(1.5, 1, 0.2, v(0, 0, 1)), move(0.5, 1, v(0, 0, 0.3))],
      [
        styled('beginAndEndAbruptly', move(0, 2, BY)),
        styled('beginGentlyAndEndAbruptly', turn(0.5, 3, 1.5)),
        turn(0, 2, 0.5, v(0, 1, 0), HIP),
      ],
    ];
    for (const commands of mixtures) {
      const t = timeline(commands, { joints: { [KNEE]: q } });
      const own = commands.filter((c) => c.kind !== 'joint' || c.joint === KNEE);
      for (const s of [0.7, 1.9, 4]) near(moved(t, s), addedUp(own, s, q), 4);
    }
  });

  it('stays out of place when it is straightened out, whose turn it follows too', () => {
    const t = timeline([turn(0, 1, 0.25), move(1, 1, BY), straighten(1, 1)]);
    const end = moved(t, 2);
    // Turning back from a quarter turn about X as it goes.
    near(end, addedUp([turn(-1, 1, 0.25), move(0, 1, BY), turn(0, 1, -0.25)], 1), 4);
    near(moved(t, 9), end, 12);
    expect(t.current().get(fox)!.joints.get(KNEE)!.w).toBeCloseTo(1, 9);
  });

  it('adds up with another at once, and there and back ends where it began', () => {
    const shrug = [move(0, 0.5, BY), move(0.5, 0.5, scale(BY, -1))];
    near(moved(timeline(shrug), 0.5), BY);
    near(moved(timeline(shrug), 1), v(0, 0, 0), 12);
    const both = timeline([move(0, 1, BY), move(0.5, 1, v(0, 0, 1)), move(0, 1, BY, TAIL)]);
    near(moved(both, 2), add(BY, v(0, 0, 1)));
    near(moved(both, 2, TAIL), BY);
  });

  const big: Transform = {
    ...{ position: v(1, 0, 2), rotation: axisTurns(v(0, 1, 0), 0.15) },
    scale: v(2, 2, 2),
  };

  it('goes so many metres of the scene, whatever its size, and grows with it after', () => {
    for (const size of [v(2, 2, 2), v(0.5, 0.5, 0.5), v(2, 1, 0.5)]) {
      const transform = { ...big, scale: size };
      const [still, t] = [[], [move(0, 1, BY)]].map((c) => timeline(c, { transform }));
      const by = sub(place(t!, 1, KNEE), place(still!, 1, KNEE));
      near(by, rotate(big.rotation, rotate(FACING.get(KNEE)!, BY)));
    }
    const factor = v(3, 3, 3);
    const grows = cmd(1, 1, { object: fox, kind: 'resize', factor });
    const [still, t] = [[grows], [move(0, 1, BY), grows]].map((c) => timeline(c));
    near(sub(place(t!, 2, KNEE), place(still!, 2, KNEE)), rotate(FACING.get(KNEE)!, scale(BY, 3)));
  });

  it('goes straight along the scene’s axes, whatever has turned', () => {
    const turns = [turn(0, 1, 0.2), turn(0, 1, 0.1, v(0, 0.6, 0.8), HIP)];
    for (const size of [v(2, 2, 2), v(2, 1, 0.5)]) {
      const given = { transform: { ...big, scale: size }, joints: { [HIP]: FACING.get(FOOT)! } };
      const still = timeline(turns, given);
      // It turns as it goes, which makes no difference.
      const t = timeline([...turns, move(1, 1, BY, KNEE, 'straight'), turn(1, 1, 0.4)], given);
      near(sub(place(t, 2, KNEE), place(still, 2, KNEE)), BY);
      near(sub(place(t, 1.5, KNEE), place(still, 1.5, KNEE)), scale(BY, 0.5));
    }
  });

  it('is in the same place played, jumped to, looked back at, and with the turn told late', () => {
    const all = [move(0, 2, BY), move(1, 2, BY, HIP), turn(0.5, 1, 0.3), turn(1.2, 1, 0.2)];
    const [jumped, played] = [timeline(all), timeline([])];
    let told = 0;
    for (let i = 0; i <= 180; i++) {
      // Each as it starts.
      while (told < all.length && all[told]!.start <= (i / 60) * 1e6)
        played.schedule([all[told++]!]);
      played.seek(micros(i / 60));
    }
    const late = timeline([all[0]!, all[1]!]);
    moved(late, 1.9);
    late.schedule([all[2]!, all[3]!]);
    for (const s of [3, 1.7, 0.4, 2.2, 9])
      for (const joint of [HIP, KNEE])
        for (const t of [played, late]) expect(moved(t, s, joint)).toEqual(moved(jumped, s, joint));
    expect(hashState(played.current())).toBe(hashState(jumped.current()));
  });

  it('never counts the way the stage itself has the joint', () => {
    // The joint's own axes go by the film's turns. As `drawn` has them, they'd have a walk's too.
    const t = timeline([turn(0, 0, 0.1, v(1, 0, 0), HIP), move(0, 1, BY)]);
    near(moved(t, 1), BY, 12);
  });

  it('is refused for a joint the model has not got, or a distance that is no number', () => {
    const t = timeline([]);
    expect(() => t.schedule([move(0, 1, BY, jointName('wing'))])).toThrow('no joint called wing');
    expect(() => t.schedule([move(0, 1, v(NaN, 0, 0))])).toThrow();
    near(moved(t, 1), v(0, 0, 0), 12);
  });

  it('leaves a film without one as it was', () => {
    const t = timeline([turn(0, 1, 0.2), straighten(1, 1)]);
    for (const s of [0.5, 1.5, 3]) {
      t.seek(micros(s));
      expect(t.current().get(fox)!.moved).toBeNull();
    }
  });
});
