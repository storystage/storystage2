import { v, unit, length, sub } from './math.ts';
import { describe, expect, it } from 'vitest';
import type { Ray } from './editing.ts';
import { LEAST_ANGLE, slideFrom, slideTo } from './slide.ts';

const eye = v(0, 2, 0);
/** A line of sight from `eye`, `down` radians below level, looking along +Z. */
const look = (down: number, from = eye): Ray => ({
  origin: from,
  direction: v(0, -Math.sin(down), Math.cos(down)),
});
const ahead = v(0, 0, 1);
const degrees = (n: number) => (n * Math.PI) / 180;

describe('sliding along a level', () => {
  it('is exactly under the pointer, seen from well above', () => {
    const slide = slideFrom(look(degrees(45)), v(0, 0, 2), ahead);
    expect(slide.exact).toBe(true);
    const at = slideTo(slide, look(degrees(30)), 0);
    expect(at.z).toBeCloseTo(2 / Math.tan(degrees(30)), 9);
    expect(at.y).toBe(0);
  });

  it('comes back to where it was with the pointer, whatever the angle', () => {
    for (const down of [80, 40, 6, 5, 2, 0]) {
      const ray = look(degrees(down));
      const point = v(0, 2 - 6 * Math.sin(degrees(down)), 6 * Math.cos(degrees(down)));
      const slide = slideFrom(ray, point, ahead);
      expect(length(sub(slideTo(slide, ray, point.y), point))).toBeLessThan(1e-9);
    }
  });

  it('never jumps, and never runs away towards the horizon or past it', () => {
    const slide = slideFrom(look(degrees(20)), v(0, 0, 2 / Math.tan(degrees(20))), ahead);
    let last = slideTo(slide, look(degrees(20)), 0).z;
    for (let down = 19.9; down > -15; down -= 0.1) {
      const { z } = slideTo(slide, look(degrees(down)), 0);
      expect(z).toBeGreaterThan(last);
      // Never more than 2% a tenth of a degree.
      expect(z / last).toBeLessThan(1.02);
      last = z;
    }
    // From 5.5 m, by 35 degrees: well over half the picture's height.
    expect(last).toBeLessThan(700);
  });

  it('works at exactly the camera’s height, away as the pointer goes up', () => {
    const slide = slideFrom(look(0), v(0, 2, 5), ahead);
    expect(slideTo(slide, look(degrees(-2)), 2).z).toBeGreaterThan(5.5);
    expect(slideTo(slide, look(degrees(-2)), 2).z).toBeLessThan(7.2);
    expect(slideTo(slide, look(degrees(2)), 2).z).toBeLessThan(4);
  });

  it('goes straight across, from above or along the level, not round the camera', () => {
    for (const [height, y] of [
      [2, 0],
      [0, 2],
    ] as const) {
      const from = unit(v(0, -height, 6))!;
      const slide = slideFrom({ origin: eye, direction: from }, v(0, y, 6), ahead);
      const side = unit(v(4, -height, 6))!;
      const at = slideTo(slide, { origin: eye, direction: side }, y);
      expect(at.x).toBeCloseTo(4, 9);
      expect(at.z).toBeCloseTo(6, 9);
    }
  });

  it('comes nearer as the pointer goes up, for something overhead', () => {
    const slide = slideFrom(look(degrees(-40)), v(0, 6, 4 / Math.tan(degrees(40))), ahead);
    expect(slide).toMatchObject({ above: false, exact: true });
    expect(slideTo(slide, look(degrees(-50)), 6).z).toBeCloseTo(4 / Math.tan(degrees(50)), 9);
  });

  it('comes nearer as the pointer goes down, wherever a tall thing is held', () => {
    // A tree 8 m tall and 10 m away, from a camera 2 m up.
    let last = Infinity;
    for (const y of [0.5, 1.9, 2, 2.1, 4, 8]) {
      const point = v(0, y, 10);
      const down = Math.atan2(2 - y, 10);
      const slide = slideFrom(look(down), point, ahead, 0);
      expect(slide.above).toBe(true);
      expect(slideTo(slide, look(down), y).z).toBeCloseTo(10, 9);
      const lower = slideTo(slide, look(down + degrees(1)), y).z;
      const higher = slideTo(slide, look(down - degrees(1)), y).z;
      expect(lower).toBeLessThan(9);
      expect(lower).toBeGreaterThan(8);
      expect(higher).toBeGreaterThan(11);
      expect(higher).toBeLessThan(12.5);
      // No jump between one hold and the next.
      if (last < Infinity) expect(Math.abs(lower - last)).toBeLessThan(0.6);
      last = lower;
    }
  });

  it('counts level with the camera as below it, whatever the rounding', () => {
    const slide = slideFrom(look(-1e-9), v(0, 2 + 1e-9, 5), ahead);
    expect(slide.above).toBe(true);
    expect(slideTo(slide, look(degrees(2)), 2).z).toBeLessThan(4);
  });

  it('is right under the camera when the pointer looks straight down', () => {
    const slide = slideFrom({ origin: eye, direction: v(0, -1, 0) }, v(0, 0, 0), ahead);
    expect(slideTo(slide, look(Math.PI / 2), 0).z).toBeCloseTo(0, 9);
    const side = { origin: eye, direction: unit(v(1, -1, 0))! };
    expect(slideTo(slide, side, 0).x).toBeCloseTo(2, 9);
    expect(LEAST_ANGLE).toBeCloseTo(degrees(6), 12);
  });
});
