/**
 * A move along an object's own way, while the object turns: it goes the way it faces at each moment,
 * as Alice's does, so it takes a curve (the owner's choice, 31 Dec 2026). Where it is goes only by
 * the time asked for, so it's the same place played, jumped to or exported: Alice adds up the
 * frames she draws, and here it's steps of a fixed length, from a time that's fixed too.
 */
import {
  ease,
  type AnimationStyle,
  type Quat,
  type StageCommand,
  type Vec3,
} from '@storystage/story-api';
import { IDENTITY_Q, add, conjugate, mul, rotate, scale, v } from './math.ts';

/** The longest step, in microseconds: a frame's. */
const STEP = 1_000_000 / 60;

/** Where to look in a step, from -1 to 1, and how much each look counts. */
const GAUSS = [
  [-Math.sqrt(0.6), 5 / 9],
  [0, 8 / 9],
  [Math.sqrt(0.6), 5 / 9],
] as const;

/** How fast each style goes, against its average, `p` of the way through: the slope of `ease`. */
const PACE: Readonly<Record<AnimationStyle, (p: number) => number>> = {
  beginAndEndGently: (p) => 6 * p * (1 - p),
  beginGentlyAndEndAbruptly: (p) => 2 * p,
  beginAbruptlyAndEndGently: (p) => 2 * (1 - p),
  beginAndEndAbruptly: () => 1,
};

/** Something that turns the object, in the order they're applied. */
export interface Turning {
  readonly start: number;
  readonly end: number;
  /** Whether it comes after the move, among all the commands. */
  readonly isLater: boolean;
  /**
   * Whether it's getting on or off something, which turns what the object is measured by and not
   * the object.
   */
  readonly boards: boolean;
  /** How far it has turned by `t`. Asked for only once it has begun. */
  by(t: number): Quat;
}

/** A stretch of the move in which nothing starts or stops turning. */
interface Leg {
  readonly from: number;
  readonly to: number;
  /** Which way "ahead" is at `t`, against where it was as the move began. Null while it stays put. */
  way: ((t: number) => Vec3) | null;
  /** Whether something turns it all through. Otherwise it goes straight. */
  bends: boolean;
  /** How far it has come by the end of each step so far. */
  readonly steps: Vec3[];
}

export class CurvedMove {
  private readonly start: number;
  private readonly duration: number;
  private readonly style: AnimationStyle;
  private readonly delta: Vec3;
  private readonly turnings: readonly Turning[];
  private readonly legs: readonly Leg[];

  /** `delta` is where it would go to if nothing turned it. */
  constructor(
    { start, duration, style }: Pick<StageCommand, 'start' | 'duration' | 'style'>,
    delta: Vec3,
    turnings: readonly Turning[],
  ) {
    const end = start + duration;
    this.start = start;
    this.duration = duration;
    this.style = style;
    this.delta = delta;
    this.turnings = turnings;
    const inside = turnings.flatMap((k) => [k.start, k.end]).filter((t) => t > start && t < end);
    const times = [...new Set([start, ...inside, end])].sort((a, b) => a - b);
    this.legs = times
      .slice(1)
      .map((to, i) => ({ from: times[i]!, to, way: null, bends: false, steps: [] }));
  }

  /** How much of the move is done by `t`, 0 to 1. */
  private share(t: number): number {
    return ease(this.style, (t - this.start) / this.duration);
  }

  /** How far it has come by `t`, a time in the move. */
  at(t: number): Vec3 {
    let sum = v(0, 0, 0);
    for (const leg of this.legs) {
      if (t <= leg.from) break;
      sum = add(sum, this.along(leg, Math.min(t, leg.to)));
    }
    return sum;
  }

  private along(leg: Leg, t: number): Vec3 {
    const { from, steps } = leg;
    if (!leg.way) {
      const begun = this.turnings.filter((k) => k.start <= from);
      leg.way = this.wayOf(begun, from);
      leg.bends = begun.some((k) => k.end > from);
    }
    const { way } = leg;
    if (!leg.bends) return scale(way(from), this.share(t) - this.share(from));
    const whole = Math.floor((t - from) / STEP);
    while (steps.length < whole) {
      const n = steps.length;
      const step = this.step(way, from + n * STEP, from + (n + 1) * STEP);
      steps.push(add(steps[n - 1] ?? v(0, 0, 0), step));
    }
    return add(steps[whole - 1] ?? v(0, 0, 0), this.step(way, from + whole * STEP, t));
  }

  /** One step, by Gauss's rule of three points: a true arc comes out right to a billionth of a metre. */
  private step(way: (t: number) => Vec3, from: number, to: number): Vec3 {
    const [middle, half] = [(from + to) / 2, (to - from) / 2];
    let sum = v(0, 0, 0);
    for (const [at, weight] of GAUSS) {
      const t = middle + at * half;
      const pace = PACE[this.style]((t - this.start) / this.duration) / this.duration;
      sum = add(sum, scale(way(t), pace * weight * half));
    }
    return sum;
  }

  /**
   * Which way the move goes in a leg, by what has begun turning by then: all of it in order, less
   * what had turned as the move began, and in the axes of what carried the object then.
   */
  private wayOf(begun: readonly Turning[], from: number): (t: number) => Vec3 {
    const product = (all: readonly Turning[], t: number) =>
      all.reduce((sum, k) => mul(k.by(Math.min(t, k.end)), sum), IDENTITY_Q);
    const later = begun.filter((k) => k.isLater);
    // Until something turns it, it's to the last digit where a straight move is.
    if (begun.every((k) => k.end <= this.start && !k.isLater)) return () => this.delta;
    const before = conjugate(
      product(
        begun.filter((k) => !k.isLater),
        this.start,
      ),
    );
    const ahead = rotate(before, this.delta);
    const back = conjugate(
      product(
        later.filter((k) => k.boards),
        from,
      ),
    );
    // What has stopped turning is worked out once.
    const links: (Quat | Turning)[] = [];
    for (const k of begun) {
      const last = links.at(-1);
      if (k.end > from) links.push(k);
      else if (last && 'w' in last) links[links.length - 1] = mul(k.by(k.end), last);
      else links.push(k.by(k.end));
    }
    return (t) => {
      let way = ahead;
      for (const link of links) way = rotate('w' in link ? link : link.by(t), way);
      return rotate(back, way);
    };
  }
}
