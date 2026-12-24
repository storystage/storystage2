/**
 * WP11.5: the browser version's AAC encoder, for a browser that can't encode AAC itself, such as
 * Chrome on a Chromebook, so its films have sound (decision 0094). The export uses it only
 * there, once its worker file has loaded; elsewhere, and if the file can't load, nothing changes
 * (a film the device can't put sound into is still saved silent, and says so).
 *
 * The apps leave it out (0094): they encode AAC themselves, and their builds don't carry the
 * file (`build/aac-encoder.ts`).
 */
// Not the package's index, which would bring the film export into the studio's first download.
import { enableAacFallback } from '@storystage/export/aac-worker';
import { inTauri } from './startHost.ts';

/** The worker file, beside the app (`build/aac-encoder.ts`). */
export const AAC_WORKER_PATH = 'aac-encoder/mediabunny-aac-encoder.worker.js';

/** Turns it on in the browser version, as the studio starts; true if it did. */
export function startAacFallback(
  options: { window?: object; base?: string; enable?: (url: URL) => void } = {},
): boolean {
  if (inTauri(options.window)) return false;
  (options.enable ?? enableAacFallback)(new URL(AAC_WORKER_PATH, options.base ?? document.baseURI));
  return true;
}
