import type { FilmExport } from '@storystage/export';
import { FileError } from '@storystage/host';
import { memoryFilePicker } from '@storystage/host/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { filmFiles, saveFilm } from './saveFilm.ts';

const film: FilmExport = {
  mp4: new Uint8Array([1, 2, 3]).buffer,
  vtt: 'WEBVTT\n',
  srt: '1\n',
  name: 'The Owl',
  capped: false,
  seconds: 3,
  sound: null,
};

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

/** The browser version's picker: no `saveFilm`. */
const browser = () => ({ picker: { ...memoryFilePicker(), saveFilm: undefined } });

afterEach(() => vi.restoreAllMocks());

describe('saveFilm', () => {
  it('saves a film with no captions by itself, everywhere', async () => {
    const alone: FilmExport = { ...film, srt: '' };
    expect(filmFiles(alone).map((f) => f.file)).toEqual(['The Owl.mp4']);

    const picker = memoryFilePicker();
    await saveFilm({ picker }, alone);
    expect(picker.films[0]!.files.map((f) => f.file)).toEqual(['The Owl.mp4']);

    // Downloaded, the film itself, not a zip of one file.
    const blobs: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => (blobs.push(b as Blob), 'blob:x'));
    const clicked: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push(this.download);
    });
    await saveFilm(browser(), alone);
    expect(clicked).toEqual(['The Owl.mp4']);
    expect(blobs.map((b) => [b.type, b.size])).toEqual([['video/mp4', 3]]);
  });

  it('names the three files after the title, the video first', () => {
    const files = filmFiles(film);
    expect(files.map((f) => f.file)).toEqual(['The Owl.mp4', 'The Owl.vtt', 'The Owl.srt']);
    expect([...files[0]!.bytes]).toEqual([1, 2, 3]);
    expect(text(files[1]!.bytes)).toBe('WEBVTT\n');
    expect(text(files[2]!.bytes)).toBe('1\n');
  });

  it('in the apps, saves the three together through the host’s picker', async () => {
    const picker = memoryFilePicker();
    await saveFilm({ picker }, film);
    expect(picker.films).toHaveLength(1);
    expect(picker.films[0]!.name).toBe('The Owl');
    expect(picker.films[0]!.files.map((f) => f.file)).toEqual([
      'The Owl.mp4',
      'The Owl.vtt',
      'The Owl.srt',
    ]);
  });

  it('in the apps, closing the dialog is a cancel, so the film can be saved again', async () => {
    const picker = memoryFilePicker({ saveFilm: () => false });
    const saving = saveFilm({ picker }, film);
    await expect(saving).rejects.toBeInstanceOf(FileError);
    await expect(saving).rejects.toMatchObject({ code: 'cancelled' });
    expect(picker.films).toEqual([]);
  });

  it('in a browser that can’t write a film as it’s made, downloads one zip named after the title', async () => {
    const blobs: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return 'blob:film';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const clicked: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push(this.download);
    });
    await saveFilm(browser(), film);
    expect(clicked).toEqual(['The Owl.zip']);
    expect(blobs.map((b) => b.type)).toEqual(['application/zip']);
  });
});
