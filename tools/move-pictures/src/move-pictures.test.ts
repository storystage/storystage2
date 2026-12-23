import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ENUMS } from '@storystage/story-api';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { loadHumanLibrary } from '../../../packages/stage/src/humanoid/library.ts';
import { PICTURE_SIZE, mostTelling, pictures, squareFor } from './pictures.ts';
import { RATE, shots } from './shots.ts';

const PLACE = fileURLToPath(new URL('../../../apps/studio/public/moves', import.meta.url));
const clips = await loadHumanLibrary();
const all = shots((name) => clips.get(name)!);
const find = (key: string) => all.find((s) => s.key === key)!;
/** Every entry in the three menus, as the studio asks for it. */
const KEYS = (['BodyMove', 'Way', 'Gesture'] as const).flatMap((type) =>
  ENUMS[type].map((value) => `${type}.${value}`),
);

const SIZE = 40;
/** A blue frame with a red block in it, from (x, y), `w` by `h`. */
function frame(x: number, y: number, w: number, h: number) {
  const f = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) {
    const [px, py] = [i % SIZE, Math.floor(i / SIZE)];
    const inside = px >= x && px < x + w && py >= y && py < y + h;
    f.set(inside ? [200, 30, 30, 255] : [232, 240, 247, 255], i * 4);
  }
  return f;
}

describe('what is recorded', () => {
  it('is every move, way and gesture the menus have', () => {
    expect(all.map((s) => s.key)).toEqual(KEYS);
  });

  it.each(all.map((s) => [s.key, s] as const))('%s: its frames are inside the scene', (_, s) => {
    expect(s.times.length).toBeGreaterThan(8);
    expect(s.times.every((t, i) => t < s.length && (i === 0 || t > s.times[i - 1]!))).toBe(true);
    expect(s.times.length / s.seconds).toBeCloseTo(RATE, -1);
  });

  it('is over before someone standing still would start a second idle, at 8 s', () => {
    for (const { key, seconds } of all) expect([key, seconds < 8]).toEqual([key, true]);
  });

  it('one that keeps going is recorded for a whole turn of its clip, so it joins up', () => {
    const { times, seconds } = find('BodyMove.pushUps');
    expect(seconds).toBe(clips.get('pushUps')!.duration);
    expect(times[0]).toBe(Math.round(seconds * 1e6));
  });

  it('goes the way it says: backwards and sideways, by the way it faces', () => {
    const facing = (key: string) => {
      const { y, w } = find(key).facing;
      return 2 * Math.atan2(y, w);
    };
    const going = (key: string) => {
      const { x, z } = find(key).going!.to;
      return Math.atan2(x, z);
    };
    const between = (key: string) => {
      const turns = (going(key) - facing(key)) / (2 * Math.PI);
      return turns - Math.round(turns);
    };
    expect(between('Way.usual')).toBeCloseTo(0);
    expect(Math.abs(between('Way.backwards'))).toBeCloseTo(0.5);
    // +X is the left of someone facing +Z.
    expect(between('Way.sidewaysLeft')).toBeCloseTo(0.25);
    expect(between('Way.sidewaysRight')).toBeCloseTo(-0.25);
  });
});

describe('the pictures', () => {
  it('stay still while the character moves, and hold it in every frame', () => {
    const { left, top, side } = squareFor(
      'all',
      [frame(5, 10, 8, 20), frame(20, 12, 8, 20)],
      SIZE,
      'x',
    );
    expect(left).toBeLessThanOrEqual(5);
    expect(left + side).toBeGreaterThanOrEqual(28);
    expect(top).toBeLessThanOrEqual(10);
    expect(top + side).toBeGreaterThanOrEqual(32);
  });

  it('refuse one with nobody in it, or that lets the character out', () => {
    expect(() => squareFor('all', [frame(0, 0, 0, 0)], SIZE, 'Way.x')).toThrow('Way.x');
    expect(() => squareFor('all', [frame(10, 30, 8, 10)], SIZE, 'Way.x')).toThrow('out of');
  });

  it('go by the landing for one that comes out of the air or the ground', () => {
    const lands = frame(16, 16, 8, 16);
    const { top, side } = squareFor(
      'landing',
      [frame(16, 0, 8, 10), lands, lands, lands],
      SIZE,
      'x',
    );
    expect(top + side).toBeGreaterThanOrEqual(32);
    expect(top + side).toBeLessThan(35);
    expect(top).toBeLessThan(10);
  });

  it('keep the frame least like the first as the still one', () => {
    const [a, b, c] = [frame(5, 5, 8, 8), frame(6, 5, 8, 8), frame(25, 20, 8, 8)];
    expect(mostTelling([a, b, c, a])).toBe(2);
  });

  it('are one looping WebP and one still one', async () => {
    const frames = [frame(5, 5, 8, 8), frame(20, 20, 8, 8), frame(5, 20, 8, 8)];
    const { moving, still } = await pictures(frames, SIZE, { left: 0, top: 0, side: SIZE }, 0.3);
    const m = await sharp(moving, { animated: true }).metadata();
    expect([m.pages, m.loop, m.width, m.pageHeight]).toEqual([3, 0, PICTURE_SIZE, PICTURE_SIZE]);
    expect(m.delay).toEqual([100, 100, 100]);
    expect((await sharp(still).metadata()).pages ?? 1).toBe(1);
  });
});

describe('the committed pictures', () => {
  it('are all there, listed, and the size the menus expect', async () => {
    const list = JSON.parse(readFileSync(join(PLACE, 'index.json'), 'utf8')) as {
      size: number;
      pictures: string[];
    };
    expect(list.pictures).toEqual(KEYS);
    expect(list.size).toBe(PICTURE_SIZE);
    const files = KEYS.flatMap((key) => [`${key}.still.webp`, `${key}.webp`]);
    expect(
      readdirSync(PLACE)
        .filter((f) => f.endsWith('.webp'))
        .sort(),
    ).toEqual(files.sort());
    for (const key of KEYS) {
      const m = await sharp(join(PLACE, `${key}.webp`), { animated: true }).metadata();
      expect([key, m.width, m.pageHeight, m.loop]).toEqual([key, PICTURE_SIZE, PICTURE_SIZE, 0]);
      // As long as the clip would take now, so a changed one asks for a new recording. Not its
      // number of frames: WebP keeps two that are the same as one, shown for longer.
      const { seconds, times } = find(key);
      const out = Math.abs(m.delay!.reduce((a, b) => a + b, 0) - seconds * 1000);
      expect([key, out <= times.length / 2]).toEqual([key, true]);
      expect(existsSync(join(PLACE, `${key}.still.webp`))).toBe(true);
    }
  });

  it('are light: under 1.5 MB in all, as every copy of the studio carries them', () => {
    const total = readdirSync(PLACE).reduce((n, f) => n + readFileSync(join(PLACE, f)).length, 0);
    expect(total).toBeLessThan(1.5 * 1024 * 1024);
  });
});
