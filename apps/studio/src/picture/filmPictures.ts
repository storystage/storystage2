/**
 * The bytes of the open film's pictures, those on its billboards (format 1.21.0, spec 03 section
 * 1.9). The production names a picture (`manifest.pictures`); its file is kept here, with the studio,
 * for as long as the film is open, so Undo brings a picture back with its bytes, across a save too.
 * A save writes only the pictures on a billboard. A picture's id comes from its bytes, so two are
 * never mixed up, as an imported sound's could be.
 */
import { ZIP_LAYOUT, type FilmPicture } from '@storystage/production';
import type { Pack } from '../lesson/useSaving.ts';

export class FilmPictures {
  readonly #bytes = new Map<string, Uint8Array>();
  #film = {};

  /** Which film they're for: another once another film opens. */
  get film(): object {
    return this.#film;
  }

  /** A newly opened film's pictures, as it opened with them; nothing of the last film's is kept. */
  reset(pictures: ReadonlyMap<string, Uint8Array> | undefined): void {
    this.#film = {};
    this.#bytes.clear();
    for (const [path, bytes] of pictures ?? []) this.#bytes.set(path, bytes);
  }

  /** Keeps `bytes` as `picture`'s file. */
  add(picture: FilmPicture, bytes: Uint8Array): void {
    this.#bytes.set(`${ZIP_LAYOUT.pictures}${picture.file}`, bytes);
  }

  /** `picture`'s file, or `null` when this film hasn't got it. */
  bytes(picture: FilmPicture): Uint8Array | null {
    return this.#bytes.get(`${ZIP_LAYOUT.pictures}${picture.file}`) ?? null;
  }

  /** A picture's file by its id, which is its file's name: also for one that's off the film now. */
  byId(id: string): Uint8Array | null {
    const start = `${ZIP_LAYOUT.pictures}${id}.`;
    for (const [path, bytes] of this.#bytes) if (path.startsWith(start)) return bytes;
    return null;
  }

  /** The files as they are now, for an export: another film can open while it goes on. */
  copy(): FilmPictures {
    const copy = new FilmPictures();
    copy.reset(this.#bytes);
    return copy;
  }

  /** Every file kept, by its path in the film. */
  all(): ReadonlyMap<string, Uint8Array> {
    return this.#bytes;
  }
}

/** `pack`, with the film's pictures given to it: a save then writes those on its billboards. */
export const packingPictures =
  (pack: Pack, pictures: FilmPictures): Pack =>
  (production, files) =>
    pack(production, {
      ...files,
      pictures: new Map([...(files.pictures ?? []), ...pictures.all()]),
    });
