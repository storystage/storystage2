/**
 * Speak line's sounds: made once per line as the code changes, kept, and played by Rehearse and
 * export alike (spec 06, sections 4.2, 4.5 and 4.6).
 *
 * The engine (Kokoro, in a worker) is behind `SpeechEngine`, so everything here is tested with a
 * fake one.
 */
import { lineDuration } from '@storystage/story-api';
import type { Accent, CastVoice } from './presets.ts';
import { joinWithPauses, pausedParts } from './pauses.ts';
import { changeVoice, FIT_MAX_SPEED, fitToTime } from './voice-change.ts';

/** Turns words into sound in one of Kokoro's voices. */
export interface SpeechEngine {
  readonly sampleRate: number;
  speak(
    text: string,
    voice: { readonly base: string; readonly accent: Accent },
  ): Promise<Float32Array>;
}

/** One speak line: its words, its character's voice, and how long the block takes. */
export interface Line {
  readonly text: string;
  readonly voice: CastVoice;
  readonly seconds: number;
}

/** A speak block's time: its `duration` detail if it has one, otherwise from its words (4.2). */
export const lineSeconds = (text: string, duration?: number) => duration ?? lineDuration(text);

/** A line `LineCache.prepare` couldn't make, and why, in words the studio can show. */
export interface LineFailure {
  readonly line: Line;
  readonly message: string;
}

/** What makes two lines sound the same: the same words, voice and time share one sound. */
export function lineKey(l: Line): string {
  const v = l.voice;
  return JSON.stringify([l.text, v.accent, v.base, v.pitch, v.formant, v.speed, l.seconds]);
}

/**
 * A line said ahead of time, at `sampleRate`: in its voice, already changed for its preset, and not
 * yet fitted to its time. `null` for a line with no recording. It may reject.
 */
export type Recorded = (line: Line, sampleRate: number) => Promise<Float32Array | null>;

/** `LineFailure.message` for a line that only the engine could make, when it isn't to be asked. */
export const NOT_RECORDED = 'This line is not recorded.';

export interface PrepareOptions {
  /** Only what's recorded: the engine is never asked (its voices aren't on this device). */
  readonly recordedOnly?: boolean;
}

/**
 * A line's sound before it's fitted to its time: the engine's voice, changed for its preset, with a
 * pause at each "…" (`pauses.ts`). The recordings are made of this.
 */
export async function sayLine(
  engine: SpeechEngine,
  { text, voice }: Pick<Line, 'text' | 'voice'>,
): Promise<Float32Array> {
  const sounds: Float32Array[] = [];
  for (const part of pausedParts(text)) sounds.push(await sayWhole(engine, part, voice));
  return sounds.length === 1 ? sounds[0]! : joinWithPauses(sounds, engine.sampleRate);
}

const sayWhole = async (engine: SpeechEngine, text: string, voice: CastVoice) =>
  changeVoice(await engine.speak(text, voice), engine.sampleRate, voice);

/**
 * Makes one line's sound, fitted to its time. A line whose pauses would take it past what speeding
 * up can fit is said without them, so a pause never costs a line made here its end. A recording has
 * its pauses already (`LineCache.prepare`), so that one can, if its block is shortened enough.
 */
export async function makeLine(engine: SpeechEngine, line: Line): Promise<Float32Array> {
  let said = await sayLine(engine, line);
  const most = line.seconds * FIT_MAX_SPEED * engine.sampleRate;
  if (said.length > most && pausedParts(line.text).length > 1)
    said = await sayWhole(engine, line.text, line.voice);
  return fitToTime(said, engine.sampleRate, line.seconds);
}

/**
 * The sounds of a production's lines. `prepare` is called with every speak line whenever the
 * code changes: it makes the ones not yet made, one at a time, and a newer call takes over from
 * an older one, so lines that were deleted aren't made. Sounds for lines no longer in the code
 * are let go.
 */
export class LineCache {
  readonly #engine: SpeechEngine;
  readonly #recorded: Recorded | null;
  readonly #sounds = new Map<string, Float32Array>();
  /** The lines the latest `prepare` asked for. */
  #wanted: ReadonlySet<string> = new Set();
  #generation = 0;

  /** `recorded` is asked for each line before the engine is. */
  constructor(engine: SpeechEngine, recorded: Recorded | null = null) {
    this.#engine = engine;
    this.#recorded = recorded;
  }

  get sampleRate(): number {
    return this.#engine.sampleRate;
  }

  /**
   * Makes every line's sound that isn't made yet. Resolves when done, or when overtaken, with the
   * lines that couldn't be made: they stay silent, with their captions (rule 7), and are tried
   * again by the next `prepare`. One line failing doesn't stop the others. `made` is called as each
   * new sound is ready.
   *
   * Recorded lines come first, all at once, as they only need fetching: a film of them alone never
   * loads the engine. One whose recording fails is made by the engine, as a line without one is.
   */
  async prepare(
    lines: readonly Line[],
    made?: () => void,
    { recordedOnly = false }: PrepareOptions = {},
  ): Promise<LineFailure[]> {
    const failures: LineFailure[] = [];
    const generation = ++this.#generation;
    const wanted = new Map(lines.map((l) => [lineKey(l), l]));
    this.#wanted = new Set(wanted.keys());
    for (const key of this.#sounds.keys()) if (!wanted.has(key)) this.#sounds.delete(key);
    // Kept only if the code still has the line once it's made.
    const keep = (key: string, sound: Float32Array) => {
      if (!this.#wanted.has(key) || this.#sounds.has(key)) return;
      this.#sounds.set(key, sound);
      made?.();
    };
    const recorded = this.#recorded;
    if (recorded)
      await Promise.all(
        [...wanted].map(async ([key, line]) => {
          if (this.#sounds.has(key)) return;
          const said = await recorded(line, this.sampleRate).catch(() => null);
          if (said) keep(key, fitToTime(said, this.sampleRate, line.seconds));
        }),
      );
    for (const [key, line] of wanted) {
      if (generation !== this.#generation) return failures; // newer code: that call takes over
      if (this.#sounds.has(key)) continue;
      if (recordedOnly) {
        failures.push({ line, message: NOT_RECORDED });
        continue;
      }
      let sound: Float32Array;
      try {
        sound = await makeLine(this.#engine, line);
      } catch (e) {
        failures.push({ line, message: e instanceof Error ? e.message : String(e) });
        continue;
      }
      keep(key, sound);
    }
    return failures;
  }

  /** The line's sound, if it's ready. */
  get(line: Line): Float32Array | undefined {
    return this.#sounds.get(lineKey(line));
  }

  /** How many lines are ready. */
  get size(): number {
    return this.#sounds.size;
  }

  /** Forgets every sound: after the accent changes, for example (4.3). */
  clear(): void {
    this.#generation++;
    this.#wanted = new Set();
    this.#sounds.clear();
  }
}

/** Plays sound. The browser's is in `browser.ts`; tests use a fake. */
export interface AudioOut {
  /** Plays `samples`, cutting what was playing, starting `delay` seconds from now (0 by default). */
  play(samples: Float32Array, sampleRate: number, delay?: number): void;
  stop(): void;
}

/**
 * Plays speak lines during Rehearse (4.5): one at a time, a new line cutting the one before.
 * A line whose sound isn't ready is silent; its caption still shows (rule 7).
 */
export class LinePlayer {
  readonly #cache: LineCache;
  readonly #out: AudioOut;

  constructor(cache: LineCache, out: AudioOut) {
    this.#cache = cache;
    this.#out = out;
  }

  /**
   * Starts a line as its block starts, or `delay` seconds from now when the block is known ahead
   * of its picture (Rehearse's lookahead). Returns whether it has sound.
   */
  start(line: Line, delay = 0): boolean {
    this.#out.stop();
    const sound = this.#cache.get(line);
    if (!sound) return false;
    this.#out.play(sound, this.#cache.sampleRate, delay);
    return true;
  }

  /** Stop, pause, or leaving the Production stage. */
  stop(): void {
    this.#out.stop();
  }
}
