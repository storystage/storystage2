/**
 * The film's three tracks, mixed into one (spec 08 section 4; decision 0076, workplan 11.7):
 *
 * - **Speech:** each speak line voiced at its caption's start (`soundtrack`).
 * - **Sound FX:** each sound a `playAudio` block played, from its trim, at its start, for the
 *   time it played (cut by its scene's end), fading over its last 10 ms so it doesn't click
 *   wherever it stops, as Rehearse's player does. Its block's own part, volume and fades are the
 *   measuring run's (`SoundPart`, workplan 11.13).
 * - **Music:** the scenes' cues as `musicPlays` places them, with their fades, loops and
 *   crossfades (S3's `@storystage/sound`), lowered under speech by `duckOf`, as Rehearse plays it.
 * - **Background sounds:** the same, from their own line, but at the Sound FX track's volume
 *   (workplan 11.13).
 *
 * Each track plays at the film's volume (`mixOf`), and the sum is kept within ±1. The sounds'
 * files are the studio's to decode (`FilmSounds`), as the voices are. A sound it couldn't decode
 * is silent, and counted.
 *
 * It's mixed a piece at a time, as the encoder takes it (11.11): whole, a 15-minute film's four
 * tracks were about 690 MB.
 */
import type { Timeline } from '@storystage/playback';
import {
  SOUND_LINES,
  mixOf,
  type Production,
  type SceneId,
  type SoundLine,
} from '@storystage/production';
import {
  duckOf,
  effectGain,
  levelsFrom,
  loopEndOf,
  musicPlays,
  type ScenePlace,
} from '@storystage/sound';
import type { Micros, SoundPart } from '@storystage/story-api';
import type { SpokenLine } from './captions.ts';
import { FADE, TRACK_RATE, soundtrack, voicedLines, type FilmVoices } from './soundtrack.ts';

/** A sound's whole file, decoded to one channel, at its own rate. */
export interface DecodedSound {
  readonly samples: Float32Array;
  readonly sampleRate: number;
}

/** The studio's decoded sound files, by the name a block or a cue gives them. */
export interface FilmSounds {
  /** Decodes every sound named not decoded yet; resolves when done. */
  prepare(sounds: readonly string[], signal?: AbortSignal): Promise<void>;
  /** A sound's decoded file; `undefined` if it has none, or couldn't be decoded. */
  sound(sound: string): DecodedSound | undefined;
}

/** A sound the film plays, as the measuring run gives it (`MeasuredSound`). */
export interface PlayedSound extends SoundPart {
  readonly scene: SceneId;
  readonly sound: string;
  readonly start: Micros;
  /** How long it plays: the part it uses, cut at its scene's end. */
  readonly duration: Micros;
}

/** A scene as the measuring run played it, on the film's clock. */
export interface PlayedScene {
  readonly scene: SceneId;
  readonly start: Micros;
  readonly length: Micros;
}

export interface FilmMix {
  /** The whole export's length, in samples of one channel at `TRACK_RATE`. */
  readonly length: number;
  /** `count` samples from `from`, within the length: any piece of the track, in any order. */
  piece(from: number, count: number): Float32Array;
  /** Speak lines with sound, and without (silent, with their captions). */
  readonly voiced: number;
  readonly silent: number;
  /** Sound FX and music cues whose file couldn't be decoded, so they're silent. */
  readonly unplayed: number;
  /** Whether anything at all is heard: a film with nothing to hear has no sound track. */
  readonly heard: boolean;
}

const seconds = (t: Micros) => t / 1_000_000;
const sampleAt = (s: number) => Math.round(s * TRACK_RATE);

/** The file's sample `at` seconds into it, straight between neighbours; silence outside it. */
function read(file: DecodedSound, at: number): number {
  const x = at * file.sampleRate;
  const j = Math.floor(x);
  if (j < 0 || j >= file.samples.length) return 0;
  const a = file.samples[j]!;
  const b = file.samples[j + 1] ?? a;
  return a + (b - a) * (x - j);
}

const clipOf = (p: Production, sound: string) => p.manifest.sounds?.find((s) => s.id === sound);

/** The scenes on the film's clock in seconds, from `offset` (the title card), for `musicPlays`. */
const placesOf = (scenes: readonly PlayedScene[], offset: Micros): ScenePlace[] =>
  scenes.map((s) => ({
    scene: s.scene,
    start: seconds(offset + s.start),
    length: seconds(s.length),
  }));

/** A line as played: every scene is given, so no scene before the first is ever asked about. */
const playsOf = (p: Production, scenes: readonly PlayedScene[], offset: Micros, line: SoundLine) =>
  musicPlays(p, placesOf(scenes, offset), () => 0, line);

/** Every sound the film plays, once: its Sound FX, then the played scenes' music and background. */
export function soundsToPrepare(
  p: Production,
  sounds: readonly PlayedSound[],
  scenes: readonly PlayedScene[],
): string[] {
  const names = new Set(sounds.map((s) => s.sound));
  for (const line of SOUND_LINES)
    for (const play of playsOf(p, scenes, 0, line)) names.add(play.sound);
  return [...names];
}

/**
 * Whether the film has anything to hear: a speak line, a sound effect, or a played scene's music or background
 * sound. A
 * `say` or a `think` is silent. Its sounds may still not play here (`FilmExport.sound`).
 */
export const hasSound = (
  p: Production,
  timeline: Pick<Timeline, 'lines' | 'sounds'> & { readonly scenes: readonly PlayedScene[] },
): boolean =>
  voicedLines(timeline.lines).length > 0 ||
  soundsToPrepare(p, timeline.sounds ?? [], timeline.scenes).length > 0;

/**
 * The sounds the film plays, for its credits (spec 08 section 7): each once, under `music` if a
 * played scene's cue plays it, and otherwise under `effects`, in the order played.
 */
export function playedSounds(
  p: Production,
  sounds: readonly PlayedSound[],
  scenes: readonly PlayedScene[],
): { readonly music: readonly string[]; readonly effects: readonly string[] } {
  const on = (line: SoundLine) =>
    playsOf(p, scenes, 0, line).map(({ sound, start }) => ({ sound, start }));
  const music = [...new Set(on('music').map((play) => play.sound))];
  const inOrder = [
    ...sounds.map((s) => ({ sound: s.sound, start: seconds(s.start) })),
    ...on('background'),
  ].sort((a, b) => a.start - b.start);
  const effects = [...new Set(inOrder.map((s) => s.sound))].filter((s) => !music.includes(s));
  return { music, effects };
}

export interface MixInput {
  readonly production: Production;
  /** The measuring run's lines: the speak lines among them are voiced. */
  readonly lines: readonly SpokenLine[];
  readonly sounds: readonly PlayedSound[];
  readonly scenes: readonly PlayedScene[];
  /** The studio's voices; without them, speak lines are silent, with their captions. */
  readonly voices?: FilmVoices;
  /** The studio's decoded files; without them, Sound FX and music are silent. */
  readonly files?: FilmSounds;
  /** The title card's length: the film starts after it. */
  readonly offset: Micros;
  /** The whole export's length. */
  readonly total: Micros;
}

/** The film's one track: speech, Sound FX and music at the film's volumes. */
export function mixFilm(input: MixInput): FilmMix {
  const { production: p, offset, total } = input;
  const length = sampleAt(seconds(total));
  const volume = mixOf(p);
  const speech = input.voices ? soundtrack(input.lines, input.voices, { offset, total }) : null;
  const speakLines = input.lines.filter((l) => l.kind === 'caption').length;
  let unplayed = 0;
  let heard = (speech?.voiced ?? 0) > 0;

  // Sound FX: each from its trim, for the time it played, its last 10 ms faded (as Rehearse does).
  const effects = input.sounds.flatMap((s) => {
    const file = input.files?.sound(s.sound);
    if (!file) {
      unplayed++;
      return [];
    }
    heard = true;
    const from = sampleAt(seconds(offset + s.start));
    const count = Math.max(0, Math.min(sampleAt(seconds(s.duration)), length - from));
    const skip = (clipOf(p, s.sound)?.trim.start ?? 0) + seconds(s.playFrom ?? 0);
    // With its own loudness, that ends in silence by itself.
    const gain = s.level ? effectGain(0, seconds(s.duration), s.level) : null;
    return [{ file, skip, from, count, gain, fade: gain ? 0 : Math.min(FADE, count) }];
  });
  const effectsPiece = (at: number, count: number) => {
    const out = new Float32Array(count);
    for (const s of effects) {
      const last = Math.min(s.count, at + count - s.from);
      const gain = s.gain ? levelsFrom(s.gain) : null;
      for (let k = Math.max(0, at - s.from); k < last; k++) {
        let v = read(s.file, s.skip + k / TRACK_RATE);
        if (gain) v *= gain(k / TRACK_RATE);
        const left = s.count - k;
        if (left <= s.fade) v *= (left - 1) / s.fade;
        out[s.from + k - at]! += v;
      }
    }
    return out;
  };

  // Music and background sounds: each cue as musicPlays places it, from its file, at its gain.
  const cuesOn = (line: SoundLine) =>
    playsOf(p, input.scenes, offset, line).flatMap((play) => {
      const file = input.files?.sound(play.sound);
      if (!file) {
        unplayed++;
        return [];
      }
      heard = true;
      // A loop of the whole file joins where its decoded audio ends (S3's `loopEndOf`, #780).
      const to = play.loop
        ? loopEndOf(play.to, { duration: file.samples.length / file.sampleRate })
        : play.to;
      const last = Number.isFinite(play.end) ? Math.min(sampleAt(play.end), length) : length;
      return [{ play, file, part: to - play.from, first: Math.max(0, sampleAt(play.start)), last }];
    });
  const lines = { music: cuesOn('music'), background: cuesOn('background') };
  const linePiece = (line: SoundLine, at: number, count: number) => {
    const out = new Float32Array(count);
    for (const { play, file, part, first, last } of lines[line]) {
      const gain = levelsFrom(play.gain);
      const until = Math.min(last, at + count);
      for (let i = Math.max(first, at); i < until; i++) {
        const t = i / TRACK_RATE;
        const into = play.offset - play.from + (t - play.start);
        if (!play.loop && into >= part) break;
        const from = play.from + (play.loop && part > 0 ? into % part : into);
        out[i - at]! += read(file, from) * gain(t);
      }
    }
    return out;
  };

  // Together: music and background sounds lowered under speech, each track at its volume, within ±1.
  const ducked = duckOf(speech?.spans ?? []);
  return {
    length,
    piece: (from, count) => {
      const spoken = speech?.piece(from, count);
      const effect = effectsPiece(from, count);
      const music = linePiece('music', from, count);
      const background = linePiece('background', from, count);
      const lowered = levelsFrom(ducked);
      const samples = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        const v =
          (spoken?.[i] ?? 0) * volume.speech +
          (music[i]! * volume.music + background[i]! * volume.effects) *
            lowered((from + i) / TRACK_RATE) +
          effect[i]! * volume.effects;
        samples[i] = Math.max(-1, Math.min(1, v));
      }
      return samples;
    },
    voiced: speech?.voiced ?? 0,
    silent: speech ? speech.silent : speakLines,
    unplayed,
    heard,
  };
}
