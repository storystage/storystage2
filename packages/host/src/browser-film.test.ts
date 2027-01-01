import { describe, expect, it, vi } from 'vitest';
import { browserFilm, type FilmFolderHandle } from './browser-film.ts';
import { browserPicker, onAndroid, type PickerPage } from './browser-picker.ts';
import { FILM_WRITE_LIMIT, type FilmFile } from './files.ts';

const bytes = (text: string) => new TextEncoder().encode(text);
const domError = (name: string) => Object.assign(new Error(name), { name });

/**
 * A picked folder over `files`, as Chrome's: a stream's file changes only when it's closed, and a
 * stream that has failed fails the same way ever after.
 */
function folder(files: Record<string, string> = {}, slow = 0) {
  const moment = () => new Promise((done) => setTimeout(done, slow));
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
          let broken: unknown;
          let closing: Promise<unknown> = Promise.resolve();
          const step = (what: string) => {
            if (broken) throw broken;
            try {
              fail(`${what} ${name}`);
            } catch (error) {
              broken = error;
              throw error;
            }
          };
          return {
            async write({ position, data: piece }) {
              step('write');
              const grown = new Uint8Array(Math.max(data.length, position + piece.length));
              grown.set(data);
              grown.set(piece, position);
              data = grown;
            },
            async close() {
              step('close');
              broken = new TypeError('closed');
              // Edge's takes a moment, and its `abort` waits for it.
              closing = slow ? moment() : Promise.resolve();
              await closing;
              files[name] = new TextDecoder().decode(data);
            },
            async abort() {
              await closing;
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
    expect(await film.finish(captions)).toEqual({ name: 'Our film', captions: true });
    expect(files).toEqual({
      'Our film.mp4': 'sizepictures',
      'Our film.vtt': 'WEBVTT',
      'Our film.srt': '1',
    });
    await film.discard();
    expect(Object.keys(files)).toHaveLength(3);
  });

  it('keeps the film when Cancel comes as it goes into its place', async () => {
    const { handle, files } = folder({}, 5);
    const film = await browserFilm(handle, 'Our film');
    await film.write(0, bytes('pictures'));
    const finished = film.finish(captions);
    await film.discard();
    expect(await finished).toEqual({ name: 'Our film', captions: true });
    expect(files).toEqual({
      'Our film.mp4': 'pictures',
      'Our film.vtt': 'WEBVTT',
      'Our film.srt': '1',
    });
  });

  it('gives the same answer when it’s finished twice at once', async () => {
    const { handle } = folder({}, 5);
    const film = await browserFilm(handle, 'Our film');
    await film.write(0, bytes('pictures'));
    const both = await Promise.all([film.finish(captions), film.finish(captions)]);
    expect(both).toEqual([1, 2].map(() => ({ name: 'Our film', captions: true })));
  });

  it('takes the film away when Cancel comes during a piece', async () => {
    const { handle, files } = folder({}, 5);
    const film = await browserFilm(handle, 'Our film');
    const piece = film.write(0, bytes('pictures'));
    await film.discard();
    await piece;
    expect(files).toEqual({});
    await expect(film.finish(captions)).rejects.toMatchObject({ code: 'invalid' });
    expect(files).toEqual({});
  });

  it('replaces nobody’s film or captions', async () => {
    const theirs = { 'Our film.mp4': 'old', 'Our film (2).srt': 'old' };
    const { handle, files } = folder({ ...theirs });
    const film = await browserFilm(handle, 'Our film');
    await film.write(0, bytes('new'));
    expect(await film.finish(captions)).toEqual({ name: 'Our film (3)', captions: true });
    expect(files).toMatchObject({ ...theirs, 'Our film (3).mp4': 'new' });
  });

  it('refuses a stand-in folder that can’t take a file away, before making anything', async () => {
    const { handle, files } = folder();
    const old = { getFileHandle: handle.getFileHandle } as FilmFolderHandle;
    await expect(browserFilm(old, 'Our film')).rejects.toMatchObject({ code: 'unsupported' });
    expect(files).toEqual({});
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

  it('says when the film is saved and its captions aren’t, and tries those alone again', async () => {
    const { handle, files, fails } = folder();
    const film = await browserFilm(handle, 'Our film');
    await film.write(0, bytes('abc'));
    fails.set('close Our film.srt', 'QuotaExceededError');
    expect(await film.finish(captions)).toEqual({ name: 'Our film', captions: false });
    expect(files).toEqual({ 'Our film.mp4': 'abc', 'Our film.vtt': 'WEBVTT' });
    // The film is whole, so nothing takes it away now.
    await film.discard();
    expect(await film.finish(captions)).toEqual({ name: 'Our film', captions: true });
    expect(files).toEqual({ 'Our film.mp4': 'abc', 'Our film.vtt': 'WEBVTT', 'Our film.srt': '1' });
    await expect(film.write(3, bytes('x'))).rejects.toMatchObject({ code: 'invalid' });
  });

  it('never replaces captions that turned up during the export', async () => {
    const { handle, files } = folder();
    const film = await browserFilm(handle, 'Our film');
    files['Our film.srt'] = 'theirs';
    expect(await film.finish(captions)).toEqual({ name: 'Our film', captions: false });
    expect(files).toMatchObject({ 'Our film.srt': 'theirs', 'Our film.vtt': 'WEBVTT' });
  });

  it.each([
    ['write', 'QuotaExceededError', 'full'],
    ['write', 'NotAllowedError', 'unreadable'],
    ['close', 'NoModificationAllowedError', 'unreadable'],
    ['close', 'AbortError', 'unreadable'],
  ])('ends the film when its %s fails with %s', async (step, name, code) => {
    const { handle, files, fails } = folder();
    const film = await browserFilm(handle, 'Our film');
    fails.set(`${step} Our film.mp4`, name);
    const first = step === 'write' ? film.write(0, bytes('abc')) : film.finish(captions);
    await expect(first).rejects.toMatchObject({ code });
    await expect(film.write(0, bytes('abc'))).rejects.toMatchObject({ code: 'invalid' });
    await expect(film.finish(captions)).rejects.toMatchObject({ code: 'invalid' });
    await film.discard();
    expect(files).toEqual({});
  });

  it('isn’t finished once it’s been taken away', async () => {
    const { handle, files } = folder();
    const film = await browserFilm(handle, 'Our film');
    await film.write(0, bytes('abc'));
    await film.discard();
    await expect(film.finish(captions)).rejects.toMatchObject({ code: 'invalid' });
    expect(files).toEqual({});
  });

  it('taken away twice, leaves a newer film of the same name alone', async () => {
    const { handle, files } = folder();
    const film = await browserFilm(handle, 'Our film');
    await film.write(0, bytes('abc'));
    await film.discard();
    const newer = await browserFilm(handle, 'Our film');
    await film.discard();
    expect(files).toEqual({ 'Our film.mp4': '' });
    await newer.write(0, bytes('new'));
    await newer.finish([]);
    await film.discard();
    expect(files).toEqual({ 'Our film.mp4': 'new' });
  });

  it('takes only captions, each once', async () => {
    const film = await browserFilm(folder().handle, 'Our film');
    const [vtt] = captions;
    for (const wrong of [[vtt!, vtt!], [{ file: 'a.mp4', bytes: bytes('x') }]])
      await expect(film.finish(wrong)).rejects.toMatchObject({ code: 'invalid' });
    expect(await film.finish([])).toEqual({ name: 'Our film', captions: true });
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

  it('isn’t offered on Android, with a folder picker or without', () => {
    const pick = async () => folder().handle as never;
    expect(browserPicker(() => page(pick)).startFilm).toBeDefined();
    expect(browserPicker(() => ({ ...page(pick), android: true })).startFilm).toBeUndefined();
  });

  it.each([
    ['Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36', 5, true],
    // A tablet asking for the desktop site.
    ['Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36', 5, true],
    ['Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36', 0, false],
    ['Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36', 10, false],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36', 10, false],
  ])('knows Android from %s with %i touch points', (userAgent, touchPoints, android) => {
    expect(onAndroid(userAgent, touchPoints)).toBe(android);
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
