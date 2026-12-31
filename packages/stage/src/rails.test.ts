import { describe, expect, it } from 'vitest';
import { cross, sub, v } from './math.ts';
import {
  MOST_SLEEPERS,
  RAILS,
  SceneRails,
  railsOf,
  railTop,
  sleeperPlaces,
  sleeperShares,
  type Triangles,
} from './rails.ts';
import { newTrack, TRACK_SHAPES, trackCurve, type TrackLine } from './track.ts';

const GAUGE = 2.02;
const HALF = (RAILS.sleeperLong * GAUGE) / 2;
const WOOD = RAILS.sleeperWide * GAUGE;
const ring = (radius: number): TrackLine => ({
  looped: true,
  points: [0, 1, 2, 3].map((i) => ({
    position: v(radius * Math.sin((i * Math.PI) / 2), 0, radius * Math.cos((i * Math.PI) / 2)),
  })),
});
const straight = (...heights: number[]): TrackLine => ({
  looped: false,
  points: heights.map((y, i) => ({ position: v(0, y, i * 10) })),
});
const make = (track: TrackLine, gauge = GAUGE) =>
  railsOf(trackCurve(track), { gauge, looped: track.looped });

/** The smallest clear gap between neighbouring sleepers, at either end of them, in metres. */
function leastGap(track: TrackLine): number {
  const curve = trackCurve(track);
  const places = sleeperPlaces(curve, { gauge: GAUGE, looped: track.looped });
  const ends = places.map((d) => {
    const { position: p, forward: f } = curve.at(d);
    const n = Math.hypot(f.x, f.z);
    return [1, -1].map((s) => v(p.x + (s * HALF * f.z) / n, p.y, p.z - (s * HALF * f.x) / n));
  });
  const pairs = ends.slice(1).map((e, i) => [ends[i]!, e] as const);
  if (track.looped) pairs.push([ends.at(-1)!, ends[0]!]);
  return Math.min(
    ...pairs.flatMap(([a, b]) =>
      a.map((p, i) => Math.hypot(p.x - b[i]!.x, p.y - b[i]!.y, p.z - b[i]!.z) - WOOD),
    ),
  );
}

/** How many triangles face the wrong way, against the normals of their corners. */
function insideOut({ positions, normals, indices }: Triangles): number {
  const at = (from: number[], i: number) => v(from[i * 3]!, from[i * 3 + 1]!, from[i * 3 + 2]!);
  let wrong = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => at(positions, indices[i + k]!)) as [never, never, never];
    const way = cross(sub(b, a), sub(c, a));
    const n = at(normals, indices[i]!);
    if (way.x * n.x + way.y * n.y + way.z * n.z <= 0) wrong++;
  }
  return wrong;
}
const at3 = (from: number[], i: number) =>
  [from[i * 3]!, from[i * 3 + 1]!, from[i * 3 + 2]!] as const;
const heights = ({ positions }: Triangles) => positions.filter((_, i) => i % 3 === 1);

describe('sleepers', () => {
  it('are half a gauge apart on a straight, with three quarters of that clear', () => {
    const places = sleeperPlaces(trackCurve(straight(0, 0, 0)), { gauge: GAUGE, looped: false });
    expect(places[1]! - places[0]!).toBeGreaterThanOrEqual(GAUGE / 2);
    expect(places[1]! - places[0]!).toBeLessThan((GAUGE / 2) * 1.06);
    expect(leastGap(straight(0, 0, 0))).toBeGreaterThan(0.75);
    expect(places[0]).toBe(0);
    expect(places.at(-1)).toBeCloseTo(20, 6);
  });

  it('keep a clear gap at their inner ends on every shape a track starts as', () => {
    for (const shape of TRACK_SHAPES)
      expect(leastGap(newTrack(shape, v(0, 0, 0), { rails: true })), shape).toBeGreaterThan(0.6);
  });

  it('are set further apart on a tight bend, so the gap is still twice a sleeper', () => {
    for (const radius of [19, 8, 5, 3.5, 2.8])
      expect(leastGap(ring(radius)), `${radius} m`).toBeGreaterThan(WOOD * 1.95);
  });

  it('go evenly round a loop, with no odd gap where it closes', () => {
    const curve = trackCurve(ring(19));
    const places = sleeperPlaces(curve, { gauge: GAUGE, looped: true });
    const gaps = places.map((d, i) => (places[i + 1] ?? curve.length) - d);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(0.02);
  });

  it('are never more than they may be, and spread out instead', () => {
    const curve = trackCurve(straight(0, 0, 0));
    expect(sleeperPlaces(curve, { gauge: GAUGE, looped: false, most: 9 })).toHaveLength(9);
    expect(sleeperPlaces(curve, { gauge: GAUGE, looped: false, most: 9 }).at(-1)).toBeCloseTo(
      20,
      6,
    );
  });
});

describe('rails', () => {
  it('face outwards everywhere, up hills and round bends', () => {
    for (const track of [
      ring(5),
      straight(0, 4, 0),
      newTrack('eight', v(0, 0, 0), { rails: true }),
    ]) {
      const { metal, wood } = make(track);
      expect(insideOut(metal)).toBe(0);
      expect(insideOut(wood)).toBe(0);
    }
  });

  it('lie on the ground, with their tops where the wheels run', () => {
    const { metal, wood } = make(ring(19));
    expect(Math.max(...heights(metal))).toBeCloseTo(railTop(GAUGE), 6);
    expect(Math.min(...heights(wood))).toBeCloseTo(0, 6);
  });

  it('stand on posts where they are off the ground, and only there', () => {
    const [flat, raised] = [make(straight(0, 0, 0)), make(straight(3, 3, 3))];
    expect(raised.sleepers).toBe(flat.sleepers);
    expect(Math.min(...heights(raised.wood))).toBeCloseTo(0, 6);
    expect(Math.min(...heights(make(straight(0.2, 0.2, 0.2)).wood))).toBeCloseTo(0.2, 6);
  });

  it('have an underside where they are off the ground, and none on it', () => {
    const under = ({ normals }: Triangles) =>
      normals.filter((n, i) => i % 3 === 1 && n < -0.5).length;
    const [flat, raised] = [make(straight(0, 0, 0)), make(straight(3, 3, 3))];
    expect([under(flat.metal), under(flat.wood)]).toEqual([0, 0]);
    expect(under(raised.wood)).toBe(4 * raised.sleepers);
    expect(under(raised.metal)).toBeGreaterThan(0);
  });

  it('leave out the second sleepers where a track crosses itself on the level', () => {
    const eight = newTrack('eight', v(0, 0, 0), { rails: true });
    const all = sleeperPlaces(trackCurve(eight), { gauge: GAUGE, looped: true }).length;
    expect(make(eight).sleepers).toBeLessThan(all);
    expect(make(eight).sleepers).toBeGreaterThan(all - 12);
    // Tight bends on one track never lose any.
    const small = sleeperPlaces(trackCurve(ring(5)), { gauge: GAUGE, looped: true }).length;
    expect(make(ring(5)).sleepers).toBe(small);
  });

  it('put no post on a part of the track that goes underneath', () => {
    const under: TrackLine = {
      looped: false,
      points: [
        v(-20, 0, 0),
        v(0, 0, 0),
        v(20, 0, 0),
        v(28, 2, 12),
        v(12, 4, 22),
        v(0, 4, 0),
        v(0, 4, -20),
      ].map((position) => ({ position })),
    };
    // Each post is a block of its own: five faces of four corners.
    const { positions } = make(under).wood;
    const posts = Array.from({ length: positions.length / 60 }, (_, i) =>
      Array.from({ length: 20 }, (_, k) => v(...at3(positions, i * 20 + k))),
    ).filter((b) => Math.max(...b.map((q) => q.y)) - Math.min(...b.map((q) => q.y)) > 1);
    expect(posts.length).toBeGreaterThan(8);
    const onLine = posts.filter((b) => b.some((q) => Math.abs(q.z) < GAUGE / 2 && q.x < 20));
    expect(onLine).toEqual([]);
  });

  it('are quick to make, and a small copy for a toy train', () => {
    const toy = make(ring(1), 0.1);
    expect(Math.max(...heights(toy.metal))).toBeCloseTo(railTop(0.1), 6);
    expect(toy.sleepers).toBeGreaterThan(100);
  });
});

describe('the rails of a whole scene', () => {
  const laid = (track: TrackLine, gauge = GAUGE) => ({ ...track, rails: { gauge } });

  it('share out the most sleepers there can be, by how many each asks for', () => {
    expect(sleeperShares([100, 200], 1000)).toEqual([1000, 1000]);
    expect(sleeperShares([3000, 1000], 1000)).toEqual([750, 250]);
    const long: TrackLine = {
      looped: false,
      points: [{ position: v(0, 0, 0) }, { position: v(900, 0, 0) }],
    };
    const made = new SceneRails().of([laid(long, 0.2), laid(ring(19)), laid(long, 0.4)]);
    const all = made.reduce((n, r) => n + r.sleepers, 0);
    expect(all).toBeLessThanOrEqual(MOST_SLEEPERS);
    expect(all).toBeGreaterThan(MOST_SLEEPERS * 0.95);
  });

  it('are made again only for the track that changed', () => {
    const rails = new SceneRails();
    const [a, b] = rails.of([laid(ring(19)), ring(3), laid(ring(8))]);
    const now = rails.of([laid(ring(20)), laid(ring(8))]);
    expect(now[0]).not.toBe(a);
    expect(now[1]).toBe(b);
  });
});
