/**
 * A move along an object's own way, while the object turns: it goes the way it faces at each moment,
 * as Alice's does, so it takes a curve (the owner's choice, 31 Dec 2026). Where it is goes only by
 * the time asked for, so it's the same place played, jumped to or exported: Alice adds up the
 * frames she draws, and here it's steps of a fixed length, from a time that's fixed too.
 *
 * A joint's move follows its joint's turns in the same way (spec 25, section 2.4).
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
  to: number;
  /** How far the move has come as it begins. */
  readonly come: Vec3;
  /** How many of the turnings have begun. */
  readonly begun: number;
  /** All of those in order, with what has stopped turning as one. */
  readonly links: readonly (Quat | Turning)[];
  /** What getting on and off since the move began has turned. */
  readonly boarded: Quat;
  /** Whether nothing has turned it since the move began, so it's where a straight move is. */
  readonly isUntouched: boolean;
  /** How far it has come in the leg by the end of each step so far. */
  readonly steps: Vec3[];
}

const isTurning = (link: Quat | Turning): link is Turning => 'by' in link;

/** Worked out as far as it's asked for, so a turn that comes later changes only what's after it. */
export class CurvedMove {
  private readonly start: number;
  private readonly duration: number;
  private readonly style: AnimationStyle;
  private readonly delta: Vec3;
  private readonly turnings: Turning[] = [];
  private readonly legs: Leg[] = [];
  /** `delta`, less what had turned as the move began. */
  private ahead: Vec3 = v(0, 0, 0);
  private readonly joint: Quat | undefined;

  /**
   * `delta` is where it would go to if nothing turned it. For a joint, it's along the joint's own
   * axes, and `joint` is how it was turned before any of the turnings: each of those is in the axes
   * that the ones before it left the joint with.
   */
  constructor(
    { start, duration, style }: Pick<StageCommand, 'start' | 'duration' | 'style'>,
    delta: Vec3,
    joint?: Quat,
  ) {
    this.start = start;
    this.duration = duration;
    this.style = style;
    this.delta = delta;
    this.joint = joint;
  }

  /** How many turnings it knows of. */
  get known(): number {
    return this.turnings.length;
  }

  /** Tells it of the next one, in order. */
  add(turning: Turning): void {
    this.turnings.push(turning);
  }

  /** Forgets all but the first `known` turnings, and all from `t` on, when the next can begin. */
  forget(known: number, t: number): void {
    this.turnings.length = Math.min(this.turnings.length, Math.max(0, known));
    while (this.legs.length > 0 && this.legs.at(-1)!.from >= t) this.legs.pop();
    const last = this.legs.at(-1);
    if (!last) return;
    last.to = 0;
    last.steps.length = Math.min(last.steps.length, Math.floor((t - last.from) / STEP));
  }

  /** How far it has come by `t`, a time in the move. */
  at(t: number): Vec3 {
    if (t <= this.start) return v(0, 0, 0);
    const last = this.legs.at(-1);
    if (last?.to === 0) last.to = this.endOf(last);
    while (this.legs.length === 0 || this.legs.at(-1)!.to < t) this.legs.push(this.next());
    let i = this.legs.length - 1;
    while (this.legs[i]!.from >= t) i--;
    return this.along(this.legs[i]!, t);
  }

  private next(): Leg {
    const last = this.legs.at(-1);
    const from = last?.to ?? this.start;
    let begun = last?.begun ?? 0;
    let boarded = last?.boarded ?? IDENTITY_Q;
    let isUntouched = !last && !this.joint;
    const links: (Quat | Turning)[] = [];
    // What has stopped turning is worked out once.
    const link = (k: Quat | Turning) => {
      const done = !isTurning(k) ? k : k.end <= from ? k.by(k.end) : null;
      const before = links.at(-1);
      if (!done) links.push(k);
      else if (before && !isTurning(before))
        links[links.length - 1] = this.joint ? mul(before, done) : mul(done, before);
      else links.push(done);
    };
    for (const k of last?.links ?? (this.joint ? [this.joint] : [])) link(k);
    for (; begun < this.turnings.length && this.turnings[begun]!.start <= from; begun++) {
      const k = this.turnings[begun]!;
      link(k);
      if (k.isLater && k.boards) boarded = mul(k.by(k.end), boarded);
      if (k.isLater || k.end > this.start) isUntouched = false;
    }
    if (!last && !this.joint) {
      const before = this.turnings.slice(0, begun).filter((k) => !k.isLater);
      const turned = before.reduce((sum, k) => mul(k.by(Math.min(from, k.end)), sum), IDENTITY_Q);
      this.ahead = rotate(conjugate(turned), this.delta);
    }
    const come = last ? this.along(last, from) : v(0, 0, 0);
    const leg = { from, to: 0, come, begun, links, boarded, isUntouched, steps: [] };
    leg.to = this.endOf(leg);
    return leg;
  }

  /** When something next starts or stops turning, or the move ends. */
  private endOf({ begun, links }: Pick<Leg, 'begun' | 'links'>): number {
    const ends = links.map((k) => (isTurning(k) ? k.end : Infinity));
    const next = this.turnings[begun]?.start ?? Infinity;
    return Math.min(this.start + this.duration, next, ...ends);
  }

  /** How much of the move is done by `t`, 0 to 1. */
  private share(t: number): number {
    return ease(this.style, (t - this.start) / this.duration);
  }

  private along(leg: Leg, t: number): Vec3 {
    const { from, come, steps } = leg;
    if (!leg.links.some(isTurning))
      return add(come, scale(this.way(leg, from), this.share(t) - this.share(from)));
    const whole = Math.floor((t - from) / STEP);
    while (steps.length < whole) {
      const n = steps.length;
      const step = this.step(leg, from + n * STEP, from + (n + 1) * STEP);
      steps.push(add(steps[n - 1] ?? v(0, 0, 0), step));
    }
    const sofar = add(steps[whole - 1] ?? v(0, 0, 0), this.step(leg, from + whole * STEP, t));
    return add(come, sofar);
  }

  /** One step, by Gauss's rule of three points: a true arc comes out right to a billionth of a metre. */
  private step(leg: Leg, from: number, to: number): Vec3 {
    const [middle, half] = [(from + to) / 2, (to - from) / 2];
    let sum = v(0, 0, 0);
    for (const [at, weight] of GAUSS) {
      const t = middle + at * half;
      const pace = PACE[this.style]((t - this.start) / this.duration) / this.duration;
      sum = add(sum, scale(this.way(leg, t), pace * weight * half));
    }
    return sum;
  }

  /**
   * Which way the move goes at `t`, by all that has begun turning, less what had turned as the
   * move began, and in the axes of what carried the object then.
   */
  private way(leg: Leg, t: number): Vec3 {
    if (leg.isUntouched) return this.delta;
    // A joint's last turn is in the axes of those before it, so it's the first that its way takes.
    if (this.joint)
      return leg.links.reduceRight<Vec3>(
        (way, link) => rotate(isTurning(link) ? link.by(t) : link, way),
        this.delta,
      );
    let way = this.ahead;
    for (const link of leg.links) way = rotate(isTurning(link) ? link.by(t) : link, way);
    return rotate(conjugate(leg.boarded), way);
  }
}
