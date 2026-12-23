/**
 * One timed take for the device page. The worker recogniser transfers the audio to its worker
 * (`worker-recogniser.ts`), which leaves the page's array detached, so the page wipes only an
 * array it still holds, as dictation does (`dictation.ts`). The device page stopped after every
 * take on the Chromebook (23 Dec 2026) by wiping a detached array.
 */
import type { Recogniser } from '../../src/dictation.ts';

/** Zeroes audio the page still holds; a transferred (detached) array has nothing left to zero. */
export function wipe(audio: Float32Array): void {
  if (audio.byteLength > 0) audio.fill(0);
}

/** What whisper heard, and how long from handing it the audio to getting the words. */
export async function timedTake(
  recogniser: Pick<Recogniser, 'transcribe'>,
  audio: Float32Array,
  rate: number,
  now: () => number = () => performance.now(),
): Promise<{ readonly words: string; readonly heardMs: number }> {
  const start = now();
  try {
    const words = await recogniser.transcribe(audio, rate);
    return { words, heardMs: Math.round(now() - start) };
  } finally {
    wipe(audio);
  }
}
