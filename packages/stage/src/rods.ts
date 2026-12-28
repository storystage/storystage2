/**
 * A body as rounded rods, one or a few for each joint, fitted to what that joint carries. A box says that two
 * people standing arm in arm are touching; rods say whether one is in the other, and how deep. For
 * the automatic check's note about two characters overlapping, and for a hand that stops at somebody
 * instead of going in.
 *
 * Plain arithmetic: `babylon/rods.ts` reads the model, once, when its rods are first asked for.
 */
import type { JointName, Vec3 } from '@storystage/story-api';
import { add, cross, dot, length, scale, sub, unit, v } from './math.ts';

/** A line with a thickness all round it and at both ends. */
export interface Rod {
  /** The joint it moves with. Null for what no joint carries, which moves with the whole object. */
  readonly joint: JointName | null;
  readonly from: Vec3;
  readonly to: Vec3;
  /** Its body, without what sticks out: six points in ten are within this of the line. */
  readonly thick: number;
  /** Its surface, near enough for a hand to rest on: nine points in ten are within this. */
  readonly skin: number;
}

/** Fewer points than this can't say what shape something is. */
const FEWEST = 8;
/** What the ends leave out: one point in 33 at each, such as the tip of a hat. */
const END = 0.03;
/** How much of an even share of the points each rod side by side needs. */
const FAIR = 0.6;

const at = (sorted: readonly number[], share: number) =>
  sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))]!;

/** The furthest spread of points about their middle, by turning a first guess towards it. */
function furthest(out: readonly Vec3[], guess: Vec3): Vec3 {
  let way = guess;
  for (let i = 0; i < 16; i++) {
    let sum = v(0, 0, 0);
    for (const p of out) sum = add(sum, scale(p, dot(p, way)));
    const size = length(sum);
    if (!(size > 0)) break;
    way = scale(sum, 1 / size);
  }
  return unit(way) ?? v(0, 1, 0);
}

/** How far points go each way along `way`, without the few that stick out. */
function spread(points: readonly Vec3[], way: Vec3): { low: number; high: number } {
  const sorted = points.map((p) => dot(p, way)).sort((a, b) => a - b);
  return { low: at(sorted, END), high: at(sorted, 1 - END) };
}

/**
 * The rods that a joint's points make, along their furthest spread and never thinner than `least`.
 * One, unless `across` lets there be more, side by side, for what's wide and flat. A person's chest
 * is, and one rod wide enough for it would stick out in front. None if there are too few points.
 */
export function fitRods(
  joint: JointName | null,
  points: readonly Vec3[],
  { least = 0, across: atMost = 1 } = {},
): Rod[] {
  if (points.length < FEWEST) return [];
  const box = [v(1, 0, 0), v(0, 1, 0), v(0, 0, 1)].map((axis) => spread(points, axis));
  const half = box.map(({ low, high }) => (high - low) / 2) as [number, number, number];
  const mid = box.map(({ low, high }) => (high + low) / 2) as [number, number, number];
  const middle = v(...mid);
  const out = points.map((p) => sub(p, middle));
  // The guess leans, so that it's never square on to the answer.
  const way = furthest(out, v(half[0] + 1e-6, 0.7 * half[1], 0.4 * half[2]));
  const flat = out.map((p) => sub(p, scale(way, dot(p, way))));
  const side = Math.abs(way.x) < 0.8 ? v(1, 0, 0) : v(0, 1, 0);
  const wide = furthest(flat, cross(way, add(side, scale(cross(way, side), 0.3))));
  const deep = unit(cross(way, wide)) ?? side;
  const across = spread(out, wide);
  const through = spread(out, deep);
  const depth = (through.high - through.low) / 2;
  const width = (across.high - across.low) / 2;
  /** One rod for some of the points, no thicker than they are through. */
  const one = (some: readonly Vec3[]): Rod => {
    const centre = (axis: Vec3) => {
      const { low, high } = spread(some, axis);
      return { at: (low + high) / 2, half: (high - low) / 2 };
    };
    const a = centre(wide);
    const b = centre(deep);
    const line = add(scale(wide, a.at), scale(deep, b.at));
    const off = some
      .map((p) => length(sub(sub(p, line), scale(way, dot(p, way)))))
      .sort((m, n) => m - n);
    const most = Math.max(least, b.half);
    const thick = Math.min(most, Math.max(least, at(off, 0.6)));
    const skin = Math.min(most, Math.max(thick, at(off, 0.9)));
    // Its rounded ends are inside what it's fitted to. Something as wide as it's long is a ball.
    const { low, high } = spread(some, way);
    const ends = low + thick < high - thick ? [low + thick, high - thick] : [(low + high) / 2];
    const place = (along: number) => add(middle, add(line, scale(way, along)));
    return { joint, from: place(ends[0]!), to: place(ends.at(-1)!), thick, skin };
  };
  const most = Math.min(atMost, Math.round(width / Math.max(depth, least, 1e-9)));
  for (let count = most; count > 1; count--) {
    const strips: Vec3[][] = Array.from({ length: count }, () => []);
    for (const p of out) {
      const k = Math.floor((count * (dot(p, wide) - across.low)) / (2 * width));
      strips[Math.max(0, Math.min(count - 1, k))]!.push(p);
    }
    // Each has its share of the points, or it's only a fin or the top of a leg, sticking out. And a
    // model of few points may have them all at its edges, which say nothing of its middle.
    const share = Math.max(FEWEST, (FAIR * out.length) / count);
    if (strips.every((s) => s.length >= share)) return strips.map(one);
  }
  return [one(out)];
}

/** The head, neck and trunk: two bodies are in each other by these, and not by a hand held. */
const CORE = /^(hips|pelvis|spine.*|chest|upperChest|neck|upperNeck|head)$/;
export const isCore = ({ joint }: Rod): boolean => joint === null || CORE.test(joint);

export interface Overlap {
  /** The joint of each where they're deepest, by `share`. Null for what no joint carries. */
  readonly a: JointName | null;
  readonly b: JointName | null;
  /** How far one is into the other there, in metres. */
  readonly depth: number;
  /** That, as a share of the thinner one's thickness: 1 is up to its middle. */
  readonly share: number;
  /** Where in the scene. */
  readonly point: Vec3;
}

/** The nearest points of two lines, each from its `from` to its `to`. */
function nearest(p: Rod, q: Rod): readonly [Vec3, Vec3] {
  const limit = (n: number) => Math.max(0, Math.min(1, n));
  const d1 = sub(p.to, p.from);
  const d2 = sub(q.to, q.from);
  const r = sub(p.from, q.from);
  const a = dot(d1, d1);
  const e = dot(d2, d2);
  const f = dot(d2, r);
  const c = dot(d1, r);
  let s = 0;
  let t = 0;
  if (a > 0 && e > 0) {
    const b = dot(d1, d2);
    const flat = a * e - b * b;
    // Side by side, any point does to begin with.
    s = flat > 1e-9 * a * e ? limit((b * f - c * e) / flat) : 0;
    t = (b * s + f) / e;
    if (t < 0) s = limit(-c / a);
    else if (t > 1) s = limit((b - c) / a);
    t = limit(t);
  } else if (a > 0) s = limit(-c / a);
  else if (e > 0) t = limit(f / e);
  return [add(p.from, scale(d1, s)), add(q.from, scale(d2, t))];
}

/** Where two bodies are deepest in each other. Null if they aren't. */
export function overlap(a: readonly Rod[], b: readonly Rod[]): Overlap | null {
  let deepest: Overlap | null = null;
  for (const p of a)
    for (const q of b) {
      const [m, n] = nearest(p, q);
      const depth = p.thick + q.thick - length(sub(m, n));
      if (!(depth > 0)) continue;
      const share = depth / Math.min(p.thick, q.thick);
      if (deepest && share <= deepest.share) continue;
      deepest = { a: p.joint, b: q.joint, depth, share, point: scale(add(m, n), 0.5) };
    }
  return deepest;
}

/** How far into a body a line must go before it's stopped right at the surface, in metres. */
const GIVE = 0.05;
/** A surface this near has a say in which way a hand turns, in metres, less the further off it is. */
const NEAR = 0.25;

/** A hand's size, in metres. */
export interface HandSize {
  /** From its middle to its palm, and as near as its wrist comes to a body. */
  readonly thick: number;
  /** From its wrist to its fingertips. */
  readonly long: number;
}

/** Where a hand on its way somewhere is stopped by a body, or lies on it. */
export interface Stop {
  /** How far along its way its wrist goes, from 0 to 1. */
  readonly free: number;
  /** How flat it lies on the body, from 0 to 1, so that its fingers don't go in. */
  readonly flat: number;
  /** Straight into the body there. */
  readonly into: Vec3;
}

/**
 * Where a hand going from `start` to `end` is stopped by a body. Null if it's nowhere near it. From
 * inside, it can come out, but not go deeper.
 *
 * A line that only grazes the body is stopped a little, and more the deeper it would go. Otherwise
 * the hand would jump as the body it's reaching past sways into its way.
 */
export function stopAt(
  start: Vec3,
  end: Vec3,
  body: readonly Rod[],
  { thick, long }: HandSize,
): Stop | null {
  const way = sub(end, start);
  const line = (from: Vec3, to: Vec3): Rod => ({ joint: null, from, to, thick: 0, skin: 0 });
  let free = 1;
  for (const rod of body) {
    const reach = rod.skin + thick;
    const share = enters(start, way, rod, reach);
    if (share === null) continue;
    const [p, q] = nearest(line(start, end), rod);
    // From inside, only as far as it would go deeper: the way out is free.
    const [, from] = nearest(line(start, start), rod);
    const edge = Math.min(reach, length(sub(from, start)));
    const deep = Math.max(0, Math.min(1, (edge - length(sub(p, q))) / GIVE));
    free = Math.min(free, 1 - (1 - share) * deep);
  }
  const at = add(start, scale(way, free));
  let into = v(0, 0, 0);
  let flat = 0;
  for (const rod of body) {
    const [, q] = nearest(line(at, at), rod);
    const to = sub(q, at);
    const far = length(to);
    const off = Math.max(0, far - rod.skin - thick);
    // The bigger of two has more say, or the small rods of a waist outvote the one of a chest.
    const say = Math.max(0, 1 - off / NEAR) * rod.skin * rod.skin;
    if (far > 0) into = add(into, scale(to, say / far));
    flat = Math.max(flat, laid(off, long));
  }
  if (free >= 1 && flat <= 0) return null;
  return { free, flat, into: unit(into) ?? unit(way) ?? v(0, 0, 1) };
}

/**
 * How flat a hand must lie, from 0 to 1, for its fingers not to go into what's `off` metres from
 * its wrist. It begins a little early, and gently, so that it isn't snatched back.
 */
function laid(off: number, long: number): number {
  const near = 1 - off / (1.15 * long);
  return near > 0 ? Math.min(1, 1.22 * (Math.sqrt(near + 0.04) - 0.2)) : 0;
}

/** How far along `way` from `start` a point first comes within `reach` of a rod's line, up to 1. */
function enters(start: Vec3, way: Vec3, rod: Rod, reach: number): number | null {
  const line = sub(rod.to, rod.from);
  const long = dot(line, line);
  const out = sub(start, rod.from);
  const near = long > 0 ? Math.max(0, Math.min(1, dot(out, line) / long)) : 0;
  if (length(sub(out, scale(line, near))) <= reach) return 0;
  const found: number[] = [];
  /** When it comes within reach of the point or line that `d` and `o` are measured across. */
  const solve = (d: Vec3, o: Vec3) => {
    const a = dot(d, d);
    const b = dot(d, o);
    const under = b * b - a * (dot(o, o) - reach * reach);
    return a > 0 && under >= 0 ? (-b - Math.sqrt(under)) / a : null;
  };
  // Its two round ends, then its side, if that's met between them.
  for (const end of [rod.from, rod.to]) {
    const t = solve(way, sub(start, end));
    if (t !== null) found.push(t);
  }
  if (long > 0) {
    const across = (p: Vec3) => sub(p, scale(line, dot(p, line) / long));
    const t = solve(across(way), across(out));
    if (t !== null) {
      const k = dot(add(out, scale(way, t)), line) / long;
      if (k >= 0 && k <= 1) found.push(t);
    }
  }
  const ahead = found.filter((t) => t >= 0 && t <= 1);
  return ahead.length > 0 ? Math.min(...ahead) : null;
}
