import { FileError, type FileErrorCode, type FilmFile, type FilmWriter } from '@storystage/host';

/**
 * A `FilmWriter` that keeps what's done to it, for tests (11.11). The host's own are tested in
 * `packages/host`; this follows their contract.
 */
export function writingFilm(
  name: string,
  answers: {
    free?: number | null;
    /** What the first write gives, once. */
    write?: FileErrorCode;
    /** What each `finish` gives, in turn; then it works. */
    finish?: (FileErrorCode | 'noCaptions')[];
  } = {},
) {
  const done: string[] = [];
  const captions: FilmFile[] = [];
  const pieces: { at: number; bytes: Uint8Array }[] = [];
  const finishes = [...(answers.finish ?? [])];
  const writer: FilmWriter = {
    free: answers.free ?? null,
    write: async (at, bytes) => {
      if (answers.write) throw new FileError(answers.write);
      pieces.push({ at, bytes: new Uint8Array(bytes) });
    },
    finish: async (files) => {
      done.push('finish');
      const next = finishes.shift();
      if (next === 'noCaptions') return { name, captions: false };
      if (next) throw new FileError(next);
      captions.push(...files);
      return { name, captions: true };
    },
    discard: async () => void done.push('discard'),
  };
  return { writer, done, captions, pieces };
}
