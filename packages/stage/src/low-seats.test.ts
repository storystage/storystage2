/**
 * Somebody on a low seat has their feet on the ground and their knees up (S4's report, 26 Dec
 * 2026). The clip for sitting is made for a chair, so on a toadstool their feet went into the ground.
 */
import {
  IDENTITY,
  jointName,
  micros,
  objectId,
  type JointName,
  type Vec3,
} from '@storystage/story-api';
import { beforeAll, describe, expect, it } from 'vitest';
import { Body } from './humanoid/body.ts';
import { loadHumanLibrary, type HumanLibrary } from './humanoid/library.ts';
import { add, length, rotate, sub, times, v } from './math.ts';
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
const places = new Map(PERSON.map(([j, x, y, z]) => [jointName(j), v(x, y, z)]));
const body = Body.of(places)!;
const box = { min: v(-0.8, 0, -0.2), max: v(0.8, 1.8, 0.2) };
const person: Shape = { joints: [...places.keys()], box, jointPlaces: places };
const [ann, seat] = [objectId('ann'), objectId('seat')];

let library: HumanLibrary;
beforeAll(async () => {
  library = await loadHumanLibrary();
});

/** Ann sits on something `tall` metres high from 1 s to 2 s, and stands up from 3 s to 4 s. */
function sitting(tall: number, size = 1) {
  const t = new Timeline();
  t.load(
    {
      backdrop: {},
      objects: [
        {
          ...{ id: ann, model: { standIn: 'ann' }, class: 'Biped' },
          transform: { ...IDENTITY, position: v(0, 0, 1), scale: v(size, size, size) },
        },
        { id: seat, model: { standIn: 'seat' }, class: 'Prop', transform: IDENTITY },
      ],
      camera: { transform: { ...IDENTITY, position: v(0, 1.5, -8) } },
      markers: [],
    },
    ({ id }) =>
      id === ann
        ? person
        : {
            ...{ joints: [], jointPlaces: new Map() },
            box: { min: v(-0.2, 0, -0.2), max: v(0.2, tall, 0.2) },
          },
  );
  t.useHumanoids(library, null);
  t.schedule([
    cmd(1, 1, { object: ann, kind: 'posture', posture: 'sit', on: seat }),
    { ...cmd(3, 1, { object: ann, kind: 'posture', posture: 'stand' }), seq: 2 },
  ]);
  return t;
}

/** Where each of Ann's joints is in the scene. */
const joints = (t: Timeline, at: number): ReadonlyMap<JointName, Vec3> => {
  t.seek(micros(at));
  const { position, rotation, scale } = t.transform(ann);
  return new Map(
    [...body.places(t.shown(ann).human!)].map(([j, p]) => [
      j,
      add(position, rotate(rotation, times(p, scale))),
    ]),
  );
};
const J = (name: string) => jointName(name);

describe('somebody on a low seat', () => {
  it.each([
    [0.1, 1],
    [0.2, 1],
    [0.35, 1],
    [0.2, 0.6],
  ])('%s m high has their feet on the ground and their knees up (size %s)', (tall, size) => {
    const at = joints(sitting(tall, size), 2.5);
    // Their hips stay on the seat.
    expect(at.get(J('hips'))!.y).toBeCloseTo(tall, 5);
    for (const side of ['left', 'right']) {
      const [knee, foot, toes] = ['LowerLeg', 'Foot', 'Toes'].map((p) => at.get(J(side + p))!);
      // The lower of the heel and the toes is on the ground, and neither is in it.
      const lowest = Math.min(foot!.y - 0.08 * size, toes!.y - 0.02 * size);
      expect(lowest).toBeCloseTo(0, 3);
      expect(knee!.y).toBeGreaterThan(at.get(J('hips'))!.y);
      expect(knee!.z).toBeGreaterThan(0.1 * size);
      expect(foot!.z).toBeGreaterThan(knee!.z);
    }
  });

  it('leaves the legs of somebody small as they are, high above the ground', () => {
    const [chair, high] = [0.6, 0.69].map((tall) => joints(sitting(tall, 0.5), 2.5));
    for (const [j, p] of chair!) {
      const other = high!.get(j)!;
      expect(length(sub(p, v(other.x, other.y - 0.09, other.z)))).toBeLessThan(1e-9);
    }
  });

  it('puts feet that are just above the ground on it, and no lower', () => {
    const soles = (tall: number) => {
      const at = joints(sitting(tall), 2.5);
      return Math.min(
        ...['left', 'right'].flatMap((side) => [
          at.get(J(`${side}Foot`))!.y - 0.08,
          at.get(J(`${side}Toes`))!.y - 0.02,
        ]),
      );
    };
    // Its shins can go 5 cm lower, so there's a seat or two at which it needs all of that.
    expect(soles(0.58)).toBeCloseTo(0, 3);
    let last = soles(0.5);
    for (let tall = 0.5; tall < 0.7; tall += 0.002) {
      const now = soles(tall);
      // A centimetre or so at most, as raising them comes in gently.
      expect(now).toBeGreaterThan(-0.016);
      // As the seat goes up, they never jump.
      expect(Math.abs(now - last)).toBeLessThan(0.006);
      last = now;
    }
  });

  it('keeps their feet out of the ground as they sit down and stand up, without a jump', () => {
    const fastest = (tall: number) => {
      const t = sitting(tall);
      let most = 0;
      let last: ReadonlyMap<JointName, Vec3> | null = null;
      for (let i = 50; i < 260; i++) {
        const now = joints(t, i / 60);
        // Standing has them up to 2 cm low already.
        for (const side of ['left', 'right'])
          expect(now.get(J(`${side}Foot`))!.y).toBeGreaterThan(0.08 - 0.03);
        for (const [j, p] of last ?? []) most = Math.max(most, 60 * length(sub(p, now.get(j)!)));
        last = now;
      }
      return most;
    };
    const [low, chair] = [fastest(0.2), fastest(0.6)];
    expect(low).toBeLessThan(1.5 * chair);
  });
});
