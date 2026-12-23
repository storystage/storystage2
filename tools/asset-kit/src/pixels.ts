/**
 * Pictures without any graphics library: PNG in and out, JPEG in (jpeg-js), the turn a phone's
 * camera records, and shrinking. Everything is red, green, blue and alpha, 8 bits each.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { deflateSync, inflateSync } from 'node:zlib';
import { decode as decodeJpegBytes } from 'jpeg-js';
import { PICTURE_LIMITS, pictureSize } from '@storystage/backstage-import';

export interface Pixels {
  width: number;
  height: number;
  data: Uint8Array;
}

const u32 = (b: Uint8Array, i: number) =>
  ((b[i]! << 24) | (b[i + 1]! << 16) | (b[i + 2]! << 8) | b[i + 3]!) >>> 0;

function decodePng(b: Uint8Array): Pixels {
  const w = u32(b, 16);
  const h = u32(b, 20);
  const depth = b[24]!;
  const type = b[25]!;
  if (b[28] !== 0)
    throw new Error(
      'This PNG is interlaced. Open it and save it again as an ordinary PNG or JPEG.',
    );
  let palette: Uint8Array | null = null;
  let clear: Uint8Array | null = null;
  const parts: Uint8Array[] = [];
  for (let i = 8; i + 8 <= b.length;) {
    const n = u32(b, i);
    const name = String.fromCharCode(...b.subarray(i + 4, i + 8));
    const body = b.subarray(i + 8, i + 8 + n);
    if (name === 'PLTE') palette = body;
    else if (name === 'tRNS') clear = body;
    else if (name === 'IDAT') parts.push(body);
    else if (name === 'IEND') break;
    i += 12 + n;
  }
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  if (!channels) throw new Error('This PNG is damaged.');
  const bits = channels * depth;
  const stride = Math.ceil((w * bits) / 8);
  const bpp = Math.max(1, bits >> 3);
  const raw = new Uint8Array(
    inflateSync(Buffer.concat(parts), { maxOutputLength: (stride + 1) * h + 64 }),
  );
  if (raw.length < (stride + 1) * h) throw new Error('This PNG is damaged.');
  const out = new Uint8Array(w * h * 4);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < h; y++) {
    const at = y * (stride + 1);
    const filter = raw[at];
    const line = raw.subarray(at + 1, at + 1 + stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? line[x - bpp]! : 0;
      const up = prev[x]!;
      const c = x >= bpp ? prev[x - bpp]! : 0;
      let add = 0;
      if (filter === 1) add = a;
      else if (filter === 2) add = up;
      else if (filter === 3) add = (a + up) >> 1;
      else if (filter === 4) {
        const q = a + up - c;
        const [pa, pb, pc] = [Math.abs(q - a), Math.abs(q - up), Math.abs(q - c)];
        add = pa <= pb && pa <= pc ? a : pb <= pc ? up : c;
      }
      line[x] = (line[x]! + add) & 255;
    }
    prev = line;
    const sample = (i: number) => {
      if (depth === 8) return line[i]!;
      if (depth === 16) return line[i * 2]!;
      const per = 8 / depth;
      return (line[Math.floor(i / per)]! >> (8 - depth * ((i % per) + 1))) & ((1 << depth) - 1);
    };
    const grey = (v: number) => (depth < 8 ? Math.round((v * 255) / ((1 << depth) - 1)) : v);
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (type === 3) {
        const p = sample(x);
        out[o] = palette?.[p * 3] ?? 0;
        out[o + 1] = palette?.[p * 3 + 1] ?? 0;
        out[o + 2] = palette?.[p * 3 + 2] ?? 0;
        out[o + 3] = clear?.[p] ?? 255;
      } else if (type === 0 || type === 4) {
        const v = sample(x * channels);
        out[o] = out[o + 1] = out[o + 2] = grey(v);
        out[o + 3] =
          type === 4 ? sample(x * 2 + 1) : clear && clear[1] === v && depth <= 8 ? 0 : 255;
      } else {
        for (let k = 0; k < 3; k++) out[o + k] = sample(x * channels + k);
        out[o + 3] =
          type === 6
            ? sample(x * 4 + 3)
            : clear &&
                depth === 8 &&
                clear[1] === out[o] &&
                clear[3] === out[o + 1] &&
                clear[5] === out[o + 2]
              ? 0
              : 255;
      }
    }
  }
  return { width: w, height: h, data: out };
}

/** The turn a camera recorded in a JPEG (EXIF orientation), 1 to 8. */
function jpegTurn(b: Uint8Array): number {
  for (let i = 2; i + 4 < b.length && b[i] === 0xff;) {
    const marker = b[i + 1]!;
    if (marker === 0xda) break;
    const n = (b[i + 2]! << 8) | b[i + 3]!;
    if (marker === 0xe1 && String.fromCharCode(...b.subarray(i + 4, i + 8)) === 'Exif') {
      const t = i + 10;
      const v = new DataView(b.buffer, b.byteOffset + t, Math.min(n - 8, b.length - t));
      try {
        const little = v.getUint16(0) === 0x4949;
        const dir = v.getUint32(4, little);
        for (let k = 0; k < v.getUint16(dir, little); k++)
          if (v.getUint16(dir + 2 + k * 12, little) === 0x0112)
            return v.getUint16(dir + 10 + k * 12, little);
      } catch {
        return 1;
      }
    }
    i += 2 + n;
  }
  return 1;
}

function turned(p: Pixels, turn: number): Pixels {
  if (turn < 2 || turn > 8) return p;
  const swap = turn > 4;
  const [w, h] = swap ? [p.height, p.width] : [p.width, p.height];
  const out = new Uint32Array(w * h);
  const src = new Uint32Array(
    p.data.buffer.slice(p.data.byteOffset, p.data.byteOffset + p.data.byteLength),
  );
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [W, H] = [p.width - 1, p.height - 1];
      const [sx, sy] = (
        [
          [x, y],
          [W - x, y],
          [W - x, H - y],
          [x, H - y],
          [y, x],
          [y, H - x],
          [W - y, H - x],
          [W - y, x],
        ] as const
      )[turn - 1]!;
      out[y * w + x] = src[sy * p.width + sx]!;
    }
  return { width: w, height: h, data: new Uint8Array(out.buffer) };
}

export const canDecode = (b: Uint8Array) => {
  const kind = pictureSize(b)?.kind;
  return kind === 'png' || kind === 'jpeg';
};

/** WebP pictures as PNG, by their hash: a model is drawn many times, and each turn is slow. */
const turnedToPng = new Map<string, Uint8Array | null>();

/**
 * A model's own picture, for drawing it. Its pictures may be WebP, which StoryStage reads and this
 * can't, so ffmpeg turns those into PNG where there is one. Null if it can't be read.
 */
export function decodeModelPicture(b: Uint8Array): Pixels | null {
  try {
    if (canDecode(b)) return decodePicture(b);
    const key = createHash('sha256').update(b).digest('hex');
    if (!turnedToPng.has(key)) turnedToPng.set(key, webpToPng(b));
    const png = turnedToPng.get(key);
    return png ? decodePng(png) : null;
  } catch {
    return null;
  }
}

function webpToPng(b: Uint8Array): Uint8Array | null {
  const size = pictureSize(b);
  if (size?.kind !== 'webp' || size.width * size.height > PICTURE_LIMITS.pixels) return null;
  const how = ['-v', 'error', '-f', 'webp_pipe', '-i', 'pipe:', '-frames:v', '1'];
  try {
    return new Uint8Array(
      execFileSync('ffmpeg', [...how, '-f', 'image2pipe', '-c:v', 'png', 'pipe:'], {
        input: b,
        maxBuffer: 256 * 1024 * 1024,
        stdio: ['pipe', 'pipe', 'ignore'],
      }),
    );
  } catch {
    return null;
  }
}

export function decodePicture(b: Uint8Array): Pixels {
  const size = pictureSize(b);
  if (!size)
    throw new Error(
      "This isn't a PNG or JPEG picture. Open it, and save or export it as a JPEG or a PNG. (An iPhone's HEIC photo: share it by email or save it as JPEG.)",
    );
  if (size.kind === 'webp')
    throw new Error('This is a WebP picture. Open it, and save it as a PNG or a JPEG first.');
  if (size.width * size.height > PICTURE_LIMITS.pixels)
    throw new Error('This picture is over 40 million pixels. Save a smaller copy first.');
  if (size.kind === 'png') return decodePng(b);
  const made = decodeJpegBytes(b, {
    useTArray: true,
    formatAsRGBA: true,
    maxMemoryUsageInMB: 1024,
    maxResolutionInMP: 41,
  });
  return turned({ width: made.width, height: made.height, data: made.data }, jpegTurn(b));
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

export function encodePng(p: Pixels): Uint8Array {
  const solid = !p.data.some((v, i) => i % 4 === 3 && v !== 255);
  const n = solid ? 3 : 4;
  const stride = p.width * n;
  const raw = Buffer.alloc((stride + 1) * p.height);
  for (let y = 0; y < p.height; y++) {
    const at = y * (stride + 1);
    raw[at] = y ? 2 : 0; // each row as its change from the one above
    for (let x = 0; x < p.width; x++)
      for (let k = 0; k < n; k++) {
        const v = p.data[(y * p.width + x) * 4 + k]!;
        raw[at + 1 + x * n + k] = y ? v - p.data[((y - 1) * p.width + x) * 4 + k]! : v;
      }
  }
  const chunk = (name: string, body: Uint8Array) => {
    const c = Buffer.alloc(12 + body.length);
    c.writeUInt32BE(body.length, 0);
    c.write(name, 4, 'latin1');
    c.set(body, 8);
    let crc = 0xffffffff;
    for (let i = 4; i < 8 + body.length; i++) crc = CRC[(crc ^ c[i]!) & 255]! ^ (crc >>> 8);
    c.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 8 + body.length);
    return c;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(p.width, 0);
  head.writeUInt32BE(p.height, 4);
  head.set([8, solid ? 2 : 6, 0, 0, 0], 8);
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', head),
      chunk('IDAT', deflateSync(raw, { level: 8 })),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  );
}

/** Smaller, by averaging what each new pixel covers; never bigger. */
export function resized(p: Pixels, w: number, h: number): Pixels {
  if (w >= p.width && h >= p.height) return p;
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor((y * p.height) / h);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * p.height) / h));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor((x * p.width) / w);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * p.width) / w));
      let [r, g, b, a, n] = [0, 0, 0, 0, 0];
      for (let sy = y0; sy < y1; sy++)
        for (let sx = x0; sx < x1; sx++) {
          const i = (sy * p.width + sx) * 4;
          const alpha = p.data[i + 3]!;
          r += p.data[i]! * alpha;
          g += p.data[i + 1]! * alpha;
          b += p.data[i + 2]! * alpha;
          a += alpha;
          n++;
        }
      const o = (y * w + x) * 4;
      if (a > 0) {
        out[o] = Math.round(r / a);
        out[o + 1] = Math.round(g / a);
        out[o + 2] = Math.round(b / a);
      }
      out[o + 3] = Math.round(a / n);
    }
  }
  return { width: w, height: h, data: out };
}

export function fitted(p: Pixels, max: number): Pixels {
  const k = Math.min(1, max / Math.max(p.width, p.height));
  return k === 1
    ? p
    : resized(p, Math.max(1, Math.round(p.width * k)), Math.max(1, Math.round(p.height * k)));
}

export function cropped(p: Pixels, x0: number, y0: number, w: number, h: number): Pixels {
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    out.set(
      p.data.subarray(((y0 + y) * p.width + x0) * 4, ((y0 + y) * p.width + x0 + w) * 4),
      y * w * 4,
    );
  return { width: w, height: h, data: out };
}
