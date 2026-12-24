import { describe, expect, it } from 'vitest';
import { IDENTITY, SCENE, micros, type StageCommand } from '@storystage/story-api';
import { Timeline, standInShape } from './timeline.ts';

/** A scene with nothing in it but its sky. */
function scene(commands: readonly StageCommand[] = []): Timeline {
  const timeline = new Timeline();
  timeline.load({ backdrop: {}, objects: [], camera: { transform: IDENTITY }, markers: [] }, () =>
    standInShape([]),
  );
  timeline.schedule(commands);
  return timeline;
}

type Asked =
  | { kind: 'atmosphere'; colour: string }
  | { kind: 'light'; from: 'above' | 'below'; colour: string }
  | { kind: 'fog'; density: number }
  | { kind: 'fade'; to: number };
const ask = (seq: number, start: number, what: Asked, seconds = 0): StageCommand =>
  ({
    seq,
    object: SCENE,
    start: micros(start),
    duration: micros(seconds),
    style: 'beginAndEndAbruptly',
    ...what,
  }) as StageCommand;

/** The same few changes over and over, one each `every` seconds, each taking `lasting`. */
const loop = (looks: readonly Asked[], every: number, until: number, lasting = 0) =>
  Array.from({ length: Math.round(until / every) }, (_, i) =>
    ask(i, i * every, looks[i % looks.length]!, lasting),
  );

const FRAME = 1 / 120;
/** The light a screen gives out for a value it's sent (WCAG's relative luminance). */
const light = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
/** What's drawn, as numbers from 0 to 1. */
function drawn(timeline: Timeline, t: number): number[] {
  timeline.seek(micros(t));
  const { atmosphere, fromAbove, fromBelow, fog } = timeline.sky();
  const parts = [atmosphere, fromAbove, fromBelow].flatMap(({ r, g, b }) => [
    0.2126 * light(r) + 0.7152 * light(g) + 0.0722 * light(b),
    0.2126 * r + 0.7152 * g + 0.0722 * b,
    Math.max(0, r - g - b),
  ]);
  return [...parts, fog, timeline.fade()];
}

/** The most times any one look turns back, by a tenth or more, within a second. */
function mostTurns(timeline: Timeline, until: number): number {
  const frames = Array.from({ length: Math.round(until / FRAME) }, (_, i) =>
    drawn(timeline, i * FRAME),
  );
  let most = 0;
  for (let k = 0; k < frames[0]!.length; k++) {
    const at: number[] = [];
    let [furthest, way] = [frames[0]![k]!, 0];
    frames.forEach((f, i) => {
      const by = f[k]! - furthest;
      if (Math.sign(by) === way) furthest = f[k]!;
      else if (Math.abs(by) >= 0.1) {
        [furthest, way] = [f[k]!, Math.sign(by)];
        at.push(i * FRAME);
      }
    });
    for (const from of at)
      most = Math.max(most, at.filter((t) => t >= from && t < from + 1 - 1e-6).length);
  }
  return most;
}

const white: Asked = { kind: 'atmosphere', colour: '#ffffff' };
const sky = (colour: string): Asked => ({ kind: 'atmosphere', colour });
const black: Asked = { kind: 'atmosphere', colour: '#000000' };
const lit: Asked = { kind: 'light', from: 'above', colour: '#ffffff' };
const unlit: Asked = { kind: 'light', from: 'above', colour: '#000000' };

describe('the limit on flashing (#1172)', () => {
  it('shows a change on its own at once, however sudden', () => {
    const night = scene([ask(1, 1, black), ask(2, 1, unlit), ask(3, 2, { kind: 'fade', to: 1 })]);
    night.seek(micros(1));
    expect(night.sky().atmosphere).toEqual({ r: 0, g: 0, b: 0 });
    expect(night.sky().fromAbove).toEqual({ r: 0, g: 0, b: 0 });
    night.seek(micros(2));
    expect(night.fade()).toBe(1);
  });

  it('shows three flashes in a second, as lightning, just as asked', () => {
    const storm = scene(loop([white, black], 0.1, 0.6));
    for (let i = 0; i < 6; i++) {
      storm.seek(micros(i * 0.1 + 0.05));
      expect(storm.sky().atmosphere.r).toBe(i % 2 ? 0 : 1);
    }
  });

  const flashing: [string, StageCommand[]][] = [
    ['the sky, 25 times a second', loop([white, black], 0.02, 4)],
    ['the sky, 5 times a second', loop([white, black], 0.1, 4)],
    ['the light', loop([lit, unlit], 0.05, 4)],
    [
      'a fade',
      loop(
        [
          { kind: 'fade', to: 1 },
          { kind: 'fade', to: 0 },
        ],
        0.04,
        4,
      ),
    ],
    [
      'fog',
      loop(
        [
          { kind: 'fog', density: 1 },
          { kind: 'fog', density: 0 },
        ],
        0.04,
        4,
      ),
    ],
    ['gradual changes', loop([white, black], 0.08, 4, 0.08)],
    ['changes cut short', loop([white, black], 0.06, 4, 0.2)],
    [
      'red and a green as bright',
      loop(
        [
          { kind: 'atmosphere', colour: '#ff0000' },
          { kind: 'atmosphere', colour: '#004c00' },
        ],
        0.05,
        4,
      ),
    ],
    // Alike in the values a screen is sent, and far apart in the light it gives out.
    ['green and grey', loop([sky('#00ff00'), sky('#b6b6b6')], 0.05, 4)],
    ['cyan and grey', loop([sky('#00ffff'), sky('#c9c9c9')], 0.05, 4)],
    ['magenta and grey', loop([sky('#ff00ff'), sky('#494949')], 0.05, 4)],
    ['near whites', loop([sky('#f4f4f4'), sky('#e2e2e2')], 0.05, 4)],
    ['a first change in two steps', [ask(900, 0, white), ...loop([sky('#606060'), black], 0.1, 4)]],
    ['sky and light by turns', loop([white, lit, black, unlit], 0.03, 4)],
  ];
  it.each(flashing)('holds a loop of %s to three flashes in any second', (_, commands) => {
    const turns = mostTurns(scene(commands), 4);
    expect(turns).toBeGreaterThan(2);
    expect(turns).toBeLessThanOrEqual(6);
  });

  it('never shows part of a change it goes on to hold (S4’s review)', () => {
    // Several looks by turns, each change a short gradual one, drawn at times between its steps.
    let seed = 3;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    const colour = () =>
      `#${Math.floor(random() * 0xffffff)
        .toString(16)
        .padStart(6, '0')}`;
    let worst = 0;
    for (let film = 0; film < 300; film++) {
      const looks = Array.from({ length: 2 + Math.floor(random() * 6) }, (): Asked => {
        const which = random();
        if (which < 0.4) return sky(colour());
        if (which < 0.8)
          return { kind: 'light', from: which < 0.6 ? 'above' : 'below', colour: colour() };
        return { kind: 'fade', to: random() };
      });
      const commands = loop(looks, 0.025 + random() * 0.005, 1.6, 0.01 + random() * 0.007);
      worst = Math.max(worst, mostTurns(scene(commands), 1.6));
    }
    expect(worst).toBeLessThanOrEqual(6);
  }, 40_000);

  it('draws a few gradual changes to the very moment', () => {
    const s = scene([ask(1, 0, white), ask(2, 1, { kind: 'fade', to: 1 }, 1)]);
    for (const t of [1.1234, 1.5071, 1.9]) {
      s.seek(micros(t));
      expect(s.fade()).toBeCloseTo(t - 1, 5);
    }
  });

  it('leaves a loop of three flashes a second or fewer alone', () => {
    const commands = loop([white, black], 1 / 6 + 0.001, 4);
    const slow = scene(commands);
    for (const [i, c] of commands.entries()) {
      slow.seek((c.start + 1000) as never);
      expect(slow.sky().atmosphere.r).toBe(i % 2 ? 0 : 1);
    }
  });

  it('leaves gradual changes there and back alone, up to two and a half flashes a second', () => {
    for (const every of [0.21, 0.5, 1]) {
      const slow = scene(loop([white, black], every, 8 * every, every));
      for (let i = 0; i < 8; i++) {
        slow.seek(micros((i + 1) * every - 0.0001));
        expect(slow.sky().atmosphere.r).toBeCloseTo(i % 2 ? 0 : 1, 1);
      }
    }
  });

  it('comes to what was last asked for once the flashing stops', () => {
    const last: Asked = { kind: 'atmosphere', colour: '#336699' };
    const s = scene([...loop([white, black], 0.03, 2), ask(900, 2, last)]);
    s.seek(micros(3));
    expect(s.sky().atmosphere.b).toBeCloseTo(0.6);
  });

  it('lets a slow fade go on while the sky is held', () => {
    const s = scene([...loop([white, black], 0.03, 3), ask(900, 1, { kind: 'fade', to: 1 }, 2)]);
    s.seek(micros(2));
    expect(s.fade()).toBeCloseTo(0.5);
  });

  it('draws the same however it got there: straight, back again, or as the program runs', () => {
    const commands = loop([white, unlit, black, lit], 0.035, 3, 0.02);
    const times = Array.from({ length: 90 }, (_, i) => i / 30 + 0.007);
    const straight = times.map((t) => drawn(scene(commands), t));
    const film = scene(commands);
    expect(times.map((t) => drawn(film, t))).toEqual(straight);
    expect([...times].reverse().map((t) => drawn(film, t))).toEqual([...straight].reverse());
    // Live, each command comes just before its time.
    const live = scene();
    let sent = 0;
    const lived = times.map((t) => {
      const due = commands.filter((c) => c.start <= micros(t));
      live.schedule(due.slice(sent));
      sent = due.length;
      return drawn(live, t);
    });
    expect(lived).toEqual(straight);
  }, 20_000);

  it('tells a program what it set, not what’s drawn', () => {
    const s = scene(loop([white, black], 0.02, 1));
    const at = micros(0.5 + 0.01);
    s.seek(at);
    const answer = s.answer({ kind: 'sceneLook', at }, () => false);
    expect(answer).toMatchObject({ value: { atmosphere: '#000000' } });
    expect(s.sky().atmosphere.r).toBeGreaterThan(-1);
  });
});
