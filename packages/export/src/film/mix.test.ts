import {
  exampleProduction,
  withMix,
  withSceneCues,
  withSceneMusic,
  withSceneStop,
  withSound,
  type MusicCue,
  type SceneId,
  type SoundClip,
} from '@storystage/production';
import { micros } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import type { SpokenLine } from './captions.ts';
import {
  hasSound,
  mixFilm as mixer,
  playedSounds,
  soundsToPrepare,
  type FilmSounds,
  type MixInput,
} from './mix.ts';
import { FADE, TRACK_RATE, type FilmVoices } from './soundtrack.ts';

// The film's three tracks (spec 08 section 4; decision 0076): speak lines, Sound FX and music, at
// the film's volumes, with music lowered under speech (the owner's numbers, 27 Nov 2026).

/** Knock: 10 seconds, of which 2 to 5.5 play. */
const KNOCK: SoundClip = {
  id: 'sn1',
  file: 'sn1.wav',
  label: 'Knock',
  length: 10,
  bytes: 1000,
  trim: { start: 2, end: 5.5 },
  licence: 'not-sure' as const,
  credit: 'A sound, source not checked',
};
const p0 = withSound(exampleProduction(), KNOCK);
const [s1, s2] = p0.manifest.runningOrder.map((r) => r.scene) as [SceneId, SceneId];
/** Every volume 1, so a test sees the sound itself. */
const full = withMix(p0, { speech: 1, music: 1, effects: 1 });

/**
 * A decoded file whose samples say where in the file they are: a hundredth of their time, so 0.03
 * at 3 seconds in. `rate` lets a test check the resampling.
 */
const timed = (seconds: number, rate: number) =>
  Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => i / rate / 100);
function files(rate = TRACK_RATE, have: readonly string[] = ['sn1']) {
  const prepared: string[][] = [];
  const f: FilmSounds = {
    prepare: async (sounds) => {
      prepared.push([...sounds]);
    },
    sound: (sound) =>
      have.includes(sound) ? { samples: timed(10, rate), sampleRate: rate } : undefined,
  };
  return { files: f, prepared };
}
/** Voices that say every line as a steady 0.5. */
const voices: FilmVoices = {
  sampleRate: TRACK_RATE,
  prepare: async () => undefined,
  sound: (l) => new Float32Array(Math.round(l.seconds * TRACK_RATE)).fill(0.5),
};
const line = (start: number, seconds: number): SpokenLine => ({
  scene: s1,
  object: 'owl',
  text: `Line at ${start}`,
  kind: 'caption',
  start: micros(start),
  duration: micros(seconds),
});
const knock = (start: number, seconds: number, scene = s1) => ({
  scene,
  sound: 'sn1',
  start: micros(start),
  duration: micros(seconds),
});
const scenes = [
  { scene: s1, start: 0, length: micros(10) },
  { scene: s2, start: micros(10), length: micros(10) },
];
const cue = (more: Partial<MusicCue> = {}): MusicCue => ({
  sound: 'sn1',
  start: 0,
  from: 0,
  to: 3.5,
  fadeIn: 0,
  fadeOut: 0,
  loop: true,
  volume: 1,
  carriesOn: false,
  ...more,
});
const at = (seconds: number) => Math.round(seconds * TRACK_RATE);
/** The whole film's mix, as one piece. */
const mixFilm = (input: MixInput) => {
  const mix = mixer(input);
  return { ...mix, samples: mix.piece(0, mix.length) };
};
const base = { lines: [], sounds: [], scenes, offset: 0, total: micros(20) };

describe('mixFilm', () => {
  it('is the same in pieces of any size as whole, across lines, effects, loops and fades', () => {
    const p = withSceneMusic(
      withSceneMusic(p0, s1, [
        cue({ start: 0.5, from: 0.3, to: 1.7, fadeIn: 0.4, fadeOut: 0.6, volume: 0.8 }),
        cue({ start: 6, loop: false, fadeOut: 0.5, carriesOn: true }),
      ]),
      s2,
      [cue({ start: 3 })],
    );
    const mix = mixer({
      ...base,
      production: p,
      lines: [line(1, 2), line(2.5, 1), line(12, 3)],
      sounds: [knock(0.9, 3.5), knock(2, 1.2345), knock(18.5, 3.5, s2)],
      files: files(44_100).files,
      voices: { ...voices, sampleRate: 24_000 },
      offset: micros(1.5),
      total: micros(23.4567),
    });
    const whole = mix.piece(0, mix.length);
    const pieces = new Float32Array(mix.length);
    for (let from = 0, n = 0; from < mix.length; n++) {
      const count = Math.min([48_000, 1, 7919, 20_001][n % 4]!, mix.length - from);
      pieces.set(mix.piece(from, count), from);
      from += count;
    }
    expect(Buffer.from(pieces.buffer).equals(Buffer.from(whole.buffer))).toBe(true);
    // One from the middle, on its own.
    expect(mix.piece(100_000, 50)).toEqual(whole.slice(100_000, 100_050));
  });

  it('plays a Sound FX clip from its trim at its start, after the title card, at any rate', () => {
    const mix = mixFilm({
      ...base,
      production: full,
      sounds: [knock(1, 3.5)],
      files: files(24_000).files,
      offset: micros(4),
    });
    expect(mix.samples.length).toBe(at(20));
    expect(mix.samples[at(5) - 10]).toBe(0);
    // A second in, it's at 3 seconds into its file: the trim starts at 2.
    expect(mix.samples[at(6)]).toBeCloseTo(0.03, 3);
    expect(mix.samples[at(8.4)]).toBeCloseTo(0.054, 3);
    // It plays its whole part, and still fades over its last 10 ms, as Rehearse does.
    expect(Math.abs(mix.samples[at(8.5) - 1]!)).toBeLessThan(0.001);
    expect(mix.samples[at(8.5) + 10]).toBe(0);
    expect(mix).toMatchObject({ heard: true, unplayed: 0 });
  });

  it('fades a sound its scene cut short, so it doesn’t click', () => {
    const mix = mixFilm({ ...base, production: full, sounds: [knock(9, 1)], files: files().files });
    expect(mix.samples[at(10) - FADE - 10]).toBeCloseTo(0.03, 3);
    expect(Math.abs(mix.samples[at(10) - 1]!)).toBeLessThan(0.001);
    expect(mix.samples[at(10) + 10]).toBe(0);
  });

  it('plays a block’s own part of a sound, at its own volume and with its fades', () => {
    const part = {
      ...knock(1, 2),
      playFrom: micros(0.5),
      level: [
        [0, 0],
        [micros(1), 0.5],
        [micros(1.5), 0.5],
        [micros(2), 0],
      ] as const,
    };
    const mix = mixFilm({ ...base, production: full, sounds: [part], files: files().files });
    expect(mix.samples[at(1)]).toBe(0);
    // The file says where it is: its trim is 2, the part starts half a second in.
    expect(mix.samples[at(1.5)]).toBeCloseTo(0.03 * 0.25, 5);
    expect(mix.samples[at(2.25)]).toBeCloseTo(0.0375 * 0.5, 5);
    expect(mix.samples[at(2.75)]).toBeCloseTo(0.0425 * 0.25, 5);
    expect(mix.samples[at(3) + 1]).toBe(0);
    // Cut by its scene's end, it goes quiet over 10 ms.
    const cut = mixFilm({
      ...base,
      production: full,
      sounds: [{ ...part, duration: micros(1.2) }],
      files: files().files,
    });
    expect(cut.samples[at(2.18)]).toBeCloseTo(0.0368 * 0.5, 4);
    expect(Math.abs(cut.samples[at(2.2) - 1]!)).toBeLessThan(0.0001);
    expect(cut.samples[at(2.2) + 1]).toBe(0);
  });

  it('plays the music as musicPlays places it, looping its part to the scene’s end', () => {
    const p = withSceneMusic(full, s1, [cue()]);
    const mix = mixFilm({ ...base, production: p, files: files().files });
    // At 4 s it has looped once: 0.5 s into its part, so 2.5 s into the file.
    expect(mix.samples[at(4)]).toBeCloseTo(0.025, 3);
    // It stops at its scene's end, ramping down over 10 ms.
    expect(Math.abs(mix.samples[at(10) - 1]!)).toBeLessThan(0.001);
    expect(mix.samples[at(10) + 10]).toBe(0);
  });

  it('loops a whole file where its decoded audio ends, as Rehearse does (S3’s #780)', () => {
    // A shelf sound's length is to the millisecond: this file decodes 0.4 ms longer than `to`.
    const long: FilmSounds = {
      prepare: async () => undefined,
      sound: () => ({ samples: timed(3.5004, TRACK_RATE), sampleRate: TRACK_RATE }),
    };
    const p = withSceneMusic(full, s1, [cue({ sound: 'kenney/Music/theme', to: 3.5 })]);
    const mix = mixFilm({ ...base, production: p, files: long });
    // At 3.5002 s it's still in the file's last 0.4 ms, not back at its start.
    expect(mix.samples[at(3.5002)]).toBeCloseTo(0.035, 4);
    // A loop's end well inside the file is kept.
    const inside = withSceneMusic(full, s1, [cue({ sound: 'kenney/Music/theme', to: 2 })]);
    expect(mixFilm({ ...base, production: inside, files: long }).samples[at(2.5)]).toBeCloseTo(
      0.005,
      4,
    );
  });

  it('loops at the file’s end when a cue’s end is past it, as Web Audio does (S3)', () => {
    // A cue made with an older build's length: this file decodes 70 ms shorter than `to`.
    const short: FilmSounds = {
      prepare: async () => undefined,
      sound: () => ({ samples: timed(3.43, TRACK_RATE), sampleRate: TRACK_RATE }),
    };
    const p = withSceneMusic(full, s1, [cue({ sound: 'kenney/Music/theme', to: 3.5 })]);
    const mix = mixFilm({ ...base, production: p, files: short }).samples;
    // Just past the file's end it's back at the file's start, not silent for 70 ms...
    expect(mix[at(3.46)]).toBeCloseTo(0.0003, 5);
    // ...and each repeat is the file's own length.
    expect(mix[at(4)]).toBeCloseTo(0.0057, 5);
  });

  it('lowers the music to 0.4 under a voiced line, and brings it back after', () => {
    // A file of a steady 0.25, so the level shows plainly.
    const steady: FilmSounds = {
      prepare: async () => undefined,
      sound: () => ({
        samples: new Float32Array(10 * TRACK_RATE).fill(0.25),
        sampleRate: TRACK_RATE,
      }),
    };
    const p = withSceneMusic(full, s1, [cue()]);
    const mix = mixFilm({ ...base, production: p, files: steady, voices, lines: [line(4, 2)] });
    expect(mix.samples[at(2)]).toBeCloseTo(0.25, 3);
    // Under the line, speech 0.5 and music 0.25 × 0.4.
    expect(mix.samples[at(5)]).toBeCloseTo(0.5 + 0.1, 3);
    // Half way down the 0.3 s ramp before it, and half way up the 0.6 s ramp after.
    expect(mix.samples[at(3.85)]).toBeCloseTo(0.25 * 0.7, 2);
    expect(mix.samples[at(6.3)]).toBeCloseTo(0.25 * 0.7, 2);
    expect(mix.samples[at(7)]).toBeCloseTo(0.25, 3);
    expect(mix).toMatchObject({ voiced: 1, silent: 0 });
  });

  it('plays each track at the film’s volume', () => {
    const steady: FilmSounds = {
      prepare: async () => undefined,
      sound: () => ({
        samples: new Float32Array(10 * TRACK_RATE).fill(0.25),
        sampleRate: TRACK_RATE,
      }),
    };
    const p = withMix(withSceneMusic(p0, s2, [cue()]), { speech: 0.5, music: 0.6, effects: 0.8 });
    const mix = mixFilm({
      ...base,
      production: p,
      files: steady,
      voices,
      lines: [line(1, 1)],
      sounds: [knock(3, 1)],
    });
    expect(mix.samples[at(1.5)]).toBeCloseTo(0.25, 3);
    expect(mix.samples[at(3.5)]).toBeCloseTo(0.2, 3);
    expect(mix.samples[at(15)]).toBeCloseTo(0.15, 3);
  });

  it('plays background sounds at the Sound FX volume, lowered under a voiced line', () => {
    const p = withMix(
      withSceneCues(p0, s1, 'background', [cue({ carriesOn: true, volume: 0.5 })]),
      {
        speech: 0,
        music: 0,
        effects: 0.8,
      },
    );
    const stopped = withSceneStop(p, s2, 'background', { at: 2, fadeOut: 1 });
    const mix = mixFilm({
      ...base,
      production: stopped,
      lines: [line(5, 1)],
      files: files().files,
      voices,
    });
    expect(mix.heard).toBe(true);
    // Half a second into the loop's part, which starts 2 seconds into the file.
    expect(mix.samples[at(0.5)]).toBeCloseTo(0.025 * 0.5 * 0.8, 4);
    // 5.5 s is 2 s into the second time round: 0.04, at 0.4 of itself.
    expect(mix.samples[at(5.5)]).toBeCloseTo(0.04 * 0.5 * 0.8 * 0.4, 4);
    // It carries on over the cut, fades from 11 to 12, and is silent after.
    expect(mix.samples[at(10.9)]).toBeGreaterThan(0);
    expect(mix.samples[at(11.5)]).toBeCloseTo((0.02 + 0.01) * 0.5 * 0.8 * 0.5, 3);
    expect(mix.samples.slice(at(12) + 1).every((v) => v === 0)).toBe(true);
  });

  it('keeps it within ±1 where tracks pile up', () => {
    const loud: FilmSounds = {
      prepare: async () => undefined,
      sound: () => ({
        samples: new Float32Array(10 * TRACK_RATE).fill(0.9),
        sampleRate: TRACK_RATE,
      }),
    };
    const mix = mixFilm({
      ...base,
      production: full,
      files: loud,
      sounds: [knock(1, 2), knock(1, 2)],
      voices,
      lines: [line(1, 2)],
    });
    expect(mix.samples[at(2)]).toBe(1);
  });

  it('counts a sound it couldn’t decode, and plays it as silence', () => {
    const mix = mixFilm({
      ...base,
      production: withSceneMusic(full, s1, [cue({ sound: 'kenney/music/theme' })]),
      sounds: [knock(1, 1)],
      files: files(TRACK_RATE, []).files,
    });
    expect(mix).toMatchObject({ heard: false, unplayed: 2 });
    expect(mix.samples.every((v) => v === 0)).toBe(true);
  });

  it('is silent, with nothing heard, without the studio’s files and voices', () => {
    const mix = mixFilm({
      ...base,
      production: withSceneMusic(full, s1, [cue()]),
      sounds: [knock(1, 1)],
      lines: [line(1, 1)],
    });
    expect(mix).toMatchObject({ heard: false, voiced: 0, silent: 1 });
  });
});

describe('soundsToPrepare', () => {
  it('names each sound the film plays once: its Sound FX and the played scenes’ music', () => {
    const p = withSceneMusic(withSceneMusic(full, s1, [cue()]), s2, [
      cue({ sound: 'kenney/music/theme' }),
    ]);
    expect(soundsToPrepare(p, [knock(1, 1), knock(2, 1)], scenes)).toEqual([
      'sn1',
      'kenney/music/theme',
    ]);
    expect(soundsToPrepare(p, [], [scenes[0]!])).toEqual(['sn1']);
  });
});

describe('hasSound', () => {
  const line = (kind: 'caption' | 'say' | 'think') => ({
    scene: s1,
    object: 'owl',
    text: 'Hello',
    kind,
    start: 0,
    duration: 1_000_000,
    length: 1_000_000,
  });
  it('is true for a speak line, a sound effect or a played scene’s music, and only those', () => {
    expect(hasSound(full, { lines: [], sounds: [], scenes })).toBe(false);
    expect(hasSound(full, { lines: [line('say'), line('think')], scenes })).toBe(false);
    expect(hasSound(full, { lines: [line('caption')], scenes })).toBe(true);
    expect(hasSound(full, { lines: [], sounds: [knock(1, 1)], scenes })).toBe(true);
    const p = withSceneMusic(full, s2, [cue()]);
    expect(hasSound(p, { lines: [], scenes })).toBe(true);
    // Its scene isn't in the film.
    expect(hasSound(p, { lines: [], scenes: [scenes[0]!] })).toBe(false);
  });
});

describe('playedSounds', () => {
  it('gives a background sound under effects, in the order played', () => {
    const p = withSceneCues(full, s2, 'background', [cue({ sound: 'kenney/fx/rain' })]);
    const late = { ...knock(15, 1, s2) };
    expect(playedSounds(p, [late], scenes)).toEqual({
      music: [],
      effects: ['kenney/fx/rain', 'sn1'],
    });
    expect(soundsToPrepare(p, [], scenes)).toEqual(['kenney/fx/rain']);
    expect(hasSound(p, { lines: [], sounds: [], scenes })).toBe(true);
    // Stopped as its only later scene starts, one never heard isn't credited or read.
    const silent = withSceneCues(full, s1, 'background', [
      cue({ sound: 'kenney/fx/rain', start: 99, carriesOn: true }),
    ]);
    expect(playedSounds(silent, [], scenes)).toEqual({ music: [], effects: [] });
  });

  it('gives each sound once, under music if a cue plays it, else under effects', () => {
    const p = withSceneMusic(full, s2, [cue({ sound: 'kenney/music/theme' })]);
    const both = withSceneMusic(full, s1, [cue()]);
    const fx = [knock(1, 1), knock(2, 1), { ...knock(3, 1), sound: 'kenney/fx/door' }];
    expect(playedSounds(p, fx, scenes)).toEqual({
      music: ['kenney/music/theme'],
      effects: ['sn1', 'kenney/fx/door'],
    });
    // A clip that's a cue and a Sound FX is credited as music.
    expect(playedSounds(both, [knock(1, 1)], scenes)).toEqual({ music: ['sn1'], effects: [] });
    // A scene that wasn't played plays no music.
    expect(playedSounds(p, [], [scenes[0]!])).toEqual({ music: [], effects: [] });
  });
});
