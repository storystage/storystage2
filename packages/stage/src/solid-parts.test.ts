/**
 * Things with an opening, such as a door frame: a model that lists its solid parts lets people
 * walk between them. Through the timeline both stages use.
 */
import { IDENTITY, objectId, type SceneSetup, type Vec3 } from '@storystage/story-api';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Box } from './hull.ts';
import { add, axisTurns, mul, rotate, sub, v } from './math.ts';
import { loadNavigation, type NavigationMaker } from './navigation.ts';
import { cmd } from './testing/conformance.ts';
import { Timeline, type Shape } from './timeline.ts';

let maker: NavigationMaker;
beforeAll(async () => {
  maker = await loadNavigation();
});

const UP = v(0, 1, 0);
const box = (a: Vec3, b: Vec3): Box => ({ min: a, max: b });
/** S4's door and frame: 92 cm between the posts, and both with their origin on the hinge. */
const FRAME = {
  box: box(v(-0.14, 0, -0.11), v(1.06, 2.22, 0.11)),
  solid: [
    box(v(-0.115, 0, -0.095), v(0.015, 2.08, 0.095)),
    box(v(0.905, 0, -0.095), v(1.035, 2.08, 0.095)),
    box(v(-0.14, 2.07, -0.11), v(1.06, 2.22, 0.11)),
  ],
};
const LEAF = box(v(0.025, 0, -0.03), v(0.91, 2.045, 0.03));
const DOOR = { box: LEAF, solid: [LEAF] };
const PERSON = box(v(-0.3, 0, -0.2), v(0.3, 1.7, 0.2));

interface Scene {
  /** How far round the frame stands, and how far open the door is, in turns. */
  readonly stands?: number;
  readonly open?: number;
  readonly cls?: 'Biped' | 'Quadruped';
  readonly walker?: Box;
  readonly frame?: Partial<Shape>;
  /** Opens the door with a block first, instead of in the set-up. */
  readonly byBlock?: boolean;
  readonly size?: number;
}

/** Walks somebody from one side of the door to the other, and gives their places in its axes. */
function walk({
  stands = 0,
  open = 0.25,
  cls = 'Biped',
  walker = PERSON,
  frame = FRAME,
  byBlock = false,
  size = 1,
}: Scene): Vec3[] {
  const [who, posts, door, spot] = ['who', 'posts', 'door', 'spot'].map(objectId) as [
    ReturnType<typeof objectId>,
    ReturnType<typeof objectId>,
    ReturnType<typeof objectId>,
    ReturnType<typeof objectId>,
  ];
  const hinge = v(0.37, 0, -0.21);
  const turn = axisTurns(UP, stands);
  const inScene = (p: Vec3) => add(hinge, rotate(turn, p));
  const middle = 0.46 * size;
  const thing = (turns: number) => ({
    position: hinge,
    rotation: mul(turn, axisTurns(UP, turns)),
    scale: v(size, size, size),
  });
  const setup: SceneSetup = {
    backdrop: {},
    objects: [
      {
        id: who,
        model: { standIn: 'who' },
        class: cls,
        transform: { ...IDENTITY, position: inScene(v(middle, 0, 2)) },
      },
      { id: posts, model: { standIn: 'posts' }, class: 'Prop', transform: thing(0) },
      { id: door, model: { standIn: 'door' }, class: 'Prop', transform: thing(byBlock ? 0 : open) },
    ],
    camera: { transform: { ...IDENTITY, position: v(0, 1.5, -12) } },
    markers: [{ id: spot, transform: { ...IDENTITY, position: inScene(v(middle, 0, -2)) } }],
  };
  const shapes = new Map<string, Partial<Shape>>([
    ['posts', frame],
    ['door', DOOR],
    ['who', { box: walker }],
  ]);
  const timeline = new Timeline();
  timeline.load(setup, (o) => ({
    joints: [],
    box: walker,
    jointPlaces: new Map(),
    ...shapes.get(o.id),
  }));
  timeline.useHumanoids(null, maker);
  if (byBlock)
    timeline.schedule([
      cmd(0, 1, { object: door, kind: 'rotate', axis: UP, turns: open, space: 'self' }),
    ]);
  timeline.schedule([cmd(2, 4, { object: who, kind: 'walk', to: spot, gait: 'walk' })]);
  const back = axisTurns(UP, -stands);
  return Array.from({ length: 81 }, (_, i) => {
    timeline.seek(2_000_000 + i * 50_000);
    return rotate(back, sub(timeline.transform(who).position, hinge));
  });
}

/** Where they cross the line of the wall, along it from the hinge. */
function crossing(places: readonly Vec3[]): number {
  const i = places.findIndex((p) => p.z <= 0);
  expect(i).toBeGreaterThan(0);
  return places[i]!.x;
}
const between = (places: readonly Vec3[], size = 1) => {
  const x = crossing(places);
  return x > 0.2 * size && x < 0.75 * size;
};

describe('a door frame that lists its solid parts', () => {
  it('lets people through once the door is open, whichever way the frame stands', () => {
    for (const stands of [0, 0.03, 0.0625, 0.125, 0.2, 0.31, 0.5, 0.875])
      for (const open of [0.18, 0.22, 0.25, 0.3]) {
        const places = walk({ stands, open });
        expect(between(places), `stands ${stands}, open ${open}`).toBe(true);
        expect(places.at(-1)!.z).toBeCloseTo(-2, 1);
      }
  });

  it('keeps them out while the door is shut or hardly open: they go round', () => {
    for (const stands of [0, 0.0625, 0.125, 0.3])
      for (const open of [0, 0.1]) {
        const x = crossing(walk({ stands, open }));
        expect(x < -0.3 || x > 1.2, `stands ${stands}, open ${open}: ${x}`).toBe(true);
      }
  });

  it('goes by where the door is as they set off, after a block has opened it', () => {
    expect(between(walk({ byBlock: true, stands: 0.125 }))).toBe(true);
  });

  it('works when the learner has made it bigger', () => {
    expect(between(walk({ size: 1.5, stands: 0.125 }), 1.5)).toBe(true);
  });

  it('lets a small animal through, and sends a wide one round', () => {
    const cat = box(v(-0.15, 0, -0.3), v(0.15, 0.4, 0.3));
    const cow = box(v(-0.6, 0, -1.2), v(0.6, 1.5, 1.2));
    expect(between(walk({ cls: 'Quadruped', walker: cat, stands: 0.125 }))).toBe(true);
    const x = crossing(walk({ cls: 'Quadruped', walker: cow, stands: 0.125 }));
    expect(x < -0.6 || x > 1.5, `${x}`).toBe(true);
  });

  it('changes nothing for a thing with no such list: its whole box is in the way', () => {
    const x = crossing(walk({ frame: { box: FRAME.box } }));
    expect(x < -0.3 || x > 1.2).toBe(true);
  });
});
