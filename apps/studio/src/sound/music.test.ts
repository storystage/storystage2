import {
  exampleProduction,
  SOUND_LIMITS,
  withSceneCues,
  withSceneMusic,
  withSceneStop,
  withSound,
  type MusicCue,
  type Production,
  type SceneId,
} from '@storystage/production';
import { describe, expect, it } from 'vitest';
import {
  addCue,
  changeCue,
  cueFor,
  dragCue,
  latestStop,
  putStop,
  removeCue,
  rulerStep,
  shelfCueSound,
  soundOf,
  toBackground,
} from './music.ts';
import { RAIN, SHELF_WAVES } from './testing.ts';

// The music timeline's cue changes (07-ux 7.7). Where each cue is heard is @storystage/sound's.

const p0 = withSound(exampleProduction(), RAIN);
const s1 = p0.manifest.runningOrder[0]!.scene;

const cue = (start: number, more: Partial<MusicCue> = {}): MusicCue => ({
  ...cueFor(RAIN, start),
  ...more,
});
const withCues = (scene: SceneId, cues: MusicCue[], p: Production = p0) =>
  withSceneMusic(p, scene, cues);

describe('the cue changes', () => {
  it('adds the whole trimmed sound at the playhead, at full volume, no fades or loop', () => {
    const added = addCue(p0, s1, RAIN, 4);
    if (!added.ok) throw new Error(added.reason);
    expect(added.production.scenes.find((s) => s.id === s1)!.music).toEqual([
      {
        sound: 'sn1',
        start: 4,
        from: 0,
        to: 3.5,
        fadeIn: 0,
        fadeOut: 0,
        loop: false,
        volume: 1,
        carriesOn: false,
      },
    ]);
    expect(added.index).toBe(0);
  });

  it('refuses a second cue at the same time, and a 21st', () => {
    const p = withCues(s1, [cue(4)]);
    expect(addCue(p, s1, RAIN, 4)).toEqual({ ok: false, reason: 'taken', at: 4 });
    const full = withCues(
      s1,
      Array.from({ length: SOUND_LIMITS.cues }, (_, i) => cue(i)),
    );
    expect(addCue(full, s1, RAIN, 30)).toEqual({ ok: false, reason: 'full' });
  });

  it('moves a cue and follows it into its new place in start order', () => {
    const p = withCues(s1, [cue(1), cue(5)]);
    const moved = changeCue(p, s1, 0, { start: 7 });
    if (!moved.ok) throw new Error(moved.reason);
    expect(moved.production.scenes.find((s) => s.id === s1)!.music!.map((c) => c.start)).toEqual([
      5, 7,
    ]);
    expect(moved.index).toBe(1);
    expect(changeCue(p, s1, 0, { start: 5 })).toEqual({ ok: false, reason: 'taken', at: 5 });
  });

  it('keeps the part played inside the sound, and the fades inside the part', () => {
    const p = withCues(s1, [cue(0)]);
    const music = (r: ReturnType<typeof changeCue>) =>
      r.ok ? r.production.scenes.find((s) => s.id === s1)!.music![0]! : null;
    expect(music(changeCue(p, s1, 0, { to: 9 }))?.to).toBe(3.5);
    expect(music(changeCue(p, s1, 0, { from: 3.5 }))?.from).toBe(3.4);
    expect(music(changeCue(p, s1, 0, { fadeIn: 2, fadeOut: 2 }))).toMatchObject({
      fadeIn: 2,
      fadeOut: 1.5,
    });
    expect(music(changeCue(p, s1, 0, { start: -3 }))?.start).toBe(0);
    expect(music(changeCue(p, s1, 0, { volume: 1.5 }))?.volume).toBe(1);
  });

  it('removes a cue, and the scene’s music with its last', () => {
    const p = withCues(s1, [cue(1)]);
    expect(removeCue(p, s1, 0).scenes.find((s) => s.id === s1)!.music).toBeUndefined();
  });
});

describe('dragCue', () => {
  const music = (r: ReturnType<typeof dragCue>) =>
    r.ok ? r.production.scenes.find((s) => s.id === s1)!.music![r.index]! : null;

  it('moves a bar by the seconds dragged, to a tenth, never before 0', () => {
    const p = withCues(s1, [cue(2)]);
    expect(music(dragCue(p, s1, 0, 'move', 1.04))?.start).toBe(3);
    expect(music(dragCue(p, s1, 0, 'move', -5))?.start).toBe(0);
  });

  it('refuses a bar dragged onto another cue’s start', () => {
    const p = withCues(s1, [cue(2), cue(4)]);
    expect(dragCue(p, s1, 0, 'move', 2)).toEqual({ ok: false, reason: 'taken', at: 4 });
  });

  it('moves the start with Play from, so what’s left is heard where it was', () => {
    const p = withCues(s1, [cue(2, { from: 1 })]);
    expect(music(dragCue(p, s1, 0, 'from', 0.5))).toMatchObject({ start: 2.5, from: 1.5 });
    // Back, as far as the sound or the scene allows.
    expect(music(dragCue(p, s1, 0, 'from', -3))).toMatchObject({ start: 1, from: 0 });
    expect(music(dragCue(withCues(s1, [cue(0.5, { from: 1 })]), s1, 0, 'from', -3))).toMatchObject({
      start: 0,
      from: 0.5,
    });
    // Forward, leaving at least a tenth.
    expect(music(dragCue(p, s1, 0, 'from', 9))).toMatchObject({ start: 4.4, from: 3.4 });
  });

  it('moves Play to alone, inside the trimmed sound', () => {
    const p = withCues(s1, [cue(2)]);
    expect(music(dragCue(p, s1, 0, 'to', -1))).toMatchObject({ start: 2, from: 0, to: 2.5 });
    expect(music(dragCue(p, s1, 0, 'to', 4))?.to).toBe(3.5);
  });

  it('lengthens a fade in by a corner dragged right, and a fade out by one dragged left', () => {
    const p = withCues(s1, [cue(0, { fadeIn: 1, fadeOut: 1 })]);
    expect(music(dragCue(p, s1, 0, 'fadeIn', 0.5))?.fadeIn).toBe(1.5);
    expect(music(dragCue(p, s1, 0, 'fadeOut', -0.5))?.fadeOut).toBe(1.5);
    expect(music(dragCue(p, s1, 0, 'fadeIn', -3))?.fadeIn).toBe(0);
    // The one dragged keeps its length; the other gives way.
    expect(music(dragCue(p, s1, 0, 'fadeOut', -9))).toMatchObject({ fadeIn: 0, fadeOut: 3.5 });
  });
});

describe('rulerStep', () => {
  it('labels the ruler at a step at least 48 px apart', () => {
    expect(rulerStep(80)).toBe(1);
    expect(rulerStep(20)).toBe(5);
    expect(rulerStep(4)).toBe(15);
  });
});

describe('a shelf sound as music (spec 17 section 2b)', () => {
  const shelf = (id: string) => (id === SHELF_WAVES.id ? SHELF_WAVES : undefined);

  it('plays whole, from 0 to its length, named as the shelf names it', () => {
    const added = addCue(p0, s1, shelfCueSound(SHELF_WAVES), 2);
    if (!added.ok) throw new Error('not added');
    const cue = added.production.scenes.find((s) => s.id === s1)!.music![0]!;
    expect(cue).toMatchObject({ sound: SHELF_WAVES.id, start: 2, from: 0, to: 30 });
    expect(soundOf(added.production, cue, shelf)).toEqual({
      id: SHELF_WAVES.id,
      label: 'Waves',
      trim: { start: 0, end: 30 },
    });
    // The film's own sounds come first; one neither has is nothing.
    expect(soundOf(p0, cueFor(RAIN, 0), shelf)?.label).toBe('Rain');
    expect(soundOf(p0, { ...cue, sound: 'kenney/Music/gone' }, shelf)).toBeNull();
  });

  it('keeps a shelf cue within its file', () => {
    const added = addCue(p0, s1, shelfCueSound(SHELF_WAVES), 0);
    if (!added.ok) throw new Error('not added');
    const longer = changeCue(added.production, s1, 0, { to: 45 }, shelf);
    if (!longer.ok) throw new Error('not changed');
    expect(longer.production.scenes.find((s) => s.id === s1)!.music![0]!.to).toBe(30);
    const dragged = dragCue(added.production, s1, 0, 'to', 20, shelf);
    if (!dragged.ok) throw new Error('not dragged');
    expect(dragged.production.scenes.find((s) => s.id === s1)!.music![0]!.to).toBe(30);
  });
});

describe('background sounds (workplan 11.13)', () => {
  const [, s2, s3] = p0.manifest.runningOrder.map((r) => r.scene) as [SceneId, SceneId, SceneId];
  const of = (p: Production, scene: SceneId) => p.scenes.find((s) => s.id === scene)!;
  const LONG = { ...RAIN, trim: { start: 0, end: 10 } };
  const RUN = { seconds: 12.34, from: 'run' } as const;

  it('adds one that loops and fades out over a second, beside the music', () => {
    const music = withCues(s1, [cue(4)]);
    // Music at the same time doesn't matter.
    const added = addCue(music, s1, RAIN, 4, 'background');
    if (!added.ok) throw new Error(added.reason);
    expect(of(added.production, s1).background).toEqual([cue(4, { loop: true, fadeOut: 1 })]);
    expect(of(added.production, s1).music).toEqual([cue(4)]);
    expect(addCue(added.production, s1, RAIN, 4, 'background')).toMatchObject({ reason: 'taken' });
    const short = { ...RAIN, trim: { start: 0, end: 0.4 } };
    expect(cueFor(short, 0, 'background').fadeOut).toBe(0.4);
    expect(cueFor(LONG, 0).loop).toBe(false);
  });

  it('changes, drags and removes on its own line', () => {
    const p = withSceneCues(withCues(s1, [cue(1)]), s1, 'background', [cue(2), cue(6)]);
    const on = (c: ReturnType<typeof changeCue>) => (c.ok ? of(c.production, s1) : null);
    expect(on(changeCue(p, s1, 1, { volume: 0.5 }, undefined, 'background'))).toMatchObject({
      music: [cue(1)],
      background: [cue(2), cue(6, { volume: 0.5 })],
    });
    expect(on(dragCue(p, s1, 0, 'move', 1, undefined, 'background'))!.background![0]!.start).toBe(
      3,
    );
    const gone = of(removeCue(p, s1, 0, 'background'), s1);
    expect([gone.music!.length, gone.background!.length]).toEqual([1, 1]);
  });

  it('puts a stop, faded over a second, no later than the run or the scene’s own cue', () => {
    expect(of(putStop(p0, s2, RUN, 'music', { at: 4.04 }), s2).musicStop).toEqual({
      at: 4,
      fadeOut: 1,
    });
    expect(latestStop(p0, s2, RUN, 'music')).toBe(12.3);
    expect(latestStop(p0, s2, { seconds: 5, from: 'plan' }, 'music')).toBe(600);
    const own = withCues(s2, [cue(3)]);
    expect(of(putStop(own, s2, RUN, 'music', { at: 9 }), s2).musicStop!.at).toBe(3);
    expect(of(putStop(own, s2, RUN, 'background', { at: 9 }), s2).backgroundStop!.at).toBe(9);
    // The fade is kept when only the time changes.
    const slow = putStop(p0, s2, RUN, 'music', { at: 5, fadeOut: 3 });
    expect(of(putStop(slow, s2, RUN, 'music', { at: 2 }), s2).musicStop).toEqual({
      at: 2,
      fadeOut: 3,
    });
  });

  describe('moving music to Background sound', () => {
    const rain = cue(0, { loop: true, volume: 0.6, carriesOn: true });
    const moved = (p: Production, index = 0, scene = s1) => {
      const m = toBackground(p, scene, index);
      if (!m.ok) throw new Error(m.reason);
      return m.production;
    };

    it('keeps its time and how it plays', () => {
      const p = moved(withCues(s1, [cue(2, { volume: 0.6 }), cue(5)]));
      expect(of(p, s1).background).toEqual([cue(2, { volume: 0.6 })]);
      expect(of(p, s1).music).toEqual([cue(5)]);
    });

    it('is refused where a background sound starts then', () => {
      const p = withSceneCues(withCues(s1, [cue(2)]), s1, 'background', [cue(2)]);
      expect(toBackground(p, s1, 0)).toEqual({ ok: false, reason: 'taken', at: 2 });
    });

    it('takes the stop that silences it in a later scene', () => {
      const p = moved(withSceneStop(withCues(s1, [rain]), s3, 'music', { at: 4, fadeOut: 2 }));
      expect(of(p, s3).backgroundStop).toEqual({ at: 4, fadeOut: 2 });
      expect(of(p, s3).musicStop).toBeUndefined();
    });

    it('leaves a stop for a different piece of music in between', () => {
      const between = withCues(s2, [cue(1, { carriesOn: true })], withCues(s1, [rain]));
      const p = moved(withSceneStop(between, s3, 'music', { at: 4, fadeOut: 2 }));
      expect(of(p, s3).musicStop).toEqual({ at: 4, fadeOut: 2 });
      expect(of(p, s3).backgroundStop).toBeUndefined();
    });

    it('leaves a stop the later scene’s own music starts before', () => {
      const own = withCues(s2, [cue(1)], withCues(s1, [rain]));
      const p = moved(withSceneStop(own, s2, 'music', { at: 4, fadeOut: 2 }));
      expect(of(p, s2).backgroundStop).toBeUndefined();
    });

    it('keeps the music’s stop too when earlier music now carries on to it', () => {
      const tune = cue(0, { loop: true, carriesOn: true });
      const both = withCues(s2, [rain], withCues(s1, [tune]));
      const p = moved(withSceneStop(both, s3, 'music', { at: 4, fadeOut: 2 }), 0, s2);
      expect(of(p, s3)).toMatchObject({
        musicStop: { at: 4, fadeOut: 2 },
        backgroundStop: { at: 4, fadeOut: 2 },
      });
    });

    it('never replaces a stop the background sounds have', () => {
      let p = withSceneStop(withCues(s1, [rain]), s2, 'music', { at: 4, fadeOut: 2 });
      p = moved(withSceneStop(p, s2, 'background', { at: 1, fadeOut: 0 }));
      expect(of(p, s2).backgroundStop).toEqual({ at: 1, fadeOut: 0 });
      expect(of(p, s2).musicStop).toEqual({ at: 4, fadeOut: 2 });
    });
  });
});
