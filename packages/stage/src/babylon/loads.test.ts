/**
 * Loads that overlap, as the studio's set-up load and Rehearse's can (found by S2: Rehearse stuck
 * at starting). The newest call wins, whichever finishes building first; an older one drops only
 * its own scene and settles; and no load waits for ever on a scene a newer one dropped.
 */
import { AssetContainer } from '@babylonjs/core/assetContainer.js';
import { Scene } from '@babylonjs/core/scene.js';
import { backstageId, objectId, type BackstageId, type SceneSetup } from '@storystage/story-api';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SETUP } from '../testing/conformance.ts';
import { headlessEngine } from './headless.ts';
import type { ModelFile } from './models.ts';
import { BabylonStage } from './stage.ts';
import { tinyModelUrl } from './tiny-model.ts';

/** A scene with one object, `id`, whose model the test lets the stage find when it says. */
const withOne = (id: string): SceneSetup => ({
  ...SETUP,
  objects: [{ ...SETUP.objects[0]!, id: objectId(id), model: backstageId(`test/Prop/${id}`) }],
});

/** A stage whose models arrive only when the test opens each one's gate, and is never ready. */
function gatedStage() {
  const gates = new Map<string, () => void>();
  const engine = headlessEngine();
  const stage = new BabylonStage(engine, {
    models: {
      find: (id: BackstageId) =>
        new Promise<ModelFile | null>((found) => gates.set(id, () => found(null))),
    },
  });
  let ready = false;
  vi.spyOn(Scene.prototype, 'isReady').mockImplementation(() => ready);
  /** Lets the stage find a model, once it has asked for it. */
  const open = async (id: string) => {
    const key = `test/Prop/${id}`;
    for (let i = 0; i < 200 && !gates.has(key); i++) await new Promise((r) => setTimeout(r, 0));
    gates.get(key)!();
  };
  return { stage, engine, open, readyNow: () => (ready = true) };
}

/**
 * Whether a promise settles within `within` milliseconds. By the clock, not by counting ticks:
 * Babylon.js checks whether a scene is ready every 100 ms, and timer ticks are far shorter on
 * Linux (CI) than on Windows.
 */
async function settled(p: Promise<unknown>, within = 400): Promise<boolean> {
  let done = false;
  void p.then(
    () => (done = true),
    () => (done = true),
  );
  const end = performance.now() + within;
  while (!done && performance.now() < end) await new Promise((r) => setTimeout(r, 5));
  return done;
}

afterEach(() => vi.restoreAllMocks());

describe('loads that overlap', () => {
  it('lets the newer load win when it finishes building first, and never drops its scene', async () => {
    const { stage, open, readyNow } = gatedStage();
    const older = stage.load(withOne('setup'));
    const newer = stage.load(withOne('rehearse'));
    await open('rehearse');
    expect(await settled(older)).toBe(false);
    await open('setup');
    // The older one is overtaken: it settles, and drops only its own scene.
    expect(await settled(older)).toBe(true);
    expect(stage.objects()).toContain(objectId('rehearse'));
    readyNow();
    expect(await settled(newer)).toBe(true);
    expect(stage.objects()).not.toContain(objectId('setup'));
  });

  it('lets the newer load win when the older finishes first, and the older one settles', async () => {
    const { stage, open, readyNow } = gatedStage();
    const older = stage.load(withOne('setup'));
    const newer = stage.load(withOne('rehearse'));
    await open('setup');
    // The older one isn't the newest, so it never takes over, even finishing first.
    expect(await settled(older)).toBe(true);
    await open('rehearse');
    readyNow();
    expect(await settled(newer)).toBe(true);
    expect(stage.objects()).toContain(objectId('rehearse'));
    expect(stage.objects()).not.toContain(objectId('setup'));
  });

  it('stops waiting on a scene a newer load drops before it is ready', async () => {
    const { stage, open, readyNow } = gatedStage();
    const older = stage.load(withOne('setup'));
    await open('setup');
    // Built and shown, waiting for its scene to be ready.
    expect(await settled(older)).toBe(false);
    expect(stage.objects()).toContain(objectId('setup'));
    const newer = stage.load(withOne('rehearse'));
    await open('rehearse');
    expect(await settled(older)).toBe(true);
    readyNow();
    expect(await settled(newer)).toBe(true);
    expect(stage.objects()).toContain(objectId('rehearse'));
  });

  it('drops a load still building when the stage is disposed', async () => {
    const { stage, open } = gatedStage();
    const loading = stage.load(withOne('setup'));
    stage.dispose();
    await open('setup');
    expect(await settled(loading)).toBe(true);
  });

  it('keeps the engine until a load or a preload under way has settled', async () => {
    for (const start of ['load', 'preload'] as const) {
      const { stage, engine, open } = gatedStage();
      const loading = stage[start](withOne('setup'));
      stage.dispose();
      stage.dispose();
      expect(engine.isDisposed, start).toBe(false);
      await open('setup');
      expect(await settled(loading), start).toBe(true);
      await new Promise((r) => setTimeout(r, 0));
      expect(engine.isDisposed, start).toBe(true);
    }
  });

  it('lets the engine go at once with nothing under way, and loads nothing after', async () => {
    const { stage, engine } = gatedStage();
    stage.dispose();
    expect(engine.isDisposed).toBe(true);
    await stage.preload(withOne('setup'));
    await stage.load(withOne('setup'));
    expect(engine.scenes).toHaveLength(0);
    expect(stage.objects()).toEqual([]);
  });

  it('keeps only the last two disposed stages waiting', async () => {
    const stages = Array.from({ length: 4 }, () => gatedStage());
    const loads = stages.map(({ stage }) => stage.load(withOne('setup')));
    for (const { stage } of stages) stage.dispose();
    const gone = () => stages.map(({ engine }) => engine.isDisposed);
    expect(gone()).toEqual([true, true, false, false]);
    // The first two settle too, though their engines went before their loads did.
    for (const { open } of stages) await open('setup');
    await Promise.all(loads);
    await new Promise((r) => setTimeout(r, 0));
    expect(gone()).toEqual([true, true, true, true]);
  });

  it('waits only so long for a load that never settles', async () => {
    const { stage, engine } = gatedStage();
    vi.useFakeTimers();
    try {
      void stage.load(withOne('setup'));
      stage.dispose();
      await vi.advanceTimersByTimeAsync(14_000);
      expect(engine.isDisposed).toBe(false);
      await vi.advanceTimersByTimeAsync(2_000);
      expect(engine.isDisposed).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('a stage closed while it loads', () => {
  it('settles, and copies no model for a scene nobody will see', async () => {
    const copied = vi.spyOn(AssetContainer.prototype, 'instantiateModelsToScene');
    let find = () => {};
    const found = new Promise<ModelFile>((ok) => {
      find = () => ok({ url: tinyModelUrl(['hips']), joints: [] });
    });
    const stage = new BabylonStage(headlessEngine(), { models: { find: () => found } });
    const loading = stage.load(withOne('setup'));
    await new Promise((r) => setTimeout(r, 0));
    stage.dispose();
    find();
    expect(await settled(loading, 3000)).toBe(true);
    expect(copied).not.toHaveBeenCalled();

    const open = new BabylonStage(headlessEngine(), { models: { find: () => found } });
    await open.load(withOne('setup'));
    expect(copied).toHaveBeenCalledOnce();
  });
});

describe('drawn', () => {
  it('draws the scene as it is now, once, though nothing draws it live', async () => {
    const stage = new BabylonStage(headlessEngine());
    await stage.drawn();
    await stage.load(SETUP);
    const render = vi.spyOn(Scene.prototype, 'render');
    await stage.drawn();
    expect(render).toHaveBeenCalledOnce();
    stage.dispose();
    await stage.drawn();
    expect(render).toHaveBeenCalledOnce();
  });

  it('waits until the graphics card has finished', async () => {
    const engine = headlessEngine();
    const stage = new BabylonStage(engine);
    await stage.load(SETUP);
    let finish = () => {};
    const work = new Promise<void>((ok) => (finish = ok));
    Object.assign(engine, { _device: { queue: { onSubmittedWorkDone: () => work } } });
    const drawn = stage.drawn();
    expect(await settled(drawn, 100)).toBe(false);
    finish();
    expect(await settled(drawn)).toBe(true);
  });
});
