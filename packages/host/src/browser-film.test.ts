import { describe, expect, it, vi } from 'vitest';
import { browserFilm, type FilmFolderHandle } from './browser-film.ts';
import { browserPicker, type PickerPage } from './browser-picker.ts';
import { FILM_WRITE_LIMIT, type FilmFile } from './files.ts';

const bytes = (text: string) => new TextEncoder().encode(text);
const domError = (name: string) => Object.assign(new Error(name), { name });

/** A picked folder over `files`, as Chrome's: a stream's file changes only when it's closed. */
function folder(files: Record<string, string> = {}) {
  /** Fails the next call of this kind on this file. */
  const fails = new Map<string, string>();
  const fail = (what: string) => {
    const name = fails.get(what);
    if (name === undefined) return;
    fails.delete(what);
    throw domError(name);
  };
  const aborted: string[] = [];
  const handle: FilmFolderHandle = {
    async getFileHandle(name, options = {}) {
      if (!(name in files)) {
        if (!options.create) throw domError('NotFoundError');
        files[name] = '';
      }
      return {
        async createWritable() {
          fail(`open ${name}`);
          let data = new Uint8Array();
          return {
            async write({ position, data: piece }) {
              fail(`write ${name}`);
              const grown = new Uint8Array(Math.max(data.length, position + piece.length));
              grown.set(data);
              grown.set(piece, position);
              data = grown;
            },
            async close() {
              fail(`close ${name}`);
              files[name] = new TextDecoder().decode(data);
            },
            async abort() {
              aborted.push(name);
            },
          };
        },
      };
    },
    async removeEntry(name) {
      delete files[name];
    },
  };
  return { handle, files, fails, aborted };
}

const captions: FilmFile[] = [
  { file: 'film.vtt', bytes: bytes('WEBVTT') },
  { file: 'film.srt', bytes: bytes('1') },
];

describe('A film written to a folder as it’s made (11.11)', () => {
  it('goes back over its start, and is there only once it’s finished', async () => {
    const { handle, files } = folder();
    const film = await browserFilm(handle, 'Our film');
    expect(film.free).toBeNull();
    await film.write(0, bytes('----'));
    await film.write(4, bytes('pictures'));
    await film.write(0, bytes('size'));
    expect(files).toEqual({ 'Our film.mp4': '' });
    expect(await film.finish(captions)).toBe('Our film');
    expect(files).toEqual({
      'Our film.mp4': 'sizepictures',
      'Our film.vtt': 'WEBVTT',
      'Our film.srt': '1',
    });
    await film.discard();
    expect(Object.keys(files)).toHaveLength(3);
  });

  it('replaces nobody’s film or captions', async () => {
    const theirs = { 'Our film.mp4': 'old', 'Our film (2).srt': 'old' };
    const { handle, files } = folder({ ...theirs });
    const film = await browserFilm(handle, 'Our film');
    await film.write(0, bytes('new'));
    expect(await film.finish(captions)).toBe('Our film (3)');
    expect(files).toMatchObject({ ...theirs, 'Our film (3).mp4': 'new' });
  });

  it('refuses a gap, a piece that’s too big, and a film that’s too big', async () => {
    const film = await browserFilm(folder().handle, 'Our film', 6);
    await film.write(0, bytes('abc'));
    await expect(film.write(4, bytes('x'))).rejects.toMatchObject({ code: 'invalid' });
    await expect(film.write(-1, bytes('x'))).rejects.toMatchObject({ code: 'invalid' });
    await expect(film.write(3, new Uint8Array(FILM_WRITE_LIMIT + 1))).rejects.toMatchObject({
      code: 'invalid',
    });
    await expect(film.write(3, bytes('abcd'))).rejects.toMatchObject({ code: 'too_big' });
    await film.write(3, bytes('abc'));
  });

  it('says when the disk is full, and discard takes away only what it made', async () => {
    const { handle, files, fails, aborted } = folder({ 'Mine.mp4': 'old' });
    const film = await browserFilm(handle, 'Our film');
    fails.set('write Our film.mp4', 'QuotaExceededError');
    await expect(film.write(0, bytes('abc'))).rejects.toMatchObject({ code: 'full' });
    await film.discard();
    expect(files).toEqual({ 'Mine.mp4': 'old' });
    expect(aborted).toEqual(['Our film.mp4']);
  });

  it('finishes the captions when it’s asked again, and keeps the film meanwhile', async () => {
    const { handle, files, fails } = folder();
    const film = await browserFilm(handle, 'Our film');
    await film.write(0, bytes('abc'));
    fails.set('close Our film.srt', 'NoModificationAllowedError');
    await expect(film.finish(captions)).rejects.toMatchObject({ code: 'locked' });
    expect(files['Our film.mp4']).toBe('abc');
    expect(await film.finish(captions)).toBe('Our film');
    expect(files['Our film.srt']).toBe('1');
    await expect(film.write(3, bytes('x'))).rejects.toMatchObject({ code: 'invalid' });
  });

  it('takes only captions, each once', async () => {
    const film = await browserFilm(folder().handle, 'Our film');
    const [vtt] = captions;
    for (const wrong of [[vtt!, vtt!], [{ file: 'a.mp4', bytes: bytes('x') }]])
      await expect(film.finish(wrong)).rejects.toMatchObject({ code: 'invalid' });
    expect(await film.finish([])).toBe('Our film');
  });

  it('leaves nothing behind when it can’t start', async () => {
    const { handle, files, fails } = folder();
    fails.set('open Our film.mp4', 'NotAllowedError');
    await expect(browserFilm(handle, 'Our film')).rejects.toMatchObject({
      name: 'NotAllowedError',
    });
    expect(files).toEqual({});
  });
});

describe('Starting a film from the browser’s picker', () => {
  const page = (pick?: PickerPage['showDirectoryPicker']): PickerPage => ({
    ...(pick ? { showDirectoryPicker: pick } : {}),
    download: () => {},
    chooseFile: async () => null,
    chooseFolder: async () => null,
  });

  it('is offered only where a folder can be picked', () => {
    expect(browserPicker(() => page()).startFilm).toBeUndefined();
  });

  it('opens the dialog before anything else, or Chrome refuses it', async () => {
    const pick = vi.fn(async () => folder().handle as never);
    const starting = browserPicker(() => page(pick)).startFilm!('Our film');
    expect(pick).toHaveBeenCalledOnce();
    await (await starting).discard();
  });

  it('closed, it’s cancelled', async () => {
    const pick = async () => Promise.reject(domError('AbortError'));
    await expect(browserPicker(() => page(pick)).startFilm!('Our film')).rejects.toMatchObject({
      code: 'cancelled',
    });
  });
});
