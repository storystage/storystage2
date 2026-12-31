/**
 * The rails of a track (spec 24, section 7): two rails, the sleepers under them and posts under the
 * parts that are off the ground, as plain triangles, so any stage can draw them.
 */
import type { Vec3 } from '@storystage/story-api';
import { add, cross, scale, sub, unit, v } from './math.ts';
import { trackCurve, type TrackCurve, type TrackLine } from './track.ts';

/** Every size here is a part of the gauge, so a toy train's rails are a small copy of a real one's. */
export const RAILS = {
  /** From the start of one sleeper to the start of the next. */
  spacing: 0.5,
  /** A quarter of that, so there's a clear gap between them (the owner's rule, 28 Dec). */
  sleeperWide: 0.125,
  sleeperLong: 1.5,
  sleeperHigh: 0.07,
  railWide: 0.055,
  railHigh: 0.08,
  postWide: 0.09,
  /** Posts stand under every so many sleepers. */
  postEvery: 4,
} as const;

/** The gap between two sleepers is at least this many times as wide as one, on any bend it can be. */
const LEAST_GAP = 2;
/** On a bend too tight for that, they're this many times as far apart as on a straight. */
const FARTHEST = 3;
/** Sleepers in a scene, over all its tracks. */
export const MOST_SLEEPERS = 4000;
/** Posts stand under a part this far off the ground, in metres. */
const OFF_GROUND = 0.3;
/** From this far off the ground, in metres, somebody may see it from below. */
const SEEN_UNDER = 0.02;

/** Triangles, wound anticlockwise from outside, with a normal for each corner. */
export interface Triangles {
  readonly positions: number[];
  readonly normals: number[];
  readonly indices: number[];
}

export interface Rails {
  readonly metal: Triangles;
  /** The sleepers and the posts. */
  readonly wood: Triangles;
  readonly sleepers: number;
}

/** How high the top of the rails is over the track's line. */
export const railTop = (gauge: number) => (RAILS.sleeperHigh + RAILS.railHigh) * gauge;

/** A place on the track with the ways along it, to its left and up from it, each a metre long. */
interface Frame {
  readonly at: Vec3;
  readonly along: Vec3;
  readonly left: Vec3;
  readonly up: Vec3;
}

function frameAt(curve: TrackCurve, distance: number): Frame {
  const { position, forward } = curve.at(distance);
  // It never goes straight up, so there's always a level way across it.
  const left = unit(v(forward.z, 0, -forward.x)) ?? v(1, 0, 0);
  return { at: position, along: forward, left, up: unit(cross(forward, left)) ?? v(0, 1, 0) };
}

const place = (f: Frame, left: number, up: number, along = 0) =>
  add(add(f.at, scale(f.left, left)), add(scale(f.up, up), scale(f.along, along)));

const empty = (): Triangles => ({ positions: [], normals: [], indices: [] });

/** A flat four-sided face, its corners anticlockwise from outside. */
function face(to: Triangles, corners: readonly Vec3[], normals: readonly Vec3[]): void {
  const base = to.positions.length / 3;
  corners.forEach((p, i) => {
    const n = normals[i % normals.length]!;
    to.positions.push(p.x, p.y, p.z);
    to.normals.push(n.x, n.y, n.z);
  });
  to.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/** A box by its middle at the bottom, and half its size each way. */
function block(
  to: Triangles,
  at: Vec3,
  axes: Frame,
  half: { x: number; z: number },
  high: number,
  under = false,
) {
  const f = { ...axes, at };
  const c = (x: number, y: number, z: number) => place(f, x * half.x, y * high, z * half.z);
  const { left: x, up: y, along: z } = f;
  const back = (a: Vec3) => scale(a, -1);
  face(to, [c(-1, 1, -1), c(-1, 1, 1), c(1, 1, 1), c(1, 1, -1)], [y]);
  face(to, [c(-1, 0, 1), c(1, 0, 1), c(1, 1, 1), c(-1, 1, 1)], [z]);
  face(to, [c(1, 0, -1), c(-1, 0, -1), c(-1, 1, -1), c(1, 1, -1)], [back(z)]);
  face(to, [c(1, 0, 1), c(1, 0, -1), c(1, 1, -1), c(1, 1, 1)], [x]);
  face(to, [c(-1, 0, -1), c(-1, 0, 1), c(-1, 1, 1), c(-1, 1, -1)], [back(x)]);
  if (under) face(to, [c(-1, 0, -1), c(1, 0, -1), c(1, 0, 1), c(-1, 0, 1)], [back(y)]);
}

/** Where the rails are cut: closer together the more they bend, and never far apart. */
function cuts(curve: TrackCurve, gauge: number): number[] {
  const step = Math.min(0.25, gauge / 4);
  const count = Math.max(1, Math.ceil(curve.length / step));
  const out = [0];
  let from = curve.at(0).forward;
  for (let i = 1; i < count; i++) {
    const d = (i * curve.length) / count;
    const way = curve.at(d).forward;
    // 3 degrees, or 4 gauges.
    const turned = Math.hypot(way.x - from.x, way.y - from.y, way.z - from.z) > 0.052;
    if (!turned && d - out.at(-1)! < gauge * 4) continue;
    out.push(d);
    from = way;
  }
  out.push(curve.length);
  return out;
}

function rail(
  to: Triangles,
  frames: readonly Frame[],
  off: number,
  gauge: number,
  looped: boolean,
) {
  const half = (RAILS.railWide * gauge) / 2;
  const [low, high] = [RAILS.sleeperHigh * gauge, railTop(gauge)];
  const sides: [(f: Frame) => Vec3, (f: Frame) => Vec3, (f: Frame) => Vec3][] = [
    [(f) => place(f, off - half, high), (f) => place(f, off + half, high), (f) => f.up],
    [(f) => place(f, off + half, high), (f) => place(f, off + half, low), (f) => f.left],
    [(f) => place(f, off - half, low), (f) => place(f, off - half, high), (f) => scale(f.left, -1)],
  ];
  for (const [a, b, normal] of sides)
    for (let i = 1; i < frames.length; i++) {
      const [f, g] = [frames[i - 1]!, frames[i]!];
      face(to, [a(f), a(g), b(g), b(f)], [normal(f), normal(g), normal(g), normal(f)]);
    }
  for (let i = 1; i < frames.length; i++) {
    const [f, g] = [frames[i - 1]!, frames[i]!];
    if (Math.max(f.at.y, g.at.y) <= SEEN_UNDER) continue;
    const [r, l] = [off - half, off + half];
    const [down, on] = [scale(f.up, -1), scale(g.up, -1)];
    face(
      to,
      [place(f, r, low), place(f, l, low), place(g, l, low), place(g, r, low)],
      [down, down, on, on],
    );
  }
  if (looped) return;
  const [first, last] = [frames[0]!, frames.at(-1)!];
  const end = (f: Frame, way: 1 | -1) => {
    const [l, r] = [off + half * way, off - half * way];
    face(
      to,
      [place(f, r, low), place(f, l, low), place(f, l, high), place(f, r, high)],
      [scale(f.along, way)],
    );
  };
  end(last, 1);
  end(first, -1);
}

/**
 * How far along each sleeper is. On a bend they come closer together at their inner ends, so where
 * that would close the gap they're set further apart, and evenly round a loop.
 */
export function sleeperPlaces(
  curve: TrackCurve,
  { gauge, looped, most = MOST_SLEEPERS }: { gauge: number; looped: boolean; most?: number },
): number[] {
  const [usual, wide] = [RAILS.spacing * gauge, RAILS.sleeperWide * gauge];
  const half = (RAILS.sleeperLong * gauge) / 2;
  const step = usual / 4;
  const count = Math.max(1, Math.ceil(curve.length / step));
  const each = curve.length / count;
  const heading = (d: number) => {
    const { forward } = curve.at(d);
    return Math.atan2(forward.x, forward.z);
  };
  const spacing = Array.from({ length: count }, (_, i) => {
    // Over the length of a gap, so a sleeper just before a bend counts it.
    const middle = (i + 0.5) * each;
    const turn = heading(middle + usual / 2) - heading(middle - usual / 2);
    const bend = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) / usual;
    const inside = 1 - bend * half;
    const wanted = ((LEAST_GAP + 1) * wide) / Math.max(inside, 1e-6);
    return Math.min(Math.max(usual, wanted), usual * FARTHEST);
  });
  // The tightest near by, as a gap is between two places.
  const widest = spacing.map((_, i) =>
    Math.max(
      ...[-2, -1, 0, 1, 2].map((k) => spacing[looped ? (i + k + count) % count : i + k] ?? 0),
    ),
  );
  const upTo = [0];
  for (const s of widest) upTo.push(upTo.at(-1)! + each / s);
  const gaps = Math.max(1, Math.min(Math.floor(upTo.at(-1)! + 1e-6), most - (looped ? 0 : 1)));
  const out: number[] = [];
  let i = 0;
  for (let n = 0; n < gaps + (looped ? 0 : 1); n++) {
    const want = (n / gaps) * upTo.at(-1)!;
    while (i < count - 1 && upTo[i + 1]! < want) i++;
    out.push(Math.min((i + (want - upTo[i]!) / (upTo[i + 1]! - upTo[i]!)) * each, curve.length));
  }
  return out;
}

/** Whether two sleepers lie across each other, as seen from above. */
function acrossEachOther(a: Frame, b: Frame, gauge: number): boolean {
  const half = [(RAILS.sleeperLong * gauge) / 2, (RAILS.sleeperWide * gauge) / 2] as const;
  const flat = (f: Frame) => [f.left, unit(v(f.along.x, 0, f.along.z)) ?? v(0, 0, 1)] as const;
  const dot = (p: Vec3, q: Vec3) => p.x * q.x + p.z * q.z;
  const [ours, theirs] = [flat(a), flat(b)];
  const between = sub(b.at, a.at);
  return [...ours, ...theirs].every((axis) => {
    const reach = (sides: readonly [Vec3, Vec3]) =>
      Math.abs(dot(sides[0], axis)) * half[0] + Math.abs(dot(sides[1], axis)) * half[1];
    return Math.abs(dot(between, axis)) < reach(ours) + reach(theirs);
  });
}

/** Frames by where they are, to find those near a place without looking at them all. */
class Near {
  private readonly cells = new Map<string, Frame[]>();
  private readonly size: number;

  constructor(size: number) {
    this.size = size;
  }

  private cell(p: Vec3, x = 0, z = 0): string {
    return `${Math.floor(p.x / this.size) + x},${Math.floor(p.z / this.size) + z}`;
  }

  add(f: Frame): void {
    const key = this.cell(f.at);
    const there = this.cells.get(key);
    if (there) there.push(f);
    else this.cells.set(key, [f]);
  }

  /** Any within `size` metres of `p`, seen from above, that `match`. */
  some(p: Vec3, match: (f: Frame) => boolean): boolean {
    for (const x of [-1, 0, 1])
      for (const z of [-1, 0, 1]) if (this.cells.get(this.cell(p, x, z))?.some(match)) return true;
    return false;
  }
}

/** The rails, sleepers and posts of a track, over ground at height 0. */
export function railsOf(
  curve: TrackCurve,
  options: { gauge: number; looped: boolean; most?: number },
): Rails {
  const { gauge, looped } = options;
  const [metal, wood] = [empty(), empty()];
  const frames = cuts(curve, gauge).map((d) => frameAt(curve, d));
  for (const off of [gauge / 2, -gauge / 2]) rail(metal, frames, off, gauge, looped);

  const all = sleeperPlaces(curve, options).map((d) => frameAt(curve, d));
  const near = new Near(RAILS.sleeperLong * gauge);
  const high = RAILS.sleeperHigh * gauge;
  const half = { x: (RAILS.sleeperLong * gauge) / 2, z: (RAILS.sleeperWide * gauge) / 2 };
  const laid: Frame[] = [];
  for (const [i, f] of all.entries()) {
    // Where a track crosses itself on the level, the first sleepers there carry both.
    const beside = [all[i - 1], looped && i === all.length - 1 ? all[0] : undefined];
    const taken = near.some(
      f.at,
      (g) =>
        !beside.includes(g) && Math.abs(g.at.y - f.at.y) < high * 2 && acrossEachOther(f, g, gauge),
    );
    if (taken) continue;
    near.add(f);
    laid.push(f);
    block(wood, f.at, f, half, high, f.at.y > SEEN_UNDER);
  }
  const post = (RAILS.postWide * gauge) / 2;
  for (const [i, f] of laid.entries()) {
    if (i % RAILS.postEvery !== 0 || f.at.y <= OFF_GROUND) continue;
    // Never down through a part of the track that goes under this one.
    if (near.some(f.at, (g) => g.at.y < f.at.y - high * 2 && nearer(f, g, gauge * 1.4))) continue;
    const upright: Frame = { ...f, up: v(0, 1, 0), along: unit(v(f.along.x, 0, f.along.z))! };
    for (const side of [1, -1]) {
      const foot = add(f.at, scale(f.left, (side * gauge) / 2));
      block(wood, v(foot.x, 0, foot.z), upright, { x: post, z: post }, f.at.y);
    }
  }
  return { metal, wood, sleepers: laid.length };
}

const nearer = (a: Frame, b: Frame, metres: number) =>
  Math.hypot(a.at.x - b.at.x, a.at.z - b.at.z) < metres;

/** A track as a scene's set-up has it: with no rails, it's a line nobody sees. */
export interface LaidTrack extends TrackLine {
  readonly rails?: { readonly gauge: number };
}

/**
 * The most sleepers each track may have, so that a scene has no more than `most`: each its share of
 * what it asks for, once they ask for more than that together.
 */
export function sleeperShares(wanted: readonly number[], most = MOST_SLEEPERS): number[] {
  const all = wanted.reduce((a, b) => a + b, 0);
  return wanted.map((n) => (all <= most ? most : Math.max(2, Math.floor((most * n) / all))));
}

/**
 * The corners of some rails, as x, y, z after one another, in two lots: those of the parts on posts,
 * each with the ground under it, where its post stands; and the rest, which lie on the ground.
 */
export function offGround(positions: ArrayLike<number>): { tall: number[]; low: number[] } {
  const [tall, low]: [number[], number[]] = [[], []];
  for (let i = 0; i + 2 < positions.length; i += 3) {
    const [x, y, z] = [positions[i]!, positions[i + 1]!, positions[i + 2]!];
    if (y > OFF_GROUND) tall.push(x, y, z, x, 0, z);
    else low.push(x, y, z);
  }
  return { tall, low };
}

/** Every track's rails in a scene. A track that hasn't changed since the last time isn't made again. */
export class SceneRails {
  private made = new Map<string, Rails>();

  of(tracks: readonly LaidTrack[]): readonly Rails[] {
    const laid = tracks.flatMap(({ points, looped, rails }) =>
      rails ? [{ points, looped, gauge: rails.gauge, curve: trackCurve({ points, looped }) }] : [],
    );
    const shares = sleeperShares(
      laid.map(({ curve, gauge }) => curve.length / (RAILS.spacing * gauge)),
    );
    const before = this.made;
    this.made = new Map();
    return laid.map(({ points, looped, gauge, curve }, i) => {
      const most = shares[i]!;
      const key = JSON.stringify([points, looped, gauge, most]);
      const rails = before.get(key) ?? railsOf(curve, { gauge, looped, most });
      this.made.set(key, rails);
      return rails;
    });
  }
}
