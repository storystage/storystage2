/**
 * The voice Learn reads in (decision 0077: "Read aloud uses the bundled voices", 0068), as the
 * owner chose on 30 Nov 2026: a woman's voice of StoryStage's own (`voiceFor('woman', accent, 0)`)
 * in the device's accent (Settings › Voices), with Learn's words recorded ahead in it
 * (`learn/recordings.ts`), since Kokoro is too slow to make them as a learner waits.
 *
 * A piece with no recording yet is made live by Kokoro where it's on the device (always in the
 * apps; in the browser version once the learner has downloaded it for speak lines), or else read
 * in the browser's voice. Learn never asks for the download itself.
 *
 * The App gives it to Learn's step card and tips through `ReadingVoiceContext`. The study's task
 * card isn't given it, so it keeps the browser's voice, as its method was written for.
 */
import type { Accent, AudioOut, CastVoice, SpeechEngine } from '@storystage/speech';
import { createContext } from 'react';
import { hasRecordings, recordingUrl } from '../learn/recordings.ts';
import type { Sound } from './bundledSpeaker.ts';

export interface ReadingVoice {
  /** Whether Kokoro is on this device, for words not recorded yet: always in the apps. */
  kept(): Promise<boolean>;
  /** Whether Learn's words are recorded in this accent. */
  recordedIn(accent: Accent): boolean;
  /** A piece's recording in `voice`, if it has one. */
  recorded(piece: string, voice: CastVoice): Promise<Sound | null>;
  /** The studio's Kokoro, shared with speak lines (`SharedEngine`). */
  readonly engine: SpeechEngine;
  accent(): Accent;
  /** Where reading sounds: one for all of Learn, made at the first reading. */
  out(make: () => AudioOut): AudioOut;
  /** A reading started: Kokoro is kept. */
  busy(): void;
  /** A reading ended or was stopped: Kokoro is let go a while after, if nothing reads again. */
  idle(): void;
  dispose(): void;
}

export interface ReadingVoiceOptions {
  readonly engine: SpeechEngine & { dispose(): void };
  readonly accent: () => Accent;
  readonly kept: () => Promise<boolean>;
  /** How long Kokoro is kept after the last reading, in ms. Default a minute. */
  readonly rest?: number;
  /** Where reading sounds; by default the one the reader makes. Tests give a fake. */
  readonly out?: () => AudioOut;
  /** The recordings; by default Learn's MP3s, decoded by the browser. Tests give fakes. */
  readonly recordings?: {
    readonly has: (accent: Accent) => boolean;
    readonly get: (piece: string, voice: CastVoice) => Promise<Sound | null>;
  };
}

/** A recording, fetched and decoded by the browser. */
async function fetchRecording(piece: string, voice: CastVoice): Promise<Sound | null> {
  const url = recordingUrl(piece, voice);
  if (!url) return null;
  const res = await fetch(url);
  if (!res.ok) return null;
  // Decoded off the page's audio, so it needs no press to start.
  const decoded = await new OfflineAudioContext(1, 1, 24_000).decodeAudioData(
    await res.arrayBuffer(),
  );
  return { samples: decoded.getChannelData(0), rate: decoded.sampleRate };
}

export function readingVoice(options: ReadingVoiceOptions): ReadingVoice {
  const { engine } = options;
  const recordings = options.recordings ?? { has: hasRecordings, get: fetchRecording };
  let out: AudioOut | null = null;
  let resting: ReturnType<typeof setTimeout> | null = null;
  const wake = () => {
    if (resting) clearTimeout(resting);
    resting = null;
  };
  return {
    kept: () => options.kept().catch(() => false),
    recordedIn: (accent) => recordings.has(accent),
    recorded: (piece, voice) => recordings.get(piece, voice).catch(() => null),
    engine,
    accent: options.accent,
    out: (make) => (out ??= options.out?.() ?? make()),
    busy: wake,
    idle() {
      wake();
      resting = setTimeout(() => {
        resting = null;
        engine.dispose();
      }, options.rest ?? 60_000);
    },
    dispose() {
      wake();
      out?.stop();
      engine.dispose();
    },
  };
}

/** Learn's reading voice; `null` (the study's card, tests) reads in the browser's voice. */
export const ReadingVoiceContext = createContext<ReadingVoice | null>(null);
