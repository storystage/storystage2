import { backstageId, objectId } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import {
  GRID,
  apart,
  blocksOf,
  COMPARED,
  compareRuns,
  fromBase64,
  notLoaded,
  pictureHash,
  problems,
  readRun,
  report,
  toBase64,
  type DeviceRun,
  type Pixels,
} from './compare.ts';

const picture = (paint: (x: number, y: number) => number, width = 64, height = 36): Pixels => {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      data.fill(paint(x, y), (y * width + x) * 4, (y * width + x) * 4 + 3);
  return { width, height, data };
};
const grey = picture(() => 100);

/** With blocks 8 pixels across, so two patches. */
const wide = (paint: (x: number, y: number) => number) => picture(paint, 256, 144);

/** A run of `pictures`, each kept whole. Its "PNG" is the picture's place in `shelf`. */
const shelf: Pixels[] = [];
const decode = (png: Uint8Array) => Promise.resolve(shelf[png[0]!]!);
const run = (pictures: readonly Pixels[], over: Partial<DeviceRun> = {}): DeviceRun => ({
  kind: 'storystage-two-devices',
  version: 1,
  commit: 'abc1234',
  graphics: 'a card',
  browser: 'a browser',
  start: null,
  width: 64,
  height: 36,
  pictures: pictures.map(pictureHash),
  states: pictures.map((_, i) => i),
  grids: toBase64(Uint8Array.from(pictures.flatMap((p) => [...blocksOf(p)]))),
  kept: pictures.map((p, frame) => ({
    frame,
    png: toBase64(Uint8Array.of(shelf.push(p) - 1)),
  })),
  ...over,
});
const compared = (a: DeviceRun, b: DeviceRun) => compareRuns(a, b, decode);

describe('a frame kept small', () => {
  it('is the average colour of each block', () => {
    const half = blocksOf(picture((x) => (x < 32 ? 0 : 200)));
    expect(half.length).toBe(GRID);
    expect(half[0]).toBe(0);
    expect(half[GRID - 1]).toBe(200);
    // Two pixels by two in a block here: one bright pixel in four.
    expect(blocksOf(picture((x, y) => (x === 0 && y === 0 ? 200 : 0)))[0]).toBe(50);
  });

  it('has a hash that one step in one pixel changes', () => {
    expect(pictureHash(grey)).toBe(pictureHash(picture(() => 100)));
    expect(pictureHash(grey)).not.toBe(
      pictureHash(picture((x, y) => (x === 9 && y === 9 ? 101 : 100))),
    );
  });

  it('goes to base 64 and back, however long', () => {
    const bytes = Uint8Array.from({ length: 100_000 }, (_, i) => (i * 7) % 256);
    expect(fromBase64(toBase64(bytes))).toEqual(bytes);
  });
});

describe('two pictures', () => {
  it('are apart by their mean, their most, and the share that can be seen', () => {
    expect(apart(grey, grey)).toEqual({ mean: 0, most: 0, many: 0 });
    const quarter = apart(
      grey,
      picture((x, y) => (x < 32 && y < 18 ? 120 : 100)),
    );
    expect(quarter).toEqual({ mean: 5, most: 20, many: 0.25 });
    expect(
      apart(
        grey,
        picture(() => 104),
      ).many,
    ).toBe(0);
  });
});

describe('two runs', () => {
  it('pass when every frame is the same', async () => {
    const [a, b] = [run([grey, grey]), run([grey, grey])];
    const c = await compared(a, b);
    expect(c).toMatchObject({ frames: [2, 2], sameScene: 2, samePicture: 2 });
    expect(problems(c)).toEqual([]);
    expect(report(a, b, c)[0]).toBe('Passed: the two films look the same.');
    expect(report(a, b, c)).toContain(COMPARED);
  });

  it('pass when every pixel is a step apart, and say no picture is quite the same', async () => {
    const c = await compared(run([grey]), run([picture(() => 101)]));
    expect(c.samePicture).toBe(0);
    expect(problems(c)).toEqual([]);
  });

  it('fail for something small missing from one frame that isn’t kept whole', async () => {
    const drop = picture((x, y) => (x < 2 && y < 2 ? 160 : 100));
    const [a, b] = [run([grey, grey], { kept: [] }), run([grey, drop], { kept: [] })];
    const c = await compared(a, b);
    expect(c.worstBlock).toEqual({ by: 60, frame: 1 });
    expect(problems(c)).toEqual([
      'Part of the picture at 0.0 s differs by 60 of 255 (the limit is 4).',
    ]);
    expect(report(a, b, c)[0]).toMatch(/^Failed/);
  });

  it('fail for fine detail a block’s average hides, in a picture kept whole', async () => {
    // Halves of a block swapped: its average stays.
    const stripes = (from: number) => wide((x) => ((x >> 2) % 2 === from ? 60 : 140));
    const c = await compared(run([stripes(0)]), run([stripes(1)]));
    expect(c.worstBlock.by).toBe(0);
    expect(problems(c)).toEqual([
      'The picture at 0.0 s differs by 80.00 of 255 on average, with 100.00% of it far enough apart to see.',
    ]);
  });

  it('pass when only the grain differs, and give its numbers', async () => {
    const grain = (from: number) => wide((x, y) => ((x + y + from) % 2 ? 80 : 120));
    const [a, b] = [run([grain(0)]), run([grain(1)])];
    const c = await compared(a, b);
    expect(c.kept[0]).toMatchObject({ pixels: { mean: 40, many: 1 }, patches: { mean: 0 } });
    expect(problems(c)).toEqual([]);
    expect(report(a, b, c)).toContain('0.0 s: 0.00, 0.00%, 0; pixels 40.00, 100.00%, 40');
  });

  it('fail for a different length, no frames, and things in different places', async () => {
    const short = await compared(run([grey, grey]), run([grey]));
    expect(problems(short)).toEqual(['One film has 2 frames and the other has 1.']);
    expect(problems(await compared(run([]), run([])))).toEqual(['There are no frames to compare.']);
    const moved = await compared(run([grey]), run([grey], { states: [9] }));
    expect(problems(moved)).toEqual(['Things are in different places in 1 of 1 frames.']);
  });

  it('aren’t compared when the page changed between them', async () => {
    await expect(compared(run([grey]), run([grey], { commit: 'def5678' }))).rejects.toThrow(
      /different versions of this page/,
    );
  });
});

describe('a film with only its start made (`?seconds=`)', () => {
  it('says so when it passes, and is never compared with a whole one', async () => {
    const [a, b] = [run([grey], { start: 4 }), run([grey], { start: 4 })];
    expect(report(a, b, await compared(a, b))[0]).toBe(
      'Passed: the first 4 s of the two films look the same.',
    );
    await expect(compared(a, run([grey]))).rejects.toThrow(/only the start of the film/);
  });
});

describe('something that didn’t load', () => {
  it('is named, once each, so the film isn’t saved with a stand-in in it', () => {
    expect(notLoaded([])).toBeNull();
    const barn = { kind: 'model', model: backstageId('polypizza/Prop/barn') } as const;
    expect(
      notLoaded([
        { ...barn, object: objectId('barn') },
        { ...barn, object: objectId('barn2') },
        { kind: 'backdrop', id: backstageId('storystage/Ground/grass') },
      ]),
    ).toMatch(/^Some of it didn't load: polypizza\/Prop\/barn, storystage\/Ground\/grass\. /);
  });
});

describe('a saved run', () => {
  it('is read back, and anything else is refused in plain words', () => {
    const saved = run([grey]);
    expect(readRun(JSON.stringify(saved))).toEqual(saved);
    for (const wrong of ['', 'null', '[]', '{"kind":"other"}'])
      expect(() => readRun(wrong)).toThrow("That file isn't one this page saved.");
    expect(() => readRun(JSON.stringify({ ...saved, version: 2 }))).toThrow(/newer version/);
  });
});
