import {
  CAMERA,
  EFFECTS,
  EFFECT_LINGERS,
  IDENTITY,
  SCENE,
  WEATHERS,
  backstageId,
  jointName,
  micros,
  objectId,
  type Effect,
  type SceneSetup,
  type StageCommand,
  type WeatherKind,
} from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { IDENTITY_Q, axisTurns, mul, v } from './math.ts';
import {
  EFFECT_MOST,
  Particles,
  SCENE_MOST,
  SHAPES,
  STRIDE,
  WEATHER_MOST,
  drawParticles,
  fromTheSky,
  type ParticleView,
} from './particles.ts';
import { cmd } from './testing/conformance.ts';
import { Timeline, type Shape } from './timeline.ts';

const wizard = objectId('wizard');
const cart = objectId('cart');
const neck = jointName('neck');
const head = jointName('head');
const shape: Shape = {
  joints: [neck, head],
  box: { min: v(-0.5, 0, -0.5), max: v(0.5, 2, 0.5) },
  jointPlaces: new Map([
    [neck, v(0, 1.5, 0)],
    [head, v(0, 1.8, 0)],
  ]),
};
const scene = (over: object = {}): SceneSetup => ({
  backdrop: {},
  objects: [
    { id: wizard, model: { standIn: 'w' }, class: 'Quadruped', transform: IDENTITY, ...over },
    { id: cart, model: { standIn: 'c' }, class: 'Transport', transform: IDENTITY },
  ],
  camera: { transform: IDENTITY },
  markers: [],
});
const timeline = (setup = scene()) => {
  const t = new Timeline();
  t.load(setup, () => shape);
  return t;
};
const VIEW: ParticleView = {
  position: v(0, 1.5, -6),
  rotation: IDENTITY_Q,
  angle: 0.5,
  aspect: 16 / 9,
};
const effect = (e: Effect, start = 0, seconds = 0.5, more: object = {}) =>
  cmd(start, seconds, {
    object: wizard,
    kind: 'effect',
    effect: e,
    size: 1,
    lingers: EFFECT_LINGERS[e],
    ...more,
  });
const weather = (w: WeatherKind, heaviness = 0.5, start = 0, seconds = 0) =>
  cmd(start, seconds, { object: SCENE, kind: 'weather', weather: w, heaviness });

/** Every particle at `at` seconds, as its numbers. */
function seen(t: Timeline, at: number, { low = false, view = VIEW } = {}): number[][] {
  t.seek(micros(at));
  const out = new Particles();
  drawParticles(out, t.effects(), t.weather(), at, view, {
    ground: t.ground(),
    room: t.room(),
    low,
  });
  return Array.from({ length: out.count }, (_, i) => [
    ...out.data.slice(i * STRIDE, (i + 1) * STRIDE),
  ]);
}
const mean = (list: number[][], k: number) => list.reduce((s, p) => s + p[k]!, 0) / list.length;

describe('an effect', () => {
  it.each(EFFECTS)('%s: the same straight there, and after going on and back', (e) => {
    const t = timeline();
    t.schedule([effect(e)]);
    const once = seen(t, 0.6);
    expect(once.length).toBeGreaterThan(5);
    seen(t, 2);
    expect(seen(t, 0.6)).toEqual(once);
  });

  it.each(EFFECTS)('%s: gives out nothing before it starts, and is gone when it says', (e) => {
    const t = timeline();
    t.schedule([effect(e, 1)]);
    const ends = 1.5 + EFFECT_LINGERS[e] / 1_000_000;
    expect(seen(t, 0.99)).toEqual([]);
    expect(seen(t, 1.4).length).toBeGreaterThan(0);
    expect(seen(t, ends - 0.6).length).toBeGreaterThan(0);
    expect(seen(t, ends)).toEqual([]);
  });

  it.each(EFFECTS)('%s: moves smoothly, with nothing jumping or blinking', (e) => {
    const t = timeline();
    t.schedule([effect(e, 0, 1.5, { repeat: true })]);
    const solid = (at: number) => seen(t, at).reduce((s, p) => s + p[11]!, 0);
    const most = Math.max(...[0.5, 0.8, 1.1, 1.4].map(solid));
    for (let at = 0; at < 3.4; at += 1 / 60)
      expect(Math.abs(solid(at + 1 / 60) - solid(at))).toBeLessThan(most * 0.12);
  });

  it('is bigger with its size, and no longer', () => {
    const spread = (size: number) => {
      const t = timeline();
      t.schedule([{ ...effect('smoke', 0, 0.5, { size }), seq: 7 }]);
      expect(seen(t, 2.5)).toEqual([]);
      const list = seen(t, 1);
      return Math.max(...list.map((p) => p[0]!)) - Math.min(...list.map((p) => p[0]!));
    };
    expect(spread(3) / spread(1)).toBeCloseTo(3, 3);
  });

  it('takes a colour, and suits the size of what makes it', () => {
    const t = timeline(scene({ transform: { ...IDENTITY, scale: v(2, 2, 2) } }));
    t.schedule([effect('snow', 0, 0.5, { colour: '#ff0000' })]);
    for (const p of seen(t, 0.8)) expect(p.slice(8, 11)).toEqual([1, 0, 0]);
    // Up round the middle of a box twice as tall.
    expect(mean(seen(t, 0.8), 1)).toBeGreaterThan(2);
  });

  it('starts at the middle, or the foot for a splash, and a puff stays there', () => {
    const t = timeline();
    const away = cmd(0.1, 1, {
      object: wizard,
      kind: 'translate',
      by: v(50, 0, 0),
      space: 'scene',
    });
    t.schedule([effect('smoke'), effect('splash'), away]);
    t.seek(micros(1.2));
    const [smoke, splash] = t.effects();
    expect(smoke!.source(0).at).toEqual(v(0, 1, 0));
    expect(splash!.source(0).at).toEqual(v(0, 0, 0));
    for (const p of seen(t, 1.2)) expect(Math.abs(p[0]!)).toBeLessThan(5);
  });

  it('leaves a trail behind a moving object when it keeps going, even on a cart', () => {
    const t = timeline(scene({ vehicle: cart }));
    t.schedule([
      effect('smoke', 0, 3, { repeat: true }),
      cmd(0, 3, { object: cart, kind: 'translate', by: v(30, 0, 0), space: 'scene' }),
    ]);
    const xs = seen(t, 2.5).map((p) => p[0]!);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(8);
    expect(Math.max(...xs)).toBeLessThan(30);
  });

  it('starts from a joint where the joint has got to', () => {
    const t = timeline();
    t.schedule([
      cmd(0, 1, {
        object: wizard,
        kind: 'joint',
        joint: neck,
        axis: v(0, 0, 1),
        turns: -0.25,
      }),
      effect('sparkles', 1, 0.5, { joint: head }),
    ]);
    t.seek(micros(1.2));
    const { at } = t.effects()[0]!.source(0);
    // The neck has tipped a quarter turn, so the head is beside it.
    expect(at.x).toBeCloseTo(0.3, 5);
    expect(at.y).toBeCloseTo(1.5, 5);
  });

  it('comes out as it would have when a command arrives late', () => {
    const go = () =>
      cmd(1, 1, { object: wizard, kind: 'translate', by: v(9, 0, 0), space: 'scene' });
    const [smoke, move] = [effect('smoke', 0, 3, { repeat: true }), go()];
    const early = timeline();
    early.schedule([smoke, move]);
    const late = timeline();
    late.schedule([smoke]);
    seen(late, 2.5);
    late.schedule([move]);
    expect(seen(late, 2.5)).toEqual(seen(early, 2.5));
  });

  it('gives an earlier effect its particles first, and never takes any back', () => {
    const t = timeline();
    const list = Array.from({ length: 24 }, (_, i) =>
      effect('splash', i * 0.02, 2, { repeat: true }),
    );
    t.schedule(list);
    let before = 0;
    for (const at of [0.4, 0.8, 1.2]) {
      const now = seen(t, at).length;
      expect(now).toBeLessThanOrEqual(SCENE_MOST);
      expect(now).toBeGreaterThanOrEqual(before);
      before = now;
    }
    const shares = t.effects().map((e) => e.share);
    expect(shares[0]).toBe(1);
    expect(shares.at(-1)).toBe(0);
    expect([...shares].sort((a, b) => b - a)).toEqual(shares);
  });

  it.each(EFFECTS)('%s: never more than 500 in one, however long', (e) => {
    const t = timeline();
    t.schedule([effect(e, 0, 20, { repeat: true })]);
    expect(seen(t, 15).length).toBeLessThanOrEqual(EFFECT_MOST);
    expect(seen(t, 15).length).toBeGreaterThan(5);
  });

  it('at low quality draws a quarter of the same ones, larger', () => {
    const t = timeline();
    t.schedule([effect('snow', 0, 3, { repeat: true })]);
    const [all, few] = [seen(t, 2), seen(t, 2, { low: true })];
    expect(few.length / all.length).toBeCloseTo(0.25, 1);
    const places = new Set(all.map((p) => p.slice(0, 3).join()));
    for (const p of few) expect(places).toContain(p.slice(0, 3).join());
    expect(mean(few, 3) / mean(all, 3)).toBeGreaterThan(1.3);
  });
});

describe('the weather', () => {
  const kinds = WEATHERS.filter((w) => w !== 'clear');

  it.each(kinds)('%s: is already falling in the first frame, and is the same again', (w) => {
    const t = timeline();
    t.schedule([weather(w)]);
    const first = seen(t, 0);
    expect(first.length).toBeGreaterThan(100);
    seen(t, 30);
    expect(seen(t, 0)).toEqual(first);
  });

  it.each(kinds)('%s: heavier is more of it, and at most 1,500, through any lens', (w) => {
    for (const [angle, aspect] of [
      ...[0.02, 0.2, 0.5, 1, 1.6, 2.3, 2.9, 3.12].map((a) => [a, 16 / 9] as const),
      [0.35, 32 / 9] as const,
      [1, 32 / 9] as const,
    ]) {
      const count = (heaviness: number) => {
        const t = timeline();
        t.schedule([weather(w, heaviness)]);
        return seen(t, 3, { view: { ...VIEW, position: v(0, 30, 0), angle, aspect } }).length;
      };
      const [none, light, heavy] = [count(0), count(0.3), count(1)];
      expect(none).toBe(0);
      expect(heavy).toBeGreaterThan(light * 2);
      expect(heavy).toBeLessThanOrEqual(WEATHER_MOST);
    }
  });

  it.each([0.05, 1, 2.9, 3.12])('is worked out quickly through a lens of %s, turned', (angle) => {
    const t = timeline();
    t.schedule([weather('snow', 1)]);
    const rotation = mul(axisTurns(v(0, 1, 0), 0.125), axisTurns(v(1, 0, 0), 0.1));
    const view = { ...VIEW, position: v(0, 90, 0), rotation, angle };
    seen(t, 0, { view });
    const began = performance.now();
    for (let i = 0; i < 20; i++) seen(t, i, { view });
    expect((performance.now() - began) / 20).toBeLessThan(40);
  });

  it.each(kinds)('%s: is the same ones at low quality, each 1.6 times as large', (w) => {
    const t = timeline();
    t.schedule([effect('smoke', 0, 9, { repeat: true }), weather(w, 1)]);
    const key = (p: number[]) => p.slice(0, 3).join();
    for (let at = 1; at < 3; at += 0.1) {
      const sizes = new Map(seen(t, at).map((p) => [key(p), p[3]!]));
      const few = seen(t, at, { low: true });
      expect(few.length).toBeGreaterThan(50);
      for (const p of few) expect(p[3]! / sizes.get(key(p))!).toBeCloseTo(1.6, 3);
    }
  });

  it('marks only rain and snow for a roof to stop (#1242)', () => {
    for (const w of WEATHERS) {
      const t = timeline();
      t.schedule([effect('snow'), effect('splash'), weather(w, 1)]);
      const marked = seen(t, 0.6).filter((p) => p[STRIDE - 1] === 1).length;
      const alone = timeline();
      alone.schedule([weather(w, 1)]);
      expect(marked).toBe(w === 'rain' || w === 'snow' ? seen(alone, 0.6).length : 0);
      expect(fromTheSky(t.weather())).toBe(marked > 0);
    }
  });

  describe('in a room (#1242)', () => {
    const room = backstageId('storystage/Ground/room');
    const inRoom = (...commands: StageCommand[]) => {
      const t = timeline({ ...scene(), backdrop: { ground: room } });
      t.schedule(commands);
      return t;
    };
    const OUTSIDE = { ...VIEW, position: v(0, 2.5, -9) };
    const isIn = ([x, y, z]: number[]) => Math.abs(x!) < 5 && Math.abs(z!) < 5 && y! < 3;

    it.each(['rain', 'snow'] as const)('%s: isn’t seen from in it, low or not', (w) => {
      const t = inRoom(weather(w, 1));
      // A new scene's camera is at z = -5, on the front wall's own line.
      for (const position of [v(0, 1.6, -5), v(0, 1.5, -5.0000001), v(4.9, 2.9, 4.9), v(0, 0.1, 0)])
        for (const low of [false, true])
          expect(seen(t, 3, { low, view: { ...VIEW, position } })).toEqual([]);
    });

    it.each(['rain', 'snow'] as const)('%s: falls round it from outside, none in it', (w) => {
      const open = timeline();
      open.schedule([weather(w, 1)]);
      const t = inRoom(weather(w, 1));
      for (let at = 0; at < 4; at += 0.5) {
        const all = seen(open, at, { view: OUTSIDE });
        expect(all.some(isIn)).toBe(true);
        // The rest are just as they are on open ground, so none blinks beside a wall.
        expect(seen(t, at, { view: OUTSIDE })).toEqual(all.filter((p) => !isIn(p)));
      }
    });

    it.each(['sparkles', 'bubbles', 'embers'] as const)('%s: still comes indoors', (w) => {
      const open = timeline();
      open.schedule([weather(w, 1)]);
      const view = { ...VIEW, position: v(0, 1.5, -4.5) };
      const all = seen(open, 2, { view });
      expect(all.length).toBeGreaterThan(50);
      expect(seen(inRoom(weather(w, 1)), 2, { view })).toEqual(all);
    });

    it('leaves effects as they are', () => {
      const smoke = effect('smoke');
      const t = inRoom(smoke, weather('rain', 1));
      const open = timeline();
      open.schedule([smoke]);
      const view = { ...VIEW, position: v(0, 1.5, -4.5) };
      expect(seen(open, 0.6, { view }).length).toBeGreaterThan(5);
      expect(seen(t, 0.6, { view })).toEqual(seen(open, 0.6, { view }));
    });
  });

  it('stays where it is in the scene when the camera moves', () => {
    const t = timeline();
    t.schedule([weather('snow', 1)]);
    const key = (p: number[]) => p.slice(0, 3).join();
    const here = new Set(seen(t, 4).map(key));
    const moved = seen(t, 4, {
      view: { ...VIEW, position: v(0.5, 1.6, -5.5), rotation: axisTurns(v(0, 1, 0), 0.01) },
    });
    expect(moved.filter((p) => here.has(key(p))).length).toBeGreaterThan(moved.length * 0.6);
  });

  it('thins out as the next comes in, never more than one weather’s worth', () => {
    const t = timeline();
    t.schedule([weather('rain', 1), weather('snow', 1, 1, 2)]);
    const amounts = (at: number) => {
      t.seek(micros(at));
      return Object.fromEntries(t.weather().map((w) => [w.weather, w.amount]));
    };
    expect(amounts(1)).toEqual({ rain: 1 });
    expect(amounts(2)['rain']).toBeCloseTo(0.5, 5);
    expect(amounts(2)['snow']).toBeCloseTo(0.5, 5);
    expect(amounts(3)).toEqual({ snow: 1 });
    // Those on their way in or out are a few more.
    for (const at of [1.1, 1.5, 2, 2.5])
      expect(seen(t, at).length).toBeLessThanOrEqual(WEATHER_MOST * 1.18);
  });

  it('gets heavier without starting again, and clears', () => {
    const t = timeline();
    t.schedule([weather('snow', 0.2), weather('snow', 0.8, 1, 1), weather('clear', 0.5, 3, 1)]);
    const amount = (at: number) => {
      t.seek(micros(at));
      return t.weather();
    };
    expect(amount(1.5)).toEqual([{ weather: 'snow', amount: 0.5 }]);
    expect(amount(2.5)).toEqual([{ weather: 'snow', amount: 0.8 }]);
    expect(amount(4)).toEqual([]);
    expect(seen(t, 4)).toEqual([]);
  });

  it('gives way to effects, so a scene never has more than 2,000', () => {
    const t = timeline();
    t.schedule([
      weather('snow', 1),
      ...Array.from({ length: 8 }, () => effect('splash', 0, 4, { repeat: true })),
    ]);
    const list = seen(t, 2);
    for (let at = 0; at < 5; at += 0.05) expect(seen(t, at).length).toBeLessThan(SCENE_MOST);
    // Every effect it had room for is whole.
    expect(list.filter((p) => p[12] === 5).length).toBeGreaterThan(800);
  });

  it.each([false, true])('doesn’t flicker while effects crowd it (low: %s)', (low) => {
    const t = timeline();
    t.schedule([
      weather('snow', 1),
      ...Array.from({ length: 8 }, (_, i) => effect('splash', i / 4, 4, { repeat: true })),
    ]);
    const flake = SHAPES.indexOf('flake');
    const tall = Math.tan(VIEW.angle / 2);
    /** How solid each is, 0 to 1. It keeps its size, so that says which it is. */
    const flakes = (at: number) => {
      const all = new Map<number, { readonly solid: number; readonly shown: boolean }>();
      for (const p of seen(t, at, { low })) {
        if (p[12] !== flake) continue;
        const [x, y, z] = [p[0]!, p[1]! - VIEW.position.y, p[2]! - VIEW.position.z];
        // One past the picture's edge can come and go unseen, and one that lands is gone.
        const inside = Math.abs(x) < tall * VIEW.aspect * z && Math.abs(y) < tall * z;
        const shown = inside && p[1]! > 0.05;
        all.set(p[3]!, { solid: p[11]!, shown });
      }
      return all;
    };
    let before = flakes(1);
    let most = 0;
    for (let at = 1 + 1 / 60; at < 4; at += 1 / 60) {
      const now = flakes(at);
      for (const [one, other] of [
        [now, before],
        [before, now],
      ] as const)
        for (const [n, { solid, shown }] of one)
          if (shown) most = Math.max(most, Math.abs(solid - (other.get(n)?.solid ?? 0)));
      before = now;
    }
    expect(before.size).toBeGreaterThan(0);
    expect(most).toBeLessThan(0.3);
  });

  it('comes in little by little as it gets heavier', () => {
    const t = timeline();
    t.schedule([weather('snow', 1, 0, 4)]);
    const solid = (at: number) => seen(t, at).reduce((s, p) => s + p[11]!, 0);
    const all = solid(5);
    for (let at = 0; at < 4; at += 1 / 30)
      expect(Math.abs(solid(at + 1 / 30) - solid(at))).toBeLessThan(all * 0.05);
  });
});

describe('what a scene can ask for', () => {
  it('a puff takes half a second, whatever its size', () => {
    const { seq, start, duration, style, ...action } = effect('smoke', 0, 0, { size: 9 });
    void [seq, start, duration, style];
    expect(
      timeline().answer({ kind: 'naturalDuration', action, at: 0 as never }, () => false).value,
    ).toBe(500_000);
  });

  it('refuses what is wrong, and changes nothing', () => {
    const t = timeline();
    const start = t.stateHash();
    for (const wrong of [
      effect('fire' as Effect),
      effect('smoke', 0, 0.5, { size: 0 }),
      effect('smoke', 0, 0.5, { size: Infinity }),
      effect('smoke', 0, 0.5, { colour: 'rainbow' }),
      effect('smoke', 0, 0.5, { joint: jointName('tail') }),
      effect('smoke', 0, 0.5, { object: CAMERA }),
      effect('smoke', 0, 0.5, { object: SCENE }),
      weather('hail' as WeatherKind),
      weather('rain', 1.5),
      weather('rain', NaN),
      { ...weather('rain'), object: wizard },
    ])
      expect(() => t.schedule([wrong])).toThrow();
    expect(t.stateHash()).toBe(start);
    expect(t.hasParticles()).toBe(false);
  });

  it('is part of the scene’s state, and goes on reset', () => {
    const t = timeline();
    const start = t.stateHash();
    t.schedule([effect('smoke'), weather('rain')]);
    const hashes = [0.2, 1, 3].map((at) => {
      t.seek(micros(at));
      return t.stateHash();
    });
    expect(new Set([start, hashes[0], hashes[2]]).size).toBe(3);
    t.reset();
    expect(t.stateHash()).toBe(start);
    expect(seen(t, 0.5)).toEqual([]);
  });
});
