/**
 * Whether this computer can make a film in 4K, asked when Export film opens in the Windows app, the
 * only version that offers it (decision 0103), so it's offered only where it works rather than
 * failing after Export is pressed (spec 08 section 4).
 *
 * - **Memory:** at least 8 GB, by `navigator.deviceMemory`. Each frame is drawn at twice its size,
 *   about 130 MB of pixels, and the finished file is held in memory: the export took 1.5 GB on
 *   S2's PC for a film of 12 seconds. A browser that doesn't say is taken to have too little.
 * - **Encoding:** H.264 at 3840 × 2160.
 * - **Drawing:** a canvas and a texture at twice that size: the camera looks and a crossfade draw
 *   into a texture that big. A device that can't gives a smaller canvas without saying so, so
 *   `exportFilm` checks each frame's size too.
 */
import type { EncoderBackend } from '../encoder/backend.ts';
import { probeExport } from '../encoder/export-mp4.ts';
import { RESOLUTIONS } from './export-film.ts';

const LEAST_MEMORY_GB = 8;
/** The stage draws an export at twice its size (`SUPERSAMPLE` in `packages/stage`). */
const DRAWN_AT = 2;

export interface FourKOptions {
  readonly backend?: EncoderBackend;
  /** Gigabytes, where the browser says. */
  readonly memory?: number | undefined;
  /** Whether the device draws a canvas of this size whole. */
  readonly draws?: (width: number, height: number) => boolean;
}

const deviceMemory = () =>
  typeof navigator === 'undefined'
    ? undefined
    : (navigator as { readonly deviceMemory?: number }).deviceMemory;

function drawsWhole(width: number, height: number): boolean {
  const canvas = new OffscreenCanvas(width, height);
  const gl = canvas.getContext('webgl2', { antialias: false });
  if (!gl) return false;
  const whole =
    gl.drawingBufferWidth === width &&
    gl.drawingBufferHeight === height &&
    (gl.getParameter(gl.MAX_TEXTURE_SIZE) as number) >= Math.max(width, height);
  // Its memory goes back now, not when it's next collected.
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return whole;
}

export async function canMake4K(options: FourKOptions = {}): Promise<boolean> {
  const memory = 'memory' in options ? options.memory : deviceMemory();
  if (memory === undefined || memory < LEAST_MEMORY_GB) return false;
  const size = RESOLUTIONS['4k'];
  try {
    const { video } = await probeExport({
      ...size,
      ...(options.backend ? { backend: options.backend } : {}),
    });
    return video && (options.draws ?? drawsWhole)(size.width * DRAWN_AT, size.height * DRAWN_AT);
  } catch {
    return false;
  }
}
