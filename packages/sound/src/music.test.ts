import { describe, expect, it } from 'vitest';
import { withSceneCues, withSceneStop } from '@storystage/production';
import { heardMusic, stopAtEnd, type SceneLength } from './music.ts';
import { cue, s1, s2, s3, withCues } from './testing.ts';

// Where a scene's music is heard (07-ux 7.7, spec 03 2.3): moved from the studio with its tests,
// and the crossfade now falls after the next cue's start (agreed with S2 and S5, 27 Nov).

const PLAN: SceneLength = { seconds: 12, from: 'plan' };

describe('heardMusic', () => {
  it('hears a cue for its part, a second past the next cue’s start, or to the end', () => {
    // Rain plays 3.5 seconds.
    const p = withCues(s1, [cue(1), cue(3), cue(8, { loop: true })]);
    const { cues, span } = heardMusic(p, s1, PLAN);
    expect(span).toBe(12);
    expect(cues.map((c) => [c.start, c.end, c.until])).toEqual([
      [1, 4, 'next'],
      [3, 6.5, 'own'],
      [8, 12, 'scene'],
    ]);
  });

  it('draws the loops, the fades, and the crossfade from the next cue’s start', () => {
    const p = withCues(s1, [cue(0, { loop: true, fadeIn: 1, to: 2 }), cue(5, { fadeOut: 0.5 })]);
    const [first, second] = heardMusic(p, s1, PLAN).cues;
    expect(first!.end).toBe(6);
    expect(first!.loops).toEqual([2, 4]);
    expect(first!.fadeIn).toEqual([0, 1]);
    expect(first!.crossfade).toEqual([5, 6]);
    expect(first!.crossfadeIn).toBeNull();
    expect(second!.fadeOut).toEqual([8, 8.5]);
    expect(second!.crossfade).toBeNull();
    expect(second!.crossfadeIn).toEqual([5, 6]);
  });

  it('cuts a crossfade short at the cue’s own end or the scene’s', () => {
    const own = heardMusic(withCues(s1, [cue(0), cue(3)]), s1, PLAN).cues[0]!;
    expect([own.end, own.until, own.crossfade]).toEqual([3.5, 'next', [3, 3.5]]);
    const run = heardMusic(withCues(s1, [cue(1, { loop: true }), cue(11.5)]), s1, {
      seconds: 12,
      from: 'run',
    }).cues;
    expect(run[0]!.crossfade).toEqual([11.5, 12]);
    expect(run[1]!.crossfadeIn).toEqual([11.5, 12]);
  });

  it('fades a cue out at a run’s end, but not by a plan or when it carries on', () => {
    const RUN: SceneLength = { seconds: 12, from: 'run' };
    const looped = withCues(s1, [cue(1, { loop: true, fadeOut: 2 })]);
    expect(heardMusic(looped, s1, RUN).cues[0]!.fadeOut).toEqual([10, 12]);
    expect(heardMusic(looped, s1, PLAN).cues[0]!.fadeOut).toBeNull();
    const carried = withCues(s1, [cue(1, { loop: true, fadeOut: 2, carriesOn: true })]);
    expect(heardMusic(carried, s1, RUN).cues[0]!.fadeOut).toBeNull();
  });

  it('stretches the timeline to a cue past the planned length, and greys none by a plan', () => {
    const p = withCues(s1, [cue(20)]);
    const { cues, span } = heardMusic(p, s1, PLAN);
    expect(span).toBe(23.5);
    expect(cues[0]!.past).toBe(false);
  });

  it('greys a cue that starts after a run’s end, and nothing crossfades into it', () => {
    const p = withCues(s1, [cue(2), cue(20)]);
    const { cues } = heardMusic(p, s1, { seconds: 12, from: 'run' });
    expect(cues.map((c) => c.past)).toEqual([false, true]);
    expect([cues[0]!.end, cues[0]!.crossfade]).toEqual([5.5, null]);
    expect(cues[1]!.crossfadeIn).toBeNull();
  });

  it('ends nothing while a scene is still playing', () => {
    const { cues } = heardMusic(withCues(s1, [cue(2, { loop: true })]), s1, {
      seconds: Infinity,
      from: 'run',
    });
    expect([cues[0]!.end, cues[0]!.until, cues[0]!.loops]).toEqual([Infinity, 'scene', []]);
  });

  it('carries in the last cue of the scene before that carries on, a second into the first', () => {
    const p = withCues(s3, [cue(4)], withCues(s1, [cue(0), cue(2, { carriesOn: true })]));
    // Scene 2 has no music, so Rain carries through it into scene 3.
    expect(heardMusic(p, s2, PLAN).carried).toEqual({
      cue: cue(2, { carriesOn: true }),
      scene: s1,
      end: 12,
      crossfade: null,
      stop: null,
      fadeOut: null,
    });
    const into3 = heardMusic(p, s3, PLAN);
    expect(into3.carried).toMatchObject({ end: 5, crossfade: [4, 5] });
    expect(into3.cues[0]!.crossfadeIn).toEqual([4, 5]);
    expect(heardMusic(p, s1, PLAN).carried).toBeNull();
  });

  it('carries nothing past a scene whose last cue stops there', () => {
    const p = withCues(s2, [cue(0)], withCues(s1, [cue(0, { carriesOn: true })]));
    expect(heardMusic(p, s3, PLAN).carried).toBeNull();
    expect(heardMusic(p, s3, PLAN).cues).toEqual([]);
  });
});

describe('"Stop here" (workplan 11.13)', () => {
  const RUN: SceneLength = { seconds: 12, from: 'run' };
  const rain = withCues(s1, [cue(0, { loop: true, carriesOn: true })]);
  const stopped = (at: number, fadeOut = 1, p = rain, scene = s2) =>
    withSceneStop(p, scene, 'music', { at, fadeOut });

  it('ends what is carried in, with its fade, by a plan and by a run', () => {
    for (const length of [PLAN, RUN])
      expect(heardMusic(stopped(4), s2, length)).toMatchObject({
        carried: { end: 4, fadeOut: [3, 4], stop: { at: 4 }, crossfade: null },
        idleStop: null,
      });
  });

  it('starts a fade longer than there is room for at the scene’s start', () => {
    expect(heardMusic(stopped(0.4), s2, RUN).carried!.fadeOut).toEqual([0, 0.4]);
  });

  it('keeps it silent in the scenes after, until another cue starts', () => {
    expect(heardMusic(stopped(4), s3, RUN).carried).toBeNull();
    const again = withCues(s2, [cue(6, { carriesOn: true })], stopped(4));
    expect(heardMusic(again, s3, RUN).carried!.scene).toBe(s2);
    // Silence between the stop and the scene's own cue, so nothing crossfades.
    const here = heardMusic(again, s2, RUN);
    expect([here.carried!.end, here.cues[0]!.crossfadeIn]).toEqual([4, null]);
  });

  it('counts at the scene’s end when a run ends before it', () => {
    const p = stopped(30);
    expect(heardMusic(p, s2, RUN).carried).toMatchObject({ end: 12, fadeOut: [11, 12] });
    expect(heardMusic(p, s3, RUN).carried).toBeNull();
    // By a plan, the timeline stretches to show it.
    expect(heardMusic(p, s2, PLAN).span).toBe(30);
    // The timeline is no longer for it, and the time it was given is kept.
    expect(heardMusic(p, s2, RUN)).toMatchObject({ span: 12, carried: { stop: { at: 30 } } });
  });

  it('at 0 fades it out at the end of the scene before, by the stop’s own fade', () => {
    const p = stopped(0);
    expect(heardMusic(p, s2, RUN).carried).toMatchObject({ end: 0, fadeOut: null });
    expect(heardMusic(p, s1, RUN).cues[0]).toMatchObject({ end: 12, fadeOut: [11, 12] });
    // By a plan, the end isn't known yet.
    expect(heardMusic(p, s1, PLAN).cues[0]!.fadeOut).toBeNull();
    expect(stopAtEnd(p, s2)).toBeNull();
    // One carried right through a scene fades out at that scene's end.
    expect(heardMusic(stopped(0, 1, rain, s3), s2, RUN).carried!.fadeOut).toEqual([11, 12]);
  });

  it('leaves alone a cue that ends by itself, or that doesn’t carry on', () => {
    const short = withCues(s1, [cue(0, { carriesOn: true })]);
    expect(heardMusic(stopped(0, 1, short), s1, RUN).cues[0]!.fadeOut).toBeNull();
    const stays = withCues(s1, [cue(0, { loop: true })]);
    expect(heardMusic(stopped(0, 1, stays), s1, RUN).cues[0]!.fadeOut).toBeNull();
  });

  it('does nothing, and says why, with nothing carried in or after the scene’s own cue', () => {
    expect(heardMusic(stopped(4, 1, withCues(s1, [])), s2, RUN).idleStop).toMatchObject({
      why: 'nothing',
    });
    const after = withCues(s2, [cue(2)], stopped(4));
    expect(heardMusic(after, s2, RUN)).toMatchObject({
      carried: { stop: null, crossfade: [2, 3] },
      idleStop: { why: 'after' },
    });
  });

  it('is for its own line alone', () => {
    const both = withSceneCues(rain, s1, 'background', [cue(0, { loop: true, carriesOn: true })]);
    const p = withSceneStop(both, s2, 'background', { at: 4, fadeOut: 1 });
    expect(heardMusic(p, s2, RUN).carried!.end).toBe(12);
    expect(heardMusic(p, s2, RUN, 'background').carried!.end).toBe(4);
    expect(heardMusic(p, s3, RUN).carried).not.toBeNull();
    expect(heardMusic(p, s3, RUN, 'background').carried).toBeNull();
  });
});
