/**
 * Where somebody had got to in a film they were playing (workplan 27.2, decision 0099; spec 05
 * section 6.8, spec 22 section 3): one small file beside the film, in the same folder, and never
 * inside the film, an export, Collect, a report or a request to the Prompter.
 *
 * **It has no place for words.** The scene is its place in the running order, and a choice is its
 * place among the words the maker wrote. That's checked as it's written and as it's read, so
 * no typed words can be in one, whatever the rest of the app hands over. Which variables may be
 * saved at all is the film's business (`@storystage/story-api/may-save`), not this file's.
 */
import { FileError } from './files.ts';

/** Its name in the film's folder. */
export const PROGRESS_FILE = 'progress.json';

/** This shape's own number. A file with any other is as if there were none. */
const PROGRESS_VERSION = 1;

/** Far more than any film's variables need, so a file can't fill the device. */
export const PROGRESS_LIMIT = 64 * 1024;

export interface Progress {
  /** The film's fingerprint, 32 hex digits: if the film's is different now, start again. */
  readonly film: string;
  /** The scene reached, as its place in the running order, from 0. */
  readonly scene: number;
  /** Film variables that are numbers, or yes or no, by their ids. */
  readonly values: Readonly<Record<string, number | boolean>>;
  /** Film variables that hold the maker's own words, each as its place among them, from 0. */
  readonly places: Readonly<Record<string, number>>;
}

const FILM = /^[0-9a-f]{32}$/;
/** `NODE_ID_PATTERN` in `@storystage/ast`, which this package doesn't use. */
const VARIABLE = /^[a-z][a-z0-9]{5,11}$/;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isPlace = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

/** Variables, and nothing else, each with a value that `holds`. */
const isEach = (value: unknown, holds: (each: unknown) => boolean) =>
  isObject(value) &&
  Object.entries(value).every(([name, each]) => VARIABLE.test(name) && holds(each));

const PARTS = ['film', 'scene', 'values', 'places'];

/** Whether `value` is a `Progress` with nothing more in it. */
export function isProgress(value: unknown): value is Progress {
  return (
    isObject(value) &&
    Object.keys(value).every((name) => PARTS.includes(name)) &&
    typeof value.film === 'string' &&
    FILM.test(value.film) &&
    isPlace(value.scene) &&
    isEach(value.values, (each) => typeof each === 'boolean' || Number.isFinite(each)) &&
    isEach(value.places, isPlace)
  );
}

/** The file's bytes: `invalid` for anything that isn't a `Progress`, `too_big` past the limit. */
export function progressBytes(progress: Progress): Uint8Array {
  if (!isProgress(progress)) throw new FileError('invalid');
  const bytes = new TextEncoder().encode(
    `${JSON.stringify({ version: PROGRESS_VERSION, ...progress })}\n`,
  );
  if (bytes.length > PROGRESS_LIMIT) throw new FileError('too_big');
  return bytes;
}

/** What a file holds, or `null` if it's damaged, of another version, or has anything else in it. */
export function progressIn(bytes: Uint8Array): Progress | null {
  if (bytes.length > PROGRESS_LIMIT) return null;
  try {
    const { version, ...progress } = JSON.parse(new TextDecoder().decode(bytes)) ?? {};
    return version === PROGRESS_VERSION && isProgress(progress) ? progress : null;
  } catch {
    return null;
  }
}
