/**
 * Where an exported film goes when it's written to the disk as it's made (11.11; spec 08 section 4),
 * which is how a film of 15 minutes is never all in memory. The learner chooses the place before
 * the film starts, through the host's `startFilm`: Chrome and Edge on a computer, and the Windows
 * app. Everywhere else a film is held until it's made, then saved (`saveFilm.ts`).
 */
import {
  ExportError,
  estimateBytes,
  fileName,
  type FilmTarget,
  type Resolution,
} from '@storystage/export';
import { FileError, safeFileName, type FilePicker, type FilmWriter } from '@storystage/host';
import type { FilmPlace } from '@storystage/screening';
import { sizeWords } from '../settings/Updates.tsx';
import { words } from '../strings.ts';
import { captionFiles } from './saveFilm.ts';

/** A place for a film, and the file the encoder writes. */
export interface ChosenPlace extends FilmPlace {
  readonly file: FilmTarget;
}

/** The film that's going there: its whole length, with its title and credits. */
export interface FilmToMake {
  readonly seconds: number;
  readonly resolution: Resolution;
}

/**
 * The room to ask for. At 720p and 1080p the encoder keeps to a quality, so a busy film can come to
 * far more than its estimate; in 4K it keeps to a bitrate (spec 08 section 4).
 */
export const roomFor = ({ seconds, resolution }: FilmToMake): number =>
  Math.ceil(estimateBytes(seconds, resolution, true) * (resolution === '4k' ? 1.2 : 2));

const isFull = (e: unknown) => e instanceof FileError && e.code === 'full';
/** Only an asset kit from before 0.4.1 has such a folder, and passes the words on to its teacher. */
const isOldKit = (e: unknown) => e instanceof FileError && e.code === 'unsupported';
const fullUp = () => new ExportError('not_written', 'full', words.t('exportFilm.full'));

/** Why an export stopped, in the studio's words where it knows more: a full disk. */
export const whyStopped = (e: unknown): unknown =>
  e instanceof ExportError && e.code === 'not_written' && isFull(e.cause) ? fullUp() : e;

/** Asks where the film goes. Call it straight from the press (`FilePicker.startFilm`). */
export async function choosePlace(
  picker: Required<Pick<FilePicker, 'startFilm'>>,
  title: string,
  film: FilmToMake,
): Promise<ChosenPlace> {
  let writer: FilmWriter;
  try {
    writer = await picker.startFilm(safeFileName(fileName(title)));
  } catch (e) {
    if (isOldKit(e)) throw new ExportError('not_written', 'kit', words.t('exportFilm.oldKit'));
    throw isFull(e) ? fullUp() : e;
  }
  const need = roomFor(film);
  if (writer.free !== null && writer.free < need) {
    await writer.discard().catch(() => undefined);
    throw new ExportError(
      'not_written',
      'room',
      words.t('exportFilm.noRoom', { size: sizeWords(need), free: sizeWords(writer.free) }),
    );
  }
  return {
    file: { write: (at, bytes) => writer.write(at, bytes), discard: () => writer.discard() },
    save: async (made) => {
      try {
        return await writer.finish(captionFiles(made));
      } catch (e) {
        throw isFull(e) ? fullUp() : e;
      }
    },
    discard: () => writer.discard(),
  };
}
