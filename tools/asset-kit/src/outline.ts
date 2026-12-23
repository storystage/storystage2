/**
 * The outline of a cut-out drawing, as a flat shape. StoryStage's Storyboard draws a model's
 * edges, not the picture on it, so a drawing on a plain card would be an empty box there. Cut to
 * its outline, it's a drawing of the thing.
 */
import { type Pixels } from './pixels.ts';

/** The longest side of the grid the outline is followed on. */
const GRID = 240;
/** Squares left round the drawing, so no edge of it is cut off. */
const ROOM = 2;
/** More pieces or corners than this and a plain card does better. */
const PIECES = 40;
const CORNERS = 1500;

export interface FlatShapeMesh {
  /** Across and down, 0 to 1 of the picture. */
  points: [number, number][];
  /** Three to a triangle, anticlockwise as the picture is seen. */
  triangles: number[];
}

/** Null where there's no outline worth cutting to: a full card, or a scatter of specks. */
export function outlineOf(p: Pixels): FlatShapeMesh | null {
  const k = Math.min(1, GRID / Math.max(p.width, p.height));
  const w = Math.max(1, Math.round(p.width * k));
  const h = Math.max(1, Math.round(p.height * k));
  const on = new Uint8Array(w * h);
  for (let y = 0; y < p.height; y++)
    for (let x = 0; x < p.width; x++)
      if (p.data[(y * p.width + x) * 4 + 3]! >= 100)
        on[Math.min(h - 1, Math.floor(y * k)) * w + Math.min(w - 1, Math.floor(x * k))] = 1;
  const wide = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (on[y * w + x])
        for (let j = Math.max(0, y - ROOM); j <= Math.min(h - 1, y + ROOM); j++)
          for (let i = Math.max(0, x - ROOM); i <= Math.min(w - 1, x + ROOM); i++)
            wide[j * w + i] = 1;
  if (!wide.includes(0) || !wide.includes(1)) return null;

  const points: [number, number][] = [];
  const triangles: number[] = [];
  const loops = outerLoops(wide, w, h);
  if (loops.length > PIECES) return null;
  for (const loop of loops) {
    const ring = simpler(loop, ROOM / 2);
    if (ring.length < 3) continue;
    const base = points.length;
    points.push(...ring.map(([x, y]) => [x / w, y / h] as [number, number]));
    const cut = triangulate(ring);
    if (!cut) return null;
    triangles.push(...cut.map((i) => i + base));
  }
  return points.length && points.length <= CORNERS ? { points, triangles } : null;
}

type Point = [number, number];

/** The outside edge of each piece, along the grid's lines. Holes are left filled. */
function outerLoops(on: Uint8Array, w: number, h: number): Point[][] {
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && on[y * w + x] === 1;
  // Each edge runs with the drawing on its right, as seen with y downwards.
  const from = new Map<number, number[]>();
  const id = (x: number, y: number) => y * (w + 1) + x;
  const edge = (a: number, b: number) => from.set(a, [...(from.get(a) ?? []), b]);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!at(x, y)) continue;
      if (!at(x, y - 1)) edge(id(x, y), id(x + 1, y));
      if (!at(x + 1, y)) edge(id(x + 1, y), id(x + 1, y + 1));
      if (!at(x, y + 1)) edge(id(x + 1, y + 1), id(x, y + 1));
      if (!at(x - 1, y)) edge(id(x, y + 1), id(x, y));
    }
  const point = (i: number): Point => [i % (w + 1), Math.floor(i / (w + 1))];
  const loops: Point[][] = [];
  for (const start of from.keys())
    while (from.get(start)?.length) {
      const loop: Point[] = [];
      let here = start;
      let before: Point | null = null;
      do {
        const p = point(here);
        const ways = from.get(here)!;
        let pick = 0;
        // Where two pieces touch at a corner, turn right, so each keeps its own loop.
        if (ways.length > 1 && before) {
          const [dx, dy] = [p[0] - before[0], p[1] - before[1]];
          const right = ways.findIndex((n) => {
            const q = point(n);
            return dx * (q[1] - p[1]) - dy * (q[0] - p[0]) > 0;
          });
          if (right >= 0) pick = right;
        }
        loop.push(p);
        before = p;
        here = ways.splice(pick, 1)[0]!;
      } while (here !== start);
      if (area(loop) > 0) loops.push(loop);
    }
  return loops;
}

const area = (r: readonly Point[]) =>
  r.reduce((sum, [x, y], i) => {
    const [nx, ny] = r[(i + 1) % r.length]!;
    return sum + x * ny - nx * y;
  }, 0) / 2;

/** Douglas and Peucker's: drops corners that move the line less than `slack`. */
function simpler(loop: Point[], slack: number): Point[] {
  // Two far corners split the ring into lines.
  let far = 0;
  const away = (p: Point, q: Point) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  loop.forEach((p, i) => {
    if (away(p, loop[0]!) > away(loop[far]!, loop[0]!)) far = i;
  });
  const line = (pts: Point[]): Point[] => {
    const [a, b] = [pts[0]!, pts.at(-1)!];
    const long = away(a, b) || 1;
    let [worst, most] = [0, slack];
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i]!;
      const d = Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / long;
      if (d > most) [worst, most] = [i, d];
    }
    return worst
      ? [...line(pts.slice(0, worst + 1)).slice(0, -1), ...line(pts.slice(worst))]
      : [a, b];
  };
  return [
    ...line(loop.slice(0, far + 1)).slice(0, -1),
    ...line([...loop.slice(far), loop[0]!]).slice(0, -1),
  ];
}

/** Cuts a ring into triangles, an ear at a time. Null if it crosses itself. */
function triangulate(ring: Point[]): number[] | null {
  const turn = (a: Point, b: Point, c: Point) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const left = ring.map((_, i) => i);
  const out: number[] = [];
  while (left.length > 3) {
    const n = left.length;
    const ear = left.findIndex((b, i) => {
      const [a, c] = [left[(i + n - 1) % n]!, left[(i + 1) % n]!];
      const [pa, pb, pc] = [ring[a]!, ring[b]!, ring[c]!];
      if (turn(pa, pb, pc) <= 0) return false;
      return !left.some((j) => {
        const q = ring[j]!;
        if ([pa, pb, pc].some((v) => v[0] === q[0] && v[1] === q[1])) return false;
        return turn(pa, pb, q) >= 0 && turn(pb, pc, q) >= 0 && turn(pc, pa, q) >= 0;
      });
    });
    if (ear < 0) {
      // Three in a line can be dropped; anything else has gone wrong.
      const flat = left.findIndex(
        (b, i) => turn(ring[left[(i + n - 1) % n]!]!, ring[b]!, ring[left[(i + 1) % n]!]!) === 0,
      );
      if (flat < 0) return null;
      left.splice(flat, 1);
      continue;
    }
    out.push(left[ear]!, left[(ear + n - 1) % n]!, left[(ear + 1) % n]!);
    left.splice(ear, 1);
  }
  out.push(left[1]!, left[0]!, left[2]!);
  return out;
}
