import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadMovePictures, movePictures } from './movePictures.ts';

const answers = (body: unknown, ok = true) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok, json: async () => body })),
  );

afterEach(() => vi.unstubAllGlobals());

describe('the moves’ pictures (spec 14, 2.3 item 7)', () => {
  it('reads the list once, and gives a listed picture’s two files', async () => {
    const load = vi.fn(async () => new Set(['BodyMove.chop']));
    const pictures = movePictures(load);
    expect(pictures.pictureOf('BodyMove', 'chop')).toBeNull();
    await Promise.all([pictures.ready(), pictures.ready()]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(pictures.pictureOf('BodyMove', 'chop')).toEqual({
      moving: '/moves/BodyMove.chop.webp',
      still: '/moves/BodyMove.chop.still.webp',
    });
    expect(pictures.pictureOf('BodyMove', 'dig')).toBeNull();
  });

  it('keeps only entries that name a file in moves/', async () => {
    answers({ made: null, size: 96, pictures: ['Way.sneaking', '../secret', 'Gesture', 7] });
    expect([...(await loadMovePictures())]).toEqual(['Way.sneaking']);
  });

  it('has none when the list is missing, broken or can’t be fetched', async () => {
    answers({}, false);
    expect((await loadMovePictures()).size).toBe(0);
    answers(null);
    expect((await loadMovePictures()).size).toBe(0);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new Error('offline'))),
    );
    expect((await loadMovePictures()).size).toBe(0);
  });
});
