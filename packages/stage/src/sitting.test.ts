/**
 * Somebody who sits on a thing is on top of its seat, and not in it (issue 1520): the seat is where
 * the thing's own top is, and the underside of their thighs rests on it.
 */
import {
  IDENTITY,
  jointName,
  micros,
  objectId,
  type JointName,
  type StoryClass,
  type Vec3,
} from '@storystage/story-api';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Box } from './hull.ts';
import { Body } from './humanoid/body.ts';
import { loadHumanLibrary, type HumanLibrary } from './humanoid/library.ts';
import { modelTurns } from './humanoid/pose.ts';
import { add, axisTurns, length, rotate, sub, times, v } from './math.ts';
import { seatOf, seatPlaces } from './sitting.ts';
import { cmd } from './testing/conformance.ts';
import { Timeline, type Shape } from './timeline.ts';

const PERSON: readonly [string, number, number, number][] = [
  ['hips', 0, 1, 0],
  ['spine', 0, 1.1, 0],
  ['chest', 0, 1.3, 0],
  ['neck', 0, 1.5, 0],
  ['head', 0, 1.6, 0],
  ...(['left', 'right'] as const).flatMap((side): [string, number, number, number][] => {
    const s = side === 'left' ? 1 : -1;
    return [
      [`${side}Shoulder`, s * 0.05, 1.45, 0],
      [`${side}UpperArm`, s * 0.2, 1.45, 0],
      [`${side}LowerArm`, s * 0.5, 1.45, 0],
      [`${side}Hand`, s * 0.75, 1.45, 0],
      [`${side}UpperLeg`, s * 0.1, 0.95, 0],
      [`${side}LowerLeg`, s * 0.1, 0.5, 0],
      [`${side}Foot`, s * 0.1, 0.08, 0],
      [`${side}Toes`, s * 0.1, 0.02, 0.12],
    ];
  }),
];
const J = (name: string) => jointName(name);
const places = new Map(PERSON.map(([j, x, y, z]) => [J(j), v(x, y, z)]));
const body = Body.of(places)!;

/** Points all round a standing thigh: `front` metres from the bone in front, and `back` behind. */
const thigh = (front: number, back: number) => {
  const round = Array.from({ length: 200 }, (_, i) => {
    const [turn, down] = [(i % 20) * (Math.PI / 10), 0.045 * Math.floor(i / 20)];
    const z = Math.cos(turn);
    return v(0.08 * Math.sin(turn), -down, z * (z > 0 ? front : back));
  });
  return new Map(
    ['leftUpperLeg', 'rightUpperLeg'].map(
      (name) => [J(name), round.map((p) => add(places.get(J(name))!, p))] as const,
    ),
  );
};
type Skin = ReadonlyMap<JointName, readonly Vec3[]>;
const person = (skin?: Skin): Shape => ({
  joints: [...places.keys()],
  box: { min: v(-0.8, 0, -0.2), max: v(0.8, 1.8, 0.2) },
  jointPlaces: places,
  ...(skin ? { thighs: () => skin } : {}),
});

/** A thing, by how high its top is over each place, in its own axes. */
const thing = (box: Box, top: (x: number, z: number) => number | null): Shape => ({
  ...{ joints: [], jointPlaces: new Map(), box },
  tops: () => seatPlaces(box).map(({ x, z }) => top(x, z)),
});
const boxOf = (wide: number, tall: number, deep: number): Box => ({
  min: v(-wide / 2, 0, -deep / 2),
  max: v(wide / 2, tall, deep / 2),
});
/** A chair with its seat at 0.5 m, and a back. */
const chair = thing(boxOf(0.5, 1, 0.5), (_, z) => (z < -0.2 ? 1 : 0.5));
const table = thing(boxOf(1.6, 0.75, 1), () => 0.75);
const bed = thing(boxOf(1.6, 0.6, 2), (_, z) => (z < -0.8 ? 0.6 : 0.4));

let library: HumanLibrary;
beforeAll(async () => {
  library = await loadHumanLibrary();
});

const [ann, seat] = [objectId('ann'), objectId('seat')];
interface Options {
  readonly who?: Shape;
  readonly cls?: StoryClass;
  readonly size?: number;
  readonly grown?: number;
  readonly turned?: number;
}

/** Ann sits on something from 1 s to 2 s, and stands up from 3 s to 4 s. */
function sitting(on: Shape, options: Options = {}) {
  const { who = person(thigh(0.09, 0.07)), cls = 'Prop', size = 1, grown = 1 } = options;
  const rotation = axisTurns(v(0, 1, 0), options.turned ?? 0);
  const t = new Timeline();
  t.load(
    {
      backdrop: {},
      objects: [
        {
          ...{ id: ann, model: { standIn: 'ann' }, class: 'Biped' },
          transform: { ...IDENTITY, position: v(0, 0, 3), scale: v(size, size, size) },
        },
        {
          ...{ id: seat, model: { standIn: 'seat' }, class: cls },
          transform: { position: v(2, 0, 1), rotation, scale: v(grown, grown, grown) },
        },
      ],
      camera: { transform: { ...IDENTITY, position: v(0, 1.5, -8) } },
      markers: [],
    },
    ({ id }) => (id === ann ? who : on),
  );
  t.useHumanoids(library, null);
  t.schedule([
    cmd(1, 1, { object: ann, kind: 'posture', posture: 'sit', on: seat }),
    { ...cmd(3, 1, { object: ann, kind: 'posture', posture: 'stand' }), seq: 2 },
  ]);
  return t;
}

/** Where Ann's joints and the skin of her thighs are, from the middle of the seat, as it faces. */
function shown(t: Timeline, at = 2.5, turned = 0) {
  t.seek(micros(at));
  const { position, rotation, scale } = t.transform(ann);
  const pose = t.shown(ann).human!;
  const back = axisTurns(v(0, 1, 0), -turned);
  const scene = (p: Vec3) =>
    rotate(back, sub(add(position, rotate(rotation, times(p, scale))), v(2, 0, 1)));
  const joints = new Map([...body.places(pose)].map(([j, p]) => [j, scene(p)]));
  const turns = modelTurns(pose);
  const skin = (all: Skin) =>
    [...all].flatMap(([joint, points]) => {
      const [now, rest] = [body.places(pose).get(joint)!, places.get(joint)!];
      return points.map((p) => scene(add(now, rotate(turns.get(joint)!, sub(p, rest)))));
    });
  return { joints, skin };
}
const heights = (points: readonly Vec3[]) => points.map((p) => p.y).sort((a, b) => a - b);
/** How high the soles are, the lower of heel and toes. */
const soles = (joints: ReadonlyMap<JointName, Vec3>, size = 1) =>
  Math.min(
    ...['left', 'right'].flatMap((side) => [
      joints.get(J(`${side}Foot`))!.y - 0.08 * size,
      joints.get(J(`${side}Toes`))!.y - 0.02 * size,
    ]),
  );

describe('somebody who sits on a thing', () => {
  it.each([
    [1, 1],
    [0.6, 1],
    [1, 1.3],
  ])('rests their thighs on its seat (size %s, on one %s times as big)', (size, grown) => {
    const legs = thigh(0.09, 0.07);
    const { skin, joints } = shown(sitting(chair, { size, grown }));
    const near = skin(legs).filter((p) => p.z < joints.get(J('hips'))!.z + 0.25 * size);
    const lowest = heights(near);
    // All but a point in ten or so is on it, and none is far in it.
    expect(lowest[Math.floor(0.1 * lowest.length)]).toBeCloseTo(0.5 * grown, 1);
    expect(lowest[0]).toBeGreaterThan(0.5 * grown - 0.03 * size);
    expect(lowest[0]).toBeLessThan(0.5 * grown + 0.01);
    expect(joints.get(J('hips'))!.y).toBeGreaterThan(0.5 * grown + 0.05 * size);
  });

  it('does wherever the seat faces', () => {
    const [plain, turned] = [0, 0.2].map((by) => shown(sitting(chair, { turned: by }), 2.5, by));
    for (const [j, p] of plain!.joints)
      expect(length(sub(p, turned!.joints.get(j)!))).toBeLessThan(1e-6);
  });

  it('sits lower than a long skirt’s cloth, which goes in the seat', () => {
    const hips = (skin: Skin) =>
      shown(sitting(chair, { who: person(skin) })).joints.get(J('hips'))!.y;
    const [bare, skirt] = [hips(thigh(0.09, 0.09)), hips(thigh(0.09, 0.3))];
    expect(skirt - bare).toBeGreaterThanOrEqual(0);
    expect(skirt - bare).toBeLessThan(0.05);
    // Thick legs all round aren't cloth: a chunky figure sits as high as it's thick.
    expect(hips(thigh(0.3, 0.3)) - bare).toBeGreaterThan(0.15);
  });

  it('is no lower for having few points, all near the knee', () => {
    const few = new Map(
      [...thigh(0.09, 0.09)].map(([j, points]) => [j, points.filter((_, i) => i >= 140)] as const),
    );
    const hips = (skin: Skin) =>
      shown(sitting(chair, { who: person(skin) })).joints.get(J('hips'))!.y;
    expect(Math.abs(hips(few) - hips(thigh(0.09, 0.09)))).toBeLessThan(0.05);
    expect(hips(few)).toBeGreaterThan(0.55);
  });

  it('sits with the middle of their hips on the seat if there is no skin to go by', () => {
    const { joints } = shown(sitting(chair, { who: person() }));
    expect(joints.get(J('hips'))!.y).toBeCloseTo(0.5, 5);
  });

  it('sits forward on a deep seat, so that their shins go down in front of it', () => {
    const [grown, child] = [shown(sitting(chair)), shown(sitting(chair, { size: 0.5 }))];
    expect(grown.joints.get(J('hips'))!.z).toBeCloseTo(0, 2);
    expect(child.joints.get(J('hips'))!.z).toBeGreaterThan(0.03);
    for (const { joints } of [grown, child, shown(sitting(table))])
      expect(joints.get(J('leftFoot'))!.y).toBeLessThan(0.5);
    const onTable = shown(sitting(table)).joints;
    expect(onTable.get(J('leftLowerLeg'))!.z).toBeGreaterThan(0.5);
    expect(onTable.get(J('leftFoot'))!.z).toBeGreaterThan(0.5);
  });

  it('puts their feet on a seat too deep to reach the front of, and never jumps', () => {
    const t = sitting(bed);
    const { joints } = shown(t);
    expect(joints.get(J('hips'))!.z).toBeCloseTo(0, 2);
    expect(soles(joints)).toBeCloseTo(0.4, 2);
    const fastest = (of: Timeline) => {
      let most = 0;
      let last = shown(of, 50 / 60).joints;
      for (let i = 51; i < 260; i++) {
        const now = shown(of, i / 60).joints;
        for (const [j, p] of last) most = Math.max(most, 60 * length(sub(p, now.get(j)!)));
        last = now;
      }
      return most;
    };
    expect(fastest(t)).toBeLessThan(1.5 * fastest(sitting(chair)));
  });
});

describe('a seat', () => {
  const box = boxOf(1, 1, 1);
  const found = (cls: StoryClass, of: Box, top: (x: number, z: number) => number | null) =>
    seatOf(
      cls,
      of,
      seatPlaces(of).map(({ x, z }) => top(x, z)),
    );

  it('is where the top is, lower or higher than a guess', () => {
    expect(found('Prop', box, () => 0.3)?.height).toBe(0.3);
    expect(found('Prop', box, () => 1)?.height).toBe(1);
    expect(found('Quadruped', boxOf(0.6, 2, 2), () => 1.6)).toEqual({ height: 1.6, edge: 0 });
  });

  it('doesn’t count something small on it, and has gaps between its slats', () => {
    expect(found('Prop', box, (x) => (x > 0.05 ? 0.8 : 0.45))?.height).toBe(0.45);
    const slats = found('Prop', box, (_, z) => (Math.round(z * 50) % 5 === 2 ? null : 0.45));
    expect(slats?.height).toBe(0.45);
    expect(slats?.edge).toBeCloseTo(0.5, 1);
    expect(found('Prop', box, (_, z) => (z < 0.3 ? 0.45 : 0.1))?.edge).toBeCloseTo(0.3, 1);
  });

  it('isn’t a roof, the top of a tree or of somebody’s head, or the bottom of a rowing boat', () => {
    expect(found('Transport', boxOf(2, 1.5, 4), () => 1.5)).toBeNull();
    expect(found('Prop', boxOf(3, 6, 3), () => 5.8)).toBeNull();
    expect(found('Biped', boxOf(1, 1.8, 0.4), () => 1.8)).toBeNull();
    expect(found('Prop', box, () => null)).toBeNull();
    const boat = (_: number, z: number) => (Math.abs(z) > 1 ? 0.5 : 0.12);
    expect(found('Transport', boxOf(1, 0.6, 2.4), boat)).toBeNull();
    // A sailing boat's deck is, as the guess is up its mast.
    expect(found('Transport', boxOf(1, 6, 2.4), boat)).toEqual({ height: 0.12, edge: null });
  });

  it('leaves somebody in a car where they were', () => {
    const car = thing(boxOf(2, 1.5, 4), () => 1.5);
    const { joints } = shown(sitting(car, { cls: 'Transport' }));
    expect(joints.get(J('hips'))!.y).toBeCloseTo(0.45 * 1.5, 5);
  });
});
