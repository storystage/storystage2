/**
 * The starters' speak lines, recorded ahead in their characters' voices (S1, 1 Jan 2027), so a
 * browser says them at once, without the voices' download (spec 06 section 4.6). Each is kept as
 * `recorded/<key>.mp3`, before it's fitted to its block's time. A line is found by its words and its
 * voice, so one whose words or voice change is simply not recorded, and is made as any other is.
 */
import { logProblem } from '@storystage/diagnostics';
import type { Line, Recorded } from '@storystage/speech';
import { recordingKey } from './recordingKey.ts';

// `no-inline`: a very short one would be built into the code as a `data:` address, and the app's
// security rules refuse to fetch those.
const FILES = import.meta.glob<string>('./recorded/*.mp3', {
  query: '?url&no-inline',
  import: 'default',
  eager: true,
});

/** Where a line's recording is served, if it has one. */
export const lineUrl = (
  line: Pick<Line, 'text' | 'voice'>,
  files: Readonly<Record<string, string>> = FILES,
): string | null => files[`./recorded/${recordingKey(line.text, line.voice)}.mp3`] ?? null;

/** Decodes a recording at `rate`, off the page's audio, so it needs no press to start. */
async function decode(bytes: ArrayBuffer, rate: number): Promise<Float32Array> {
  const sound = await new OfflineAudioContext(1, 1, rate).decodeAudioData(bytes);
  return sound.getChannelData(0);
}

/**
 * A line's recording at `rate`, or `null` for one with none, or whose recording can't be fetched or
 * read: it's made as any other line is, and nothing's said on the screen.
 */
export const recordedLine: Recorded = async (line, rate) => {
  const url = lineUrl(line);
  if (url === null) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`It answered ${res.status}.`);
    return await decode(await res.arrayBuffer(), rate);
  } catch (e) {
    logProblem('A recorded line could not be used.', e);
    return null;
  }
};
