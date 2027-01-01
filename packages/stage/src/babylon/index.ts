/**
 * `@storystage/stage/babylon`: the real stage. It's a separate entry so that packages using only
 * the `Stage` type, and pages that never open a scene, don't load Babylon.js.
 */
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine.js';
import { Engine } from '@babylonjs/core/Engines/engine.js';
import { HeldKeys } from '../held-keys.ts';
import { keyName } from '../keys.ts';
import type { ModelSource } from './models.ts';
import {
  QUALITY,
  onIPadOrIPhone,
  pickRenderer,
  type Quality,
  type Renderer,
  type RendererChoice,
} from './quality.ts';
import { COMES_BACK_WITHIN, whenLost, withWebgl } from './lost.ts';
import { BabylonStage, SUPERSAMPLE } from './stage.ts';

export { BabylonStage };
export { modelsFromManifest, type ModelFile, type ModelSource } from './models.ts';
export { QUALITY, type Quality, type Renderer, type RendererChoice } from './quality.ts';

export interface BabylonStageOptions {
  /** Where to draw. For export, a canvas that's never on the page. */
  readonly canvas: HTMLCanvasElement | OffscreenCanvas;
  /** Where to find models. Without it, a scene can only use stand-ins. */
  readonly models?: ModelSource;
  /** True for export: keeps each frame so it can be read back. It costs speed on iPads. */
  readonly offscreen?: boolean;
  /** Rain and snow stop at whatever is over them (#1242). Off only to test and time it. */
  readonly roofs?: boolean;
  /**
   * WebGPU where the device has it, by default, but WebGL2 on an iPad; `webgl2` to be sure of the same
   * pixels everywhere.
   */
  readonly renderer?: RendererChoice;
  /** `standard` by default. The reference devices use `low` (WP5.6). */
  readonly quality?: Quality;
}

/** Keys that would scroll the page while a learner is using them in a scene. */
const SCROLLING_KEYS: readonly string[] = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '];

/**
 * Clicks and keys on the picture. Tab still moves on, so the keyboard can leave the canvas. Until
 * a program lists something the viewer can move, a press, a swipe and the mouse pointer are left to
 * the page (`listening.test.ts`).
 */
export function listenTo(canvas: HTMLCanvasElement, stage: BabylonStage, engine: AbstractEngine) {
  if (canvas.tabIndex < 0) canvas.tabIndex = 0;
  // Letting go of something dragged isn't a click, though the browser says it is.
  let dragged = false;
  // A press on something the viewer can move (spec 23).
  let pressed = false;
  canvas.addEventListener('click', (e) => {
    if (dragged) {
      dragged = false;
      return;
    }
    const across = canvas.width / (canvas.clientWidth || canvas.width);
    const down = canvas.height / (canvas.clientHeight || canvas.height);
    stage.click(e.offsetX * across, e.offsetY * down);
  });
  const keys = new HeldKeys(
    (name) => stage.key(name),
    (name) => stage.keyRelease(name),
  );
  // Asked for only while two keys are held, or one of the two still is.
  let next: number | null = null;
  const again = () => {
    next = null;
    keys.frame(performance.now());
    goOn();
  };
  const goOn = () => {
    if (next === null && keys.repeating) next = window.requestAnimationFrame(again);
  };
  canvas.addEventListener('keydown', (e) => {
    // Look around's keys, while it's on; a scene's own keys otherwise.
    if (stage.viewKey(e.key, { shift: e.shiftKey })) {
      e.preventDefault();
      return;
    }
    const { code = '', repeat } = e;
    const shortcut = e.ctrlKey || e.altKey || e.metaKey;
    keys.down({ code, name: keyName(e.key), repeat, shortcut }, performance.now());
    goOn();
    if (SCROLLING_KEYS.includes(e.key)) e.preventDefault();
  });
  // The scene view (07-ux section 7.2): handles, taps and Look around, in CSS pixels.
  // A right-drag pans Look around, so its menu doesn't open when the stage took the press.
  let rightTaken = false;
  canvas.addEventListener('pointerdown', (e) => {
    dragged = false;
    const taken = stage.pointerDown(e.offsetX, e.offsetY, {
      id: e.pointerId,
      shift: e.shiftKey,
      ctrl: e.ctrlKey,
      finger: e.pointerType === 'touch',
      button: e.button,
    });
    pressed = taken && stage.viewer.hand() === 'closed';
    if (pressed) canvas.focus({ preventScroll: true });
    // Nor does the menu that Ctrl and a press open on a Mac, or a long press with a finger.
    rightTaken = taken && (e.button === 2 || pressed);
    if (!taken) return;
    canvas.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  canvas.addEventListener('contextmenu', (e) => {
    if (rightTaken) e.preventDefault();
    rightTaken = pressed;
  });
  canvas.addEventListener('pointermove', (e) =>
    stage.pointerMove(e.offsetX, e.offsetY, {
      id: e.pointerId,
      shift: e.shiftKey,
      ctrl: e.ctrlKey,
      finger: e.pointerType === 'touch',
    }),
  );
  canvas.addEventListener('pointerup', (e) => {
    dragged = stage.pointerUp(e.offsetX, e.offsetY, { id: e.pointerId });
    pressed = stage.viewer.hand() === 'closed';
  });
  canvas.addEventListener('pointercancel', (e) => {
    stage.pointerCancel(e.pointerId);
    pressed = stage.viewer.hand() === 'closed';
  });
  canvas.addEventListener('pointerleave', () => stage.viewer.pointerLeave());
  // A finger on something that can be moved doesn't scroll the page; anywhere else it still does.
  canvas.addEventListener(
    'touchmove',
    (e) => {
      if (pressed && e.cancelable) e.preventDefault();
    },
    { passive: false },
  );
  // Leaving the window lets go of what's held, keys too, as nothing says so later. Not when only the
  // picture loses the focus: pressing an on-screen key takes it (S3).
  const letGo = () => {
    stage.viewer.windowLeft();
    keys.clear();
  };
  // On the window: the focus may have gone to a button or a question's box while the key was down,
  // and then the picture isn't told (S2).
  const keyUp = (e: KeyboardEvent) => {
    // A Mac says nothing of a key let go while Cmd is down.
    if (e.key === 'Meta') keys.clear();
    else keys.up(e.code ?? '', keyName(e.key));
  };
  // While the browser's own menu is open, the page isn't told of a key let go. One that's still down
  // comes back with the computer's next repeat (S3's review). A stage or a button that takes the
  // press stops the menu.
  const menu = (e: MouseEvent) => {
    if (!e.defaultPrevented) keys.clear();
  };
  // A page hidden with no word of leaving the window, as by a gesture on a tablet.
  const { document: page } = window;
  const hidden = () => {
    if (page.hidden) letGo();
  };
  window.addEventListener('blur', letGo);
  window.addEventListener('contextmenu', menu);
  page.addEventListener('visibilitychange', hidden);
  window.addEventListener('keyup', keyUp, true);
  engine.onDisposeObservable.addOnce(() => {
    if (next !== null) window.cancelAnimationFrame(next);
    window.removeEventListener('blur', letGo);
    window.removeEventListener('contextmenu', menu);
    page.removeEventListener('visibilitychange', hidden);
    window.removeEventListener('keyup', keyUp, true);
  });
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (stage.wheel(e.deltaY)) e.preventDefault();
    },
    { passive: false },
  );
}

/** WebGPU, if it starts; null if the device hasn't got it or it fails to start. */
async function webgpuEngine(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  antialias: boolean,
): Promise<AbstractEngine | null> {
  // Loaded only when it's tried, so a WebGL2 device never downloads it.
  const { WebGPUEngine } = await import('@babylonjs/core/Engines/webgpuEngine.js');
  if (!(await WebGPUEngine.IsSupportedAsync)) return null;
  // A lost device isn't brought back here: a new stage is made (`whenLost`).
  const engine = new WebGPUEngine(canvas, {
    antialias,
    stencil: false,
    doNotHandleContextLost: true,
  });
  try {
    await engine.initAsync();
    return engine;
  } catch {
    engine.dispose();
    return null;
  }
}

/** Makes the stage, with the renderer and quality asked for. */
export async function createBabylonStage(options: BabylonStageOptions): Promise<BabylonStage> {
  const { canvas, models, offscreen = false, renderer = 'auto', quality = 'standard' } = options;
  const { roofs = true } = options;
  const settings = QUALITY[quality];
  const supported = typeof navigator !== 'undefined' && 'gpu' in navigator;
  const appleTouch = typeof navigator !== 'undefined' && onIPadOrIPhone(navigator);
  let engine: AbstractEngine | null = null;
  let used: Renderer = 'webgl2';
  // A GPU's multisampled edges aren't exactly repeatable (one shade, at a few edge pixels, on a
  // GeForce RTX 2060), so an export draws at twice the size with none, and `renderFrame`
  // averages each 2 by 2 block: smooth, and the same every time (owner's choice, 10 Nov 2026).
  const antialias = offscreen ? false : settings.antialias;
  // Babylon.js sizes a canvas on the page from its size there, which the drawing scale doubles,
  // but one that isn't on the page from its own width and height. So that one is made twice the
  // size here, and its frames still come back the size it was.
  const onPage = 'clientWidth' in canvas && canvas.clientWidth > 0;
  if (offscreen && !onPage) {
    canvas.width *= SUPERSAMPLE;
    canvas.height *= SUPERSAMPLE;
  }
  if (pickRenderer(renderer, supported, appleTouch) === 'webgpu') {
    engine = await webgpuEngine(canvas, antialias);
    if (engine) used = 'webgpu';
  }
  engine ??= await withWebgl(
    canvas,
    () => new Engine(canvas, antialias, { preserveDrawingBuffer: offscreen, stencil: false }),
  );
  engine.setHardwareScalingLevel(offscreen ? 1 / SUPERSAMPLE : settings.scale);
  const stage = new BabylonStage(engine, { models, renderer: used, quality, offscreen, roofs });
  whenLost(engine, () => stage.graphicsGone(), offscreen ? 0 : COMES_BACK_WITHIN);
  if (!offscreen && 'addEventListener' in canvas && 'clientWidth' in canvas)
    listenTo(canvas, stage, engine);
  return stage;
}
