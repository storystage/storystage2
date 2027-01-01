/**
 * How a picture goes round a simple shape (spec 03 section 1.9). Its left is on the left of the shape
 * as it's faced, and its top is up.
 *
 * **As a learner puts it there** (`laidWhole`), it's never cut up or stretched:
 * - A **box** has it whole on each face, and a **disc** on its top and its bottom, in its own
 *   proportions. The shape's colour is round it.
 * - A **cylinder** or a **cone** has it whole round the side, in its own proportions too, as many times
 *   as fit (`timesRound`). What's between them, and the ends, are the shape's colour.
 *
 * **As Alice puts it there** (`wrappedShape`; `pictureLayout: 'net'`), so that a world's shapes look as
 * they did:
 * - A **box** is a net: a cross four faces wide and three tall. The front is second from the left.
 * - A **cylinder** or a **cone** has the middle third of it once round the side. The ends are circles
 *   in the thirds above and below.
 * - A **disc** has the biggest circle that fits in it on its top, and on its bottom.
 *
 * Both ways, a **ball** has it once round, its middle at the front, and its edges meeting behind. So
 * has a **ring**, which it also goes round the tube of: its top edge is inside, by the hole, and it
 * goes over the top, down the outside and back underneath.
 */
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import type { Vec3 } from '@storystage/story-api';
import { add, cross, dot, scale as by, sub, v } from '../math.ts';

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

/** A box centred on nothing, with its picture as a net. */
export function wrappedBox({ x, y, z }: Vec3): VertexData {
  const surface = new Surface();
  for (const { out, right, up, net } of FACES) {
    const [left, end, top, bottom] = net;
    const corner = (across: -1 | 1, high: -1 | 1): Corner => {
      const p = add(out, add(by(right, across), by(up, high)));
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

/** A part of a shape's side, or of a picture: how far across and how far down it starts and ends. */
interface Part {
  readonly across: readonly [number, number];
  readonly down: readonly [number, number];
}

const WHOLE: Part = { across: [0, 1], down: [0, 1] };

/** Where the side has corners in a part of it, and the part's own two ends. */
const between = ([from, to]: readonly [number, number], corners: readonly number[]) => [
  from,
  ...corners.filter((c) => c > from + 1e-9 && c < to - 1e-9),
  to,
];

/** The side of a cylinder, or of a cone with its point up: this part of it, with that of the picture. */
function side(
  surface: Surface,
  { x, y, z }: Vec3,
  sides: number,
  isCone: boolean,
  part: Part,
  shown: Part,
): void {
  // Between two corners the side is flat, and so is a picture that starts or ends there.
  const way = (across: number) => {
    const [before, after] = [Math.floor(across * sides), Math.ceil(across * sides)];
    const [a, b] = [round(before / sides), round(after / sides)];
    const share = across * sides - before;
    return { x: a.x + (b.x - a.x) * share, z: a.z + (b.z - a.z) * share };
  };
  const mixed = ([from, to]: readonly [number, number], share: number) =>
    from + (to - from) * share;
  const shareOf = ([from, to]: readonly [number, number], at: number) => (at - from) / (to - from);
  // A cone's side narrows, so a picture on it needs rows to stay straight.
  const rows = between(part.down, steps(isCone ? sides / 4 : 1));
  const columns = between(part.across, steps(sides));
  surface.sheet(
    rows.map((down) =>
      columns.map((across) => {
        const { x: right, z: front } = way(across);
        const wide = isCone ? down : 1;
        return {
          at: v((right * wide * x) / 2, (0.5 - down) * y, (front * wide * z) / 2),
          facing: v(right / x, isCone ? 0.5 / y : 0, front / z),
          across: mixed(shown.across, shareOf(part.across, across)),
          down: mixed(shown.down, shareOf(part.down, down)),
        };
      }),
    ),
  );
}

/** A cylinder, or a cone with its point up. */
export function wrappedCylinder(
  { x, y, z }: Vec3,
  sides: number,
  top: 'flat' | 'point' = 'flat',
): VertexData {
  const surface = new Surface();
  const isCone = top === 'point';
  side(surface, { x, y, z }, sides, isCone, WHOLE, { across: [0, 1], down: [ABOVE, BELOW] });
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

/** A disc lying flat, with the circle in the middle of its picture on both faces. */
export function wrappedDisc({ x, y, z }: Vec3, sides: number): VertexData {
  const surface = new Surface();
  for (const up of [1, -1]) {
    // Its top is at the back on both faces, and it's no mirror image from below.
    const place = (p: { readonly x: number; readonly z: number }) =>
      surface.corner({
        at: v((p.x * x) / 2, (up * y) / 2, (p.z * z) / 2),
        facing: v(0, up, 0),
        across: 0.5 + (up * p.x) / 2,
        down: 0.5 + p.z / 2,
      });
    const centre = place({ x: 0, z: 0 });
    const edge = steps(sides).map((across) => place(round(across)));
    for (let i = 1; i < edge.length; i++) surface.triangle(centre, edge[i - 1]!, edge[i]!);
  }
  return surface.data();
}

/** A ring lying flat, its tube `tube` thick before it's stretched to its height and its depth. */
export function wrappedRing({ x, y, z }: Vec3, tube: number, sides: number): VertexData {
  const surface = new Surface();
  const [middle, thick] = [(x - tube) / 2, tube / 2];
  surface.sheet(
    steps(sides / 2).map((down) => {
      // From the hole, over the top, to the outside, and back underneath.
      const angle = 2 * Math.PI * down;
      const [out, up] = [-Math.cos(angle), Math.sin(angle)];
      return steps(sides).map((across) => {
        const way = round(across);
        const from = middle + thick * out;
        return {
          at: v(way.x * from, (up * y) / 2, (way.z * from * z) / x),
          facing: v(way.x * out, (up * tube) / y, (way.z * out * x) / z),
          across,
          down,
        };
      });
    }),
  );
  return surface.data();
}

/** The way round a cylinder, or a cone half-way up its side. */
const wayRound = (shape: 'cylinder' | 'cone', { x, z }: Vec3) =>
  (Math.PI * (x + z)) / (shape === 'cone' ? 4 : 2);

/**
 * How many times a learner's picture goes round the side of a cylinder or a cone of this size, where
 * it's `across` wide for each 1 of its height: as often as it fits, about as high as the side.
 */
export const timesRound = (shape: 'cylinder' | 'cone', size: Vec3, across: number): number =>
  Math.max(1, Math.round(wayRound(shape, size) / (size.y * across)));

/**
 * A learner's picture, for the shape's own surface to show round. `scale` is how far the shape is
 * stretched: the picture keeps its proportions, `across` for each 1 of its height.
 */
export function laidWhole(
  shape: 'box' | 'disc' | 'cylinder' | 'cone',
  size: Vec3,
  sides: number,
  scale: Vec3,
  across: number,
  times = 1,
): VertexData {
  const surface = new Surface();
  const real = v(
    size.x * Math.abs(scale.x),
    size.y * Math.abs(scale.y),
    size.z * Math.abs(scale.z),
  );
  if (shape === 'cylinder' || shape === 'cone') {
    // Each has the same share of the way round, and is whole in the middle of it.
    const wide = wayRound(shape, real) / times;
    const h = Math.min(real.y, wide / across);
    const [half, high] = [(h * across) / wide / times / 2, h / real.y / 2];
    for (let i = 0; i < times; i++) {
      // The first is in the middle of the front.
      const middle = (0.5 + i / times) % 1;
      const down = [0.5 - high, 0.5 + high] as const;
      const put = (from: number, to: number, shown: readonly [number, number]) =>
        side(
          surface,
          size,
          sides,
          shape === 'cone',
          { across: [from, to], down },
          {
            across: shown,
            down: [0, 1],
          },
        );
      const [from, to] = [middle - half, middle + half];
      // One right at the back is where the way round starts and ends.
      if (from < -1e-9) {
        const cut = -from / (2 * half);
        put(1 + from, 1, [0, cut]);
        put(0, to, [cut, 1]);
      } else put(Math.max(0, from), Math.min(1, to), [0, 1]);
    }
    return surface.data();
  }
  for (const { out, right, up } of FACES) {
    if (shape === 'disc' && out.y === 0) continue;
    const [wide, high] = [Math.abs(dot(right, real)), Math.abs(dot(up, real))];
    // How much of the face it takes each way. On a disc its corners touch the edge.
    const h =
      shape === 'disc' ? 1 / Math.hypot(across / wide, 1 / high) : Math.min(high, wide / across);
    const part = { across: (h * across) / wide, high: h / high };
    const corner = (x: -1 | 1, y: -1 | 1): Corner => {
      const p = add(out, add(by(right, x * part.across), by(up, y * part.high)));
      return {
        at: v((p.x * size.x) / 2, (p.y * size.y) / 2, (p.z * size.z) / 2),
        facing: out,
        across: x < 0 ? 0 : 1,
        down: y > 0 ? 0 : 1,
      };
    };
    surface.sheet([
      [corner(-1, 1), corner(1, 1)],
      [corner(-1, -1), corner(1, -1)],
    ]);
  }
  return surface.data();
}
