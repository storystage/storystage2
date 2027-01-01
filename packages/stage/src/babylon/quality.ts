/**
 * WP5.6: which renderer draws the stage, and how hard it works. Both are chosen when the stage
 * is made, because the engine is made with them.
 */

/** WebGPU where the device has it (decision 0007), WebGL2 otherwise. */
export type Renderer = 'webgpu' | 'webgl2';
export type RendererChoice = Renderer | 'auto';

/**
 * `low` is for the reference Chromebook and iPad (WP5's done-when): the picture is drawn at two
 * thirds of its size and scaled up, without smoothing its edges. `standard` draws it full size,
 * smoothed. An export always draws full size, whatever the quality, so the film is the size asked.
 */
export type Quality = 'low' | 'standard';

export interface QualitySettings {
  /** Babylon.js draws at the canvas's size divided by this. */
  readonly scale: number;
  readonly antialias: boolean;
}

export const QUALITY: Readonly<Record<Quality, QualitySettings>> = {
  low: { scale: 1.5, antialias: false },
  standard: { scale: 1, antialias: true },
};

/**
 * Whether this is an iPad or an iPhone, for what those can't do and a Mac can. Safari on an iPad calls
 * itself a Mac, but no Mac has a touch screen. Which renderer to use is asked of `inSafarisEngine`.
 */
export function onIPadOrIPhone(device: { userAgent: string; maxTouchPoints: number }): boolean {
  return (
    /iPad|iPhone/.test(device.userAgent) ||
    (/Macintosh/.test(device.userAgent) && device.maxTouchPoints > 1)
  );
}

/**
 * Whether Safari's engine draws the page: in Safari on a Mac, an iPad or an iPhone, and in our Mac
 * app. Told by the browser's maker, not its name: an app's page needn't say "Safari", and an iPad
 * calls itself a Mac. Chrome and Edge on a Mac have another engine, and say "Google Inc.".
 */
export function inSafarisEngine(browser: { vendor: string }): boolean {
  return browser.vendor === 'Apple Computer, Inc.';
}

/**
 * The renderer to try first. A stage that asks for WebGPU on a device without it gets WebGL2, and so
 * does one in Safari's engine unless it asks for WebGPU by name. WebGPU was measured on an iPad only
 * (the reference one, Safari 27.3.1, 1 Jan 2027), with one person in each stage: it lost its graphics
 * at the tenth new stage in one page. The studio makes one each time a view opens. Macs and iPhones
 * are a precaution, as they have the same engine. WebGL2 made all 30 on the iPad and on three Macs.
 */
export function pickRenderer(choice: RendererChoice, webgpu: boolean, safari = false): Renderer {
  if (choice === 'auto' && safari) return 'webgl2';
  return choice !== 'webgl2' && webgpu ? 'webgpu' : 'webgl2';
}
