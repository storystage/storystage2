import { describe, expect, it } from 'vitest';
import { IDENTITY, type Transform, type Vec3 } from '@storystage/story-api';
import { SHADOW, shadowDirection } from './babylon/shadows.ts';
import { boxPoints } from './editing.ts';
import { cross, dot, sub, unit, v } from './math.ts';
import { offGround, railsOf } from './rails.ts';
import {
  SHADOW_REACH,
  farthest,
  fitShadow,
  patchUnder,
  type Region,
  type Seen,
} from './shadow-fit.ts';
import { trackCurve } from './track.ts';

const PIXELS = 2048;
const sun = shadowDirection(SHADOW);
const block = { min: v(-0.5, 0, -0.5), max: v(0.5, 1.7, 0.5) };
const at = (x: number, y: number, z: number): Transform => ({ ...IDENTITY, position: v(x, y, z) });
const seen = (from: Vec3): Seen => ({
  at: from,
  forward: v(0, 0, 1),
  up: v(0, 1, 0),
  right: v(-1, 0, 0),
  tall: 0.4,
  wide: 16 / 9,
});
const across = unit(cross(v(0, 1, 0), sun))!;
const upward = cross(sun, across);
/** Where a point falls in the map: across, up and depth, each 0 to 1. */
function inMap(r: Region, p: Vec3) {
  const from = sub(p, r.eye);
  return [
    dot(from, across) / r.width + 0.5,
    dot(from, upward) / r.height + 0.5,
    dot(from, sun) / r.depth,
  ];
}

describe('the shadows’ light', () => {
  it('shines down, away from the camera and to one side, a unit long', () => {
    expect(sun.y).toBeLessThan(-0.5);
    expect(sun.z).toBeGreaterThan(0);
    expect(sun.x).toBeLessThan(0);
    expect(Math.hypot(sun.x, sun.y, sun.z)).toBeCloseTo(1);
  });
});

describe('the part of a scene its shadow map covers', () => {
  it('holds everything that casts, when it’s near', () => {
    const points = [...boxPoints(block, at(-3, 0, 2)), ...boxPoints(block, at(4, 2, 9))];
    const r = fitShadow(sun, points, seen(v(0, 1.6, -5)), PIXELS)!;
    for (const p of points)
      for (const share of inMap(r, p)) {
        expect(share).toBeGreaterThan(0);
        expect(share).toBeLessThan(1);
      }
  });

  it('stops where the camera sees shadows no more, so a wide scene keeps its detail', () => {
    const wide = { min: v(-500, 0, -500), max: v(500, 1, 500) };
    const r = fitShadow(sun, boxPoints(wide, IDENTITY), seen(v(0, 1.6, -5)), PIXELS)!;
    expect(Math.max(r.width, r.height)).toBeLessThan(4 * SHADOW_REACH);
  });

  it('is the same for the furthest points of something as for them all', () => {
    const points = Array.from({ length: 300 }, (_, i) =>
      v(12 * Math.sin(i), (i % 7) / 3, 5 + 9 * Math.cos(i * 1.3)),
    );
    const few = farthest(
      sun,
      points.flatMap(({ x, y, z }) => [x, y, z]),
    );
    expect(few).toHaveLength(6);
    const from = seen(v(0, 1.6, -5));
    expect(fitShadow(sun, few, from, PIXELS)).toEqual(fitShadow(sun, points, from, PIXELS));
    expect(farthest(sun, [])).toEqual([]);
  });

  it('is nothing when nothing casts, or only things far off', () => {
    expect(fitShadow(sun, [], seen(v(0, 1.6, -5)), PIXELS)).toBeNull();
    expect(fitShadow(sun, boxPoints(block, at(900, 0, 0)), seen(v(0, 1.6, -5)), PIXELS)).toBeNull();
  });

  it('moves by whole pixels and keeps its size as a character walks, so edges don’t crawl', () => {
    const still = boxPoints(block, at(0, 0, 0));
    const first = fitShadow(sun, still, seen(v(0, 1.6, -5)), PIXELS)!;
    for (let i = 1; i <= 40; i++) {
      const points = [...still, ...boxPoints(block, at(i * 0.013, 0, i * 0.029))];
      const r = fitShadow(sun, points, seen(v(i * 0.01, 1.6, -5)), PIXELS)!;
      expect([r.width, r.height]).toEqual([first.width, first.height]);
      const moved = sub(r.eye, first.eye);
      for (const axis of [across, upward]) {
        const pixels = dot(moved, axis) / (first.width / PIXELS);
        expect(Math.abs(pixels - Math.round(pixels))).toBeLessThan(1e-6);
      }
    }
  });

  it('gets softer smoothly as somebody walks far off, though the map grows in steps', () => {
    const still = boxPoints(block, at(0, 0, 0));
    let last: Region | null = null;
    let [grew, softest] = [0, 1];
    for (let z = 5; z < 55; z += 0.05) {
      const points = [...still, ...boxPoints(block, at(z / 3, 0, z))];
      const r = fitShadow(sun, points, seen(v(0, 1.6, -5)), PIXELS)!;
      if (last) {
        grew = Math.max(grew, Math.max(r.width, r.height) / Math.max(last.width, last.height));
        softest = Math.max(softest, r.pixel / last.pixel);
      }
      // A pixel is that big or smaller, but for a step taken to keep to whole pixels.
      expect(Math.max(r.width, r.height) / PIXELS).toBeLessThanOrEqual(r.pixel * 1.42);
      last = r;
    }
    expect(grew).toBeCloseTo(Math.SQRT2);
    expect(softest).toBeLessThan(1.02);
  });
});

describe('beside a railway', () => {
  /** The rails of a straight track beside the person, `metres` long and `y` off the ground. */
  const rails = (metres: number, y = 0) => {
    const track = [-1, 1].map((end) => ({ position: v(2.4, y, (end * metres) / 2) }));
    const { metal, wood } = railsOf(trackCurve({ points: track, looped: false }), {
      gauge: 1.4,
      looped: false,
    });
    const { tall, low } = offGround([...metal.positions, ...wood.positions]);
    return { tall: farthest(sun, tall), low: farthest(sun, low) };
  };
  const person = boxPoints(block, IDENTITY);
  const from = seen(v(0, 1.6, -5));
  /** How soft an edge is, in cm (`shadows.ts`). */
  const soft = (r: Region) => Math.max(2.5, 150 * r.pixel);

  it('keeps a person’s shadow nearly as crisp as with no rails, however long they are', () => {
    expect(soft(fitShadow(sun, person, from, PIXELS)!)).toBe(2.5);
    const { tall, low } = rails(200);
    expect(tall).toEqual([]);
    const near = fitShadow(sun, person, from, PIXELS, low)!;
    expect(Math.max(near.width, near.height)).toBeLessThan(35);
    expect(soft(near)).toBeLessThan(3.5);
    // Counted as far as everything else, they made it more than twice as soft.
    const far = fitShadow(sun, [...person, ...low], from, PIXELS)!;
    expect(Math.max(far.width, far.height)).toBeGreaterThan(65);
    expect(soft(far)).toBeGreaterThan(6);
  });

  it('counts a raised track, and the posts under it, as far as anything else', () => {
    const { tall, low } = rails(200, 3);
    // Only the feet of its posts are on the ground.
    const all = fitShadow(sun, [...person, ...tall, ...low], from, PIXELS)!;
    expect(fitShadow(sun, [...person, ...tall], from, PIXELS, low)).toEqual(all);
  });

  it('gets no softer all at once as the camera turns to it or goes along it', () => {
    const { low } = rails(200);
    const looking = (at: Vec3, angle: number): Seen => ({
      ...seen(at),
      forward: v(Math.sin(angle), 0, Math.cos(angle)),
      right: v(-Math.cos(angle), 0, Math.sin(angle)),
    });
    for (const camera of [
      (i: number) => looking(v(0, 1.6, -5), (i / 1200) * 2 * Math.PI),
      (i: number) => looking(v(2.4, 2.2, i / 15 - 40), 0),
      (i: number) => looking(v(-4, 1.6, i / 15 - 40), Math.PI / 2),
    ]) {
      let last: Region | null = null;
      for (let i = 0; i < 1200; i++) {
        const from = camera(i);
        const beside = at(from.at.x + 3 * from.forward.x, 0, from.at.z + 3 * from.forward.z);
        const r = fitShadow(sun, boxPoints(block, beside), from, PIXELS, low)!;
        if (last) expect(Math.abs(r.pixel / last.pixel - 1)).toBeLessThan(0.02);
        last = r;
      }
    }
  });

  it('draws no map where rails are the only thing and none are near', () => {
    const { low } = rails(20);
    expect(fitShadow(sun, [], seen(v(900, 1.6, 0)), PIXELS, low)).toBeNull();
  });
});

describe('the patch under an object at low quality', () => {
  it('lies under its middle, a little wider than it is', () => {
    const p = patchUnder(block, at(2, 0, 3))!;
    expect([p.x, p.z]).toEqual([2, 3]);
    expect(p.width).toBeCloseTo(1.5);
    expect(p.strength).toBe(1);
  });

  it('turns with its object', () => {
    const long = { min: v(-0.2, 0, -2), max: v(0.2, 1, 2) };
    const quarter: Transform = {
      ...IDENTITY,
      rotation: { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 },
    };
    const p = patchUnder(long, quarter)!;
    expect(p.depth / p.width).toBeCloseTo(10);
    expect(p.turn).toBeCloseTo(Math.PI / 2);
  });

  it('gets smaller and fainter as the object rises, and then goes', () => {
    const low = patchUnder(block, IDENTITY)!;
    const up = patchUnder(block, at(0, 3, 0))!;
    expect(up.width).toBeLessThan(low.width);
    expect(up.strength).toBeCloseTo(0.5);
    expect(patchUnder(block, at(0, 7, 0))).toBeNull();
  });

  it('isn’t drawn for a flat piece of ground, or something under the floor', () => {
    expect(patchUnder({ min: v(-5, 0, -5), max: v(5, 0.01, 5) }, IDENTITY)).toBeNull();
    expect(patchUnder(block, at(0, -3, 0))).toBeNull();
  });
});
