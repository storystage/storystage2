/**
 * Saving an exported film that's held in memory until it's made: the MP4 and its two caption files,
 * named after the title (spec 08 section 4; decision 0028), or the MP4 alone when the film has no
 * captions. In the apps, the host saves the three together (`saveFilm`): one system dialog, captions
 * beside the film, or one zip on Android. Firefox, Safari, and iPad for now, download them here as
 * one `.zip`, so a browser's "allow multiple downloads?" can never lose the captions (S5's review).
 * A download needs a click just before, so the export waits for the learner's click (`ExportJob`'s
 * `saveOnClick`). Chrome and Edge on a computer write the film as it's made instead, into a folder
 * chosen first (`filmPlace.ts`).
 */
import type { FilmFile, HostInterface } from '@storystage/host';
import { hasCaptions, type FilmExport, type FilmMade } from '@storystage/export';
import { writeArchive } from '@storystage/production';

const utf8 = new TextEncoder();

/** A film's caption files, named as it is; none if it has no captions. */
export const captionFiles = (film: Pick<FilmMade, 'name' | 'vtt' | 'srt'>): FilmFile[] =>
  hasCaptions(film)
    ? [
        { file: `${film.name}.vtt`, bytes: utf8.encode(film.vtt) },
        { file: `${film.name}.srt`, bytes: utf8.encode(film.srt) },
      ]
    : [];

/** An exported film's files: the video first, as the host's `saveFilm` asks, then any captions. */
export const filmFiles = (film: FilmExport): FilmFile[] => [
  { file: `${film.name}.mp4`, bytes: new Uint8Array(film.mp4) },
  ...captionFiles(film),
];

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

export async function saveFilm(
  host: Pick<HostInterface, 'picker'>,
  film: FilmExport,
): Promise<void> {
  const files = filmFiles(film);
  if (host.picker.saveFilm) return host.picker.saveFilm(film.name, files);
  asDownload(film.name, files);
}
