/**
 * How a picture goes round a simple shape, as Alice puts it there (spec 03 section 1.9), so that an
 * Alice world's boxes and balls look as they did. A picture's left is on the left of the shape as
 * it's faced, and its top is up.
 *
 * - A **box** is a net: a cross four faces wide and three tall. The front is second from the left.
 * - A **ball** has the picture once round it. Its middle is at the front, and its edges meet behind.
 * - A **cylinder** or a **cone** has the middle third of it once round the side. The ends are circles
 *   in the thirds above and below.
 */
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import type { Vec3 } from '@storystage/story-api';
import { add, cross, dot, scale, sub, v } from '../math.ts';

/** Alice's own numbers for where a box's net and a cylinder's side start and stop. */
const [ABOVE, BELOW] = [0.33, 0.66];

/** Somewhere on a shape: where it is, which way it faces, and which part of the picture is there. */
interface Corner {
  readonly at: Vec3;
  readonly facing: Vec3;
  /** From the picture's left, and from its top, 0 to 1. */
  readonly across: number;
  readonly down: number;
}

class Surface {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly indices: number[] = [];

  corner({ at, facing, across, down }: Corner): number {
    const length = Math.hypot(facing.x, facing.y, facing.z);
    this.positions.push(at.x, at.y, at.z);
    this.normals.push(facing.x / length, facing.y / length, facing.z / length);
    this.uvs.push(across, down);
    return this.positions.length / 3 - 1;
  }

  /** A triangle that faces the way its corners do. One that's only a line is left out. */
  triangle(a: number, b: number, c: number): void {
    const from = (list: readonly number[], i: number) =>
      v(list[3 * i]!, list[3 * i + 1]!, list[3 * i + 2]!);
    const [p, q, r] = [a, b, c].map((i) => from(this.positions, i)) as [Vec3, Vec3, Vec3];
    const facing = [a, b, c].map((i) => from(this.normals, i)).reduce(add);
    const way = dot(cross(sub(q, p), sub(r, p)), facing);
    if (Math.abs(way) < 1e-12) return;
    this.indices.push(...(way < 0 ? [a, b, c] : [a, c, b]));
  }

  /** Rows of corners, each as long as the next, joined up. */
  sheet(rows: readonly (readonly Corner[])[]): void {
    const at = rows.map((row) => row.map((corner) => this.corner(corner)));
    for (let i = 1; i < at.length; i++)
      for (let j = 1; j < at[i]!.length; j++) {
        const [a, b, c, d] = [at[i - 1]![j - 1]!, at[i - 1]![j]!, at[i]![j]!, at[i]![j - 1]!];
        this.triangle(a, b, c);
        this.triangle(a, c, d);
      }
  }

  data(): VertexData {
    const data = new VertexData();
    data.positions = this.positions;
    data.normals = this.normals;
    data.uvs = this.uvs;
    data.indices = this.indices;
    return data;
  }
}

/** A box's sides, each with its right and its up as it's looked at, and its place in the net. */
const FACES = [
  { out: v(-1, 0, 0), right: v(0, 0, 1), up: v(0, 1, 0), net: [0, 0.25, ABOVE, BELOW] },
  { out: v(0, 0, 1), right: v(1, 0, 0), up: v(0, 1, 0), net: [0.25, 0.5, ABOVE, BELOW] },
  { out: v(1, 0, 0), right: v(0, 0, -1), up: v(0, 1, 0), net: [0.5, 0.75, ABOVE, BELOW] },
  { out: v(0, 0, -1), right: v(-1, 0, 0), up: v(0, 1, 0), net: [0.75, 1, ABOVE, BELOW] },
  { out: v(0, 1, 0), right: v(1, 0, 0), up: v(0, 0, -1), net: [0.25, 0.5, 0, ABOVE] },
  { out: v(0, -1, 0), right: v(1, 0, 0), up: v(0, 0, 1), net: [0.25, 0.5, BELOW, 1] },
] as const;

/** A box centred on nothing, with its picture as a net, or whole on each side. */
export function wrappedBox({ x, y, z }: Vec3, asNet = true): VertexData {
  const surface = new Surface();
  for (const { out, right, up, net } of FACES) {
    const [left, end, top, bottom] = asNet ? net : [0, 1, 0, 1];
    const corner = (across: -1 | 1, high: -1 | 1): Corner => {
      const p = add(out, add(scale(right, across), scale(up, high)));
      return {
        at: v((p.x * x) / 2, (p.y * y) / 2, (p.z * z) / 2),
        facing: out,
        across: across < 0 ? left : end,
        down: high > 0 ? top : bottom,
      };
    };
    surface.sheet([
      [corner(-1, 1), corner(1, 1)],
      [corner(-1, -1), corner(1, -1)],
    ]);
  }
  return surface.data();
}

const steps = (count: number) => Array.from({ length: count + 1 }, (_, i) => i / count);

/** The way round from the back, by the left as it's faced, to the back again. */
const round = (across: number) => {
  const angle = 2 * Math.PI * (across - 0.5);
  return { x: Math.sin(angle), z: Math.cos(angle) };
};

export function wrappedBall({ x, y, z }: Vec3, sides: number): VertexData {
  const surface = new Surface();
  surface.sheet(
    steps(sides / 2).map((down) => {
      const [out, up] = [Math.sin(Math.PI * down), Math.cos(Math.PI * down)];
      return steps(sides).map((across) => {
        const way = round(across);
        const p = v(way.x * out, up, way.z * out);
        return {
          at: v((p.x * x) / 2, (p.y * y) / 2, (p.z * z) / 2),
          facing: v(p.x / x, p.y / y, p.z / z),
          across,
          down,
        };
      });
    }),
  );
  return surface.data();
}

/** A cylinder, or a cone with its point up. */
export function wrappedCylinder(
  { x, y, z }: Vec3,
  sides: number,
  top: 'flat' | 'point' = 'flat',
): VertexData {
  const surface = new Surface();
  const isCone = top === 'point';
  // A cone's side narrows, so a picture on it needs rows to stay straight.
  surface.sheet(
    steps(isCone ? sides / 4 : 1).map((down) =>
      steps(sides).map((across) => {
        const way = round(across);
        const wide = isCone ? down : 1;
        return {
          at: v((way.x * wide * x) / 2, (0.5 - down) * y, (way.z * wide * z) / 2),
          facing: v(way.x / x, isCone ? 0.5 / y : 0, way.z / z),
          across,
          down: ABOVE + (BELOW - ABOVE) * down,
        };
      }),
    ),
  );
  for (const up of isCone ? [-1] : [1, -1]) {
    const middle = up > 0 ? 1 / 6 : 5 / 6;
    // The edge nearest the side's part of the picture is at the front.
    const place = (p: { readonly x: number; readonly z: number }) =>
      surface.corner({
        at: v((p.x * x) / 2, (up * y) / 2, (p.z * z) / 2),
        facing: v(0, up, 0),
        across: 0.5 + p.x / 6,
        down: middle + (up * p.z) / 6,
      });
    const centre = place({ x: 0, z: 0 });
    const edge = steps(sides).map((across) => place(round(across)));
    for (let i = 1; i < edge.length; i++) surface.triangle(centre, edge[i - 1]!, edge[i]!);
  }
  return surface.data();
}
