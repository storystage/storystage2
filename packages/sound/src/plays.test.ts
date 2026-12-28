import { withSceneCues, withSceneStop } from '@storystage/production';
import { describe, expect, it } from 'vitest';
import { heardMusic } from './music.ts';
import { musicPlays, type MusicPlay } from './plays.ts';
import { cue, p0, s1, s2, s3, withCues } from './testing.ts';

// The film's music as it plays (spec 03 2.3), by the rules agreed with S2 and S5 on 27 Nov.

const levelAt = (play: MusicPlay, t: number): number => {
  const g = play.gain;
  if (t <= g[0]![0]) return g[0]![1];
  for (let i = 1; i < g.length; i++) {
    const [t1, v1] = g[i]!;
    const [t0, v0] = g[i - 1]!;
    if (t <= t1) return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
  }
  return g[g.length - 1]![1];
};
const none = () => {
  throw new Error('No earlier scene should be asked for.');
};

describe('musicPlays', () => {
  it('starts a later cue where it was put, and fades the one before out under it', () => {
    const p = withCues(s1, [cue(1), cue(3)]);
    const [a, b] = musicPlays(p, [{ scene: s1, start: 10, length: 12 }], none);
    // Rain's trim starts 2 seconds into its file.
    expect(a).toMatchObject({ scene: s1, index: 0, sound: 'sn1', start: 11, end: 14 });
    expect(a).toMatchObject({ offset: 2, from: 2, to: 5.5, loop: false });
    expect(b).toMatchObject({ index: 1, start: 13, end: 16.5, offset: 2 });
    expect(a!.gain.slice(0, 2)).toEqual([
      [11, 1],
      [13, 1],
    ]);
    expect(a!.gain.at(-1)).toEqual([14, 0]);
    expect(b!.gain[0]).toEqual([13, 0]);
    // Equal power: the two together never dip.
    for (const t of [13.25, 13.5, 13.75])
      expect(levelAt(a!, t) ** 2 + levelAt(b!, t) ** 2).toBeCloseTo(1, 2);
    expect(a!.gain.filter(([t]) => t >= 13 && t <= 14)).toHaveLength(9);
  });

  it('ramps a cue stopped at full loudness down over 10 ms, and a fade in a straight line', () => {
    const p = withCues(s1, [cue(0, { fadeIn: 1, fadeOut: 0.5, volume: 0.5 }), cue(6)]);
    const [faded, cut] = musicPlays(p, [{ scene: s1, start: 0, length: 8 }], none);
    expect(faded!.gain).toEqual([
      [0, 0],
      [1, 0.5],
      [3, 0.5],
      [3.5, 0],
    ]);
    // Its own end at 9.5 is past the scene's.
    expect(cut!.end).toBe(8);
    expect(cut!.gain).toEqual([
      [6, 1],
      [7.99, 1],
      [8, 0],
    ]);
  });

  it('fades a cue out wherever it stops, unless a crossfade takes it (the owner’s choice)', () => {
    const p = withCues(s1, [cue(1, { loop: true, fadeOut: 2 })]);
    const [looped] = musicPlays(p, [{ scene: s1, start: 0, length: 12 }], none);
    // Faded to silence, so it needs no 10 ms ramp.
    expect(looped!.gain).toEqual([
      [1, 1],
      [10, 1],
      [12, 0],
    ]);
    const carried = withCues(s1, [cue(2, { loop: true, carriesOn: true, fadeOut: 3 })]);
    const film = [
      { scene: s1, start: 0, length: 12 },
      { scene: s2, start: 12, length: 8 },
    ];
    expect(musicPlays(carried, film, none)[0]!.gain.slice(-2)).toEqual([
      [17, 1],
      [20, 0],
    ]);
    const taken = withCues(s1, [cue(0, { loop: true, fadeOut: 2 }), cue(5)]);
    const [a] = musicPlays(taken, [{ scene: s1, start: 0, length: 12 }], none);
    expect(a!.end).toBe(6);
    expect(a!.gain.filter(([, level]) => level === 1).map(([t]) => t)).toEqual([0, 5]);
  });

  it('fades by the last whole run’s length while the scene plays, and not a cue carrying on', () => {
    const p = withCues(s1, [cue(0, { loop: true, fadeOut: 2 })]);
    const [live] = musicPlays(p, [{ scene: s1, start: 0, length: Infinity, expected: 8 }], none);
    expect(live!.end).toBe(Infinity);
    expect(live!.gain).toEqual([
      [0, 1],
      [6, 1],
      [8, 0],
    ]);
    const on = withCues(s1, [cue(0, { loop: true, fadeOut: 2, carriesOn: true })]);
    const [carrying] = musicPlays(
      on,
      [{ scene: s1, start: 0, length: Infinity, expected: 8 }],
      none,
    );
    expect(carrying!.gain).toEqual([[0, 1]]);
  });

  it('loops its part until the scene ends, and plays no cue that starts after it', () => {
    const p = withCues(s1, [cue(1, { loop: true, from: 1, to: 2 }), cue(20)]);
    const plays = musicPlays(p, [{ scene: s1, start: 0, length: 12 }], none);
    expect(plays).toHaveLength(1);
    expect(plays[0]).toMatchObject({ start: 1, end: 12, offset: 3, from: 3, to: 4, loop: true });
  });

  it('carries a cue on over the cuts until another starts, and crossfades there', () => {
    const p = withCues(s3, [cue(4)], withCues(s1, [cue(2, { loop: true, carriesOn: true })]));
    const film = [
      { scene: s1, start: 0, length: 12 },
      { scene: s2, start: 12, length: 8 },
      { scene: s3, start: 20, length: 10 },
    ];
    const [rain, next] = musicPlays(p, film, none);
    expect(rain).toMatchObject({ scene: s1, index: 0, start: 2, end: 25 });
    expect(next).toMatchObject({ scene: s3, index: 0, start: 24, end: 27.5 });
    expect(levelAt(rain!, 24.5) ** 2 + levelAt(next!, 24.5) ** 2).toBeCloseTo(1, 2);
  });

  it('stops a cue that carries on at the film’s end, without a click', () => {
    const p = withCues(s1, [cue(2, { loop: true, carriesOn: true })]);
    const [rain] = musicPlays(
      p,
      [
        { scene: s1, start: 0, length: 12 },
        { scene: s2, start: 12, length: 8 },
      ],
      none,
    );
    expect(rain!.end).toBe(20);
    expect(rain!.gain.slice(-2)).toEqual([
      [19.99, 1],
      [20, 0],
    ]);
  });

  it('carries a cue into one scene’s Rehearse from where the earlier scenes leave it', () => {
    const p = withCues(s3, [cue(4)], withCues(s1, [cue(2, { loop: true, carriesOn: true })]));
    const lengths = { [s1]: 12, [s2]: 8 } as Record<string, number>;
    const [rain, next] = musicPlays(
      p,
      [{ scene: s3, start: 30, length: Infinity }],
      (s) => lengths[s]!,
    );
    // Rain started 18 seconds before scene 3, so its 3.5-second loop is half a second in.
    expect(rain).toMatchObject({ scene: s1, index: 0, start: 30, end: 35, offset: 2.5 });
    expect(rain!.gain[0]).toEqual([30, 1]);
    // While the scene plays, its own cues stop only by themselves.
    expect(next).toMatchObject({ start: 34, end: 37.5 });
  });

  it('carries in nothing that ended by itself, or never started, before the scene', () => {
    const ended = withCues(s1, [cue(10, { carriesOn: true })]);
    const lengths = { [s1]: 12, [s2]: 8 } as Record<string, number>;
    expect(musicPlays(ended, [{ scene: s3, start: 0, length: 10 }], (s) => lengths[s]!)).toEqual(
      [],
    );
    const unheard = withCues(s1, [cue(2, { loop: true, carriesOn: true })]);
    expect(musicPlays(unheard, [{ scene: s2, start: 0, length: 5 }], () => 1)).toEqual([]);
  });

  it('leaves a scene still playing with no end, and places a sound the film hasn’t got', () => {
    const p = withCues(s1, [cue(0, { sound: 'kenney/gone', loop: true, from: 0.5, to: 1 })]);
    const [gone] = musicPlays(p, [{ scene: s1, start: 0, length: Infinity }], none);
    expect(gone).toMatchObject({ sound: 'kenney/gone', end: Infinity, from: 0.5, to: 1 });
    expect(gone!.gain).toEqual([[0, 1]]);
    expect(musicPlays(p0, [], none)).toEqual([]);
  });
});

// Three scenes of 12, 8 and 10 seconds, one after another.
const film3 = [
  { scene: s1, start: 0, length: 12 },
  { scene: s2, start: 12, length: 8 },
  { scene: s3, start: 20, length: 10 },
];
const rainOn = (more = {}) => withCues(s1, [cue(2, { loop: true, carriesOn: true, ...more })]);

describe('musicPlays: "Stop here" (workplan 11.13)', () => {
  it('ends what carries on at the stop, over the stop’s fade, and in the scenes after', () => {
    const p = withSceneStop(rainOn({ fadeOut: 4 }), s2, 'music', { at: 5, fadeOut: 2 });
    const plays = musicPlays(p, film3, none);
    expect(plays).toHaveLength(1);
    expect(plays[0]!.end).toBe(17);
    expect(plays[0]!.gain).toEqual([
      [2, 1],
      [15, 1],
      [17, 0],
    ]);
  });

  it('starts a fade longer than the stop’s time at the scene’s start', () => {
    const p = withSceneStop(rainOn(), s2, 'music', { at: 1, fadeOut: 3 });
    expect(musicPlays(p, film3, none)[0]!.gain).toEqual([
      [2, 1],
      [12, 1],
      [13, 0],
    ]);
  });

  it('stops without a click where there’s no fade', () => {
    const p = withSceneStop(rainOn(), s2, 'music', { at: 5, fadeOut: 0 });
    expect(musicPlays(p, film3, none)[0]!.gain).toEqual([
      [2, 1],
      [16.99, 1],
      [17, 0],
    ]);
  });

  it('at 0, fades out at the end of the scene before, over the stop’s own fade', () => {
    const p = withSceneStop(rainOn({ fadeOut: 4 }), s3, 'music', { at: 0, fadeOut: 1 });
    const [rain] = musicPlays(p, film3, none);
    expect(rain!.end).toBe(20);
    expect(rain!.gain.slice(-2)).toEqual([
      [19, 1],
      [20, 0],
    ]);
    // Rehearsing the scene before it alone, live: by its last whole run's end.
    const [alone] = musicPlays(
      p,
      [{ scene: s2, start: 0, length: Infinity, expected: 8 }],
      () => 12,
    );
    expect(alone).toMatchObject({ start: 0, end: Infinity });
    expect(alone!.gain.slice(-2)).toEqual([
      [7, 1],
      [8, 0],
    ]);
    // And the scene itself has nothing.
    expect(musicPlays(p, [film3[2]!], () => 10)).toEqual([]);
  });

  it('at 0, stops at the cut when the film jumps there from another scene', () => {
    // Scene 3 is silent, and scene 1 goes straight to it, so nothing faded at scene 1's end.
    const p = withSceneStop(rainOn(), s3, 'music', { at: 0, fadeOut: 1 });
    const jump = [film3[0]!, { scene: s3, start: 12, length: 10 }];
    const [rain] = musicPlays(p, jump, none);
    expect(rain!.end).toBe(12);
    expect(rain!.gain.slice(-2)).toEqual([
      [11.99, 1],
      [12, 0],
    ]);
  });

  it('counts a stop after the scene’s end at the end', () => {
    const p = withSceneStop(rainOn(), s2, 'music', { at: 30, fadeOut: 1 });
    const [rain] = musicPlays(p, film3, none);
    expect(rain!.end).toBe(20);
    expect(rain!.gain.at(-1)).toEqual([20, 0]);
  });

  it('works on what’s carried into a scene rehearsed alone', () => {
    const p = withSceneStop(rainOn(), s2, 'music', { at: 5, fadeOut: 2 });
    const [rain] = musicPlays(p, [{ scene: s2, start: 0, length: Infinity }], () => 12);
    expect(rain).toMatchObject({ scene: s1, start: 0, end: 5 });
    expect(rain!.gain).toEqual([
      [0, 1],
      [3, 1],
      [5, 0],
    ]);
  });

  it('does nothing after the scene’s own cue has taken over, or to that cue', () => {
    const p = withCues(s2, [cue(1, { loop: true, carriesOn: true })], rainOn());
    const stopped = withSceneStop(p, s2, 'music', { at: 5, fadeOut: 2 });
    expect(musicPlays(stopped, film3, none)).toEqual(musicPlays(p, film3, none));
  });

  it('comes before a cue of the scene’s own that starts later, or at the same moment', () => {
    for (const start of [5, 7]) {
      const p = withSceneStop(withCues(s2, [cue(start)], rainOn()), s2, 'music', {
        at: 5,
        fadeOut: 2,
      });
      const [rain, own] = musicPlays(p, film3, none);
      expect(rain!.end).toBe(17);
      expect(rain!.gain.at(-2)).toEqual([15, 1]);
      // It comes in at its full loudness: nothing to crossfade with.
      expect(own!.gain[0]).toEqual([12 + start, 1]);
    }
  });
});

describe('musicPlays: background sounds (workplan 11.13)', () => {
  it('plays their line by itself, by the same rules, and never fades the music', () => {
    const music = withCues(s1, [cue(0), cue(5)]);
    const p = withSceneStop(
      withSceneCues(music, s1, 'background', [cue(2, { loop: true, carriesOn: true })]),
      s2,
      'background',
      { at: 4, fadeOut: 1 },
    );
    expect(musicPlays(p, film3, none)).toEqual(musicPlays(music, film3, none));
    const [rain, ...rest] = musicPlays(p, film3, none, 'background');
    expect(rest).toEqual([]);
    expect(rain).toMatchObject({ scene: s1, index: 0, start: 2, end: 16, loop: true });
    // And its stop doesn't stop music that carries on.
    const both = withSceneCues(p, s1, 'music', [cue(1, { loop: true, carriesOn: true })]);
    expect(musicPlays(both, film3, none)[0]!.end).toBe(30);
  });
});

describe('musicPlays and the Sound view (heardMusic)', () => {
  // Every mix of these over three scenes, on either line: what's drawn is what plays.
  const cues = [
    [],
    [cue(1, { loop: true, carriesOn: true, fadeOut: 3 })],
    [cue(3)],
    [cue(0, { loop: true, fadeOut: 1 }), cue(6, { loop: true, carriesOn: true })],
  ];
  const stops = [null, { at: 0, fadeOut: 1 }, { at: 3, fadeOut: 0.5 }, { at: 40, fadeOut: 2 }];

  it.each(['music', 'background'] as const)('agree on where %s stops and fades', (line) => {
    let compared = 0;
    for (const a of cues)
      for (const b of cues)
        for (const c of cues)
          for (const second of stops)
            for (const third of stops) {
              let p = p0;
              for (const [scene, own] of [
                [s1, a],
                [s2, b],
                [s3, c],
              ] as const)
                p = withSceneCues(p, scene, line, own);
              p = withSceneStop(withSceneStop(p, s2, line, second), s3, line, third);
              const plays = musicPlays(p, film3, none, line);
              for (const { scene, start, length } of film3) {
                const heard = heardMusic(p, scene, { seconds: length, from: 'run' }, line);
                const drawn = heard.cues.map((h) => ({ ...h, from: scene }));
                const { carried } = heard;
                const all = carried
                  ? [...drawn, { ...carried, from: carried.scene, index: -1, start: 0 }]
                  : drawn;
                for (const h of all) {
                  const own = plays.filter((x) => x.scene === h.from);
                  const play = h.index < 0 ? own.at(-1) : own.find((x) => x.index === h.index);
                  const end = Math.min(play?.end ?? start, start + length);
                  expect(Math.max(0, end - start)).toBeCloseTo(h.end, 6);
                  if (h.fadeOut) {
                    const [from, to] = h.fadeOut;
                    if (from > h.start)
                      expect(levelAt(play!, start + from)).toBeCloseTo(h.cue.volume, 6);
                    expect(levelAt(play!, start + to)).toBeCloseTo(0, 6);
                    expect(levelAt(play!, start + (from + to) / 2)).toBeCloseTo(0.5, 6);
                  }
                  compared++;
                }
              }
            }
    expect(compared).toBeGreaterThan(1000);
  });
});
