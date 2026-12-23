/**
 * A drawing or a picture with its background cut away, as if with scissors. A photo of paper is
 * evened out first, so a shadow across the page doesn't count as part of the drawing. A drawing on
 * paper keeps a thin paper edge, so thin and open lines hold together.
 */
import { cropped, fitted, type Pixels } from './pixels.ts';

export type Cut = 'auto' | 'fill' | 'none';
export interface CutOut {
  picture: Pixels;
  /** What was done, in plain words. */
  did: string;
  warnings: string[];
}

const WORK = 1400;

const light = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

/** Grows (`on`) or shrinks a mask by `r` pixels, roughly round. */
function spread(mask: Uint8Array, w: number, h: number, r: number, on: 0 | 1): Uint8Array {
  if (r <= 0) return mask;
  // Distance to the nearest pixel that is `on`, by two sweeps (chamfer 3-4).
  const d = new Int32Array(w * h).fill(1 << 28);
  for (let i = 0; i < d.length; i++) if (mask[i] === on) d[i] = 0;
  const at = (x: number, y: number) =>
    x < 0 || y < 0 || x >= w || y >= h ? 1 << 28 : d[y * w + x]!;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      d[i] = Math.min(
        d[i]!,
        at(x - 1, y) + 3,
        at(x, y - 1) + 3,
        at(x - 1, y - 1) + 4,
        at(x + 1, y - 1) + 4,
      );
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      d[i] = Math.min(
        d[i]!,
        at(x + 1, y) + 3,
        at(x, y + 1) + 3,
        at(x + 1, y + 1) + 4,
        at(x - 1, y + 1) + 4,
      );
    }
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = d[i]! <= r * 3 ? on : 1 - on;
  return out;
}

/** What can be reached from the picture's edges without crossing the mask. */
function outside(mask: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h);
  const stack: number[] = [];
  const visit = (i: number) => {
    if (!mask[i] && !out[i]) {
      out[i] = 1;
      stack.push(i);
    }
  };
  for (let x = 0; x < w; x++) {
    visit(x);
    visit((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    visit(y * w);
    visit(y * w + w - 1);
  }
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % w;
    if (x > 0) visit(i - 1);
    if (x < w - 1) visit(i + 1);
    if (i >= w) visit(i - w);
    if (i < w * (h - 1)) visit(i + w);
  }
  return out;
}

/** The mask without specks: pieces smaller than `share` of the largest. */
function withoutSpecks(
  mask: Uint8Array,
  w: number,
  h: number,
  share: number,
): { mask: Uint8Array; pieces: number } {
  const label = new Int32Array(w * h);
  const sizes = [0];
  const stack: number[] = [];
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || label[s]) continue;
    const id = sizes.length;
    let n = 0;
    label[s] = id;
    stack.push(s);
    while (stack.length) {
      const i = stack.pop()!;
      n++;
      const x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
        if (j >= 0 && j < mask.length && mask[j] && !label[j]) {
          label[j] = id;
          stack.push(j);
        }
    }
    sizes.push(n);
  }
  const biggest = sizes.reduce((a, b) => Math.max(a, b), 0);
  const keep = sizes.map((n) => n >= biggest * share);
  return {
    mask: mask.map((_, i) => (label[i]! > 0 && keep[label[i]!] ? 1 : 0)),
    pieces: keep.slice(1).filter(Boolean).length,
  };
}

/** Fits a picture's kept part, and paints clear pixels like their neighbours, so edges stay clean. */
function trimmed(p: Pixels, mask: Uint8Array): Pixels {
  const { width: w, height: h, data } = p;
  let [x0, y0, x1, y1] = [w, h, -1, -1];
  for (let i = 0; i < mask.length; i++)
    if (mask[i]) {
      const x = i % w;
      const y = (i / w) | 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  const known = mask.slice();
  for (let pass = 0; pass < 4; pass++) {
    const add: number[] = [];
    for (let y = Math.max(1, y0 - 5); y < Math.min(h - 1, y1 + 6); y++)
      for (let x = Math.max(1, x0 - 5); x < Math.min(w - 1, x1 + 6); x++) {
        const i = y * w + x;
        if (known[i]) continue;
        const from = [i - 1, i + 1, i - w, i + w].find((j) => known[j]);
        if (from === undefined) continue;
        for (let k = 0; k < 3; k++) data[i * 4 + k] = data[from * 4 + k]!;
        add.push(i);
      }
    for (const i of add) known[i] = 1;
  }
  for (let i = 0; i < mask.length; i++) {
    data[i * 4 + 3] = mask[i] ? 255 : 0;
    if (!known[i]) data.fill(255, i * 4, i * 4 + 3); // nothing of the background stays in the file
  }
  const pad = 2;
  // The bottom has no space under it, so the cut-out stands on the ground.
  const [cx, cy] = [Math.max(0, x0 - pad), Math.max(0, y0 - pad)];
  return cropped(p, cx, cy, Math.min(w, x1 + 1 + pad) - cx, y1 + 1 - cy);
}

export function cutOut(source: Pixels, max: number, fill = false): CutOut {
  const p = fitted({ ...source, data: source.data.slice() }, WORK);
  const { width: w, height: h, data } = p;
  const n = w * h;
  const warnings: string[] = [];

  // Cut out already.
  let clear = 0;
  for (let i = 0; i < n; i++) if (data[i * 4 + 3]! < 128) clear++;
  if (clear > n * 0.02) {
    const mask = new Uint8Array(n);
    for (let i = 0; i < n; i++) mask[i] = data[i * 4 + 3]! >= 128 ? 1 : 0;
    if (!mask.includes(1)) throw new Error('This picture is wholly see-through.');
    return {
      picture: fitted(trimmed(p, mask), max),
      did: 'Its background was see-through already.',
      warnings,
    };
  }

  // Its background, from the picture's edges.
  const edge: number[][] = [];
  const step = Math.max(1, Math.floor((w + h) / 400));
  for (let x = 0; x < w; x += step)
    for (const y of [1, h - 2]) edge.push([...data.subarray((y * w + x) * 4, (y * w + x) * 4 + 3)]);
  for (let y = 0; y < h; y += step)
    for (const x of [1, w - 2]) edge.push([...data.subarray((y * w + x) * 4, (y * w + x) * 4 + 3)]);
  const median = [0, 1, 2].map(
    (k) => edge.map((e) => e[k]!).sort((a, b) => a - b)[edge.length >> 1]!,
  );
  const paper =
    light(median[0]!, median[1]!, median[2]!) > 110 &&
    Math.max(...median) - Math.min(...median) < 55;

  const ink = new Uint8Array(n);
  if (paper) {
    // The paper's own brightness, place by place: the bright part of each small tile.
    const T = 24;
    const [tw, th] = [Math.ceil(w / T), Math.ceil(h / T)];
    const tile = new Float32Array(tw * th * 3);
    for (let ty = 0; ty < th; ty++)
      for (let tx = 0; tx < tw; tx++) {
        const px: number[][] = [];
        for (let y = ty * T; y < Math.min(h, (ty + 1) * T); y += 2)
          for (let x = tx * T; x < Math.min(w, (tx + 1) * T); x += 2)
            px.push([...data.subarray((y * w + x) * 4, (y * w + x) * 4 + 3)]);
        px.sort((a, b) => light(a[0]!, a[1]!, a[2]!) - light(b[0]!, b[1]!, b[2]!));
        const at = px[Math.floor(px.length * 0.85)]!;
        for (let k = 0; k < 3; k++) tile[(ty * tw + tx) * 3 + k] = at[k]!;
      }
    // A tile wholly covered by the drawing isn't paper: take the paper round it.
    const bright = Array.from({ length: tw * th }, (_, i) =>
      light(tile[i * 3]!, tile[i * 3 + 1]!, tile[i * 3 + 2]!),
    );
    const typical = light(median[0]!, median[1]!, median[2]!);
    const good = bright.map((b, i) => {
      // Paper in shadow is darker but much the same colour; a crayoned part isn't.
      const c = [0, 1, 2].map((k) => tile[i * 3 + k]! / Math.max(1, median[k]!));
      return b > typical * 0.45 && (Math.max(...c) - Math.min(...c)) / Math.max(...c) < 0.17;
    });
    // A tile that is nearly all drawing gives a paper that's too dark: compare it with those round it.
    const first = good.slice();
    for (let i = 0; i < good.length; i++) {
      if (!first[i]) continue;
      const round: number[] = [];
      for (let y = Math.max(0, ((i / tw) | 0) - 3); y <= Math.min(th - 1, ((i / tw) | 0) + 3); y++)
        for (let x = Math.max(0, (i % tw) - 3); x <= Math.min(tw - 1, (i % tw) + 3); x++)
          if (first[y * tw + x]) round.push(bright[y * tw + x]!);
      round.sort((a, b) => a - b);
      if (bright[i]! < round[round.length >> 1]! * 0.93) good[i] = false;
    }
    if (!good.includes(true)) good.fill(true);
    const sure = good.slice();
    for (let pass = 0; pass < Math.max(tw, th) && good.includes(false); pass++) {
      const was = good.slice();
      for (let i = 0; i < good.length; i++) {
        if (was[i]) continue;
        const x = i % tw;
        const near = [x > 0 ? i - 1 : -1, x < tw - 1 ? i + 1 : -1, i - tw, i + tw].filter(
          (j) => j >= 0 && j < was.length && was[j],
        );
        if (!near.length) continue;
        for (let k = 0; k < 3; k++)
          tile[i * 3 + k] = near.reduce((a, j) => a + tile[j * 3 + k]!, 0) / near.length;
        good[i] = true;
      }
    }
    // Even out the filled-in tiles between the ones that really are paper.
    for (let pass = 0; pass < 60; pass++)
      for (let i = 0; i < sure.length; i++) {
        if (sure[i]) continue;
        const x = i % tw;
        const near = [x > 0 ? i - 1 : -1, x < tw - 1 ? i + 1 : -1, i - tw, i + tw].filter(
          (j) => j >= 0 && j < sure.length,
        );
        for (let k = 0; k < 3; k++)
          tile[i * 3 + k] = near.reduce((a, j) => a + tile[j * 3 + k]!, 0) / near.length;
      }
    const sample = (x: number, y: number, k: number) => {
      const fx = Math.min(tw - 1, Math.max(0, x / T - 0.5));
      const fy = Math.min(th - 1, Math.max(0, y / T - 0.5));
      const [x0, y0] = [Math.floor(fx), Math.floor(fy)];
      const [x1, y1] = [Math.min(tw - 1, x0 + 1), Math.min(th - 1, y0 + 1)];
      const [a, b] = [fx - x0, fy - y0];
      const t = (tx: number, ty: number) => tile[(ty * tw + tx) * 3 + k]!;
      return (
        t(x0, y0) * (1 - a) * (1 - b) +
        t(x1, y0) * a * (1 - b) +
        t(x0, y1) * (1 - a) * b +
        t(x1, y1) * a * b
      );
    };
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        for (let k = 0; k < 3; k++)
          data[i * 4 + k] = Math.min(
            255,
            Math.round((data[i * 4 + k]! * 250) / Math.max(40, sample(x, y, k))),
          );
        const [r, g, b] = [data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!];
        ink[i] = light(r, g, b) < 205 || Math.max(r, g, b) - Math.min(r, g, b) > 34 ? 1 : 0;
      }
  } else
    for (let i = 0; i < n; i++) {
      const d = Math.hypot(
        data[i * 4]! - median[0]!,
        data[i * 4 + 1]! - median[1]!,
        data[i * 4 + 2]! - median[2]!,
      );
      ink[i] = d > 60 ? 1 : 0;
    }

  // Single stray pixels go before the mask is grown, or they'd grow too.
  const solid = spread(spread(ink, w, h, 1, 0), w, h, 1, 1);
  const marks = solid.some((v) => v)
    ? ink.map((v, i) => (v && (solid[i] || neighbours(ink, w, i) >= 3) ? 1 : 0))
    : ink;
  // A wide reach would join on stray marks, so they go first; a dot inside is filled in anyway.
  const thick = fill ? withoutSpecks(marks, w, h, 0.02).mask : marks;
  const reach = Math.max(3, Math.round(Math.max(w, h) * (paper ? 0.012 : 0.003)));
  const border = paper ? Math.round(reach * 0.65) : -1;
  const area = (m: Uint8Array) => m.reduce((a, v) => a + v, 0);
  const cutAt = (r: number) =>
    spread(
      outside(spread(thick, w, h, r, 1), w, h).map((v) => 1 - v),
      w,
      h,
      r - border,
      0,
    );
  let mask: Uint8Array = cutAt(reach);
  // An outline with a small gap in it: closing the gap fills the drawing in.
  if (paper)
    for (const share of fill ? [0.03, 0.045, 0.06, 0.08, 0.1, 0.13, 0.16] : [0.02, 0.03, 0.045]) {
      const closed = cutAt(Math.round(Math.max(w, h) * share));
      if (area(closed) > area(mask) * 1.5) {
        mask = closed;
        break;
      }
    }
  const tidy = withoutSpecks(mask, w, h, 0.02);
  mask = tidy.mask;
  let kept = 0;
  for (const v of mask) kept += v;
  if (kept < n * 0.01)
    throw new Error(
      'Nothing was left after the background was cut away. Use the whole picture instead (--cut none), or a clearer photo.',
    );
  if (kept > n * 0.93)
    warnings.push(
      "Almost none of the background was cut away. If it's a photo of paper, crop it so only the paper shows, with no table round it. Or use the whole picture (--cut none).",
    );
  const box = [w, h, 0, 0];
  for (let i = 0; i < n; i++)
    if (mask[i]) {
      box[0] = Math.min(box[0]!, i % w);
      box[2] = Math.max(box[2]!, i % w);
      box[1] = Math.min(box[1]!, (i / w) | 0);
      box[3] = Math.max(box[3]!, (i / w) | 0);
    }
  if (paper && kept < (box[2]! - box[0]!) * (box[3]! - box[1]!) * 0.25)
    warnings.push(
      'It may be see-through inside its outline. If it should be filled in, close any gaps in the outline with a dark pen, or colour it in, and photograph it again. For now, --cut fill leaves the paper in.',
    );
  if (tidy.pieces > 3)
    warnings.push(
      `It came out in ${tidy.pieces} separate pieces. Look at the picture: some may be marks to crop out.`,
    );
  return {
    picture: fitted(trimmed(p, mask), max),
    did: paper
      ? 'The paper was cut away round the drawing, leaving a thin paper edge.'
      : 'Its plain background was cut away.',
    warnings,
  };
}

const neighbours = (m: Uint8Array, w: number, i: number) =>
  (m[i - 1] ?? 0) +
  (m[i + 1] ?? 0) +
  (m[i - w] ?? 0) +
  (m[i + w] ?? 0) +
  (m[i - w - 1] ?? 0) +
  (m[i - w + 1] ?? 0) +
  (m[i + w - 1] ?? 0) +
  (m[i + w + 1] ?? 0);

/** The cut-out on a plain blue ground, so it can be checked in any viewer. */
export function onBlue(p: Pixels): Pixels {
  const data = p.data.slice();
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3]! / 255;
    [150, 200, 240].forEach((v, k) => (data[i + k] = Math.round(data[i + k]! * a + v * (1 - a))));
    data[i + 3] = 255;
  }
  return { ...p, data };
}
