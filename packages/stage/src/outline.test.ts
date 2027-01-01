import { describe, expect, it } from 'vitest';
import { outlines, type Outline } from './outline.ts';

/** A picture with ink where `isInk` says, sampled at 16 places in each pixel. */
function picture(width: number, height: number, isInk: (x: number, y: number) => boolean) {
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      let ink = 0;
      for (let i = 0; i < 16; i++)
        if (isInk(x + (i % 4) / 4 + 0.125, y + (i >> 2) / 4 + 0.125)) ink++;
      pixels[(y * width + x) * 4 + 3] = Math.round((ink / 16) * 255);
    }
  return pixels;
}
/** Above zero for one whose ink is inside it, and below for a hole. */
const area = (line: Outline) => {
  let sum = 0;
  for (let i = 0; i < line.length; i += 2) {
    const j = (i + 2) % line.length;
    sum += line[j]! * line[i + 1]! - line[i]! * line[j + 1]!;
  }
  return sum / 2;
};
const disc = (cx: number, cy: number, r: number) => (x: number, y: number) =>
  Math.hypot(x - cx, y - cy) < r;

describe('the outlines of ink', () => {
  it('goes round a disc, close to its edge, in a few straight lines', () => {
    const [line, ...others] = outlines(picture(100, 80, disc(50, 40, 30)), 100, 80);
    expect(others).toEqual([]);
    for (let i = 0; i < line!.length; i += 2)
      expect(Math.abs(Math.hypot(line![i]! - 50, line![i + 1]! - 40) - 30)).toBeLessThan(0.3);
    expect(Math.abs(area(line!))).toBeCloseTo(Math.PI * 900, -2);
    expect(line!.length / 2).toBeLessThan(40);
  });

  it('goes round a hole the other way', () => {
    const ring = (x: number, y: number) => disc(40, 40, 30)(x, y) && !disc(40, 40, 15)(x, y);
    const areas = outlines(picture(80, 80, ring), 80, 80).map(area);
    expect(areas).toHaveLength(2);
    areas.sort((a, b) => a - b);
    expect(areas[0]! * areas[1]!).toBeLessThan(0);
    expect(Math.abs(areas[0]! + areas[1]!)).toBeCloseTo(Math.PI * (900 - 225), -2);
  });

  it('closes round ink at the edge of the picture, and finds each piece', () => {
    const two = (x: number, y: number) => x < 20 || (x > 30 && x < 40 && y > 10 && y < 30);
    const areas = outlines(picture(50, 50, two), 50, 50).map((l) => Math.abs(area(l)));
    // Less a little at each corner, as only every other pixel is looked at.
    const shares = areas.sort((a, b) => a - b).map((a, i) => a / [200, 1000][i]!);
    expect(shares).toHaveLength(2);
    for (const share of shares) expect(Math.abs(share - 0.96)).toBeLessThan(0.04);
  });

  it('goes round each of two pieces that meet only at a corner', () => {
    for (const mirrored of [false, true]) {
      const two = (across: number, y: number) => {
        const x = mirrored ? 60 - across : across;
        return (x > 10 && x < 30 && y > 10 && y < 30) || (x > 30 && x < 50 && y > 30 && y < 50);
      };
      const lines = outlines(picture(60, 60, two), 60, 60);
      expect(lines).toHaveLength(2);
      const areas = lines.map(area);
      // The same way round, so both have their ink inside.
      expect(areas[0]! * areas[1]!).toBeGreaterThan(0);
      for (const a of areas) expect(Math.abs(Math.abs(a) / 400 - 0.96)).toBeLessThan(0.05);
    }
  });

  it('has nothing to go round in an empty picture', () => {
    expect(
      outlines(
        picture(20, 20, () => false),
        20,
        20,
      ),
    ).toEqual([]);
  });

  it('is no slower to follow for a very big picture, only less close', () => {
    // As pixels, so the test doesn't take long to draw it: a square on every 64 by 64.
    const [width, height] = [2048, 2048];
    const pixels = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++)
        if ((x & 63) >= 16 && (x & 63) < 48 && (y & 63) >= 16 && (y & 63) < 48)
          pixels[(y * width + x) * 4 + 3] = 255;
    const all = outlines(pixels, width, height);
    expect(all).toHaveLength(32 * 32);
    // Each side is still where it is, though only every few pixels were looked at.
    for (const line of all.slice(0, 50))
      expect(Math.abs(area(line))).toBeGreaterThan(32 * 32 * 0.93);
  });
});
