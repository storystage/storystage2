/**
 * The edges of the ink in a picture, for the sides of 3D text (`babylon/words.ts`): marching
 * squares, made simpler. No font's own outlines are needed, so any letter that can be drawn has
 * sides, whatever its alphabet, and a hole, as in "8", is an outline of its own.
 */

/** A closed line, x and y by turns, in pixels from the top left: the ink is on its left as it goes. */
export type Outline = Float32Array;

/** A pixel at least this solid is ink: half, where the eye sees a smoothed edge. */
const INK = 128;
/** Every other pixel is looked at, or fewer of a longer text: about this many places at most. */
const MOST_PLACES = 300_000;
/** How far from the ink's edge an outline may be, in pixels, for each pixel looked past. */
const NEAR = 0.3;

/** Which sides of a square, from its top clockwise, a line goes between, by its corners' ink. */
const TOP = 0;
const RIGHT = 1;
const BOTTOM = 2;
const LEFT = 3;
const LINES: readonly (readonly (readonly [number, number])[])[] = [
  [],
  [[LEFT, TOP]],
  [[TOP, RIGHT]],
  [[LEFT, RIGHT]],
  [[RIGHT, BOTTOM]],
  [
    [LEFT, TOP],
    [RIGHT, BOTTOM],
  ],
  [[TOP, BOTTOM]],
  [[LEFT, BOTTOM]],
  [[BOTTOM, LEFT]],
  [[BOTTOM, TOP]],
  [
    [TOP, RIGHT],
    [BOTTOM, LEFT],
  ],
  [[BOTTOM, RIGHT]],
  [[RIGHT, LEFT]],
  [[RIGHT, TOP]],
  [[TOP, LEFT]],
  [],
];

/** The outlines in a picture's fourth channel. `pixels` has four numbers for each, as a canvas's. */
export function outlines(pixels: ArrayLike<number>, width: number, height: number): Outline[] {
  const step = Math.max(2, Math.ceil(Math.sqrt((width * height) / MOST_PLACES)));
  // One more place all round, with no ink, so that every line closes.
  const across = Math.ceil(width / step) + 2;
  const down = Math.ceil(height / step) + 2;
  const solid = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < width && y < height ? pixels[(y * width + x) * 4 + 3]! : 0;
  const ink = new Uint8Array(across * down);
  for (let y = 0; y < down - 2; y++)
    for (let x = 0, from = y * step * width * 4 + 3; x < across - 2; x++, from += step * 4)
      if (pixels[from]! >= INK) ink[(y + 1) * across + x + 1] = 1;

  // A line crosses from one side of a square to another. Each side is named by its corner nearest
  // the top left: twice that for one that goes across, and one more for one that goes down.
  // `next` has one more than the side a line goes on to, so nothing is none.
  const next = new Int32Array(across * down * 2);
  const starts: number[] = [];
  for (let y = 0; y < down - 1; y++)
    for (let i = y * across, end = i + across - 1; i < end; i++) {
      const [below, corner] = [i + across, ink[i]! | (ink[i + 1]! << 1)];
      const shape = corner | (ink[below + 1]! << 2) | (ink[below]! << 3);
      if (shape === 0 || shape === 15) continue;
      const sides = [2 * i, 2 * i + 3, 2 * below, 2 * i + 1];
      for (const [from, to] of LINES[shape]!) {
        next[sides[from]!] = sides[to]! + 1;
        starts.push(sides[from]!);
      }
    }

  /** Where along a side, in pixels, the ink starts or ends: between two pixels, by how solid each is. */
  const crossing = (side: number, points: number[]) => {
    const i = side >> 1;
    const [x, y] = [((i % across) - 1) * step, (Math.floor(i / across) - 1) * step];
    const [dx, dy] = side & 1 ? [0, 1] : [1, 0];
    let was = solid(x, y);
    const inked = was >= INK;
    for (let n = 1; n <= step; n++) {
      const now = solid(x + n * dx, y + n * dy);
      if (now >= INK === inked && n < step) {
        was = now;
        continue;
      }
      const t = n - 1 + (now === was ? 0.5 : (INK - was) / (now - was));
      points.push(x + 0.5 + t * dx, y + 0.5 + t * dy);
      return;
    }
  };

  const all: Outline[] = [];
  for (const start of starts) {
    const points: number[] = [];
    for (let side = start; next[side];) {
      crossing(side, points);
      const to = next[side]! - 1;
      next[side] = 0;
      side = to;
    }
    if (points.length === 0) continue;
    const outline = simpler(points, NEAR * step);
    if (outline.length >= 6) all.push(outline);
  }
  return all;
}

/** A closed line with only the points it needs to be within `near` of all it had (Douglas–Peucker). */
function simpler(points: readonly number[], near: number): Outline {
  const count = points.length / 2;
  const x = (i: number) => points[2 * (i % count)]!;
  const y = (i: number) => points[2 * (i % count) + 1]!;
  // From two points far apart, so that neither half is a line back to where it started.
  let far = 0;
  let most = 0;
  for (let i = 1; i < count; i++) {
    const away = (x(i) - x(0)) ** 2 + (y(i) - y(0)) ** 2;
    if (away > most) [most, far] = [away, i];
  }
  const kept = new Uint8Array(count);
  kept[0] = kept[far] = 1;
  const parts: [number, number][] = [
    [0, far],
    [far, count],
  ];
  for (let part = parts.pop(); part; part = parts.pop()) {
    const [from, to] = part;
    const [dx, dy] = [x(to) - x(from), y(to) - y(from)];
    const long = Math.hypot(dx, dy) || 1;
    let worst = near;
    let at = -1;
    for (let i = from + 1; i < to; i++) {
      const off = Math.abs((x(i) - x(from)) * dy - (y(i) - y(from)) * dx) / long;
      if (off > worst) [worst, at] = [off, i];
    }
    if (at < 0) continue;
    kept[at] = 1;
    parts.push([from, at], [at, to]);
  }
  const line: number[] = [];
  for (let i = 0; i < count; i++) if (kept[i]) line.push(x(i), y(i));
  return Float32Array.from(line);
}
