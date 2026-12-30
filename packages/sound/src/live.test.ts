import { withSceneCues, withSceneStop, type Production } from '@storystage/production';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeAudioContext, type FakeGain, type FakeSource } from './fake-audio.ts';
import { levelAt } from './effects.ts';
import { LiveSounds, soundsNamed, type LiveSoundsOptions } from './live.ts';
import { createSoundOut } from './out.ts';
import { cue, p0, s1, s2, s3, withCues } from './testing.ts';

// Rehearse's player (decision 0076, workplan 11.7): music by `musicPlays`, on the film's clock.

const MIX = { speech: 1, music: 0.5, effects: 0.8 };
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A player over a fake context, with Rain's bytes (and none for any other sound). */
async function rig(p: Production, more: Partial<LiveSoundsOptions> = {}) {
  const ctx = new FakeAudioContext();
  const out = createSoundOut(MIX, ctx);
  const sounds = new LiveSounds({
    out,
    production: p,
    lengthOf: () => 10,
    bytes: (s) => (s === 'sn1' ? new Uint8Array(40) : null),
    ...more,
  });
  await sounds.prepare([s1, s2]);
  /** The level a source is heard at, at context time `t`. */
  const level = (source: FakeSource, t: number) =>
    ctx.gains.find((g) => g === source.destination)!.gain.at(t);
  /** The track a source reaches, through the music's lowering under speech for music. */
  const track = (source: FakeSource) => {
    let node = (source.destination as FakeGain).destination;
    if (node === duck()) node = duck().destination;
    return node;
  };
  /** The gain the music is lowered under speech by: the one feeding the Music track. */
  const duck = () => ctx.gains.find((g) => g.destination === out.track('music'))!;
  return { ctx, out, sounds, level, track, duck };
}

describe('LiveSounds', () => {
  it('plays a scene’s music on the music track, from its clip’s trim, as `musicPlays` says', async () => {
    const { ctx, out, sounds, level, track } = await rig(withCues(s1, [cue(1)]));
    sounds.scene(s1, 0);
    sounds.play(0, 1);
    const [rain] = ctx.sources;
    expect(track(rain!)).toBe(out.track('music'));
    // Rain's trim starts 2 seconds into its file, and it plays 3.5 seconds.
    expect(rain!.started).toEqual({ when: 1, offset: 2 });
    expect(rain!.stopsAt).toBe(4.5);
    expect(level(rain!, 2)).toBe(1);
    expect(level(rain!, 4.5)).toBe(0);
  });

  it('stops a cue at its scene’s end once that’s known, without a click', async () => {
    const { ctx, sounds, level } = await rig(withCues(s1, [cue(0, { loop: true })]));
    sounds.scene(s1, 0);
    sounds.play(0, 1);
    const [rain] = ctx.sources;
    expect(rain!.stopsAt).toBe(Infinity);
    expect(rain!.loop).toBe(true);
    expect([rain!.loopStart, rain!.loopEnd]).toEqual([2, 5.5]);
    ctx.currentTime = 1;
    sounds.scene(s2, 3);
    expect(ctx.sources).toHaveLength(1);
    expect(rain!.stopsAt).toBe(3);
    expect(level(rain!, 2.98)).toBeCloseTo(1, 5);
    expect(level(rain!, 3)).toBe(0);
  });

  it('places a scene whose length is known, as the export does, so a loop stops at the film’s end', async () => {
    const { ctx, sounds, level } = await rig(withCues(s1, [cue(0, { loop: true })]), {
      // A last run's length is for a scene still running: a known length is used instead.
      runLength: () => 9,
    });
    sounds.scene(s1, 0, 3);
    sounds.play(0, 1);
    const [rain] = ctx.sources;
    expect(rain!.stopsAt).toBe(3);
    expect(level(rain!, 2.98)).toBeCloseTo(1, 5);
    expect(level(rain!, 3)).toBe(0);
  });

  it('loops a whole file to its decoded end, though its length is given to the millisecond', async () => {
    // A shelf sound: no clip in the film, so no trim; its file decodes to 40 s (the fake's bytes).
    const shelf = 'kenney/Music/rain-loop';
    const whole = cue(0, { sound: shelf, to: 39.9996, loop: true });
    const part = cue(0, { sound: shelf, to: 30, loop: true });
    // A cue made with an older build's length, 70 ms longer than this file: its end is the file's.
    const older = cue(0, { sound: shelf, to: 40.07, loop: true });
    for (const [c, end] of [
      [whole, 40],
      [part, 30],
      [older, 40],
    ] as const) {
      const { ctx, sounds } = await rig(withCues(s1, [c]), {
        bytes: (s) => (s === shelf ? new Uint8Array(40) : null),
      });
      sounds.scene(s1, 0);
      sounds.play(0, 1);
      await flush();
      const [loop] = ctx.sources;
      expect([loop!.loopStart, loop!.loopEnd]).toEqual([0, end]);
    }
  });

  it('keeps a cue that carries on playing over the cut, until the next cue takes over', async () => {
    const p = withCues(s2, [cue(2)], withCues(s1, [cue(0, { loop: true, carriesOn: true })]));
    const { ctx, sounds, level } = await rig(p);
    sounds.scene(s1, 0);
    sounds.play(0, 1);
    ctx.currentTime = 4;
    sounds.scene(s2, 5);
    const [rain, next] = ctx.sources;
    expect(ctx.sources).toHaveLength(2);
    expect(rain!.started!.when).toBe(0);
    expect(next!.started).toEqual({ when: 7, offset: 2 });
    // They crossfade over the second after the next cue's start, on equal-power curves.
    expect(rain!.stopsAt).toBe(8);
    expect(level(rain!, 7.5) ** 2 + level(next!, 7.5) ** 2).toBeCloseTo(1, 1);
  });

  it('keeps pace with the picture at another speed, so a cue plays faster or slower', async () => {
    const { ctx, sounds } = await rig(withCues(s1, [cue(2)]));
    sounds.scene(s1, 0);
    sounds.play(0, 2);
    const [rain] = ctx.sources;
    expect(rain!.playbackRate.value).toBe(2);
    expect(rain!.started!.when).toBe(1);
    expect(rain!.stopsAt).toBe(2.75);
    // Back to normal speed at film time 3, a second into the cue: the same voice, slower.
    ctx.currentTime = 1.5;
    sounds.play(3, 1);
    expect(ctx.sources).toHaveLength(1);
    expect(rain!.playbackRate.at(1.6)).toBe(1);
    expect(rain!.stopsAt).toBe(4);
  });

  it('goes quiet on pause, and plays the music on from there, but not a sound', async () => {
    const { ctx, sounds, level } = await rig(withCues(s1, [cue(0, { loop: true })]));
    sounds.scene(s1, 0);
    sounds.play(0, 1);
    sounds.commands(s1, [
      { kind: 'sound', seq: 4, start: 1_000_000, duration: 5_000_000, sound: 'sn1' },
    ]);
    ctx.currentTime = 2;
    sounds.pause();
    const [rain, fx] = ctx.sources;
    expect(level(rain!, 2.01)).toBe(0);
    expect([rain!.stopsAt, fx!.stopsAt]).toEqual([2.01, 2.01]);
    ctx.currentTime = 10;
    sounds.play(2, 1);
    expect(ctx.sources).toHaveLength(3);
    // Two seconds into the loop, from the trim's start.
    expect(ctx.sources[2]!.started).toEqual({ when: 10, offset: 4 });
  });

  it('plays a `sound` command on the Sound FX track, from its block’s start for its part', async () => {
    const { ctx, out, sounds, level, track } = await rig(p0);
    sounds.scene(s1, 0);
    sounds.play(0, 1);
    sounds.commands(s1, [
      { kind: 'say', start: 0, duration: 1_000_000 },
      { kind: 'sound', seq: 2, start: 1_500_000, duration: 2_000_000, sound: 'sn1' },
      { kind: 'sound', seq: 3, start: 0, duration: 0, sound: 'kenney/gone', missing: true },
    ]);
    // Rain isn't in this film's music or named in words, so it's read as it's asked for.
    await flush();
    const [fx] = ctx.sources;
    expect(ctx.sources).toHaveLength(1);
    expect(track(fx!)).toBe(out.track('effects'));
    expect(fx!.started).toEqual({ when: 1.5, offset: 2 });
    expect(fx!.stopsAt).toBe(3.5);
    expect(level(fx!, 3.5)).toBe(0);
  });

  it('plays a block’s own part of a sound, at its own loudness', async () => {
    const { ctx, sounds, level } = await rig(p0);
    sounds.scene(s1, 0);
    sounds.play(0, 1);
    sounds.commands(s1, [
      {
        kind: 'sound',
        seq: 1,
        start: 1_000_000,
        duration: 2_000_000,
        sound: 'sn1',
        playFrom: 500_000,
        level: [
          [0, 0],
          [1_000_000, 0.6],
        ],
      },
    ]);
    await flush();
    const [knock] = ctx.sources;
    // Its clip's trim starts 2 seconds in, and the block's part half a second after that.
    expect(knock!.started).toEqual({ when: 1, offset: 2.5 });
    expect(knock!.stopsAt).toBe(3);
    expect(level(knock!, 1.5)).toBeCloseTo(0.3, 5);
    expect(level(knock!, 2.5)).toBeCloseTo(0.6, 5);
    expect(level(knock!, 3)).toBe(0);
  });

  it('plays a sound in the place it names, for a scene the running order plays twice', async () => {
    const { ctx, sounds } = await rig(p0);
    sounds.scene(s1, 0, 3);
    sounds.scene(s2, 3, 2);
    sounds.scene(s1, 5, 3);
    sounds.play(0, 1);
    const knock = (seq: number, start: number) => ({
      kind: 'sound',
      seq,
      start: start * 1_000_000,
      duration: 1_000_000,
      sound: 'sn1',
    });
    sounds.commands(s1, [knock(1, 1)], 0);
    sounds.commands(s1, [knock(2, 0.5)], 5);
    // Without a place, the latest: live, the one playing.
    sounds.commands(s1, [knock(3, 2)]);
    await flush();
    // The ones heard: each plan starts again a sound still to come, stopping the one before.
    const heard = ctx.sources.filter((s) => s.stopsAt > s.started!.when);
    expect(heard.map((s) => s.started!.when)).toEqual([1, 5.5, 7]);
  });

  it('plays no sound heard while paused, as Rehearse to here runs ahead', async () => {
    const { ctx, sounds } = await rig(withCues(s1, [cue(9)]));
    sounds.scene(s1, 0);
    sounds.commands(s1, [{ kind: 'sound', seq: 1, start: 0, duration: 3_000_000, sound: 'sn1' }]);
    sounds.play(1, 1);
    expect(ctx.sources.map((s) => s.started!.when)).toEqual([8]);
  });

  it('plays a sound it hasn’t got, or can’t read, as silence', async () => {
    const p = withCues(s1, [cue(0, { sound: 'kenney/gone' }), cue(4)]);
    const { ctx, sounds } = await rig(p, {
      bytes: (s) => (s === 'sn1' ? new Uint8Array(0) : null),
    });
    sounds.scene(s1, 0);
    sounds.play(0, 1);
    await flush();
    expect(ctx.sources).toEqual([]);
  });

  it('starts a sound read late part-way in, in time with the picture', async () => {
    let give: (bytes: Uint8Array) => void = () => undefined;
    const { ctx, sounds } = await rig(p0, {
      bytes: (s) => (s === 'sn1' ? new Promise<Uint8Array>((resolve) => (give = resolve)) : null),
    });
    sounds.scene(s1, 0);
    sounds.play(0, 1);
    sounds.commands(s1, [{ kind: 'sound', seq: 1, start: 0, duration: 3_000_000, sound: 'sn1' }]);
    ctx.currentTime = 0.5;
    give(new Uint8Array(40));
    await flush();
    expect(ctx.sources[0]!.started).toEqual({ when: 0.5, offset: 2.5 });
  });

  it('fades live music out by the scene’s last whole run, as the timeline does', async () => {
    const p = withCues(s1, [cue(0, { loop: true, fadeOut: 2 })]);
    const { ctx, sounds, level } = await rig(p, { runLength: () => 8 });
    sounds.scene(s1, 0);
    sounds.play(0, 1);
    expect(level(ctx.sources[0]!, 7)).toBeCloseTo(0.5, 5);
  });

  it('forgets the run’s scenes at its end', async () => {
    const { ctx, sounds } = await rig(withCues(s1, [cue(0, { loop: true })]));
    sounds.scene(s1, 0);
    sounds.play(0, 1);
    sounds.end();
    sounds.play(0, 1);
    expect(ctx.sources).toHaveLength(1);
  });
});

describe('LiveSounds: background sounds and "Stop here" (workplan 11.13)', () => {
  const rain = cue(0, { loop: true, carriesOn: true });

  it('plays a background sound beside the music, on the Sound FX track', async () => {
    const p = withSceneCues(withCues(s1, [cue(1)]), s1, 'background', [rain]);
    const { ctx, out, sounds } = await rig(p);
    sounds.scene(s1, 0);
    sounds.play(0, 1);
    expect(ctx.sources).toHaveLength(2);
    const reaches = ctx.sources.map(
      (s) => ((s.destination as FakeGain).destination as FakeGain).destination,
    );
    expect(reaches).toEqual([out.track('music'), out.track('effects')]);
    expect(ctx.sources[1]!.loop).toBe(true);
  });

  it('lowers it under speech as it lowers the music, but not a block’s sound', async () => {
    const p = withSceneCues(withCues(s1, [cue(0, { loop: true })]), s1, 'background', [rain]);
    const { ctx, out, sounds } = await rig(p, { spoken: () => [{ start: 2, end: 4 }] });
    sounds.scene(s1, 0);
    sounds.play(0, 1);
    sounds.commands(s1, [
      { kind: 'sound', seq: 1, start: 1_000_000, duration: 3_000_000, sound: 'sn1' },
    ]);
    const [music, background, knock] = ctx.sources.map(
      (s) => (s.destination as FakeGain).destination as FakeGain,
    );
    expect(music!.gain.at(3)).toBeCloseTo(0.4, 5);
    expect(background!.gain.at(3)).toBeCloseTo(0.4, 5);
    expect(background).not.toBe(music);
    expect(knock).toBe(out.track('effects'));
  });

  it('stops what’s carried on where the next scene says, and leaves the other line', async () => {
    const both = withSceneCues(withCues(s1, [rain]), s1, 'background', [rain]);
    const p = withSceneStop(both, s2, 'background', { at: 3, fadeOut: 2 });
    const { ctx, sounds, level } = await rig(p);
    sounds.scene(s1, 0);
    sounds.play(0, 1);
    ctx.currentTime = 4.9;
    sounds.scene(s2, 5);
    const [music, background] = ctx.sources;
    // The same voices play on over the cut.
    expect(ctx.sources).toHaveLength(2);
    expect(music!.stopsAt).toBe(Infinity);
    expect(background!.stopsAt).toBe(8);
    expect(level(background!, 6)).toBeCloseTo(1, 5);
    expect(level(background!, 7)).toBeCloseTo(0.5, 5);
    expect(level(background!, 8)).toBe(0);
  });

  it('stops at the cut, over 10 ms, when the viewer moves on before the fade', async () => {
    const p = withSceneStop(withCues(s1, [rain]), s2, 'music', { at: 0, fadeOut: 1 });
    const { ctx, sounds, level } = await rig(p, { runLength: () => 9 });
    sounds.scene(s1, 0);
    sounds.play(0, 1);
    const [music] = ctx.sources;
    // By the last whole run it would fade from 8 to 9.
    expect(level(music!, 8.5)).toBeCloseTo(0.5, 5);
    ctx.currentTime = 4;
    sounds.scene(s2, 4);
    expect(ctx.sources).toHaveLength(1);
    expect(music!.stopsAt).toBeCloseTo(4.01, 5);
    expect(level(music!, 4)).toBeCloseTo(1, 5);
    expect(level(music!, 4.01)).toBe(0);
  });

  it('keeps a sound that faded by the last run silent, up to a cut known ahead', async () => {
    const p = withSceneStop(withCues(s1, [rain]), s2, 'music', { at: 0, fadeOut: 1 });
    const { ctx, sounds, level } = await rig(p, { runLength: () => 5 });
    sounds.scene(s1, 0);
    sounds.play(0, 1);
    ctx.currentTime = 6.9;
    sounds.scene(s2, 7);
    const [music] = ctx.sources;
    for (const t of [6.91, 6.95, 6.99]) expect(level(music!, t)).toBe(0);
  });

  it('reads a background sound, and one carried into the first scene, before it plays', async () => {
    const asked: string[] = [];
    const shelf = (id: string) => cue(0, { sound: id, loop: true, carriesOn: true });
    const p = withSceneCues(
      withSceneCues(p0, s1, 'background', [shelf('kenney/fx/rain')]),
      s2,
      'background',
      [{ ...shelf('kenney/fx/crowd'), start: 4 }],
    );
    const { sounds } = await rig(p, { bytes: (s) => (asked.push(s), null) });
    asked.length = 0;
    sounds.dispose();
    await sounds.prepare([s2]);
    expect(asked.sort()).toEqual(['kenney/fx/crowd', 'kenney/fx/rain']);
  });
});

describe('LiveSounds: music under speech', () => {
  const line = (from: number, to: number) => ({ start: from * 1_000_000, end: to * 1_000_000 });

  it('lowers the music under a voiced line, down before it and back up after, as the export does', async () => {
    const { ctx, out, sounds, duck, track } = await rig(withCues(s1, [cue(0, { loop: true })]));
    sounds.scene(s1, 0);
    sounds.play(0, 1);
    sounds.speech(s1, [line(2, 4)]);
    // The music goes through it; the Sound FX don't.
    expect(track(ctx.sources[0]!)).toBe(out.track('music'));
    expect([1.7, 2, 4, 4.6].map((t) => duck().gain.at(t))).toEqual([1, 0.4, 0.4, 1]);
    expect(duck().gain.at(1.85)).toBeCloseTo(0.7, 5);
  });

  it('stays down between lines less than a second apart, told of one after the other', async () => {
    const { ctx, sounds, duck } = await rig(withCues(s1, [cue(0, { loop: true })]));
    sounds.scene(s1, 0);
    sounds.play(0, 1);
    sounds.speech(s1, [line(2, 4)]);
    ctx.currentTime = 3;
    sounds.speech(s1, [line(4.5, 5)]);
    expect([3.5, 4.3, 5, 5.6].map((t) => duck().gain.at(t))).toEqual([0.4, 0.4, 0.4, 1]);
  });

  it('lowers it from where it is, without a click, for a line known late', async () => {
    const { ctx, sounds, duck } = await rig(withCues(s1, [cue(0, { loop: true })]));
    sounds.scene(s1, 0);
    sounds.play(0, 1);
    ctx.currentTime = 1.9;
    sounds.speech(s1, [line(2, 3)]);
    expect(duck().gain.at(1.9)).toBe(1);
    // Over 10 ms to where the ramp down is by then, then on down with it.
    expect(duck().gain.at(1.91)).toBeCloseTo(1 - 0.6 * (0.21 / 0.3), 5);
    expect(duck().gain.at(2)).toBe(0.4);
  });

  it('keeps pace with the picture at another speed', async () => {
    const { sounds, duck } = await rig(withCues(s1, [cue(0, { loop: true })]));
    sounds.scene(s1, 0);
    sounds.play(0, 2);
    sounds.speech(s1, [line(2, 4)]);
    expect([0.85, 1, 2, 2.3].map((t) => duck().gain.at(t))).toEqual([1, 0.4, 0.4, 1]);
  });

  it('takes a scene’s lines from its last whole run at its start, so it goes down before each', async () => {
    const { ctx, sounds, duck } = await rig(withCues(s1, [cue(0, { loop: true })]), {
      spoken: (scene) => (scene === s2 ? [{ start: 1, end: 2 }] : null),
    });
    sounds.scene(s1, 0);
    sounds.play(0, 1);
    ctx.currentTime = 3;
    sounds.scene(s2, 3);
    expect([3.7, 4, 5, 5.6].map((t) => duck().gain.at(t))).toEqual([1, 0.4, 0.4, 1]);
    // The same line, as it's known live a moment ahead, changes nothing.
    ctx.currentTime = 3.9;
    sounds.speech(s2, [line(1, 2)]);
    expect([3.95, 4, 5, 5.6].map((t) => duck().gain.at(t))).toEqual([
      duck().gain.at(3.95),
      0.4,
      0.4,
      1,
    ]);
    expect(duck().gain.at(3.95)).toBeCloseTo(0.5, 5);
  });

  it('keeps the run’s lines still to come over a pause, as they’re spoken when Play gets there', async () => {
    const { ctx, sounds, duck } = await rig(withCues(s1, [cue(0, { loop: true })]), {
      spoken: () => [
        { start: 2, end: 3 },
        { start: 6, end: 7 },
      ],
    });
    sounds.scene(s1, 0);
    sounds.play(0, 1);
    ctx.currentTime = 2.5;
    sounds.pause();
    ctx.currentTime = 10;
    sounds.play(2.5, 1);
    // The line playing at the pause isn't spoken again; the next one lowers the music.
    expect([10, 13, 13.5, 14.5, 15.1].map((t) => duck().gain.at(t))).toEqual([1, 1, 0.4, 0.4, 1]);
  });

  it('forgets lines on pause, as they aren’t spoken after it, and takes none while paused', async () => {
    const { ctx, sounds, duck } = await rig(withCues(s1, [cue(0, { loop: true })]));
    sounds.scene(s1, 0);
    sounds.play(0, 1);
    sounds.speech(s1, [line(2, 4)]);
    ctx.currentTime = 1;
    sounds.pause();
    sounds.speech(s1, [line(5, 6)]);
    ctx.currentTime = 10;
    sounds.play(1, 1);
    expect([10, 11, 14, 15.5].map((t) => duck().gain.at(t))).toEqual([1, 1, 1, 1]);
  });
});

describe('LiveSounds: a line from the last run that isn’t said this time', () => {
  const line = (from: number, to: number) => ({ start: from * 1_000_000, end: to * 1_000_000 });
  const timers = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  afterEach(() => void vi.useRealTimers());

  it('ends it 0.35 s after its start when it isn’t known live, and the music comes back up', async () => {
    const { ctx, sounds, duck } = await rig(withCues(s1, [cue(0, { loop: true })]), {
      spoken: () => [{ start: 2, end: 4 }],
    });
    timers();
    sounds.scene(s1, 0);
    sounds.play(0, 1);
    expect(duck().gain.at(3)).toBe(0.4);
    // A timer that comes early changes nothing: it's checked on the audio clock.
    ctx.currentTime = 2.2;
    vi.advanceTimersByTime(2350);
    expect(duck().gain.at(3)).toBe(0.4);
    ctx.currentTime = 2.35;
    vi.advanceTimersByTime(150);
    // Up over 0.6 s from 2.35, as after a line, instead of down until 4.
    expect(duck().gain.at(2.35)).toBe(0.4);
    expect(duck().gain.at(2.65)).toBeCloseTo(0.7, 5);
    expect([2.95, 3.5, 4.5].map((t) => duck().gain.at(t))).toEqual([1, 1, 1]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps one known live near it, and waits on for the next', async () => {
    const { ctx, sounds, duck } = await rig(withCues(s1, [cue(0, { loop: true })]), {
      spoken: () => [
        { start: 2, end: 3 },
        { start: 6, end: 7 },
      ],
    });
    timers();
    sounds.scene(s1, 0);
    sounds.play(0, 1);
    // This time it comes a little later, as a listener's line may.
    ctx.currentTime = 1.95;
    sounds.speech(s1, [line(2.05, 3.05)]);
    ctx.currentTime = 2.2;
    vi.advanceTimersByTime(2200);
    expect([2.5, 3, 3.05].map((t) => duck().gain.at(t))).toEqual([0.4, 0.4, 0.4]);
    expect(duck().gain.at(3.65)).toBe(1);
    // The second line doesn't come.
    ctx.currentTime = 6.35;
    vi.advanceTimersByTime(4150);
    expect([6.35, 6.95, 7].map((t) => duck().gain.at(t))).toEqual([0.4, 1, 1]);
  });

  it('waits on the picture’s time at another speed, and not while paused', async () => {
    const { ctx, sounds, duck } = await rig(withCues(s1, [cue(0, { loop: true })]), {
      spoken: () => [{ start: 4, end: 6 }],
    });
    timers();
    sounds.scene(s1, 0);
    sounds.play(0, 2);
    // Film 2 at context 1: paused there, nothing is waited on.
    ctx.currentTime = 1;
    sounds.pause();
    expect(vi.getTimerCount()).toBe(0);
    ctx.currentTime = 10;
    sounds.play(2, 2);
    // Film 4.35 is context 11.175.
    ctx.currentTime = 11.175;
    vi.advanceTimersByTime(1175);
    expect(duck().gain.at(11.175)).toBe(0.4);
    expect(duck().gain.at(11.5)).toBe(1);
  });
});

describe('levelAt', () => {
  it('ramps in straight lines, holds at the ends, takes the later of two at one time, and is full with none', () => {
    const points = [
      [1, 0],
      [3, 1],
      [3, 0.5],
    ] as const;
    expect([0, 1, 2, 3, 9].map((t) => levelAt(points, t))).toEqual([0, 0, 0.5, 0.5, 0.5]);
    expect(levelAt([], 4)).toBe(1);
  });
});

describe('soundsNamed', () => {
  it('finds each sound a `playAudio` block names in words', () => {
    const call = (value: unknown) => ({
      kind: 'call',
      callee: { kind: 'story', name: 'playAudio' },
      args: { audioSource: value },
    });
    const program = {
      types: [
        { methods: [{ body: [call({ kind: 'text', value: 'sn1' }), call({ kind: 'var' })] }] },
      ],
    };
    expect(soundsNamed({ ...p0, program } as unknown as Production)).toEqual(['sn1']);
  });
});

describe('createSoundOut', () => {
  it('gives each track its volume, changed over 10 ms, and the speak lines their own', async () => {
    const ctx = new FakeAudioContext();
    const out = createSoundOut(MIX, ctx);
    const speech = out.track('speech') as unknown as FakeGain;
    expect(speech.destination).toBe(ctx.destination);
    expect((out.track('music') as unknown as FakeGain).gain.value).toBe(0.5);
    ctx.currentTime = 3;
    out.setMix({ ...MIX, music: 0.25 });
    expect((out.track('music') as unknown as FakeGain).gain.at(3.01)).toBe(0.25);
    expect(out.speechContext().destination).toBe(speech);
    expect(await out.decode(new Uint8Array(0))).toBeNull();
    ctx.state = 'suspended';
    out.wake();
    expect(ctx.state).toBe('running');
  });
});

describe('LiveSounds: a film with a lot of sound', () => {
  afterEach(() => void vi.useRealTimers());

  const settle = async () => {
    for (let i = 0; i < 40; i++) await Promise.resolve();
  };
  /** Three scenes of 30 s: a song that loops and carries on, two more, and a block's door. */
  const film = [
    [s1, [cue(0, { sound: 'song', loop: true, carriesOn: true, fadeOut: 1 })]],
    [s2, [cue(5, { sound: 'march' }), cue(20, { sound: 'waltz', fadeIn: 1 })]],
    [s3, [cue(2, { sound: 'song' })]],
  ] as const;
  const production = film.reduce((p, [s, cues]) => withCues(s, [...cues], p), p0);
  const scenes = film.map(([s]) => s);
  const blocks = [{ sound: 'door', start: 70, end: 71 }];

  /** Plays the film from `from`, keeping `keep` bytes. Each sound takes 40 s, about 15 MB. */
  async function playing(keep: number, more: Partial<LiveSoundsOptions> = { blocks }) {
    vi.useFakeTimers();
    const read: string[] = [];
    const bytes = (s: string) => (read.push(s), new Uint8Array(40));
    const ctx = new FakeAudioContext();
    const sounds = new LiveSounds({
      ...{ out: createSoundOut(MIX, ctx), production, lengthOf: () => 30, bytes, keep },
      ...more,
    });
    const from = async (t: number) => {
      sounds.end();
      await sounds.prepare(scenes, t);
      await settle();
      const first = Math.floor(t / 30);
      for (let i = first; i < 3; i++) sounds.scene(scenes[i]!, i * 30, 30);
      sounds.play(t, 1);
      if (!more.blocks) return;
      const door = { kind: 'sound', seq: 1, sound: 'door', start: 10e6, duration: 1e6 };
      sounds.commands(s3, [door], 60);
    };
    const on = async (seconds: number) => {
      for (let i = 0; i < seconds * 4; i++) {
        ctx.currentTime += 0.25;
        vi.advanceTimersByTime(250);
        await settle();
        for (const s of ctx.sources)
          if (s.stopsAt <= ctx.currentTime && s.onended) {
            s.onended();
            s.onended = null;
          }
      }
    };
    return { ctx, sounds, read, from, on };
  }

  it('reads each sound a little before it’s heard, and lets go of the ones before', async () => {
    const { read, from, on } = await playing(1);
    await from(0);
    expect(read).toEqual(['song']);
    await on(19);
    expect(read).toEqual(['song']);
    // The march is at 35 s.
    await on(2);
    expect(read).toEqual(['song', 'march']);
    await on(69);
    // The song comes again at 62 s: it was let go, so it's read again.
    expect(read).toEqual(['song', 'march', 'waltz', 'song', 'door']);
  });

  it('starts, stops and fades everything exactly as when all of it is kept', async () => {
    const heard = async (keep: number) => {
      const { ctx, from, on } = await playing(keep);
      await from(0);
      await on(50);
      await from(28);
      await on(65);
      return ctx.sources
        .filter((s) => s.started!.when < s.stopsAt)
        .map((s) => [
          ...[s.started, s.stopsAt, s.loop, s.loopStart, s.loopEnd],
          ctx.gains.find((g) => g.gain.events.length > 0 && g === s.destination)?.gain.events,
        ])
        .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    };
    const all = await heard(Infinity);
    expect(all.length).toBeGreaterThan(5);
    expect(await heard(1)).toEqual(all);
  });

  it('gives a sound’s memory back as it’s let go, but never while it’s heard', async () => {
    const { ctx, sounds, from, on } = await playing(1);
    const made: Float32Array[] = [];
    ctx.decodeAudioData = (data) => {
      const samples = new Float32Array(100);
      made.push(samples);
      return Promise.resolve({
        ...{ duration: data.byteLength, length: 100, numberOfChannels: 1 },
        getChannelData: () => samples,
      });
    };
    const kept = () => made.map((m) => m.length > 0);
    await from(0);
    await on(34);
    // The song plays on under the march, which starts at 35 s, for a second.
    expect(kept()).toEqual([true, true]);
    await on(1);
    expect(kept()).toEqual([true, true]);
    await on(1.5);
    // The waltz is read by now too.
    expect(kept()).toEqual([false, true, true]);
    // A jump: the song and the door are read, and the others go once their sources have stopped.
    sounds.end();
    await sounds.prepare(scenes, 62);
    await settle();
    expect(kept()).toEqual([false, true, true, true, true]);
    await on(1);
    expect(kept()).toEqual([false, false, false, true, true]);
  });

  it('keeps a film’s sounds once read, when they come to less than is kept', async () => {
    const { read, from, on } = await playing(100_000_000);
    await from(0);
    await on(80);
    await from(0);
    await from(65);
    expect(read.toSorted()).toEqual(['door', 'march', 'song', 'waltz']);
  });

  it('goes on at once after a pause, and reads what’s heard after a jump', async () => {
    const { ctx, sounds, read, from, on } = await playing(1);
    await from(0);
    await on(36);
    sounds.pause();
    await on(5);
    const before = ctx.sources.length;
    sounds.play(36, 1);
    expect(ctx.sources.length).toBeGreaterThan(before);
    read.length = 0;
    await from(63);
    expect(read).toEqual(['song', 'door']);
  });

  it('reads and keeps everything in a film that waits, so each scene’s music starts on time', async () => {
    const { ctx, sounds, read, on } = await playing(1, {});
    await sounds.prepare(scenes);
    expect(read.toSorted()).toEqual(['march', 'song', 'waltz']);
    // Each scene is known only as the viewer goes to it: the third after 40 s, then the first.
    sounds.scene(s2, 0);
    sounds.play(0, 1);
    await on(40);
    for (const [scene, cueAt] of [
      [s3, 2],
      [s1, 0],
    ] as const) {
      const at = ctx.currentTime;
      const before = ctx.sources.length;
      sounds.scene(scene, at);
      // Its source is there at once, from the file's own start.
      expect(ctx.sources.length).toBe(before + 1);
      expect(ctx.sources.at(-1)!.started).toEqual({ when: at + cueAt, offset: 0 });
      await on(20);
    }
    expect(read).toHaveLength(3);
  });

  it('gives everything’s memory back when it’s closed, once nothing is heard', async () => {
    const { ctx, sounds, from, on } = await playing(Infinity);
    const made: Float32Array[] = [];
    ctx.decodeAudioData = (data) => {
      const samples = new Float32Array(100);
      made.push(samples);
      return Promise.resolve({
        ...{ duration: data.byteLength, length: 100, numberOfChannels: 1 },
        getChannelData: () => samples,
      });
    };
    await from(0);
    await on(1);
    const kept = () => made.map((m) => m.length > 0);
    expect(kept()).toEqual([true, true, true, true]);
    sounds.dispose();
    // The song, first read, still fades out.
    expect(kept()).toEqual([true, false, false, false]);
    await on(1);
    expect(kept()).toEqual([false, false, false, false]);
  });
});
