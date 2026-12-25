/**
 * An export's frame, drawn at twice its size, averaged down in 2 by 2 blocks to the size asked for
 * and turned the right way up, in one pass. Each value is the four's average, rounded half up, just
 * as working it out channel by channel gives, but many times faster: a 4K film draws 33 million
 * pixels for every frame.
 *
 * Two channels are added at once in each 32-bit word. Four values of 255 and the 2 that rounds them
 * come to 1022, which fits in the 16 bits each has, so neither spills into the other. Every byte
 * keeps its place, so the channels' order doesn't matter.
 */
const PAIR = 0x00ff00ff;
const ROUND = 0x00020002;

export function halve(
  read: Uint8Array,
  /** The size it comes back: `read` is twice as wide and twice as high. */
  width: number,
  height: number,
  bottomUp: boolean,
): Uint8ClampedArray {
  const across = width * 2;
  const length = across * height * 2 * 4;
  // Words must start on a multiple of 4 bytes.
  const bytes = read.byteOffset % 4 === 0 ? read : read.slice(0, length);
  const big = new Uint32Array(bytes.buffer, bytes.byteOffset, length / 4);
  const out = new Uint32Array(width * height);
  for (let y = 0; y < height; y++) {
    let a = (bottomUp ? height * 2 - 1 - y * 2 : y * 2) * across;
    let b = bottomUp ? a - across : a + across;
    const row = y * width;
    for (let x = 0; x < width; x++, a += 2, b += 2) {
      const p = big[a]!;
      const q = big[a + 1]!;
      const r = big[b]!;
      const s = big[b + 1]!;
      const even = (p & PAIR) + (q & PAIR) + (r & PAIR) + (s & PAIR) + ROUND;
      const odd =
        ((p >>> 8) & PAIR) + ((q >>> 8) & PAIR) + ((r >>> 8) & PAIR) + ((s >>> 8) & PAIR) + ROUND;
      out[row + x] = ((even >>> 2) & PAIR) | (((odd >>> 2) & PAIR) << 8);
    }
  }
  return new Uint8ClampedArray(out.buffer);
}
