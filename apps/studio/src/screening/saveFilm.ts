/**
 * Saving an exported film: the MP4 and its two caption files, named after the title (spec 08
 * section 4; decision 0028), or the MP4 alone when the film has no captions. In the apps, the host saves the three together (`saveFilm`): one
 * system dialog, captions beside the film, or one zip on Android. The browser version, and iPad
 * for now, save them here instead: into a folder the learner picks, where the browser can
 * (Chrome, Edge), or else as one `.zip`, so a browser's "allow multiple downloads?" can never lose
 * the captions (S5's review). Both need a click just before: Chrome refuses the folder picker
 * otherwise, so the export waits for the learner's click (`ExportJob`'s `saveOnClick`). Where it's a
 * folder, the dialog says so, and its button is **Choose a folder…** (`saveFilmTo`). The picker
 * starts in Videos, which Chrome allows; it refuses Documents, Desktop, Downloads and the home
 * folder themselves ("contains system files"), though not folders inside them, so the words say
 * that too (the owner's choice, 5 December; S5's review).
 */
import { FileError, type FilmFile, type HostInterface } from '@storystage/host';
import { hasCaptions, type FilmExport } from '@storystage/export';
import { writeArchive } from '@storystage/production';

/** The parts of the browser's folder picker this uses. */
export interface FolderPage {
  showDirectoryPicker?(options: { mode: 'readwrite'; id?: string; startIn?: 'videos' }): Promise<{
    getFileHandle(
      name: string,
      options: { create: true },
    ): Promise<{
      createWritable(): Promise<{ write(data: Uint8Array): Promise<void>; close(): Promise<void> }>;
    }>;
  }>;
}

const utf8 = new TextEncoder();

/** An exported film's files: the video first, as the host's `saveFilm` asks, then any captions. */
export function filmFiles(film: FilmExport): FilmFile[] {
  return [
    { file: `${film.name}.mp4`, bytes: new Uint8Array(film.mp4) },
    ...(hasCaptions(film)
      ? [
          { file: `${film.name}.vtt`, bytes: utf8.encode(film.vtt) },
          { file: `${film.name}.srt`, bytes: utf8.encode(film.srt) },
        ]
      : []),
  ];
}

/** The learner closed the picker: the job keeps the film, to save again. */
const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

/** All of them into a folder the learner picks. */
async function intoFolder(page: Required<FolderPage>, files: readonly FilmFile[]): Promise<void> {
  let folder;
  try {
    // Starts in Videos the first time, then wherever the last film went.
    folder = await page.showDirectoryPicker({ mode: 'readwrite', id: 'films', startIn: 'videos' });
  } catch (e) {
    throw isAbort(e) ? new FileError('cancelled') : e;
  }
  for (const { file, bytes } of files) {
    const handle = await folder.getFileHandle(file, { create: true });
    const writing = await handle.createWritable();
    await writing.write(bytes);
    await writing.close();
  }
}

/**
 * One download: the files in a `.zip`, by the repo's one archive writer (spec 03 section 1), or the
 * film by itself when that's all there is.
 */
function asDownload(name: string, files: readonly FilmFile[]): void {
  const alone = files.length === 1 ? files[0]! : null;
  const bytes = alone
    ? alone.bytes
    : writeArchive(files.map((f) => ({ name: f.file, bytes: f.bytes })));
  const url = URL.createObjectURL(
    new Blob([bytes as Uint8Array<ArrayBuffer>], { type: alone ? 'video/mp4' : 'application/zip' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = alone ? alone.file : `${name}.zip`;
  a.click();
  // Long enough for the browser to start the download.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** How a film will be saved here: by the host's dialog, into a picked folder, or as a `.zip`. */
export function saveFilmTo(
  host: Pick<HostInterface, 'picker'>,
  page: FolderPage = window as FolderPage,
): 'host' | 'folder' | 'zip' {
  if (host.picker.saveFilm) return 'host';
  return page.showDirectoryPicker ? 'folder' : 'zip';
}

export async function saveFilm(
  host: Pick<HostInterface, 'picker'>,
  film: FilmExport,
  page: FolderPage = window as FolderPage,
): Promise<void> {
  const files = filmFiles(film);
  if (host.picker.saveFilm) return host.picker.saveFilm(film.name, files);
  if (page.showDirectoryPicker) return intoFolder(page as Required<FolderPage>, files);
  asDownload(film.name, files);
}
