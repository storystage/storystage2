/** The rails of a scene's tracks on the real stage (spec 24, section 7). */
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { IDENTITY, objectId, type SceneSetup, type TrackSetup } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { v } from '../math.ts';
import { RAILS, railTop } from '../rails.ts';
import { newTrack } from '../track.ts';
import { headlessEngine } from './headless.ts';
import { BabylonStage } from './stage.ts';

const GAUGE = 2.02;
const line = (id: string, shape: 'straight' | 'circle', gauge?: number, at = 0): TrackSetup => ({
  id,
  ...newTrack(shape, v(at, 0, 0), { rails: true }),
  ...(gauge === undefined ? {} : { rails: { gauge } }),
});
const setup = (tracks?: readonly TrackSetup[], more: Partial<SceneSetup> = {}): SceneSetup => ({
  backdrop: {},
  objects: [{ id: objectId('cat'), model: { standIn: 'cat' }, class: 'Prop', transform: IDENTITY }],
  camera: { transform: { ...IDENTITY, position: v(0, 2, -8) } },
  markers: [],
  ...(tracks ? { tracks } : {}),
  ...more,
});
const stageWith = async (s: SceneSetup) => {
  const stage = new BabylonStage(headlessEngine(), { models: { find: () => null } });
  await stage.load(s);
  return stage;
};
const sceneOf = (stage: BabylonStage) => (stage as unknown as { scene: Scene }).scene;
const mesh = (stage: BabylonStage, name: string) => sceneOf(stage).getMeshByName(name) as Mesh;
const corners = (stage: BabylonStage, name = 'rails') => mesh(stage, name).getTotalVertices();

describe('rails on the stage', () => {
  it('are drawn where the track is, their tops where the wheels run', async () => {
    const stage = await stageWith(setup([line('a', 'straight', GAUGE)]));
    const { minimumWorld: low, maximumWorld: high } = mesh(stage, 'rails').getBoundingInfo()
      .boundingBox;
    expect(high.y).toBeCloseTo(railTop(GAUGE), 5);
    expect(high.z - low.z).toBeCloseTo(GAUGE * (1 + RAILS.railWide), 5);
    expect(mesh(stage, 'sleepers').getTotalIndices()).toBeGreaterThan(0);
  });

  it('are not drawn for a line with none', async () => {
    const stage = await stageWith(setup([line('a', 'circle')]));
    expect(mesh(stage, 'rails')).toBeNull();
  });

  it('are two meshes, however many tracks there are', async () => {
    const one = await stageWith(setup([line('a', 'circle', GAUGE)]));
    const two = await stageWith(
      setup([line('a', 'circle', GAUGE), line('b', 'circle', GAUGE, 80), line('c', 'circle')]),
    );
    expect(sceneOf(two).meshes).toHaveLength(sceneOf(one).meshes.length);
    expect(corners(two)).toBe(2 * corners(one));
  });

  it('change with the track, and the scene is not built again', async () => {
    const stage = await stageWith(setup([line('a', 'circle', GAUGE)]));
    const [scene, before] = [sceneOf(stage), mesh(stage, 'rails').getVerticesData('position')];
    await stage.load(setup([line('a', 'circle', GAUGE)]));
    expect(mesh(stage, 'rails').getVerticesData('position')).toBe(before);
    await stage.load(setup([line('a', 'straight', GAUGE)]));
    expect(sceneOf(stage)).toBe(scene);
    expect(mesh(stage, 'rails').getVerticesData('position')).not.toEqual(before);
  });

  it('come with the first track that has them, and go with the last', async () => {
    const stage = await stageWith(setup());
    await stage.load(setup([line('a', 'circle', GAUGE)]));
    expect(mesh(stage, 'rails')).not.toBeNull();
    await stage.load(setup([line('a', 'circle')]));
    expect(mesh(stage, 'rails')).toBeNull();
  });

  it('cast shadows, and take them, unless the scene has none', async () => {
    const maps = (stage: BabylonStage) =>
      sceneOf(stage).customRenderTargets.flatMap((t) => t.renderList ?? []);
    const plugin = (stage: BabylonStage) =>
      mesh(stage, 'rails').material!.pluginManager?.getPlugin('StageShadow') ?? null;
    const alone = await stageWith(setup([line('a', 'circle', GAUGE)], { objects: [] }));
    expect(maps(alone)).toEqual([mesh(alone, 'rails'), mesh(alone, 'sleepers')]);
    expect(plugin(alone)).not.toBeNull();
    const none = await stageWith(setup([line('a', 'circle', GAUGE)], { shadows: false }));
    expect(maps(none)).toEqual([]);
    expect(plugin(none)).toBeNull();
  });
});
