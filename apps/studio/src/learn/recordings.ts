/**
 * Learn's words recorded ahead in StoryStage's own voice (the owner's choice of 30 Nov 2026):
 * Kokoro takes about twice as long as the speech to make it (8 to 10 s before a step was heard on
 * the owner's PC), so `pnpm learn:voice` makes every piece Learn reads once, in each accent, and
 * keeps it here as an MP3: `voice/<accent>/<key>.mp3`. A piece is found by its words and the
 * voice's settings, so words D changes, or a changed voice, are simply not recorded yet: they're
 * made live, or read in the browser's voice, until the recordings are made again.
 */
import type { CastVoice } from '@storystage/speech';
import { recordingKey } from '../speech/recordingKey.ts';

export { recordingKey };

const FILES = import.meta.glob<string>('./voice/*/*.mp3', {
  query: '?url',
  import: 'default',
  eager: true,
});

/**
 * Learn's reading voice: the woman's voice it's given, slowed to 0.85 (about 135 words a minute,
 * from about 160), for 6 to 8 year olds (D's measure; the owner's choice of 30 Nov 2026).
 */
export const LEARN_SPEED = 0.85;
export const learnVoice = (woman: CastVoice): CastVoice => ({ ...woman, speed: LEARN_SPEED });

/** Where a piece's recording is served, if it has one. */
export function recordingUrl(
  piece: string,
  voice: CastVoice,
  files: Readonly<Record<string, string>> = FILES,
): string | null {
  return files[`./voice/${voice.accent}/${recordingKey(piece, voice)}.mp3`] ?? null;
}

/** Whether any of Learn's words are recorded in this accent. */
export const hasRecordings = (
  accent: string,
  files: Readonly<Record<string, string>> = FILES,
): boolean => Object.keys(files).some((f) => f.startsWith(`./voice/${accent}/`));
