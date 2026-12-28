/**
 * The film's sound (spec 08 section 4): each speak line voiced at its caption's start, as
 * Rehearse plays it (spec 06 sections 4.5 to 4.7). One line at a time: a line is cut where the
 * next starts, and where its scene ends, with a short fade so the cut doesn't click.
 *
 * Which voice a character has is the studio's: the export asks it for each line's sound
 * (`FilmVoices`), which the studio makes with S1's `LineCache`.
 */
import type { SceneId } from '@storystage/production';
import type { Micros } from '@storystage/story-api';
import type { SpokenLine } from './captions.ts';

/** The track's rate. AAC encoders in browsers take 44.1 or 48 kHz, not the cache's 24 kHz. */
export const TRACK_RATE = 48_000;

/** A cut line fades out over this many samples (10 ms). */
export const FADE = Math.round(TRACK_RATE / 100);

/** A speak line the film speaks, as the export asks the studio for its sound. */
export interface VoicedLine {
  readonly scene: SceneId;
  /** The speaker: its object id in the scene. */
  readonly object: string;
  readonly text: string;
  /** The script line it came from, if any. */
  readonly line?: string;
  /** The block's own time, before any cut at the scene's end: the time its sound was fitted to. */
  readonly seconds: number;
}

/** The studio's voices for the film's speak lines. */
export interface FilmVoices {
  /** The rate of the sounds `sound` gives. */
  readonly sampleRate: number;
  /** Makes every line's sound not made yet (`LineCache.prepare`); resolves when done. */
  prepare(lines: readonly VoicedLine[], signal?: AbortSignal): Promise<void>;
  /** A line's samples, already fitted to its time; `undefined` if it has none. */
  sound(line: VoicedLine): Float32Array | undefined;
  /**
   * Told when the voices change: a line's sound made, or the voices downloaded in the browser
   * version (WP11.8). Returns a function that stops listening.
   */
  subscribe?(listener: () => void): () => void;
}

const voiced = (l: SpokenLine): VoicedLine => ({
  scene: l.scene,
  object: l.object,
  text: l.text,
  ...(l.line === undefined ? {} : { line: l.line }),
  seconds: (l.length ?? l.duration) / 1_000_000,
});

/** The speak lines the film speaks, in order, for the studio to prepare. */
export function voicedLines(lines: readonly SpokenLine[]): VoicedLine[] {
  return lines.filter((l) => l.kind === 'caption').map(voiced);
}

/** A speak line as the track has it, on the film's clock: from its start to where it's cut. */
export interface SpeechPart {
  readonly line: VoicedLine;
  readonly scene: SceneId;
  readonly start: Micros;
  /** Where its scene cut it (`duration`), or where the next line starts. */
  readonly end: Micros;
}

/**
 * The film's speak lines in order, one at a time (section 4): each cut where the next starts and
 * where its scene ends. The export's track and the rough cut's speech both follow it.
 */
export function speechParts(lines: readonly SpokenLine[]): SpeechPart[] {
  const spoken = lines.filter((l) => l.kind === 'caption').sort((a, b) => a.start - b.start);
  return spoken.map((l, i) => {
    const next = spoken[i + 1];
    return {
      line: voiced(l),
      scene: l.scene,
      start: l.start,
      end: Math.min(l.start + l.duration, next ? next.start : Infinity),
    };
  });
}

/** `samples` at `from` Hz, read at the track's rate: linear between neighbours. */
function atTrackRate(samples: Float32Array, from: number) {
  if (from === TRACK_RATE) return { length: samples.length, at: (i: number) => samples[i]! };
  const step = from / TRACK_RATE;
  return {
    length: Math.round((samples.length * TRACK_RATE) / from),
    at: (i: number) => {
      const x = i * step;
      const j = Math.floor(x);
      const a = samples[j] ?? 0;
      const b = samples[j + 1] ?? a;
      return Math.fround(a + (b - a) * (x - j));
    },
  };
}

const sampleAt = (t: Micros) => Math.round((t * TRACK_RATE) / 1_000_000);

export interface Soundtrack {
  /** The whole export's length, in samples of one channel at `TRACK_RATE`. */
  readonly length: number;
  /** `count` samples from `from`, within the length: any piece of the track, in any order. */
  piece(from: number, count: number): Float32Array;
  /** Speak lines with sound, and without (silent, with their captions). */
  readonly voiced: number;
  readonly silent: number;
  /**
   * When each voiced line sounds, in seconds on the export's clock (title card included): where
   * the music is lowered (`duckOf`, decision 0076).
   */
  readonly spans: readonly { readonly start: number; readonly end: number }[];
}

/**
 * The export's track: `offset` is the title card's length, `total` the whole export's. Lines are
 * on the film's clock, as the measuring run gives them.
 */
export function soundtrack(
  lines: readonly SpokenLine[],
  voices: FilmVoices,
  options: { readonly offset: Micros; readonly total: Micros },
): Soundtrack {
  const length = sampleAt(options.total);
  let voicedCount = 0;
  let silent = 0;
  const spans: { start: number; end: number }[] = [];
  /** Each voiced line's place, its `n` samples from `from`, the last `fade` going to nothing. */
  const placed: { from: number; n: number; fade: number; at: (i: number) => number }[] = [];
  for (const { line, start, end } of speechParts(lines)) {
    const sound = voices.sound(line);
    if (!sound) {
      silent++;
      continue;
    }
    voicedCount++;
    const from = sampleAt(options.offset + start);
    const until = Math.min(sampleAt(options.offset + end), length);
    const track = atTrackRate(sound, voices.sampleRate);
    const n = Math.max(0, Math.min(track.length, until - from));
    if (n === 0) continue;
    spans.push({ start: from / TRACK_RATE, end: (from + n) / TRACK_RATE });
    // Cut: fade out the last stretch, so it doesn't click.
    placed.push({ from, n, fade: n < track.length ? Math.min(FADE, n) : 0, at: track.at });
  }
  return {
    length,
    piece: (from, count) => {
      const samples = new Float32Array(count);
      for (const line of placed) {
        const last = Math.min(line.n, from + count - line.from);
        const solid = line.n - line.fade;
        // Lines never overlap here, each cut at the next; kept within ±1 all the same (S1).
        for (let k = Math.max(0, from - line.from); k < last; k++) {
          const i = line.from + k - from;
          samples[i] = Math.max(-1, Math.min(1, line.at(k)));
          if (k >= solid) samples[i]! *= 1 - (k - solid + 1) / line.fade;
        }
      }
      return samples;
    },
    voiced: voicedCount,
    silent,
    spans,
  };
}
