import type { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import type { Vec3 } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { cross, dot, sub, v } from '../math.ts';
import {
  laidWhole,
  timesRound,
  wrappedBall,
  wrappedBox,
  wrappedCylinder,
  wrappedDisc,
  wrappedRing,
} from './wrapped.ts';

const SIZE = v(2, 4, 6);
const point = (list: ArrayLike<number>, i: number) =>
  v(list[3 * i]!, list[3 * i + 1]!, list[3 * i + 2]!);

/** Which part of the picture is where a line from the middle of the shape comes out. */
function partAt(data: VertexData, way: Vec3): readonly [number, number] {
  const [at, uvs, indices] = [data.positions!, data.uvs!, data.indices!];
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => indices[t + k]!) as [number, number, number];
    const [p, q, r] = [a, b, c].map((i) => point(at, i)) as [Vec3, Vec3, Vec3];
    const flat = cross(sub(q, p), sub(r, p));
    const along = dot(way, flat);
    if (Math.abs(along) < 1e-9) continue;
    const far = dot(p, flat) / along;
    if (far <= 0) continue;
    const hit = v(way.x * far, way.y * far, way.z * far);
    const share = [
      [q, r],
      [r, p],
      [p, q],
    ].map(([m, n]) => dot(cross(sub(m!, hit), sub(n!, hit)), flat) / dot(flat, flat));
    if (share.some((s) => s < -1e-9)) continue;
    const mix = (k: number) =>
      [a, b, c].reduce((sum, i, n) => sum + share[n]! * uvs[2 * i + k]!, 0);
    return [mix(0), mix(1)];
  }
  throw new Error('Nothing is that way.');
}

const near = (data: VertexData, way: Vec3, across: number, down: number) => {
  const part = partAt(data, way);
  expect(part[0]).toBeCloseTo(across, 2);
  expect(part[1]).toBeCloseTo(down, 2);
};

// A shape's front is along +Z, so its left as it's faced is along -X.
const [FRONT, BACK] = [v(0.001, 0.001, 1), v(-0.001, 0.001, -1)];
const [LEFT, RIGHT] = [v(-1, 0.001, 0.001), v(1, 0.001, 0.001)];
const [UP, DOWN] = [v(0.001, 1, 0.001), v(0.001, -1, 0.001)];

describe('a picture round a shape', () => {
  it('is a box’s net, with the front second from the left', () => {
    const box = wrappedBox(SIZE);
    near(box, LEFT, 0.125, 0.495);
    near(box, FRONT, 0.375, 0.495);
    near(box, RIGHT, 0.625, 0.495);
    near(box, BACK, 0.875, 0.495);
    near(box, UP, 0.375, 0.165);
    near(box, DOWN, 0.375, 0.83);
    // The right way round and up on the front, and joined to it along the top and the bottom.
    near(box, v(0.9, 1.8, 3), 0.4875, 0.33 + 0.33 * 0.05);
    near(box, v(0, 2, 2.97), 0.375, 0.33);
    near(box, v(0, -2, 2.97), 0.375, 0.66);
  });

  it('has its biggest circle on a disc’s two faces, a mirror image on neither', () => {
    const disc = wrappedDisc(SIZE, 48);
    near(disc, UP, 0.5, 0.5);
    near(disc, DOWN, 0.5, 0.5);
    // Its top is at the back. Its right is on the right from above, and from below too.
    near(disc, v(0.5, 2, -1.5), 0.75, 0.25);
    near(disc, v(-0.5, -2, -1.5), 0.75, 0.25);
  });

  it('goes once round a ring, and once round its tube from the hole', () => {
    // A tube 1 across, its middle 2.5 out.
    const ring = wrappedRing(v(6, 1, 6), 1, 48);
    const at = (x: number, y: number, z: number) => {
      const found = Array.from({ length: ring.positions!.length / 3 }, (_, i) => i).filter((i) => {
        const p = point(ring.positions!, i);
        return Math.hypot(p.x - x, p.y - y, p.z - z) < 1e-6;
      });
      return found.map((i) => [ring.uvs![2 * i]!, ring.uvs![2 * i + 1]!] as const);
    };
    expect(at(0, 0, 3)).toEqual([[0.5, 0.5]]);
    expect(at(0, 0.5, 2.5)[0]).toEqual([0.5, expect.closeTo(0.25)]);
    expect(at(0, -0.5, 2.5)[0]).toEqual([0.5, expect.closeTo(0.75)]);
    expect(at(-3, 0, 0)[0]).toEqual([0.25, 0.5]);
    expect(at(0, 0, 2).map(([, down]) => down)).toEqual([0, 1]);
  });

  describe('that a learner put there', () => {
    const STILL = v(1, 1, 1);

    it('is whole on each face of a box, in its own proportions', () => {
      // Twice as wide as it's high: the front is 2 by 4, the left 6 by 4 and the top 2 by 6.
      const box = laidWhole('box', SIZE, 48, STILL, 2);
      for (const way of [LEFT, FRONT, RIGHT, BACK, UP, DOWN]) near(box, way, 0.5, 0.5);
      near(box, v(0.95, 0.45, 3), 0.975, 0.05);
      near(box, v(-1, 1.45, -2.9), 0.5 - 2.9 / 6, 0.5 - 1.45 / 3);
      expect(() => partAt(box, v(0, 0.55, 3))).toThrow();
      expect(() => partAt(box, v(-1, 1.6, 0))).toThrow();
    });

    it('keeps its proportions on a box that’s stretched', () => {
      // Stretched to 8 by 4, the front has the picture all over its height, and room at the sides.
      const box = laidWhole('box', v(2, 4, 6), 48, v(4, 1, 1), 1);
      near(box, v(0, 1.9, 3), 0.5, 0.025);
      near(box, v(0.45, 0, 3), 0.95, 0.5);
      expect(() => partAt(box, v(0.55, 0, 3))).toThrow();
    });

    it('is whole on a disc’s top and bottom, its corners at the edge', () => {
      const disc = laidWhole('disc', v(5, 0.1, 5), 48, STILL, 4 / 3);
      near(disc, UP, 0.5, 0.5);
      near(disc, v(1.99, 0.05, -1.49), 0.9975, 0.5 - 1.49 / 3);
      near(disc, v(1.99, -0.05, 1.49), 0.9975, 0.5 - 1.49 / 3);
      for (let i = 0; i < disc.positions!.length; i += 3)
        expect(Math.hypot(disc.positions![i]!, disc.positions![i + 2]!)).toBeCloseTo(2.5);
    });

    it('goes whole round the side of a cylinder and a cone, as many times as fit', () => {
      // 1 across is 3.14 round.
      expect(timesRound('cylinder', v(1, 1, 1), 1.5)).toBe(2);
      expect(timesRound('cylinder', v(1, 1, 1), 1)).toBe(3);
      expect(timesRound('cone', v(1, 1, 1), 1.5)).toBe(1);
      expect(timesRound('cylinder', v(0.2, 3, 0.2), 1.5)).toBe(1);
      const can = v(1, 1, 1);
      const at = (turn: number, up = 0.001) =>
        v(Math.sin(2 * Math.PI * turn) / 2, up, Math.cos(2 * Math.PI * turn) / 2);
      // A square, 1 high, is 0.318 of the way round: three times, with a little room between.
      const square = laidWhole('cylinder', can, 48, STILL, 1, 3);
      for (const middle of [0, 1 / 3, 2 / 3]) near(square, at(middle), 0.5, 0.5);
      near(square, at(0.1), 0.5 + 0.1 * Math.PI, 0.5);
      near(square, at(0.1, 0.4), 0.5 + 0.1 * Math.PI, 0.1);
      expect(() => partAt(square, at(1 / 6))).toThrow();
      // Twice as wide as it's high, twice: 1.57 each, so 0.785 high.
      const wide = laidWhole('cylinder', can, 48, STILL, 2, 2);
      near(wide, at(0), 0.5, 0.5);
      near(wide, at(0.25 - 0.01), 0.98, 0.5);
      near(wide, at(0, 0.38), 0.5, 0.5 - 0.38 / 0.785);
      expect(() => partAt(wide, at(0, 0.4))).toThrow();
      // The other is round the back, where the way round starts and ends.
      near(wide, at(0.5 + 0.001), 0.504, 0.5);
      near(wide, at(0.5 - 0.1), 0.3, 0.5);
      near(wide, at(0.5 + 0.1), 0.7, 0.5);
      for (const shape of ['cylinder', 'cone'] as const)
        expect(() => partAt(laidWhole(shape, SIZE, 48, STILL, 2), DOWN)).toThrow();
    });

    it('lies on the flat sides of a cylinder, and never inside it', () => {
      const wide = laidWhole('cylinder', v(1, 1, 1), 48, STILL, 2, 2);
      const flat = Math.cos(Math.PI / 48) / 2;
      for (let i = 0; i < wide.positions!.length; i += 3) {
        const out = Math.hypot(wide.positions![i]!, wide.positions![i + 2]!);
        expect(out).toBeGreaterThan(flat - 1e-9);
        expect(out).toBeLessThan(0.5 + 1e-9);
      }
    });
  });

  it.each([
    ['box', wrappedBox(SIZE)],
    ['ball', wrappedBall(SIZE, 48)],
    ['cylinder', wrappedCylinder(SIZE, 48)],
    ['cone', wrappedCylinder(SIZE, 48, 'point')],
    ['disc', wrappedDisc(SIZE, 48)],
  ])('faces out all over a %s, and fills its box', (_, data) => {
    const [at, normals, indices] = [data.positions!, data.normals!, data.indices!];
    for (let i = 0; i < indices.length; i += 3) {
      const [p, q, r] = [0, 1, 2].map((k) => point(at, indices[i + k]!)) as [Vec3, Vec3, Vec3];
      const way = cross(sub(q, p), sub(r, p));
      // Babylon.js draws the side that a right-handed triangle turns away from.
      expect(dot(way, point(normals, indices[i]!))).toBeLessThan(0);
      expect(dot(way, p)).toBeLessThan(0);
    }
    for (const [axis, size] of [SIZE.x, SIZE.y, SIZE.z].entries()) {
      const along = Array.from(at).filter((_n, i) => i % 3 === axis);
      expect(Math.max(...along)).toBeCloseTo(size / 2);
      expect(Math.min(...along)).toBeCloseTo(-size / 2);
    }
  });
});
