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
 * Whether this is an iPad. Safari on one calls itself a Mac, but no Mac has a touch screen. Every
 * browser on an iPad is Safari underneath, and so is an app's page.
 */
export function onIPad(device: { userAgent: string; maxTouchPoints: number }): boolean {
  return (
    /iPad/.test(device.userAgent) ||
    (/Macintosh/.test(device.userAgent) && device.maxTouchPoints > 1)
  );
}

/**
 * The renderer to try first. A stage that asks for WebGPU on a device without it gets WebGL2, and so
 * does one on an iPad unless it asks for WebGPU by name. The reference iPad lost its graphics on
 * WebGPU at the tenth new stage in one page, with one person in each, and nothing had slowed down
 * before (Safari 27.3.1, 1 Jan 2027). The studio makes a new stage each time a view opens.
 */
export function pickRenderer(choice: RendererChoice, webgpu: boolean, iPad = false): Renderer {
  if (choice === 'auto' && iPad) return 'webgl2';
  return choice !== 'webgl2' && webgpu ? 'webgpu' : 'webgl2';
}
