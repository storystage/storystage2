import { describe, expect, it } from 'vitest';
import { halve } from './halve.ts';

/** The same worked out plainly: each channel's four values added, and rounded half up. */
function plainly(read: Uint8Array, width: number, height: number, bottomUp: boolean) {
  const out: number[] = [];
  const at = (x: number, y: number, c: number) =>
    read[((bottomUp ? height * 2 - 1 - y : y) * width * 2 + x) * 4 + c]!;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      for (let c = 0; c < 4; c++) {
        const [u, v] = [x * 2, y * 2];
        const sum = at(u, v, c) + at(u + 1, v, c) + at(u, v + 1, c) + at(u + 1, v + 1, c);
        out.push(Math.floor((sum + 2) / 4));
      }
  return out;
}

/** Bytes of every value, in no order, the same each time. */
function noise(length: number) {
  let seed = 7;
  return Uint8Array.from({ length }, () => {
    seed = (Math.imul(seed, 1_103_515_245) + 12_345) >>> 0;
    return seed >>> 16;
  });
}

describe('halve', () => {
  const [w, h] = [37, 23];
  const size = w * h * 4 * 4;

  it('gives each 2 by 2 block’s average, channel by channel, either way up', () => {
    for (const read of [noise(size), new Uint8Array(size).fill(255), new Uint8Array(size)])
      for (const bottomUp of [true, false])
        expect([...halve(read, w, h, bottomUp)]).toEqual(plainly(read, w, h, bottomUp));
  });

  it('rounds a half up, and keeps one channel out of the next', () => {
    // Four pixels: red 0, 0, 1, 1 (a half); green 255 throughout; blue 0, 0, 0, 1; alpha 255.
    const read = Uint8Array.of(0, 255, 0, 255, 0, 255, 0, 255, 1, 255, 0, 255, 1, 255, 1, 255);
    expect([...halve(read, 1, 1, true)]).toEqual([1, 255, 0, 255]);
  });

  it('reads pixels that start part-way through a buffer, and leaves them as they were', () => {
    const whole = noise(size + 7);
    for (const from of [0, 1, 4, 7]) {
      const read = whole.subarray(from, from + size);
      const before = [...read];
      expect([...halve(read, w, h, true)]).toEqual(plainly(read, w, h, true));
      expect([...read]).toEqual(before);
    }
  });
});
