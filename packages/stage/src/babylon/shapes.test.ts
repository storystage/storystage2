/** Alice's simple shapes: what's drawn is what's measured, wherever the shape's origin is. */
import {
  IDENTITY,
  STAND_IN_SHAPES,
  micros,
  objectId,
  type SceneSetup,
  type StandIn,
} from '@storystage/story-api';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { afterEach, describe, expect, it } from 'vitest';
import { cmd } from '../testing/conformance.ts';
import { FakeStage } from '../testing/fake-stage.ts';
import { standInBox } from '../timeline.ts';
import { headlessEngine } from './headless.ts';
import { BabylonStage } from './stage.ts';

const it1 = objectId('it');
const SIZE = { x: 2, y: 0.5, z: 1 };

const setup = (model: StandIn): SceneSetup => ({
  backdrop: {},
  objects: [
    {
      id: it1,
      model,
      class: model.shape === 'billboard' ? 'Billboard' : 'Prop',
      transform: IDENTITY,
    },
  ],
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

  it.each(STAND_IN_SHAPES.filter((s) => s !== 'billboard'))(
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
    // A board is as thick as a disc, and a tube no thicker than fits.
    expect(standInBox(SIZE, 'billboard').max.z).toBe(0.005);
    expect(standInBox({ x: 1, y: 9, z: 1 }, 'ring').max.y).toBe(0.25);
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
      meshes.map((m) => (m.material as StandardMaterial).diffuseColor.toHexString());
    expect(meshes.map((m) => m.name)).toEqual(['it front', 'it back']);
    expect(meshes.map((m) => m.visibility)).toEqual([0.5, 0.5]);
    expect(colours()).toEqual(['#FF0000', '#FF0000']);
    // Together they fill the box, front and back.
    const depths = meshes.map((m) => {
      const { minimumWorld: min, maximumWorld: max } = m.getBoundingInfo().boundingBox;
      return [min.z, max.z];
    });
    [0, 0.005, -0.005, 0].forEach((z, i) => expect(depths.flat()[i]).toBeCloseTo(z, 5));
    stage.schedule([cmd(1, 2, { object: it1, kind: 'backPaint', paint: '#0000ff' })]);
    stage.seek(micros(2));
    expect(colours()).toEqual(['#FF0000', '#800080']);
    stage.seek(micros(4));
    expect(colours()).toEqual(['#FF0000', '#0000FF']);
    stage.schedule([cmd(5, 0, { object: it1, kind: 'backPaint', paint: null })]);
    stage.seek(micros(6));
    expect(colours()).toEqual(['#FF0000', '#FF0000']);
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
