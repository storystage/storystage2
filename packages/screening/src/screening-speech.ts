/**
 * The rough cut's speak lines (the owner's choice of 29 Nov 2026; spec 08 section 2): voiced as
 * the export voices them, so the Screening room sounds as the exported film does. Each line is
 * said at its start on the film's clock, with the sound the studio's line cache made for it
 * (`FilmVoices`, the same as the export's), cut where the next starts or its scene ends
 * (`speechParts`), with a 10 ms fade at a cut. A line with no sound is silent, with its caption.
 *
 * It plays on the Speech track of the studio's one output (S3's `SoundOut`), so it follows the
 * film's volumes, and the music is lowered under the lines it says (`heard`).
 */
import {
  speechParts,
  voicedLines,
  type FilmVoices,
  type SpeechPart,
  type SpokenLine,
} from '@storystage/export';
import type { SceneId } from '@storystage/production';
import type { GainLike, SoundOut, SourceLike } from '@storystage/sound';
import type { Micros } from '@storystage/story-api';

/** What it plays through: the studio's one output, of which it uses Speech. */
export type SpeechOut = {
  readonly context: Pick<
    SoundOut['context'],
    'currentTime' | 'createBuffer' | 'createBufferSource' | 'createGain'
  >;
  track: SoundOut['track'];
};

/** A line as it's heard, on the film's clock: the music goes down under it. */
export interface HeardLine {
  readonly scene: SceneId;
  readonly start: Micros;
  readonly end: Micros;
}

export interface ScreeningSpeechOptions {
  readonly out: SpeechOut;
  readonly voices: FilmVoices;
  /** The measured film's lines (`Timeline.lines`): its speak lines are said. */
  readonly lines: readonly SpokenLine[];
}

/** A cut, or a start part-way through a line, fades over this long, so it doesn't click. */
const FADE_SECONDS = 0.01;
const MICROS = 1_000_000;

export class ScreeningSpeech {
  readonly #options: ScreeningSpeechOptions;
  readonly #parts: readonly SpeechPart[];
  #saying: { source: SourceLike; gain: GainLike }[] = [];
  /**
   * Each line's buffer, made once from its sound and played by any number of sources, so a
   * Play or a jump copies nothing again (S3's review). A line made again has a new sound.
   */
  readonly #buffers = new WeakMap<Float32Array, unknown>();

  constructor(options: ScreeningSpeechOptions) {
    this.#options = options;
    this.#parts = speechParts(options.lines);
  }

  /** Has every line made that isn't yet, as the export does before it starts. */
  async prepare(): Promise<void> {
    await this.#options.voices.prepare(voicedLines(this.#options.lines));
  }

  /** The lines with sound, for as long as each sounds: up to its cut, or its sound's end. */
  heard(): HeardLine[] {
    return this.#parts.flatMap((part) => {
      const sound = this.#options.voices.sound(part.line);
      if (!sound) return [];
      return [{ scene: part.scene, start: part.start, end: this.#endOf(part, sound) }];
    });
  }

  /** Says the film's lines from film time `t`, now: one under way from part-way through. */
  from(t: Micros): void {
    this.stop();
    const { context, track } = this.#options.out;
    const rate = this.#options.voices.sampleRate;
    const now = context.currentTime;
    for (const part of this.#parts) {
      const sound = this.#options.voices.sound(part.line);
      if (!sound || sound.length === 0) continue;
      const end = this.#endOf(part, sound);
      if (end <= t) continue;
      const cut = end < part.start + this.#lengthOf(sound);
      const start = Math.max(t, part.start);
      const when = now + (start - t) / MICROS;
      const until = now + (end - t) / MICROS;
      const offset = (start - part.start) / MICROS;

      let buffer = this.#buffers.get(sound);
      if (!buffer) {
        const made = context.createBuffer(1, sound.length, rate);
        made.copyToChannel(sound, 0);
        this.#buffers.set(sound, made);
        buffer = made;
      }
      const source = context.createBufferSource();
      source.buffer = buffer;
      const gain = context.createGain();
      source.connect(gain);
      gain.connect(track('speech'));
      const level = gain.gain;
      // Part-way through a line, it comes in over 10 ms; cut, it goes out over its last 10 ms.
      level.setValueAtTime(offset > 0 ? 0 : 1, when);
      if (offset > 0) level.linearRampToValueAtTime(1, when + FADE_SECONDS);
      if (cut) {
        level.setValueAtTime(1, Math.max(when, until - FADE_SECONDS));
        level.linearRampToValueAtTime(0, until);
      }
      const saying = { source, gain };
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
        this.#saying = this.#saying.filter((s) => s !== saying);
      };
      source.start(when, offset);
      source.stop(until);
      this.#saying.push(saying);
    }
  }

  /** Pause, a seek, the film's end, or leaving: quiet over 10 ms. */
  stop(): void {
    const now = this.#options.out.context.currentTime;
    for (const { source, gain } of this.#saying) {
      const level = gain.gain;
      level.cancelScheduledValues(now);
      level.setValueAtTime(level.value, now);
      level.linearRampToValueAtTime(0, now + FADE_SECONDS);
      source.stop(now + FADE_SECONDS);
    }
    this.#saying = [];
  }

  #lengthOf(sound: Float32Array): Micros {
    return Math.round((sound.length / this.#options.voices.sampleRate) * MICROS);
  }

  #endOf(part: SpeechPart, sound: Float32Array): Micros {
    return Math.min(part.end, part.start + this.#lengthOf(sound));
  }
}
