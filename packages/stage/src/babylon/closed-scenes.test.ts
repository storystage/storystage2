import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { backstageId, IDENTITY, objectId, type SceneSetup } from '@storystage/story-api';
import { expect, it } from 'vitest';
import { headlessEngine } from './headless.ts';
import type { ModelLibrary } from './models.ts';
import { BabylonStage } from './stage.ts';
import { tinyHumanUrl } from './tiny-model.ts';

setFlagsFromString('--expose-gc');
const gc = runInNewContext('gc') as () => void;

const scene = (x: number, model = 'test/Biped/one'): SceneSetup => ({
  backdrop: {},
  objects: [
    {
      id: objectId('sam'),
      model: backstageId(model),
      class: 'Biped',
      transform: { ...IDENTITY, position: { x, y: 0, z: 0 } },
    },
  ],
  camera: { transform: { ...IDENTITY, position: { x: 0, y: 1, z: -5 } } },
  markers: [],
});

const theStage = () =>
  new BabylonStage(headlessEngine(), {
    models: { find: () => ({ url: tinyHumanUrl(), joints: [] }) },
  });

/** What the scene on show has read, without keeping hold of it. */
function readNow(stage: BabylonStage): WeakRef<object>[] {
  const { library, scene } = stage as unknown as {
    library: ModelLibrary;
    scene: { skeletons: object[]; meshes: object[] };
  };
  return [library, ...scene.skeletons].map((it) => new WeakRef(it));
}

async function left(refs: readonly WeakRef<object>[]): Promise<number> {
  for (let i = 0; i < 5; i++) {
    await new Promise((done) => setTimeout(done, 10));
    gc();
  }
  return refs.filter((r) => r.deref()).length;
}

it('lets go of a scene’s models once the next is on', async () => {
  const stage = theStage();
  await stage.load(scene(0));
  await stage.renderFrame();
  const before = readNow(stage);
  expect(before.length).toBeGreaterThan(1);
  await stage.load(scene(0, 'test/Biped/two'));
  await stage.renderFrame();
  expect(await left(before)).toBe(0);
  stage.dispose();
});

it('lets go of them when it’s disposed, even while the stage itself is kept', async () => {
  const stage = theStage();
  await stage.load(scene(0));
  await stage.renderFrame();
  const before = readNow(stage);
  stage.dispose();
  expect(await left(before)).toBe(0);
  expect(stage.renderer).toBeDefined();
});
