/**
 * Whether this device can put sound into a film, asked as Export film opens for a film that has
 * some, so nobody finds out after a long export (spec 08 section 4). It's the question the export
 * asks (`probeExport`), so the two agree. `null` if asking fails: then nothing is said beforehand.
 */
import type { EncoderBackend } from '../encoder/backend.ts';
import { probeExport } from '../encoder/export-mp4.ts';
import { TRACK_RATE } from './soundtrack.ts';

export async function canMakeSound(
  options: { readonly backend?: EncoderBackend } = {},
): Promise<boolean | null> {
  try {
    const { audioCodec } = await probeExport({
      audio: { channels: 1, sampleRate: TRACK_RATE },
      ...options,
    });
    return audioCodec !== null;
  } catch {
    return null;
  }
}
