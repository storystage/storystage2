import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine.js';

/** How long WebGL has to come back by itself before the picture counts as lost, in ms. */
export const COMES_BACK_WITHIN = 5000;

/** What a stage's `renderFrame` throws once its graphics have gone: never a blank frame. */
export class GraphicsLost extends Error {
  constructor() {
    super('The device lost its graphics.');
    this.name = 'GraphicsLost';
  }
}

/**
 * Calls `lost` once, when a device's graphics have gone and won't come back by themselves: a busy or
 * old device can drop them, and a fault in its graphics takes them from every page.
 * - **WebGPU** never comes back: its device is gone. Babylon.js makes another and rebuilds everything
 *   on it, but 9.31.1 goes on using some of the lost one's buffers. The stage stays blank, and after a
 *   crash of the browser's graphics process the whole tab goes. So a stage's engine is made with that
 *   turned off (`doNotHandleContextLost`), and a new stage is made instead. Babylon.js 9.40.0 did it
 *   well in six small scenes (30 Dec 2026), so try it again when we move to a newer one.
 * - **WebGL** is given back by the browser as a rule, and Babylon.js rebuilds it well. It's lost if
 *   that takes longer than `COMES_BACK_WITHIN`, or at once with `wait` 0: an export can't leave out
 *   the frames in between.
 */
export function whenLost(
  engine: AbstractEngine,
  lost: () => void,
  wait: number = COMES_BACK_WITHIN,
): void {
  let told = false;
  const tell = () => {
    if (told || engine.isDisposed) return;
    told = true;
    lost();
  };
  const device = (engine as unknown as { _device?: { lost?: Promise<unknown> } })._device;
  if (device?.lost) {
    void device.lost.then(tell);
    return;
  }
  let waiting: ReturnType<typeof setTimeout> | undefined;
  engine.onContextLostObservable.add(() => {
    clearTimeout(waiting);
    if (wait === 0) tell();
    else waiting = setTimeout(tell, wait);
  });
  engine.onContextRestoredObservable.add(() => clearTimeout(waiting));
}

/** Whether WebGL has gone this moment. The browser says so here before it tells the page. */
export function goneNow(engine: AbstractEngine): boolean {
  const gl = (engine as unknown as { _gl?: { isContextLost?(): boolean } })._gl;
  return gl?.isContextLost?.() === true;
}
