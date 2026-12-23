/** From a shot's frames to its two small pictures: where to crop, which frame to keep still. */
import sharp from 'sharp';

/** A frame as the stage gives it: `size` by `size`, red, green, blue, alpha, top row first. */
export type Frame = Uint8Array;

/** The menus show pictures at 48 px; twice that keeps them sharp on a tablet. */
export const PICTURE_SIZE = 96;
/** How different a pixel must be from the paper behind to be the character: all three colours. */
const NOT_PAPER = 24;
/** Room round the character, as a share of the picture. */
const ROOM = 1.06;
/** A picture never closes in more than this, as a share of the frame, or a crouch looks huge. */
const CLOSEST = 0.36;

/** Room over where someone lands, as a share of their height, to see them come in. */
const SKY = 0.8;
/** Head and shoulders, as a share of the whole character's square. */
const HEAD = 0.42;

export interface Square {
  readonly left: number;
  readonly top: number;
  readonly side: number;
}

/** The smallest square that holds the character in every frame, so the picture never jumps. */
export function squareRound(frames: readonly Frame[], size: number, key: string): Square {
  let [x0, y0, x1, y1] = [size, size, -1, -1];
  for (const f of frames)
    for (let y = 0, i = 0; y < size; y++)
      for (let x = 0; x < size; x++, i += 4) {
        const off =
          Math.abs(f[i]! - f[0]!) + Math.abs(f[i + 1]! - f[1]!) + Math.abs(f[i + 2]! - f[2]!);
        if (off <= NOT_PAPER) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) throw new Error(`${key}: there is nobody in the picture.`);
  if (x0 === 0 || y0 === 0 || x1 === size - 1 || y1 === size - 1)
    throw new Error(`${key}: the character goes out of the picture (${x0},${y0} to ${x1},${y1}).`);
  const wide = Math.max(x1 - x0 + 1, y1 - y0 + 1) * ROOM;
  const side = Math.min(size, Math.ceil(Math.max(wide, size * CLOSEST)));
  const from = (a: number, b: number) =>
    Math.max(0, Math.min(size - side, Math.round((a + b + 1 - side) / 2)));
  return { left: from(x0, x1), top: from(y0, y1), side };
}

/** The part of the frames a shot closes in on (`Shot.on`). */
export function squareFor(
  on: 'all' | 'landing' | 'head',
  frames: readonly Frame[],
  size: number,
  key: string,
): Square {
  if (on === 'all') return squareRound(frames, size, key);
  if (on === 'head') {
    const { left, top, side } = squareRound(frames, size, key);
    const near = Math.ceil(side * HEAD);
    return { left: Math.round(left + (side - near) / 2), top, side: near };
  }
  // By the last third of the frames, once it has landed. It ends at the ground, which isn't
  // drawn, so someone coming up out of the ground comes up from the picture's edge.
  const landed = squareRound(frames.slice(-Math.ceil(frames.length / 3)), size, key);
  const side = Math.min(size, Math.ceil(landed.side * (1 + SKY)));
  return {
    left: Math.max(0, Math.min(size - side, Math.round(landed.left - (side - landed.side) / 2))),
    top: Math.max(0, landed.top + landed.side - side),
    side,
  };
}

/** The frame least like the first: the move itself, not the character standing before it. */
export function mostTelling(frames: readonly Frame[]): number {
  let best = 0;
  let most = -1;
  frames.forEach((f, n) => {
    let off = 0;
    for (let i = 0; i < f.length; i += 4) off += Math.abs(f[i + 1]! - frames[0]![i + 1]!);
    if (off > most) [best, most] = [n, off];
  });
  return best;
}

/** The looping picture and the still one, as WebP. `seconds` is how long all the frames last. */
export async function pictures(
  frames: readonly Frame[],
  size: number,
  { left, top, side }: Square,
  seconds: number,
): Promise<{ moving: Buffer; still: Buffer; small: Buffer[] }> {
  const small = await Promise.all(
    frames.map((f) =>
      sharp(f, { raw: { width: size, height: size, channels: 4 } })
        .removeAlpha()
        .extract({ left, top, width: side, height: side })
        .resize(PICTURE_SIZE, PICTURE_SIZE, { kernel: 'lanczos3' })
        .png()
        .toBuffer(),
    ),
  );
  const delay = small.map(() => Math.round((seconds * 1000) / frames.length));
  const moving = await sharp(small, { join: { animated: true } })
    .webp({ quality: 70, effort: 6, loop: 0, delay })
    .toBuffer();
  const still = await sharp(small[mostTelling(frames)]).webp({ quality: 80, effort: 6 }).toBuffer();
  return { moving, still, small };
}
