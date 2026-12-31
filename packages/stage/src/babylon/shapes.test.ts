/** Alice's simple shapes: what's drawn is what's measured, wherever the shape's origin is. */
import {
  IDENTITY,
  STAND_IN_SHAPES,
  micros,
  classOfShape,
  objectId,
  originHeight,
  shapeOf,
  type SceneSetup,
  type StandIn,
} from '@storystage/story-api';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { afterEach, describe, expect, it } from 'vitest';
import { cmd } from '../testing/conformance.ts';
import { FakeStage } from '../testing/fake-stage.ts';
import { standInBox } from '../timeline.ts';
import { railTop } from '../rails.ts';
import { headlessEngine } from './headless.ts';
import { BabylonStage } from './stage.ts';

const it1 = objectId('it');
const SIZE = { x: 2, y: 0.5, z: 1 };

/** All but 3D text, whose words are drawn (`words.test.ts`). */
const DRAWN = STAND_IN_SHAPES.filter((s) => s !== 'text');

const setup = (model: StandIn): SceneSetup => ({
  backdrop: {},
  objects: [{ id: it1, model, class: classOfShape(shapeOf(model) ?? 'box'), transform: IDENTITY }],
  camera: { transform: { ...IDENTITY, position: { x: 0, y: 0.5, z: -5 } } },
  markers: [],
});

describe('a simple shape', () => {
  const stages: BabylonStage[] = [];
  afterEach(() => stages.splice(0).forEach((s) => s.dispose()));

  async function drawn(model: StandIn, commands: Parameters<typeof cmd>[2][] = []) {
    const stage = new BabylonStage(headlessEngine());
    stages.push(stage);
    await stage.load(setup(model));
    stage.schedule(commands.map((c) => cmd(0, 0, c)));
    stage.seek(micros(0.1));
    const scene = (stage as unknown as { scene: { meshes: AbstractMesh[] } }).scene;
    const meshes = scene.meshes.filter((m) => m.name.startsWith('it '));
    for (const m of meshes) m.computeWorldMatrix(true);
    return { stage, meshes };
  }

  it.each(DRAWN.filter((s) => s !== 'billboard'))(
    '%s: fills its box, with no nose and no label',
    async (shape) => {
      const { meshes } = await drawn({ standIn: 'A thing', shape, size: SIZE });
      expect(meshes.map((m) => m.name)).toEqual([`it ${shape}`]);
      const box = standInBox(SIZE, shape);
      const { minimumWorld: min, maximumWorld: max } = meshes[0]!.getBoundingInfo().boundingBox;
      for (const side of ['x', 'y', 'z'] as const) {
        expect(min[side]).toBeCloseTo(box.min[side], 2);
        expect(max[side]).toBeCloseTo(box.max[side], 2);
      }
    },
  );

  it('stands on its origin, but for a ball, a disc and a ring, which are centred on it', () => {
    const up = (shape: (typeof STAND_IN_SHAPES)[number]) => {
      const { min, max } = standInBox(SIZE, shape);
      return [min.y, max.y];
    };
    for (const shape of ['box', 'cylinder', 'cone', 'billboard'] as const)
      expect(up(shape)).toEqual([0, 0.5]);
    expect(up('ball')).toEqual([-0.25, 0.25]);
    expect(up('ring')).toEqual([-0.25, 0.25]);
    expect(up('disc')).toEqual([-0.005, 0.005]);
    // A ring is as high as it's told, though its hole closes.
    expect(standInBox({ x: 1, y: 9, z: 1 }, 'ring').max.y).toBe(4.5);
  });

  it('has its origin where a scene is set up by it (`originHeight`), whatever its size', () => {
    for (const shape of STAND_IN_SHAPES)
      for (const size of [undefined, SIZE, { x: 1, y: 9, z: 1 }]) {
        const under = originHeight({ standIn: 'It', shape, ...(size && { size }) });
        expect([shape, standInBox(size, shape).min.y]).toEqual([shape, under === 0 ? 0 : -under]);
      }
  });

  it('has Alice’s own size when none is given, a metre each way', () => {
    expect(standInBox(undefined, 'ball').max).toEqual({ x: 0.5, y: 0.5, z: 0.5 });
    expect(standInBox(undefined, 'ring').max).toEqual({ x: 0.5, y: 0.125, z: 0.5 });
    for (const size of [
      { x: 0, y: 1, z: 1 },
      { x: 1, y: NaN, z: 1 },
    ])
      expect(() => standInBox(size, 'ball')).toThrow('more than 0');
  });

  it('is a board, whose back is as its front until it’s painted, and takes a while to change', async () => {
    const board: StandIn = { standIn: 'Sign', shape: 'billboard', size: SIZE };
    const { stage, meshes } = await drawn(board, [
      { object: it1, kind: 'paint', paint: '#ff0000' },
      { object: it1, kind: 'opacity', to: 0.5 },
    ]);
    const colours = () =>
      named(meshes).map((m) => (m.material as StandardMaterial).diffuseColor.toHexString());
    const named = (all: typeof meshes) =>
      ['it front', 'it back'].map((n) => all.find((m) => m.name === n)!);
    expect(meshes.map((m) => m.name).sort()).toEqual(['it back', 'it edges', 'it front']);
    expect(meshes.map((m) => m.visibility)).toEqual([0.5, 0.5, 0.5]);
    // Its edges have the front's paint, always.
    expect(meshes.find((m) => m.name === 'it edges')!.material).toBe(named(meshes)[0]!.material);
    expect(colours()).toEqual(['#FF0000', '#FF0000']);
    stage.schedule([cmd(1, 2, { object: it1, kind: 'backPaint', paint: '#0000ff' })]);
    stage.seek(micros(2));
    expect(colours()).toEqual(['#FF0000', '#800080']);
    stage.seek(micros(4));
    expect(colours()).toEqual(['#FF0000', '#0000FF']);
    stage.schedule([cmd(5, 0, { object: it1, kind: 'backPaint', paint: null })]);
    stage.seek(micros(6));
    expect(colours()).toEqual(['#FF0000', '#FF0000']);
  });

  it('is a board as thick as its size says, with the front’s colour round its edges', async () => {
    const { meshes } = await drawn({ standIn: 'Sign', shape: 'billboard', size: SIZE });
    const parts = meshes.map((m) => {
      const places = m.getVerticesData('position')!;
      const z = [...m.getIndices()!].map((v) => places[3 * v + 2]!);
      return [m.name, Math.min(...z), Math.max(...z), m.getTotalIndices() / 3];
    });
    // Four edges, each of two triangles.
    expect(parts.sort()).toEqual([
      ['it back', -0.5, -0.5, 2],
      ['it edges', -0.5, 0.5, 8],
      ['it front', 0.5, 0.5, 2],
    ]);
    expect(standInBox(undefined, 'billboard').max.z).toBe(0.005);
  });

  it('starts with the back its set-up gives it, and only a billboard does', async () => {
    const at = micros(0);
    const back = async (cls: 'Billboard' | 'Prop') => {
      const stage = new FakeStage();
      const plain = setup({ standIn: 'Sign', shape: 'billboard' });
      const [sign] = plain.objects;
      await stage.load({ ...plain, objects: [{ ...sign!, class: cls, backPaint: 'blue' }] });
      return stage.answer({ kind: 'look', object: it1, at }).value;
    };
    expect(await back('Billboard')).toMatchObject({ paint: null, backPaint: 'blue' });
    expect(await back('Prop')).toMatchObject({ backPaint: null });
  });

  it('is a labelled block when it has no shape, or one from a newer StoryStage', async () => {
    for (const shape of [undefined, 'star']) {
      const { meshes } = await drawn({ standIn: 'Ball', ...(shape && { shape }) });
      expect(meshes.map((m) => m.name)).toEqual(['it body', 'it nose']);
    }
  });

  it('is white, and can be painted, faded, hidden and resized', async () => {
    const colour = (m: AbstractMesh) => (m.material as StandardMaterial).diffuseColor.toHexString();
    const ball: StandIn = { standIn: 'Ball', shape: 'ball', size: { x: 1, y: 1, z: 1 } };
    const plain = await drawn(ball);
    expect(colour(plain.meshes[0]!)).toBe('#FFFFFF');
    const { meshes } = await drawn(ball, [
      { object: it1, kind: 'paint', paint: '#ff0000' },
      { object: it1, kind: 'opacity', to: 0.5 },
      { object: it1, kind: 'resize', factor: { x: 2, y: 2, z: 2 } },
    ]);
    expect(colour(meshes[0]!)).toBe('#FF0000');
    expect(meshes[0]!.visibility).toBe(0.5);
    // It grows from its middle.
    expect(meshes[0]!.getBoundingInfo().boundingBox.minimumWorld.y).toBeCloseTo(-1, 2);
    const hidden = await drawn(ball, [{ object: it1, kind: 'opacity', to: 0 }]);
    expect(hidden.meshes[0]!.isEnabled() && hidden.meshes[0]!.visibility > 0).toBe(false);
  });

  // The owner's yes was for shapes in games: each is a prop like any other (S1).
  it.each(DRAWN)(
    '%s: is ridden, touched, dragged and put on a track, as a model is',
    async (shape) => {
      const cat = objectId('cat');
      const base = setup({ standIn: 'It', shape });
      const [thing] = base.objects;
      const under = originHeight(thing!.model);
      const at = (x: number, y: number, z: number) => ({ ...IDENTITY, position: { x, y, z } });
      const stage = new BabylonStage(headlessEngine());
      stages.push(stage);
      await stage.load({
        ...base,
        objects: [
          { ...thing!, transform: at(0, under, 0) },
          { id: cat, model: { standIn: 'Cat' }, class: 'Quadruped', transform: at(3, 0, 0) },
        ],
        tracks: [
          {
            id: 'line',
            points: [{ position: { x: 0, y: 0, z: 4 } }, { position: { x: 6, y: 0, z: 4 } }],
            looped: false,
            rails: { gauge: 0.6 },
          },
        ],
      });
      const x = (id = it1) => stage.transform(id).position.x;
      // Dragged: a press on it takes hold of it, and it goes with the pointer.
      stage.watch([{ kind: 'viewerMove', objects: [it1] }]);
      stage.seek(micros(0.1));
      const middle = stage.viewer.middle(it1)!;
      const how = { id: 1, shift: false, ctrl: false, finger: false, button: 0 };
      expect(stage.pointerDown(middle.x, middle.y, how)).toBe(true);
      stage.pointerMove(middle.x - 60, middle.y, how);
      stage.seek(micros(0.2));
      expect(Math.abs(x())).toBeGreaterThan(0.1);
      stage.pointerUp(middle.x - 60, middle.y);
      // Ridden: the cat goes where it goes.
      const cats = x(cat);
      stage.schedule([
        cmd(1, 0, { object: cat, kind: 'vehicle', vehicle: it1 }),
        cmd(1, 1, { object: it1, kind: 'translate', by: { x: 2, y: 0, z: 0 }, space: 'scene' }),
        cmd(3, 0, { object: cat, kind: 'vehicle', vehicle: null }),
        cmd(3, 0, { object: cat, kind: 'moveTo', target: it1 }),
      ]);
      stage.seek(micros(2.5));
      expect(x(cat)).toBeCloseTo(cats + 2);
      // Touched, once the cat is where it is, and not before.
      const touching = (t: number) =>
        stage.answer({ kind: 'isColliding', a: cat, b: it1, at: micros(t) }).value;
      stage.seek(micros(3.5));
      expect([touching(2.5), touching(3.5)]).toEqual([false, true]);
      // On a track: its underside is on the rails.
      const seconds = 10;
      stage.schedule([
        cmd(4, seconds, { object: it1, kind: 'goAlong', track: objectId('line') } as never),
      ]);
      stage.seek(micros(4 + seconds));
      const on = stage.transform(it1).position;
      expect(on.z).toBeCloseTo(4, 1);
      expect(on.y - under).toBeCloseTo(railTop(0.6), 3);
    },
  );

  it('measures the same on the stage that tests use', async () => {
    const size = { kind: 'size', object: it1, at: micros(0) } as const;
    const ring: StandIn = { standIn: 'Ring', shape: 'ring', size: SIZE };
    const fake = new FakeStage();
    await fake.load(setup(ring));
    const { stage } = await drawn(ring);
    for (const s of [fake, stage])
      expect(s.answer(size)).toMatchObject({ value: { x: 2, y: 0.5, z: 1 } });
  });
});
