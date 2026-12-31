import { Material } from '@babylonjs/core/Materials/material.js';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { IDENTITY, backstageId, objectId, type SceneSetup } from '@storystage/story-api';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SETUP } from '../testing/conformance.ts';
import { headlessEngine } from './headless.ts';
import { BabylonStage } from './stage.ts';
import { tinyModelUrl } from './tiny-model.ts';

afterEach(() => vi.restoreAllMocks());

const model = backstageId('test/Prop/solid');
const find = () => ({ url: tinyModelUrl(['hips']), joints: [] });
const models = (n: number): SceneSetup => ({
  ...SETUP,
  objects: Array.from({ length: n }, (_, i) => ({
    id: objectId(`prop${i}`),
    model,
    class: 'Prop' as const,
    transform: { ...IDENTITY, position: { x: 2 * i, y: 0, z: 0 } },
  })),
});

// Each part's faded shadow is made ready as a scene loads, by fading its material for a moment.
// Babylon.js then went through every part of the scene to mark that material's own, twice for each:
// about 73% of the work as a scene of 737 objects got ready (S2, 30 Dec 2026).
describe('making faded shadows ready', () => {
  /** What was asked while a load made its shadows ready, and which materials were marked by it. */
  async function loading(n: number) {
    const asked = { solid: 0, faded: 0 };
    let marks = 0;
    let asking = false;
    const ready = ShadowGenerator.prototype.isReady;
    vi.spyOn(ShadowGenerator.prototype, 'isReady').mockImplementation(function (
      this: ShadowGenerator,
      part,
      instances,
      faded,
    ) {
      asked[faded ? 'faded' : 'solid']++;
      expect(part.getMaterial()!.needAlphaBlendingForMesh(part.getMesh())).toBe(faded);
      return ready.call(this, part, instances, faded);
    });
    const mode = Object.getOwnPropertyDescriptor(Material.prototype, 'transparencyMode')!;
    vi.spyOn(Material.prototype, 'transparencyMode', 'set').mockImplementation(function (
      this: Material,
      to,
    ) {
      asking = true;
      mode.set!.call(this, to);
      asking = false;
    });
    const all = Material.prototype as unknown as { _markAllSubMeshesAsDirty(f: unknown): void };
    const mark = all._markAllSubMeshesAsDirty;
    vi.spyOn(all, '_markAllSubMeshesAsDirty').mockImplementation(function (this: Material, f) {
      const { blockMaterialDirtyMechanism: held } = this.getScene();
      if (asking && !held) marks++;
      mark.call(this, f);
    });
    const stage = new BabylonStage(headlessEngine(), { models: { find } });
    await stage.load(models(n));
    const { scene } = stage as unknown as { scene: { blockMaterialDirtyMechanism: boolean } };
    return { asked, marks, held: scene.blockMaterialDirtyMechanism };
  }

  it('asks about each part as it is and part faded, and goes through the scene for neither', async () => {
    const { asked, marks, held } = await loading(30);
    expect(asked.faded).toBeGreaterThanOrEqual(30);
    expect(asked.solid).toBeGreaterThanOrEqual(30);
    // Three for each model, as it's faded to be drawn once unseen (`warm`). It was seven.
    expect(marks).toBeLessThanOrEqual(3 * 30);
    // Later changes to a surface are marked as ever.
    expect(held).toBe(false);
  });
});
