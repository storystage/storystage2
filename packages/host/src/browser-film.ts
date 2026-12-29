/**
 * An exported film written to the disk as it's made, in Chrome and Edge (11.11; spec 05 section
 * 6.5). The person picks a folder, so the captions can go beside the film. Nothing of theirs is
 * replaced: if the folder has a film or captions of that name, this one is "Our film (2)". The
 * browser writes to a file of its own beside it, and puts that in place when the film is finished.
 */
import { asFileError } from './browser-picker.ts';
import {
  FILM_DISK_LIMIT,
  FILM_EXTENSIONS,
  FILM_WRITE_LIMIT,
  FileError,
  safeFileName,
  type FilmFile,
  type FilmWriter,
} from './files.ts';

export interface FilmStream {
  write(piece: { type: 'write'; position: number; data: Uint8Array }): Promise<void>;
  close(): Promise<void>;
  abort(): Promise<void>;
}

export interface FilmFolderHandle {
  getFileHandle(
    name: string,
    options?: { create?: boolean },
  ): Promise<{ createWritable(): Promise<FilmStream> }>;
  removeEntry(name: string): Promise<void>;
}

/** Past this many of one name, something else is wrong. */
const TRIES = 1000;

const nameOf = (error: unknown) => (error instanceof Error ? error.name : '');

async function isThere(folder: FilmFolderHandle, file: string): Promise<boolean> {
  try {
    await folder.getFileHandle(file);
    return true;
  } catch (error) {
    if (nameOf(error) === 'NotFoundError') return false;
    if (nameOf(error) === 'TypeMismatchError') return true; // A folder of that name.
    throw error;
  }
}

/** The first of "Our film", "Our film (2)"… with no film and no captions in the folder. */
async function freeName(folder: FilmFolderHandle, name: string): Promise<string> {
  for (let n = 1; n <= TRIES; n++) {
    const stem = n === 1 ? name : `${name} (${n})`;
    const taken = await Promise.all(
      FILM_EXTENSIONS.map((end) => isThere(folder, `${stem}.${end}`)),
    );
    if (!taken.includes(true)) return stem;
  }
  throw new FileError('invalid');
}

/** The captions, by extension: `.vtt` and `.srt`, each once. */
function checked(captions: readonly FilmFile[]): Map<string, Uint8Array> {
  const files = new Map<string, Uint8Array>();
  for (const { file, bytes } of captions) {
    const end = file.slice(file.lastIndexOf('.') + 1).toLowerCase();
    if ((end !== 'vtt' && end !== 'srt') || files.has(end)) throw new FileError('invalid');
    files.set(end, bytes);
  }
  return files;
}

/**
 * Once the export has started nobody is being asked anything, so permission taken away part-way
 * isn't `cancelled`, as it is in a dialog. Nor is anything here `locked`: the files are new, and a
 * stream that has failed can't be used again.
 */
function lost(error: unknown): FileError {
  const { code } = asFileError(error);
  return new FileError(code === 'cancelled' || code === 'locked' ? 'unreadable' : code);
}

/** `limit` stands in for `FILM_DISK_LIMIT` in tests only. */
export async function browserFilm(
  folder: FilmFolderHandle,
  name: string,
  limit = FILM_DISK_LIMIT,
): Promise<FilmWriter> {
  const stem = await freeName(folder, safeFileName(name));
  const film = `${stem}.mp4`;
  const remove = (file: string) => folder.removeEntry(file).catch(() => undefined);

  const handle = await folder.getFileHandle(film, { create: true });
  let video: FilmStream;
  try {
    video = await handle.createWritable();
  } catch (error) {
    await remove(film);
    throw error;
  }
  let end = 0;
  /** `over` once a stream has failed, or `discard` has taken the film away. */
  let state: 'writing' | 'inPlace' | 'over' = 'writing';
  /** `discard` has run. A second must take nothing: a newer film may have the name by then. */
  let discarded = false;
  /** The caption files that are whole. */
  const saved = new Set<string>();

  let last: Promise<unknown> = Promise.resolve();
  /**
   * Each call waits for the one before, so it knows how that ended. Otherwise a Cancel while the
   * film goes into its place would take away a film that `finish` then says is saved (S4's review).
   */
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const mine = last.then(work);
    last = mine.catch(() => undefined);
    return mine;
  };

  /** Anything that fails on the film's own stream ends it. */
  const onFilm = async (work: () => Promise<void>) => {
    if (state !== 'writing') throw new FileError('invalid');
    try {
      await work();
    } catch (error) {
      state = 'over';
      throw lost(error);
    }
  };

  /** Written unless something of that name has turned up in the folder since the film started. */
  const saveCaption = async (file: string, bytes: Uint8Array): Promise<boolean> => {
    if (saved.has(file)) return true;
    let made = false;
    try {
      if (await isThere(folder, file)) return false;
      const caption = await folder.getFileHandle(file, { create: true });
      made = true;
      const stream = await caption.createWritable();
      try {
        await stream.write({ type: 'write', position: 0, data: bytes });
        await stream.close();
      } catch (error) {
        await stream.abort().catch(() => undefined);
        throw error;
      }
      saved.add(file);
      return true;
    } catch {
      if (made) await remove(file);
      return false;
    }
  };

  return {
    free: null,

    write: (at, bytes) =>
      inTurn(async () => {
        if (state !== 'writing' || !Number.isSafeInteger(at) || at < 0 || at > end)
          throw new FileError('invalid');
        if (bytes.length > FILM_WRITE_LIMIT) throw new FileError('invalid');
        if (at + bytes.length > limit) throw new FileError('too_big');
        await onFilm(() => video.write({ type: 'write', position: at, data: bytes }));
        end = Math.max(end, at + bytes.length);
      }),

    finish: (captions) =>
      inTurn(async () => {
        const files = checked(captions);
        if (state !== 'inPlace') await onFilm(() => video.close());
        state = 'inPlace';
        let all = true;
        for (const [extension, bytes] of files)
          all = (await saveCaption(`${stem}.${extension}`, bytes)) && all;
        return { name: stem, captions: all };
      }),

    discard: () =>
      inTurn(async () => {
        if (state === 'inPlace' || discarded) return;
        discarded = true;
        state = 'over';
        await video.abort().catch(() => undefined);
        await remove(film);
      }),
  };
}
