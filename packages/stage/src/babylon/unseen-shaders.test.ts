import { MorphTarget } from '@babylonjs/core/Morph/morphTarget.js';
import { MorphTargetManager } from '@babylonjs/core/Morph/morphTargetManager.js';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { IDENTITY, backstageId, objectId, type SceneSetup } from '@storystage/story-api';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SETUP } from '../testing/conformance.ts';
import { headlessEngine } from './headless.ts';
import { BabylonStage } from './stage.ts';
import { tinyCutOutUrl, tinyModelUrl } from './tiny-model.ts';
import { shadersOf } from './unseen-shaders.ts';

const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
  ),
  (c) => c.charCodeAt(0),
);
const solid = backstageId('test/Prop/solid');
const picture = backstageId('test/Prop/picture');
const urls = new Map([
  [solid, tinyModelUrl(['hips'])],
  [picture, tinyCutOutUrl(PNG)],
]);
const setup = (...models: (typeof solid)[]): SceneSetup => ({
  ...SETUP,
  objects: models.map((model, i) => ({
    id: objectId(`prop${i}`),
    model,
    class: 'Prop' as const,
    transform: { ...IDENTITY, position: { x: i, y: 0, z: 0 } },
  })),
});

/** What each unseen drawing of a load drew, by the objects' names. */
function drawings(): AbstractMesh[][] {
  const drawn: AbstractMesh[][] = [];
  const render = RenderTargetTexture.prototype.render;
  vi.spyOn(RenderTargetTexture.prototype, 'render').mockImplementation(function (
    this: RenderTargetTexture,
    ...how
  ) {
    if (this.name === 'warm') drawn.push([...this.renderList!]);
    render.apply(this, how);
  });
  return drawn;
}

async function loaded(scene: SceneSetup) {
  const stage = new BabylonStage(headlessEngine(), {
    models: {
      find: (id) => (urls.has(id) ? { url: urls.get(id)!, joints: [] } : null),
    },
  });
  await stage.load(scene);
  return stage as unknown as { scene: Scene; warm(scene: Scene): Promise<void> };
}

describe('the unseen drawing as a scene loads', () => {
  afterEach(() => void vi.restoreAllMocks());

  it('draws one part for all that share shaders', async () => {
    const drawn = drawings();
    await loaded(setup(solid));
    const alone = drawn[0]!.length;
    drawn.length = 0;
    await loaded(setup(...Array<typeof solid>(12).fill(solid)));
    expect(alone).toBeGreaterThan(0);
    expect(drawn.map((d) => d.length)).toEqual([alone, alone]);
  });

  it('draws a part of each kind', async () => {
    const drawn = drawings();
    await loaded(setup(solid, picture, solid, picture));
    const materials = drawn[0]!.map((m) => m.material!.name);
    await loaded(setup(solid));
    await loaded(setup(picture));
    expect(new Set(materials).size).toBeGreaterThan(1);
    expect(drawn[0]!.length).toBe(drawn[2]!.length + drawn[4]!.length);
  });

  it('draws every part with a face twice with it and twice without', async () => {
    const stage = await loaded(setup(solid, solid, solid));
    const bodies = stage.scene.meshes.filter((m) => m.name === 'Body');
    expect(bodies).toHaveLength(3);
    for (const body of bodies) {
      body.morphTargetManager = new MorphTargetManager(stage.scene);
      body.morphTargetManager.addTarget(new MorphTarget('smile', 0, stage.scene));
    }
    const drawn = drawings();
    await stage.warm(stage.scene);
    expect(drawn).toHaveLength(4);
    for (const d of drawn) expect(d).toEqual(expect.arrayContaining(bodies));
    expect(drawn[2]).toEqual(bodies);
  });

  it('asks for the shaders of both passes of a part faded, and leaves the engine as it was', async () => {
    const { scene } = await loaded(setup(solid));
    const body = scene.meshes.find((m) => m.name === 'Body')!;
    const engine = scene.getEngine();
    const target = new RenderTargetTexture('test', 16, scene);
    const pass = engine.currentRenderPassId;
    const asked: [boolean, number][] = [];
    vi.spyOn(body.material!, 'isReadyForSubMesh').mockImplementation(() => {
      asked.push([engine.getColorWrite(), engine.currentRenderPassId]);
      return true;
    });
    body.material!.needDepthPrePass = true;
    shadersOf([body], target);
    expect(asked).toEqual([
      [false, target.renderPassId],
      [true, target.renderPassId],
    ]);
    asked.length = 0;
    body.material!.needDepthPrePass = false;
    shadersOf([body], target);
    expect(asked).toEqual([[true, target.renderPassId]]);
    expect(engine.getColorWrite()).toBe(true);
    expect(engine.currentRenderPassId).toBe(pass);
  });
});
