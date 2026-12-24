/**
 * WP26.4: the particles of effects and weather (spec 21, section 4), with no graphics, so both
 * stages agree.
 *
 * Every particle is worked out from its effect's seed, its own number and the time, never by
 * stepping: a frame is the same when it's gone straight to, gone back to, or exported.
 */
import type { Effect, Quat, Vec3, WeatherKind } from '@storystage/story-api';
import type { Colour } from './backdrops.ts';
import type { Box } from './hull.ts';
import { add, conjugate, length, rotate, scale, sub, v } from './math.ts';

/** The most particles in one effect, in all a scene's effects and weather, and in its weather. */
export const EFFECT_MOST = 500;
export const SCENE_MOST = 2000;
export const WEATHER_MOST = 1500;

/** A stream follows its object in steps this long, in microseconds: each particle starts at one. */
export const TICK = 33_333;

/** Where an effect starts from at one moment. */
export interface Source {
  readonly at: Vec3;
  /** How big the effect is there, in metres: what suits the object, times the effect's size. */
  readonly size: number;
  /** How far the object itself reaches from there, across and up, in metres: 0 for a joint. */
  readonly wide: number;
  readonly tall: number;
}

/** An effect giving out particles, or whose last ones drift on. Times are in seconds. */
export interface EffectOn {
  readonly seq: number;
  readonly effect: Effect;
  /** How long ago it started, how long it gives out for, and how long its last ones drift. */
  readonly elapsed: number;
  readonly duration: number;
  readonly lingers: number;
  readonly repeat: boolean;
  readonly colour: Colour | null;
  /** The share of its particles that the scene has room for, 0 to 1. */
  readonly share: number;
  /** Where it was `tick` steps of `TICK` after it started. Only asked about the past. */
  readonly source: (tick: number) => Source;
}

/** One weather in the scene; two while one changes to another. `amount` is 0 to 1. */
export interface WeatherOn {
  readonly weather: Exclude<WeatherKind, 'clear'>;
  readonly amount: number;
}

/** What the weather is drawn for. */
export interface ParticleView {
  readonly position: Vec3;
  /** The camera's turn: it looks along its +Z. */
  readonly rotation: Quat;
  /** The vertical viewing angle, in radians, and the picture's width over its height. */
  readonly angle: number;
  readonly aspect: number;
}

/** The pictures a particle can have: cells of the atlas (`babylon/particles.ts`). */
export const SHAPES = ['puff', 'wisp', 'star', 'flake', 'spark', 'drop', 'bubble'] as const;
export type ParticleShape = (typeof SHAPES)[number];

/** How many numbers a particle takes in `Particles.data`. */
export const STRIDE = 16;

/**
 * Particles to draw, `STRIDE` numbers each:
 *
 * - its middle (x, y, z) and its radius, in metres;
 * - half its streak (x, y, z), or zeros for a round one, and its turn in radians;
 * - its colour (r, g, b) and how solid it is;
 * - its shape (an index of `SHAPES`), how far it shines (0 covers what's behind it, 1 adds to
 *   it), how far the scene's light falls on it, and nothing.
 */
export class Particles {
  readonly data = new Float32Array(SCENE_MOST * STRIDE);
  count = 0;

  add(
    x: number,
    y: number,
    z: number,
    radius: number,
    colour: Colour,
    alpha: number,
    look: Look,
    spin = 0,
    streak: Vec3 = NONE,
  ): void {
    if (this.count >= SCENE_MOST || !(alpha > 0.004) || !(radius > 0)) return;
    this.data.set(
      [
        x,
        y,
        z,
        radius,
        streak.x,
        streak.y,
        streak.z,
        spin,
        colour.r,
        colour.g,
        colour.b,
        alpha,
        SHAPES.indexOf(look.shape),
        look.shine,
        look.lit,
        0,
      ],
      this.count * STRIDE,
    );
    this.count++;
  }
}

interface Look {
  readonly shape: ParticleShape;
  readonly shine: number;
  readonly lit: number;
}

const NONE = v(0, 0, 0);
const TAU = 2 * Math.PI;
const rgb = (r: number, g: number, b: number): Colour => ({ r, g, b });
const mix = (a: Colour, b: Colour, p: number): Colour => ({
  r: a.r + (b.r - a.r) * p,
  g: a.g + (b.g - a.g) * p,
  b: a.b + (b.b - a.b) * p,
});
const shade = (c: Colour, k: number): Colour => ({
  r: Math.min(1, c.r * k),
  g: Math.min(1, c.g * k),
  b: Math.min(1, c.b * k),
});
const WHITE = rgb(1, 1, 1);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** 0 below `a`, 1 above `b`, and smooth between. */
const step = (a: number, b: number, x: number) => {
  const p = clamp01((x - a) / (b - a));
  return p * p * (3 - 2 * p);
};

/** Mixes whole numbers into one seed. */
function seedOf(...numbers: number[]): number {
  let h = 0x9e3779b9;
  for (const n of numbers) {
    h = Math.imul(h ^ (n | 0), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
  }
  return h >>> 0;
}

/** One of a particle's own numbers, 0 up to 1: the same for the same seed and `which`. */
function chance(seed: number, which: number): number {
  let h = Math.imul(seed ^ Math.imul(which + 1, 0x9e3779b1), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 0x1_0000_0000;
}

/** A particle partway through its life. */
interface Moment {
  readonly seed: number;
  /** Its age in seconds, its whole life, and the one over the other, 0 to 1. */
  readonly age: number;
  readonly life: number;
  readonly u: number;
  /** Where it began, and the effect's size there. */
  readonly from: Vec3;
  readonly size: number;
  readonly wide: number;
  readonly tall: number;
  /** The effect's own colour, if the learner set one. */
  readonly colour: Colour | null;
  /** How much larger it's drawn, for `low`. */
  readonly larger: number;
}

interface EffectLook {
  /** How many a puff gives out, and how many a stream does each second. */
  readonly puff: number;
  readonly rate: number;
  /** Each lives from this share of `lingers` up to all of it. */
  readonly shortest: number;
  /** How a puff gives them out: 1 evenly, more for most of them at the start. */
  readonly rush: number;
  readonly draw: (m: Moment, out: Particles) => void;
}

/** An even spread of directions over a ball, from two chances. */
function direction(a: number, b: number): Vec3 {
  const y = 2 * a - 1;
  const across = Math.sqrt(Math.max(0, 1 - y * y));
  return v(across * Math.cos(TAU * b), y, across * Math.sin(TAU * b));
}

/** Twinkling: gently, and never as fast as three times a second. */
const twinkle = (seed: number, t: number) =>
  0.72 + 0.28 * Math.sin(TAU * ((1 + 1.4 * chance(seed, 20)) * t + chance(seed, 21)));

/** Some flakes are a little darker, or snow couldn't be seen against snow. */
const SNOW_SHADE = rgb(0.76, 0.84, 0.95);
const EMBER_HOT = rgb(1, 0.82, 0.36);
const EMBER_WARM = rgb(1, 0.42, 0.08);
const EMBER_COOL = rgb(0.55, 0.08, 0.02);

/** An ember's colour, from bright to nearly out; with a colour of its own, that colour dimming. */
const emberColour = (own: Colour | null, u: number): Colour =>
  own
    ? u < 0.4
      ? mix(mix(own, WHITE, 0.45), own, u / 0.4)
      : shade(own, 1 - 0.6 * ((u - 0.4) / 0.6))
    : u < 0.4
      ? mix(EMBER_HOT, EMBER_WARM, u / 0.4)
      : mix(EMBER_WARM, EMBER_COOL, (u - 0.4) / 0.6);

const LOOKS: Readonly<Record<Effect, EffectLook>> = {
  smoke: {
    puff: 28,
    rate: 16,
    shortest: 0.7,
    rush: 1.4,
    draw: ({ seed, u, from, size, colour, larger }, out) => {
      const c = (n: number) => chance(seed, n);
      const way = TAU * c(1);
      const slowing = 1 - (1 - u) ** 2;
      const across = (0.08 + 0.42 * Math.sqrt(c(2))) * slowing * size;
      const up = (0.1 + 0.75 * c(3)) * (0.35 * slowing + 0.65 * u) * size;
      const radius = (0.13 + 0.3 * slowing) * (0.75 + 0.5 * c(4)) * size * larger;
      const alpha = 0.5 * step(0, 0.14, u) * (1 - step(0.35, 1, u));
      out.add(
        from.x + across * Math.cos(way),
        from.y + (c(5) - 0.5) * 0.2 * size + up,
        from.z + across * Math.sin(way),
        radius,
        shade(colour ?? rgb(0.8, 0.8, 0.82), 0.86 + 0.2 * c(6)),
        alpha,
        { shape: c(7) < 0.5 ? 'puff' : 'wisp', shine: 0, lit: 1 },
        TAU * c(8) + (c(9) - 0.5) * 1.6 * u,
      );
    },
  },
  sparkles: {
    puff: 70,
    rate: 60,
    shortest: 0.55,
    rush: 2.2,
    draw: ({ seed, age, u, from, size, colour, larger }, out) => {
      const c = (n: number) => chance(seed, n);
      const way = direction(0.3 + 0.7 * c(1), c(2));
      const far = (0.35 + 0.75 * c(3)) * (1 - Math.exp(-3.2 * age)) * size;
      const own = colour ?? rgb(1, 0.8, 0.34);
      const radius = (0.04 + 0.065 * c(4) ** 2) * size * larger;
      out.add(
        from.x + way.x * far,
        from.y + way.y * far - 0.32 * age * age * size,
        from.z + way.z * far,
        radius * step(0, 0.08, u) * (1 - 0.5 * u),
        mix(own, WHITE, 0.1 + 0.55 * c(5)),
        twinkle(seed, age) * (1 - step(0.55, 1, u)),
        { shape: 'star', shine: 0.4, lit: 0 },
        TAU * c(6),
      );
    },
  },
  snow: {
    puff: 80,
    rate: 45,
    shortest: 0.7,
    rush: 1,
    draw: ({ seed, age, u, from, size, colour, larger }, out) => {
      const c = (n: number) => chance(seed, n);
      const way = TAU * c(1);
      const across = 0.6 * Math.sqrt(c(2)) * size;
      const sway = 0.07 * Math.sin(TAU * (0.5 * age + c(3))) * size;
      out.add(
        from.x + across * Math.cos(way) + sway,
        from.y + (0.35 + 0.45 * c(4) - (0.26 + 0.16 * c(5)) * age) * size,
        from.z + across * Math.sin(way) + 0.6 * sway,
        (0.014 + 0.018 * c(6)) * size * larger,
        colour ?? mix(SNOW_SHADE, WHITE, c(9)),
        0.95 * step(0, 0.15, u) * (1 - step(0.75, 1, u)),
        { shape: 'flake', shine: 0, lit: 0.6 },
        TAU * c(7) + (c(8) - 0.5) * 2 * age,
      );
    },
  },
  embers: {
    puff: 45,
    rate: 32,
    shortest: 0.55,
    rush: 1.2,
    draw: ({ seed, age, u, from, size, wide, tall, colour, larger }, out) => {
      const c = (n: number) => chance(seed, n);
      const way = TAU * c(1);
      // All over the object, so they don't start out of sight inside it.
      const across = Math.sqrt(c(2)) * 1.1 * wide + (0.06 + 0.22 * c(8) * u) * size;
      const sway = 0.09 * Math.sin(TAU * ((0.5 + 0.5 * c(3)) * age + c(4))) * u * size;
      out.add(
        from.x + across * Math.cos(way) + sway,
        from.y + (2 * c(5) - 1) * 0.7 * tall + (0.3 + 0.5 * c(6)) * age * size,
        from.z + across * Math.sin(way) - 0.7 * sway,
        (0.03 + 0.035 * c(7)) * (1 - 0.4 * u) * size * larger,
        emberColour(colour, u),
        twinkle(seed, age) * step(0, 0.08, u) * (1 - step(0.7, 1, u)),
        { shape: 'spark', shine: 0.45, lit: 0 },
      );
    },
  },
  splash: {
    puff: 170,
    rate: 220,
    shortest: 0.6,
    rush: 2.4,
    draw: ({ seed, life, u, from, size, colour, larger }, out) => {
      const c = (n: number) => chance(seed, n);
      const way = TAU * c(1);
      if (c(7) < 0.12) {
        // Spray hanging where the water was hit.
        const off = (0.1 + 0.25 * c(2)) * (0.5 + 0.5 * u) * size;
        out.add(
          from.x + off * Math.cos(way),
          from.y + (0.04 + 0.3 * c(3) * u) * size,
          from.z + off * Math.sin(way),
          (0.08 + 0.14 * u) * size * larger,
          mix(colour ?? rgb(0.75, 0.88, 1), WHITE, 0.6),
          0.28 * step(0, 0.15, u) * (1 - step(0.3, 1, u)),
          { shape: c(4) < 0.5 ? 'puff' : 'wisp', shine: 0, lit: 1 },
          TAU * c(8),
        );
        return;
      }
      // Thrown up so that it lands as its life ends: higher for a longer life.
      const high = (0.16 + 0.6 * c(2) ** 1.5) * (life / 0.8) ** 2 * size;
      const start = 0.12 * Math.sqrt(c(3)) * size;
      const out0 = (0.14 + 0.5 * c(4)) * (life / 0.8) * size;
      const along = start + out0 * u;
      const vy = (4 * high * (1 - 2 * u)) / life;
      const va = out0 / life;
      const streak = 0.02;
      out.add(
        from.x + along * Math.cos(way),
        from.y + 4 * high * u * (1 - u),
        from.z + along * Math.sin(way),
        (0.006 + 0.013 * c(5) ** 2) * size * larger,
        colour ?? mix(rgb(0.62, 0.82, 0.98), WHITE, 0.7 * c(6)),
        0.85 * step(0, 0.06, u) * (1 - step(0.8, 1, u)),
        { shape: 'drop', shine: 0.1, lit: 0.5 },
        0,
        v(va * Math.cos(way) * streak, vy * streak, va * Math.sin(way) * streak),
      );
    },
  },
  bubbles: {
    puff: 22,
    rate: 13,
    shortest: 0.5,
    rush: 1,
    draw: ({ seed, age, u, from, size, colour, larger }, out) => {
      const c = (n: number) => chance(seed, n);
      const way = TAU * c(1);
      const across = (0.1 + 0.28 * c(2)) * (0.4 + 0.6 * u) * size;
      const wobble = 0.05 * size;
      const turn = TAU * ((0.6 + 0.5 * c(3)) * age + c(4));
      const pop = step(0.94, 1, u);
      out.add(
        from.x + across * Math.cos(way) + wobble * Math.sin(turn),
        from.y + ((c(5) - 0.5) * 0.3 + (0.2 + 0.3 * c(6)) * age) * size,
        from.z + across * Math.sin(way) + wobble * Math.cos(turn),
        (0.03 + 0.05 * c(7) ** 2) *
          (0.3 + 0.7 * step(0, 0.15, u)) *
          (1 + 0.35 * pop) *
          size *
          larger,
        colour ?? rgb(0.86, 0.95, 1),
        0.9 * step(0, 0.08, u) * (1 - pop),
        { shape: 'bubble', shine: 0.35, lit: 0.3 },
      );
    },
  },
};

/** How many of an effect's particles there can be at once: what it asks the scene for. */
export function effectNeeds(effect: Effect, repeat: boolean, lingers: number): number {
  const look = LOOKS[effect];
  return Math.min(EFFECT_MOST, repeat ? Math.ceil(look.rate * lingers) + 1 : look.puff);
}

/** How many particles `low` leaves out for each it draws, and how much larger it draws those. */
const LOW = 4;
const LOW_LARGER = 1.6;

/**
 * Draws an effect, and says how many of its particles there should be by now at `standard`: how
 * many it has begun, less how many of those chance has ended. That changes smoothly, as the number
 * really there doesn't, so weather can make room by it.
 */
function drawEffect(e: EffectOn, low: boolean, out: Particles): number {
  const look = LOOKS[e.effect];
  // At least one for a stream too short for its rate.
  const all = e.repeat ? Math.max(1, Math.floor(look.rate * e.duration)) : look.puff;
  const first = e.repeat ? Math.max(0, Math.floor((e.elapsed - e.lingers) * look.rate)) : 0;
  let expected = 0;
  for (let i = first; i < all; i++) {
    const born = e.repeat ? i / look.rate : e.duration * (i / all) ** look.rush;
    if (born > e.elapsed) break;
    const age = e.elapsed - born;
    expected += e.share * clamp01((1 - age / e.lingers) / Math.max(1e-6, 1 - look.shortest));
    if (low && i % LOW !== 0) continue;
    const seed = seedOf(e.seq, i);
    if (chance(seed, 30) >= e.share) continue;
    const life = e.lingers * (look.shortest + (1 - look.shortest) * chance(seed, 0));
    if (age >= life) continue;
    // A puff stays where it began; a stream's particles each begin where the object was.
    const { at, size, wide, tall } = e.source(e.repeat ? Math.floor((born * 1_000_000) / TICK) : 0);
    const larger = low ? LOW_LARGER : 1;
    look.draw(
      { seed, age, life, u: age / life, from: at, size, wide, tall, colour: e.colour, larger },
      out,
    );
  }
  return expected;
}

interface WeatherLook {
  /** How many there are in a cubic metre when it's as heavy as it goes. */
  readonly density: number;
  /** Which way it goes, in metres a second. */
  readonly speed: Vec3;
  readonly look: Look;
  /** It falls from the sky, so a room keeps it out (the owner's choice, 24 Dec 2026, #1242). */
  readonly outdoors?: boolean;
  readonly draw: (seed: number, t: number, at: Vec3, near: number, out: Particles) => void;
}

/** The weather fills the scene in blocks this big, each with particles of its own. */
const BLOCK = 4;
/** From a block's middle to its corners. */
const BLOCK_REACH = (BLOCK * Math.sqrt(3)) / 2;
/** Three sheets of it, one going a little faster than the next, so it doesn't move as one. */
const SHEETS = [0.8, 1, 1.25];
/** The picture's shape that weather is worked out for, so it's as thick on every screen but a wider one. */
const WIDE = 16 / 9;
/**
 * As weather gets heavier, this share of its particles are on their way in at once. With fewer,
 * each would come or go in a frame or two, and the picture would flicker.
 */
const COMING = 0.15;
/** Nearer than this to the camera it fades away, so none fills the picture. */
const NEAREST = 1.6;

const WEATHERS: Readonly<Record<WeatherOn['weather'], WeatherLook>> = {
  rain: {
    density: 3.2,
    speed: v(0.7, -9.5, 0.25),
    look: { shape: 'drop', shine: 0.15, lit: 0.6 },
    outdoors: true,
    draw(seed, _t, at, near, out) {
      const k = 0.016 * (0.8 + 0.4 * chance(seed, 4));
      const { speed, look } = this;
      const colour = rgb(0.78, 0.86, 0.95);
      out.add(at.x, at.y, at.z, 0.007, colour, 0.5 * near, look, 0, scale(speed, k));
    },
  },
  snow: {
    density: 4.5,
    speed: v(0.12, -0.95, 0.05),
    look: { shape: 'flake', shine: 0, lit: 0.6 },
    outdoors: true,
    draw(seed, t, at, near, out) {
      const c = (n: number) => chance(seed, n);
      const turn = TAU * ((0.12 + 0.12 * c(4)) * t + c(5));
      out.add(
        at.x + 0.28 * Math.sin(turn),
        at.y,
        at.z + 0.2 * Math.cos(turn),
        0.014 + 0.018 * c(6),
        mix(SNOW_SHADE, WHITE, c(9)),
        0.95 * near,
        this.look,
        TAU * c(7) + (c(8) - 0.5) * t,
      );
    },
  },
  embers: {
    density: 2.2,
    speed: v(0.12, 0.55, 0.06),
    look: { shape: 'spark', shine: 0.45, lit: 0 },
    draw(seed, t, at, near, out) {
      const c = (n: number) => chance(seed, n);
      const turn = TAU * ((0.16 + 0.2 * c(4)) * t + c(5));
      // Each glows up and dies down in its own time, over and over.
      const u = ((0.16 + 0.12 * c(6)) * t + c(7)) % 1;
      out.add(
        at.x + 0.25 * Math.sin(turn),
        at.y,
        at.z + 0.25 * Math.cos(turn),
        0.024 + 0.026 * c(8),
        emberColour(null, u),
        near * step(0, 0.15, u) * (1 - step(0.75, 1, u)) * twinkle(seed, t),
        this.look,
      );
    },
  },
  sparkles: {
    density: 1.4,
    speed: v(0.03, -0.14, 0.02),
    look: { shape: 'star', shine: 0.4, lit: 0 },
    draw(seed, t, at, near, out) {
      const c = (n: number) => chance(seed, n);
      const u = ((0.2 + 0.2 * c(6)) * t + c(7)) % 1;
      const turn = TAU * (0.08 * t + c(5));
      out.add(
        at.x + 0.15 * Math.sin(turn),
        at.y + 0.1 * Math.cos(turn),
        at.z,
        0.035 + 0.045 * c(8) ** 2,
        mix(rgb(1, 0.82, 0.4), WHITE, 0.7 * c(9)),
        near * Math.sin(Math.PI * u) ** 2,
        this.look,
        TAU * c(4),
      );
    },
  },
  bubbles: {
    density: 0.55,
    speed: v(0.04, 0.42, 0.03),
    look: { shape: 'bubble', shine: 0.35, lit: 0.3 },
    draw(seed, t, at, near, out) {
      const c = (n: number) => chance(seed, n);
      const turn = TAU * ((0.2 + 0.2 * c(4)) * t + c(5));
      out.add(
        at.x + 0.12 * Math.sin(turn),
        at.y + 0.05 * Math.sin(2 * turn),
        at.z + 0.12 * Math.cos(turn),
        0.02 + 0.05 * c(6) ** 2,
        rgb(0.86, 0.95, 1),
        0.9 * near,
        this.look,
      );
    },
  },
};

/** Weather is drawn this far past the picture's edge, for what sways and for a streak's end. */
const MARGIN = 0.5;
/** The furthest it reaches, in metres: a long lens would go on for ever. */
const FURTHEST = 40;

/**
 * How far the weather reaches from the camera, in metres: as far as the most particles a scene's
 * weather can have fill its view, at the thickness that weather has when it's heaviest. A long
 * lens sees further, so it looks as heavy through any.
 */
function weatherReach(density: number, { angle, aspect }: ParticleView): number {
  const tall = Math.tan(angle / 2);
  const wide = tall * Math.max(WIDE, aspect);
  const holds = (r: number) => {
    const picture =
      4 * ((tall * wide * r ** 3) / 3 + (MARGIN * (tall + wide) * r ** 2) / 2 + MARGIN ** 2 * r);
    // Never more than the half of a ball that's in front of the camera.
    return density * Math.min(picture, (2 / 3) * Math.PI * r ** 3);
  };
  // A little under, as chance puts a few more in some places than in others.
  const most = WEATHER_MOST * 0.96;
  if (holds(FURTHEST) <= most) return FURTHEST;
  let [near, far] = [0, FURTHEST];
  for (let i = 0; i < 30; i++) {
    const middle = (near + far) / 2;
    if (holds(middle) > most) far = middle;
    else near = middle;
  }
  return near;
}

const inside = ({ min, max }: Box, x: number, y: number, z: number) =>
  x > min.x && x < max.x && y > min.y && y < max.y && z > min.z && z < max.z;

/** Where the weather is drawn: above the ground, and for what falls from the sky, out of a room. */
interface Place {
  readonly ground: number | null;
  readonly room: Box | null;
  readonly low: boolean;
}

function drawWeather(
  w: WeatherOn,
  t: number,
  view: ParticleView,
  { ground, room, low }: Place,
  out: Particles,
): void {
  const kind = WEATHERS[w.weather];
  const dry = kind.outdoors ? room : null;
  // A room has no windows, so nothing outdoors can be seen from in it.
  if (dry && inside(dry, view.position.x, view.position.y, view.position.z)) return;
  const amount = clamp01(w.amount);
  if (amount <= 0) return;
  const reach = weatherReach(kind.density, view);
  const tall = Math.tan(view.angle / 2);
  const wide = tall * view.aspect;
  const corners = [view.position];
  for (const x of [-1, 1])
    for (const y of [-1, 1])
      corners.push(
        add(view.position, rotate(view.rotation, v(x * wide * reach, y * tall * reach, reach))),
      );
  // A very wide lens's corners are far past `reach`, where there's nothing to look for.
  const from = (n: number, ns: number[]) => Math.max(n - reach, Math.min(...ns)) - MARGIN;
  const upTo = (n: number, ns: number[]) => Math.min(n + reach, Math.max(...ns)) + MARGIN;
  const [xs, ys, zs] = [corners.map((c) => c.x), corners.map((c) => c.y), corners.map((c) => c.z)];
  const { x, y, z } = view.position;
  const low3 = v(from(x, xs), from(y, ys), from(z, zs));
  const high3 = v(upTo(x, xs), upTo(y, ys), upTo(z, zs));
  const back = conjugate(view.rotation);
  /** Whether a ball this big round a point could be in the picture. */
  const inPicture = (p: Vec3, radius: number) => {
    const at = rotate(back, sub(p, view.position));
    const edge = (across: number, side: number) =>
      (Math.abs(across) - side * at.z) / Math.hypot(1, side) <= radius + MARGIN;
    return at.z > -radius && length(at) <= reach + radius && edge(at.x, wide) && edge(at.y, tall);
  };
  const each = (kind.density * BLOCK ** 3) / SHEETS.length;
  const wanted = Math.min(each, (amount * each) / (1 - COMING));
  const kindSeed = Object.keys(WEATHERS).indexOf(w.weather);
  for (const [sheet, pace] of SHEETS.entries()) {
    const drift = scale(kind.speed, pace * t);
    const block = (n: number, d: number) => Math.floor((n - d) / BLOCK);
    for (let bx = block(low3.x, drift.x); bx <= block(high3.x, drift.x); bx++)
      for (let by = block(low3.y, drift.y); by <= block(high3.y, drift.y); by++)
        for (let bz = block(low3.z, drift.z); bz <= block(high3.z, drift.z); bz++) {
          const middle = add(scale(v(bx + 0.5, by + 0.5, bz + 0.5), BLOCK), drift);
          if (!inPicture(middle, BLOCK_REACH)) continue;
          for (let i = 0; i < wanted; i += low ? LOW : 1) {
            const seed = seedOf(kindSeed, sheet, bx, by, bz, i);
            const at = v(
              (bx + chance(seed, 0)) * BLOCK + drift.x,
              (by + chance(seed, 1)) * BLOCK + drift.y,
              (bz + chance(seed, 2)) * BLOCK + drift.z,
            );
            if (ground !== null && at.y < ground) continue;
            const seen = rotate(back, sub(at, view.position));
            if (seen.z <= 0) continue;
            if (Math.abs(seen.x) > wide * seen.z + MARGIN) continue;
            if (Math.abs(seen.y) > tall * seen.z + MARGIN) continue;
            const away = length(seen);
            if (away > reach) continue;
            const near =
              step(NEAREST * 0.4, NEAREST, away) *
              (1 - step(0.7 * reach, reach, away)) *
              // The last ones in each block come in little by little as it gets heavier.
              clamp01((amount - (1 - COMING) * (i / each)) / COMING);
            const before = out.count;
            kind.draw(seed, t, at, near, out);
            // Its last number says that a roof stops it.
            if (kind.outdoors && out.count > before) out.data[before * STRIDE + 15] = 1;
            if (dry && out.count > before) {
              // Where it's drawn, not where it hangs: snow sways.
              const k = before * STRIDE;
              if (inside(dry, out.data[k]!, out.data[k + 1]!, out.data[k + 2]!)) out.count = before;
            }
            // One too faint to see isn't drawn.
            if (low && out.count > before) out.data[before * STRIDE + 3]! *= LOW_LARGER;
          }
        }
  }
}

/** Whether any of it falls from the sky, for a roof to stop. */
export const fromTheSky = (weather: readonly WeatherOn[]) =>
  weather.some((w) => w.amount > 0 && WEATHERS[w.weather].outdoors);

/** Everything the scene's effects and weather draw at `t` seconds, for one view of it. */
export function drawParticles(
  out: Particles,
  effects: readonly EffectOn[],
  weather: readonly WeatherOn[],
  t: number,
  view: ParticleView,
  place: Place,
): void {
  out.count = 0;
  let taken = 0;
  for (const e of effects) taken += drawEffect(e, place.low, out);
  // Weather thins out evenly to fit in what the effects leave of the scene's 2,000, with those
  // on their way in or out.
  const wanted = weather.reduce((sum, w) => sum + w.amount, 0);
  const left = (1 - COMING) * (Math.max(0, SCENE_MOST - taken) / WEATHER_MOST);
  const thinned = wanted > left ? left / wanted : 1;
  for (const w of weather) drawWeather({ ...w, amount: w.amount * thinned }, t, view, place, out);
}
