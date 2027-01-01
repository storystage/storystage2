import { afterEach, describe, expect, it, vi } from 'vitest';
import { SETUP } from '../testing/conformance.ts';
import { headlessEngine } from './headless.ts';
import { GraphicsLost, withWebgl } from './lost.ts';
import { BabylonStage } from './stage.ts';

// A stage whose device loses its graphics: nothing that waits on it waits for ever, and nothing it
// draws is blank.
const IMAGE = { width: 2, height: 2, data: new Uint8ClampedArray(16) };

function setup(offscreen = false) {
  const engine = headlessEngine();
  let gone = false;
  (engine as unknown as { _gl: object })._gl = { isContextLost: () => gone };
  const stage = new BabylonStage(engine, { offscreen });
  return {
    stage,
    /** WebGL goes, and may come back. */
    goes: () => {
      gone = true;
      engine.onContextLostObservable.notifyObservers(engine);
    },
    comesBack: () => {
      gone = false;
      engine.onContextRestoredObservable.notifyObservers(engine);
    },
  };
}
const waiting = (stage: BabylonStage, what: 'loadScene' | 'prefetch' | 'drawFrame') =>
  vi
    .spyOn(stage as unknown as Record<typeof what, () => Promise<never>>, what)
    .mockReturnValue(new Promise<never>(() => {}));
const drawing = (stage: BabylonStage) =>
  vi.spyOn(stage as unknown as { drawPicture(): Promise<typeof IMAGE> }, 'drawPicture');

describe('a stage that loses its graphics', () => {
  afterEach(() => void vi.restoreAllMocks());

  it('gives up a load that would never be ready, and any after it', async () => {
    const { stage } = setup();
    waiting(stage, 'loadScene');
    const load = stage.load(SETUP);
    stage.graphicsGone();
    await expect(load).rejects.toBeInstanceOf(GraphicsLost);
    await expect(stage.load(SETUP)).rejects.toBeInstanceOf(GraphicsLost);
  });

  it('gives up getting a scene ready, and a frame', async () => {
    const { stage } = setup(true);
    waiting(stage, 'prefetch');
    waiting(stage, 'drawFrame');
    const [ahead, frame] = [stage.preload(SETUP), stage.renderFrame()];
    stage.graphicsGone();
    await expect(ahead).rejects.toBeInstanceOf(GraphicsLost);
    await expect(frame).rejects.toBeInstanceOf(GraphicsLost);
  });

  it('draws a still again when WebGL goes and comes back as it’s drawn', async () => {
    const { stage, goes, comesBack } = setup();
    const draw = drawing(stage)
      .mockImplementationOnce(async () => {
        goes();
        return IMAGE;
      })
      .mockResolvedValue(IMAGE);
    const still = stage.picture(0, 2, 2);
    await vi.waitFor(() => expect(draw).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 20));
    expect(draw).toHaveBeenCalledTimes(1);
    comesBack();
    expect(await still).toBe(IMAGE);
    expect(draw).toHaveBeenCalledTimes(2);
  });

  it('gives no still once they’ve gone for good, however it was waiting', async () => {
    const { stage, goes } = setup();
    const draw = drawing(stage).mockResolvedValue(IMAGE);
    goes();
    const still = stage.picture(0, 2, 2);
    stage.graphicsGone();
    await expect(still).rejects.toBeInstanceOf(GraphicsLost);
    await expect(stage.picture(0, 2, 2)).rejects.toBeInstanceOf(GraphicsLost);
    expect(draw).not.toHaveBeenCalled();
  });

  it('still says what else is wrong with a still', async () => {
    const { stage } = setup();
    drawing(stage).mockRejectedValue(new Error('too big'));
    await expect(stage.picture(0, 2, 2)).rejects.toThrow('too big');
  });
});

describe('WebGL that is lost as it is made', () => {
  /** An engine whose WebGL is gone from the start, as one made just after a loss can be. */
  function engineThat(gone: boolean) {
    const engine = headlessEngine();
    (engine as unknown as { _gl: object })._gl = { isContextLost: () => gone };
    engine.getCaps().maxVertexAttribs = gone ? (null as unknown as number) : 16;
    return engine;
  }

  it('is used as it is when it works', async () => {
    const good = engineThat(false);
    const make = vi.fn(() => good);
    expect(await withWebgl(new EventTarget(), make)).toBe(good);
    expect(make).toHaveBeenCalledTimes(1);
  });

  it('is made again once it has come back', async () => {
    const [dead, good] = [engineThat(true), engineThat(false)];
    const make = vi.fn().mockReturnValueOnce(dead).mockReturnValueOnce(good);
    const canvas = new EventTarget();
    const made = withWebgl(canvas, make);
    // The dead one mustn't try to rebuild itself.
    expect(dead.isDisposed).toBe(true);
    const lost = new Event('webglcontextlost', { cancelable: true });
    canvas.dispatchEvent(lost);
    expect(lost.defaultPrevented).toBe(true);
    expect(make).toHaveBeenCalledTimes(1);
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(await made).toBe(good);
  });

  it('says the graphics have gone when it never comes back', async () => {
    const engines = [engineThat(true), engineThat(true)];
    const left = [...engines];
    await expect(withWebgl(new EventTarget(), () => left.shift()!, 5)).rejects.toBeInstanceOf(
      GraphicsLost,
    );
    expect(engines.map((e) => e.isDisposed)).toEqual([true, true]);
  });
});
