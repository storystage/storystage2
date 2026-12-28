/**
 * The ways animals find round things (spec 02, "Walking goes round things"), through the timeline
 * both stages use, with nobody else in the scene.
 */
import {
  IDENTITY,
  objectId,
  type SceneSetup,
  type StoryClass,
  type Target,
  type Vec3,
} from '@storystage/story-api';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Box } from './hull.ts';
import { humanoidsFor } from './humanoid/library.ts';
import { loadNavigation, type NavigationMaker } from './navigation.ts';
import { cmd } from './testing/conformance.ts';
import { STAND_IN_BOX, Timeline } from './timeline.ts';
import { extraRoom } from './walk-way.ts';

const pet = objectId('pet');
const spot = objectId('spot');
const at = (x: number, z = 0, y = 0) => ({ ...IDENTITY, position: { x, y, z } });
/** `wide` metres across and `long` from nose to tail, standing on its place. */
const animal = (wide: number, long: number): Box => ({
  min: { x: -wide / 2, y: 0, z: -long / 2 },
  max: { x: wide / 2, y: 1, z: long / 2 },
});
/** A box standing on the ground. */
interface Thing {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly wide: number;
  readonly deep: number;
  readonly high?: number;
}
const WALL: Thing = { id: 'wall', x: 0, z: 0, wide: 1, deep: 4 };

let maker: NavigationMaker;
let made: number;
beforeAll(async () => {
  maker = await loadNavigation();
});

interface Walk {
  readonly cls?: StoryClass;
  readonly box?: Box;
  readonly things?: readonly Thing[];
  readonly from?: ReturnType<typeof at>;
  readonly to?: Target;
  readonly end?: Vec3;
  readonly kind?: 'walk' | 'enter';
}

/** Walks the pet to `end` (the marker), and gives where it was all the way, and how long it took. */
function walk({
  cls = 'Quadruped',
  box = animal(0.4, 1),
  things = [WALL],
  from = at(-3),
  to = spot,
  end = at(3).position,
  kind = 'walk',
}: Walk) {
  const boxes = new Map<string, Box>([['pet', box]]);
  for (const t of things)
    boxes.set(t.id, {
      min: { x: -t.wide / 2, y: 0, z: -t.deep / 2 },
      max: { x: t.wide / 2, y: t.high ?? 2, z: t.deep / 2 },
    });
  const setup: SceneSetup = {
    backdrop: {},
    objects: [
      { id: pet, model: { standIn: 'pet' }, class: cls, transform: from },
      ...things.map((t) => ({
        id: objectId(t.id),
        model: { standIn: t.id },
        class: 'Prop' as const,
        transform: at(t.x, t.z),
      })),
    ],
    camera: { transform: at(0, -12, 1.5) },
    markers: [{ id: spot, transform: { ...IDENTITY, position: end } }],
  };
  const timeline = new Timeline();
  timeline.load(setup, (o) => ({
    joints: [],
    box: boxes.get(o.id) ?? STAND_IN_BOX,
    jointPlaces: new Map(),
  }));
  made = 0;
  timeline.useHumanoids(null, (area, walker) => {
    made++;
    return maker(area, walker);
  });
  const action =
    kind === 'walk'
      ? ({ object: pet, kind, to, gait: 'walk' } as const)
      : ({ object: pet, kind, from: 'left', gait: 'walk' } as const);
  const seconds = timeline.answer({ kind: 'naturalDuration', action, at: 0 }, () => false)
    .value as number;
  timeline.schedule([cmd(0, seconds / 1e6, action)]);
  const places: Vec3[] = [];
  for (let i = 0; i <= 200; i++) {
    timeline.seek(Math.round((seconds * i) / 200));
    places.push(timeline.transform(pet).position);
  }
  return places;
}

/** The nearest any of `places` comes to a thing, seen from above; 0 inside it. */
const nearest = (places: readonly Vec3[], t: Thing) =>
  Math.min(
    ...places.map((p) =>
      Math.hypot(
        Math.max(Math.abs(p.x - t.x) - t.wide / 2, 0),
        Math.max(Math.abs(p.z - t.z) - t.deep / 2, 0),
      ),
    ),
  );
const straight = (places: readonly Vec3[]) => places.every((p) => Math.abs(p.z) < 1e-6);

describe('an animal on its own', () => {
  it('goes round what is in its way, whatever its class, and stops where it was going', () => {
    for (const cls of ['Quadruped', 'Flyer', 'Slitherer'] as const) {
      const places = walk({ cls });
      expect(nearest(places, WALL), cls).toBeGreaterThan(0.2);
      expect(places.at(-1)!.x, cls).toBeCloseTo(3, 1);
      expect(places.at(-1)!.z, cls).toBeCloseTo(0, 1);
    }
  });

  it('comes in from the edge of the picture round it too', () => {
    // The picture's left is +X.
    const places = walk({ kind: 'enter' });
    expect(places[0]!.x).toBeGreaterThan(5);
    expect(nearest(places, WALL)).toBeGreaterThan(0.2);
    expect(places.at(-1)!.x).toBeCloseTo(-3, 6);
  });

  it('leaves room for its own width', () => {
    const places = walk({ box: animal(1.6, 3) });
    expect(nearest(places, WALL)).toBeGreaterThan(0.75);
    expect(places.at(-1)!).toMatchObject({ x: 3, z: 0 });
  });

  it('squeezes through a gap too narrow for it, if there is no other way', () => {
    // A pen of four walls round the marker, with a gap of 1 m in the near one.
    const pen: Thing[] = [
      { id: 'a', x: 1, z: 2, wide: 0.4, deep: 3 },
      { id: 'b', x: 1, z: -2, wide: 0.4, deep: 3 },
      { id: 'c', x: 5, z: 0, wide: 0.4, deep: 7 },
      { id: 'd', x: 3, z: 3.5, wide: 4.4, deep: 0.4 },
      { id: 'e', x: 3, z: -3.5, wide: 4.4, deep: 0.4 },
    ];
    const places = walk({ box: animal(1.6, 3), things: pen, from: at(-3, 2) });
    for (const t of pen) expect(nearest(places, t), t.id).toBeGreaterThan(0.2);
    expect(places.at(-1)!.x).toBeCloseTo(3, 1);
  });

  it('takes the wide way rather than a narrow gap', () => {
    const gap: Thing[] = [
      { id: 'a', x: 0, z: 1.5, wide: 1, deep: 2 },
      { id: 'b', x: 0, z: -1.5, wide: 1, deep: 2 },
    ];
    const small = walk({ things: gap, from: at(-3, 0.4) });
    expect(Math.max(...small.map((p) => Math.abs(p.z)))).toBeLessThan(0.5);
    const big = walk({ box: animal(1.6, 3), things: gap, from: at(-3, 0.4) });
    for (const t of gap) expect(nearest(big, t), t.id).toBeGreaterThan(0.75);
  });

  it('stops where it always would beside a thing, however wide it is', () => {
    const tree: Thing = { id: 'tree', x: 3, z: 0, wide: 1, deep: 1 };
    const end = { x: 2.1, y: 0, z: 0 };
    const places = walk({ box: animal(1.6, 3), things: [WALL, tree], end });
    expect(places.at(-1)!.x).toBeCloseTo(2.1, 6);
    expect(places.at(-1)!.z).toBeCloseTo(0, 6);
    // To the tree itself: its nose just short, and in front of it.
    const there = walk({ box: animal(1.6, 3), things: [WALL, tree], to: objectId('tree') });
    expect(there.at(-1)!.x).toBeLessThan(2.5 - 1.5);
    expect(nearest(there, WALL)).toBeGreaterThan(0.2);
  });

  it('works nothing out for a clear way, or for something low enough to step over', () => {
    const aside: Thing = { id: 'aside', x: 0, z: 2, wide: 1, deep: 1 };
    expect(straight(walk({ things: [aside] }))).toBe(true);
    expect(made).toBe(0);
    expect(straight(walk({ things: [{ ...WALL, high: 0.2 }] }))).toBe(true);
    expect(made).toBe(0);
    walk({});
    expect(made).toBe(1);
  });
});

describe('going over things', () => {
  it('a fish goes straight', () => {
    expect(straight(walk({ cls: 'Swimmer' }))).toBe(true);
    expect(made).toBe(0);
  });

  it('a bird goes straight up in the air, and round on the ground', () => {
    expect(straight(walk({ cls: 'Flyer', from: at(-3, 0, 1) }))).toBe(true);
    expect(made).toBe(0);
    expect(straight(walk({ cls: 'Flyer' }))).toBe(false);
  });
});

describe('the room an animal needs', () => {
  const one = { x: 1, y: 1, z: 1 };
  it('is half its width, never less than a person’s', () => {
    expect(extraRoom(animal(0.4, 1), one)).toBe(0);
    expect(extraRoom(animal(0.5, 1), one)).toBe(0);
    expect(extraRoom(animal(1.6, 3), one)).toBeCloseTo(0.6, 9);
    expect(extraRoom(animal(0.8, 1.5), { x: 2, y: 2, z: 2 })).toBeCloseTo(0.6, 9);
    expect(extraRoom(null, one)).toBe(0);
  });

  it('leaves out wings held out in the model', () => {
    expect(extraRoom(animal(6, 1), one)).toBeCloseTo(0.3, 9);
  });
});

describe('what a scene loads', () => {
  const scene = (cls: StoryClass): SceneSetup => ({
    backdrop: {},
    objects: [{ id: pet, model: { standIn: 'pet' }, class: cls, transform: IDENTITY }],
    camera: { transform: IDENTITY },
    markers: [],
  });
  it('a way round things for whoever walks, and a person’s clips only for people', async () => {
    const loads = async (cls: StoryClass) => {
      const { library, navigation } = await humanoidsFor(scene(cls));
      return [library !== null, navigation !== null];
    };
    expect(await loads('Biped')).toEqual([true, true]);
    expect(await loads('Quadruped')).toEqual([false, true]);
    expect(await loads('Flyer')).toEqual([false, true]);
    expect(await loads('Swimmer')).toEqual([false, false]);
    expect(await loads('Prop')).toEqual([false, false]);
  });
});
