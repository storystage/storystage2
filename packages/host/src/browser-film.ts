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

/** `limit` stands in for `FILM_DISK_LIMIT` in tests only. */
export async function browserFilm(
  folder: FilmFolderHandle,
  name: string,
  limit = FILM_DISK_LIMIT,
): Promise<FilmWriter> {
  const stem = await freeName(folder, safeFileName(name));
  /** Every file here is ours: none was there before. */
  const made: string[] = [];
  const create = async (file: string) => {
    const handle = await folder.getFileHandle(file, { create: true });
    made.push(file);
    return handle.createWritable();
  };
  const takeAway = async () => {
    for (const file of made.splice(0)) await folder.removeEntry(file).catch(() => undefined);
  };

  let video: FilmStream;
  try {
    video = await create(`${stem}.mp4`);
  } catch (error) {
    await takeAway();
    throw error;
  }
  let end = 0;
  let inPlace = false;
  let done = false;

  const guarded = async <T>(work: () => Promise<T>): Promise<T> => {
    try {
      return await work();
    } catch (error) {
      throw asFileError(error);
    }
  };

  return {
    free: null,

    write: (at, bytes) =>
      guarded(async () => {
        if (inPlace || !Number.isSafeInteger(at) || at < 0 || at > end)
          throw new FileError('invalid');
        if (bytes.length > FILM_WRITE_LIMIT) throw new FileError('invalid');
        if (at + bytes.length > limit) throw new FileError('too_big');
        await video.write({ type: 'write', position: at, data: bytes });
        end = Math.max(end, at + bytes.length);
      }),

    finish: (captions) =>
      guarded(async () => {
        if (done) return stem;
        const files = checked(captions);
        if (!inPlace) await video.close();
        // Tried again after a caption failed, the film itself is already there.
        inPlace = true;
        for (const [extension, bytes] of files) {
          const file = `${stem}.${extension}`;
          if (made.includes(file)) await folder.removeEntry(file).catch(() => undefined);
          const caption = await create(file);
          try {
            await caption.write({ type: 'write', position: 0, data: bytes });
            await caption.close();
          } catch (error) {
            await caption.abort().catch(() => undefined);
            throw error;
          }
        }
        done = true;
        return stem;
      }),

    discard: async () => {
      if (done) return;
      done = true;
      if (!inPlace) await video.abort().catch(() => undefined);
      await takeAway();
    },
  };
}
