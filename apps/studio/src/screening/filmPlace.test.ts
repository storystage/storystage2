import { ExportError, estimateBytes, type FilmMade } from '@storystage/export';
import { FileError } from '@storystage/host';
import { describe, expect, it, vi } from 'vitest';
import { choosePlace, roomFor, whyStopped } from './filmPlace.ts';
import { writingFilm } from './testing.ts';

const film: FilmMade = {
  vtt: 'WEBVTT\n',
  srt: '1\n',
  name: 'The Owl',
  capped: false,
  seconds: 700,
  sound: null,
};
const long = { seconds: 900, resolution: '720p' } as const;

describe('choosePlace', () => {
  it('asks for a place in the press itself, by a name a folder takes', async () => {
    const { writer } = writingFilm('Who..');
    const startFilm = vi.fn(async () => writer);
    const asked = choosePlace({ startFilm }, 'Who? What: /Why.', long);
    // Before anything is awaited: a browser opens its dialog only then.
    expect(startFilm).toHaveBeenCalledExactlyOnceWith('Who What Why');
    await asked;
  });

  it('gives the encoder the file, and puts the film there with its captions', async () => {
    const { writer, captions, pieces, done } = writingFilm('The Owl (2)');
    const place = await choosePlace({ startFilm: async () => writer }, 'The Owl', long);
    await place.file.write(0, new Uint8Array([1, 2]));
    expect(pieces).toEqual([{ at: 0, bytes: new Uint8Array([1, 2]) }]);
    expect(await place.save(film)).toEqual({ name: 'The Owl (2)', captions: true });
    expect(captions.map((f) => [f.file, new TextDecoder().decode(f.bytes)])).toEqual([
      ['The Owl.vtt', 'WEBVTT\n'],
      ['The Owl.srt', '1\n'],
    ]);
    expect(done).toEqual(['finish']);
  });

  it('saves no caption files for a film with no captions', async () => {
    const { writer, captions } = writingFilm('The Owl');
    const place = await choosePlace({ startFilm: async () => writer }, 'The Owl', long);
    await place.save({ ...film, srt: '' });
    expect(captions).toEqual([]);
  });

  it('refuses a place without the room before anything is made, and takes its file away', async () => {
    const need = roomFor(long);
    const small = writingFilm('The Owl', { free: need - 1 });
    const asked = choosePlace({ startFilm: async () => small.writer }, 'The Owl', long);
    await expect(asked).rejects.toMatchObject({
      code: 'not_written',
      message: expect.stringContaining('There may not be enough room there for this film.'),
    });
    expect(small.done).toEqual(['discard']);
    const enough = writingFilm('The Owl', { free: need });
    await choosePlace({ startFilm: async () => enough.writer }, 'The Owl', long);
    expect(enough.done).toEqual([]);
  });

  it('tells an old asset kit to update, in the words it passes on', async () => {
    const asked = choosePlace(
      { startFilm: () => Promise.reject(new FileError('unsupported')) },
      'The Owl',
      long,
    );
    await expect(asked).rejects.toMatchObject({
      code: 'not_written',
      message: expect.stringMatching(/asset kit is too old .* storystage\.org\/resources/),
    });
  });

  it('leaves backing out, and an old film open in a player, for the job to see', async () => {
    const backedOut = choosePlace(
      { startFilm: () => Promise.reject(new FileError('cancelled')) },
      'The Owl',
      long,
    );
    await expect(backedOut).rejects.toMatchObject({ code: 'cancelled' });
    const { writer } = writingFilm('The Owl', { finish: ['locked', 'full'] });
    const place = await choosePlace({ startFilm: async () => writer }, 'The Owl', long);
    await expect(place.save(film)).rejects.toMatchObject({ code: 'locked' });
    await expect(place.save(film)).rejects.toThrow(/^There’s no room left there/);
  });
});

describe('roomFor', () => {
  it('allows for a film twice its estimate, but a fifth more in 4K, whose bitrate is steady', () => {
    for (const resolution of ['720p', '1080p'] as const)
      expect(roomFor({ seconds: 600, resolution })).toBe(2 * estimateBytes(600, resolution, true));
    expect(roomFor({ seconds: 100, resolution: '4k' })).toBeCloseTo(
      1.2 * estimateBytes(100, '4k', true),
      0,
    );
  });
});

describe('whyStopped', () => {
  it('says when the disk filled up, and leaves any other reason as it is', () => {
    const full = new ExportError('not_written', 'full', undefined, new FileError('full'));
    expect(whyStopped(full)).toMatchObject({
      code: 'not_written',
      message:
        'There’s no room left there, so the export stopped and the film wasn’t saved. Choose another place, then export again.',
    });
    const gone = new ExportError('not_written', null, undefined, new FileError('unreadable'));
    expect(whyStopped(gone)).toBe(gone);
    const stopped = new ExportError('cancelled');
    expect(whyStopped(stopped)).toBe(stopped);
  });
});
