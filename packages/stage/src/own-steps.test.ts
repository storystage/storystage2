/**
 * Several who set off together aren't in step (S4, 27 Dec): each begins at a point of their own in
 * the step, by their place in the scene, so a film is the same in Rehearse, an export and on another device.
 */
import {
  IDENTITY,
  jointName,
  micros,
  objectId,
  type JointName,
  type StageCommand,
  type Vec3,
} from '@storystage/story-api';
import { beforeAll, describe, expect, it } from 'vitest';
import { ownStep } from './actions.ts';
import { Body } from './humanoid/body.ts';
import { loadHumanLibrary, type HumanLibrary } from './humanoid/library.ts';
import { length, sub, v } from './math.ts';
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
      [`${side}Foot`, s * 0.1, 0.1, 0],
    ];
  }),
];
const places = new Map(PERSON.map(([j, x, y, z]) => [jointName(j), v(x, y, z)]));
const body = Body.of(places)!;
const box = { min: v(-0.8, 0, -0.2), max: v(0.8, 1.8, 0.2) };
const person: Shape = { joints: [...places.keys()], box, jointPlaces: places };
const PEOPLE = ['ann', 'ben', 'cat', 'dev', 'eve', 'fay', 'gus', 'hal'].map(objectId);

let library: HumanLibrary;
beforeAll(async () => {
  library = await loadHumanLibrary();
});

const thing = (i: number) => ({
  ...{ id: objectId(`thing${i}`), model: { standIn: 'thing' }, class: 'Prop' as const },
  transform: { ...IDENTITY, position: v(3 * i, 0, -20) },
});
/** Eight people in a row, all walking 4 m straight on. */
function crowd(
  shape: Shape = person,
  gait: 'walk' | 'run' = 'walk',
  things = false,
  people: readonly (typeof PEOPLE)[number][] = PEOPLE,
) {
  const t = new Timeline();
  const cls = shape === person ? ('Biped' as const) : ('Quadruped' as const);
  t.load(
    {
      backdrop: {},
      objects: people.flatMap((id, i) => [
        ...(things ? [thing(i)] : []),
        {
          ...{ id, model: { standIn: id }, class: cls },
          transform: { ...IDENTITY, position: v(3 * i, 0, 0) },
        },
      ]),
      camera: { transform: { ...IDENTITY, position: v(0, 1.5, -8) } },
      markers: people.map((id, i) => ({
        id: objectId(`${id}'s`),
        transform: { ...IDENTITY, position: v(3 * i, 0, 4) },
      })),
    },
    () => shape,
  );
  t.useHumanoids(library, null);
  const seconds = gait === 'walk' ? 4 : 2;
  t.schedule(
    people.map(
      (object, i) =>
        ({
          ...cmd(1, seconds, { object, kind: 'walk', to: objectId(`${object}'s`), gait }),
          ...{ seq: i + 1, style: 'beginAndEndGently' },
        }) as StageCommand,
    ),
  );
  return t;
}

const foot = (t: Timeline, who: (typeof PEOPLE)[number]): Vec3 =>
  body.places(t.shown(who).human!).get(jointName('leftFoot'))!;

describe('where a step begins', () => {
  /** How far apart the closest two of the first `n` are, either foot forward. */
  const closest = (n: number) => {
    const at = Array.from({ length: n }, (_, i) => ownStep(i));
    const apart = at.flatMap((a, i) => at.slice(i + 1).map((b) => Math.abs(a - b)));
    return Math.min(...apart.map((d) => Math.min(d, 0.5 - d)));
  };

  it('is shared out, however many there are, and the first is where it always was', () => {
    expect(ownStep(0)).toBe(0);
    expect([2, 3, 4, 5, 7].map((n) => +closest(n).toFixed(3))).toEqual([
      0.191, 0.118, 0.073, 0.073, 0.045,
    ]);
  });
});

describe('several who set off together', () => {
  it("go by the set-up's order, so adding somebody at the end moves nobody else's steps", () => {
    const feet = (people: typeof PEOPLE, of = people) => {
      const t = crowd(person, 'walk', false, people);
      t.seek(micros(3));
      return of.map((p) => sub(foot(t, p), v(3 * people.indexOf(p), 0, 0)));
    };
    const three = PEOPLE.slice(0, 3);
    for (const n of [4, 8]) expect(feet(PEOPLE.slice(0, n), three)).toEqual(feet(three));
    // By their places, not by who they are.
    expect(feet([...three].reverse())).toEqual(feet(three));
  });

  it.each(['walk', 'run'] as const)('of four, no two are nearly in step at a %s', (gait) => {
    const four = PEOPLE.slice(0, 4);
    const t = crowd(person, gait, false, four);
    const start = gait === 'walk' ? 2.5 : 1.7;
    // How far apart the ankles of each two are, from the side, whichever foot is which.
    const apart = new Map<string, number[]>();
    for (let k = 0; k < 40; k++) {
      t.seek(micros(start + k / 40));
      const feet = four.map((p) => {
        const at = body.places(t.shown(p).human!);
        return (['leftFoot', 'rightFoot'] as const).map((f) => at.get(jointName(f))!);
      });
      const flat = (a: Vec3, b: Vec3) => Math.hypot(a.y - b.y, a.z - b.z);
      feet.forEach(([l, r], i) =>
        feet.slice(i + 1).forEach(([l2, r2], j) => {
          const same = Math.max(flat(l!, l2!), flat(r!, r2!));
          const crossed = Math.max(flat(l!, r2!), flat(r!, l2!));
          const pair = `${i}-${i + 1 + j}`;
          apart.set(pair, [...(apart.get(pair) ?? []), Math.min(same, crossed)]);
        }),
      );
    }
    const mean = [...apart.values()].map((d) => d.reduce((a, b) => a + b, 0) / d.length);
    expect(mean).toHaveLength(6);
    expect(Math.min(...mean)).toBeGreaterThan(0.08);
  });

  it("count only those that can walk, so a thing in the scene doesn't change a step", () => {
    const [t, more] = [crowd(), crowd(person, 'walk', true)];
    for (const each of [t, more]) each.seek(micros(3));
    expect(PEOPLE.map((p) => foot(more, p))).toEqual(PEOPLE.map((p) => foot(t, p)));
  });

  it("aren't in step, and each is the same every time", () => {
    const [t, again] = [crowd(), crowd()];
    t.seek(micros(2.5));
    t.seek(micros(3));
    again.seek(micros(3));
    const feet = PEOPLE.map((p) => foot(t, p));
    expect(PEOPLE.map((p) => foot(again, p))).toEqual(feet);
    // All at the same point before: now from well in front to well behind.
    const ahead = feet.map((p) => p.z);
    expect(Math.max(...ahead) - Math.min(...ahead)).toBeGreaterThan(0.5);
    // And they're all as far on their way.
    for (const p of PEOPLE) expect(t.transform(p).position.z).toBeCloseTo(2, 5);
  });

  it.each(['walk', 'run'] as const)("don't jump into or out of a %s", (gait) => {
    const t = crowd(person, gait);
    let most = 0;
    let last: ReadonlyMap<JointName, Vec3>[] | null = null;
    // From just before they set off to just after they stop.
    for (let i = 54; i < 320; i++) {
      t.seek(micros(i / 60));
      const now = PEOPLE.map((p) => body.places(t.shown(p).human!));
      last?.forEach((was, k) => {
        for (const [j, at] of was) most = Math.max(most, length(sub(at, now[k]!.get(j)!)));
      });
      last = now;
    }
    // In metres a second, by the body: 5.1 and 6.2 when all began at the same point.
    expect(60 * most).toBeLessThan(8);
  });

  it('are not in step as animals either, with clips of their own or in code', () => {
    const clip: Shape = {
      ...{ joints: [], box, jointPlaces: new Map() },
      gaits: { walk: { clip: 'walk', speed: 1 }, run: { clip: 'run', speed: 2 } },
      clips: new Map([
        ['walk', 1.5],
        ['run', 0.8],
      ]),
    };
    const t = crowd(clip);
    t.seek(micros(3));
    // Each is 2 m on, so 2 s into its walk, and less than one time through it more.
    const times = PEOPLE.map((p) => t.shown(p).own.find((l) => l.name === 'walk')!.time);
    for (const time of times) {
      expect(time).toBeGreaterThanOrEqual(2);
      expect(time).toBeLessThan(3.5);
    }
    expect(new Set(times).size).toBe(PEOPLE.length);

    const legs = [0.1, -0.1].flatMap((x, k) =>
      (['front', 'back'] as const).flatMap((end) => {
        const [side, z] = [k ? 'Right' : 'Left', end === 'front' ? 0.3 : -0.3];
        const names = end === 'front' ? ['Shoulder', 'Knee', 'Ankle'] : ['Hip', 'Knee', 'Hock'];
        return names.map((n, i) => [jointName(`${end}${side}${n}`), v(x, 0.4 - 0.18 * i, z)]);
      }),
    ) as [JointName, Vec3][];
    const coded = crowd({ joints: legs.map(([j]) => j), box, jointPlaces: new Map(legs) });
    coded.seek(micros(3));
    const hips = PEOPLE.map((p) => coded.shown(p).turns!.get(jointName('backLeftHip'))!.x);
    expect(new Set(hips).size).toBe(PEOPLE.length);
  });
});
