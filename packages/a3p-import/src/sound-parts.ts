import type { BuildOptions } from './code.ts';
import type { AliceSound } from './import.ts';

/** One of the world's own sound files. */
export interface SoundFile {
  /** Alice's name for it. */
  readonly name: string;
  /** Its place in the file. */
  readonly path: string;
}

/**
 * The sounds the code plays, each part of a file once, with the ids they'll have in the film.
 * `fileOf` finds one by what the code calls it: its name in an `.a3w`, its id in an `.a3p`.
 */
export function soundParts(fileOf: (key: string) => SoundFile | null) {
  const parts = new Map<string, Omit<AliceSound, 'bytes'> & SoundFile>();
  const sound: NonNullable<BuildOptions['sound']> = (key, start, stop) => {
    const file = fileOf(key);
    if (!file) return null;
    const at = `${file.path}|${start}|${stop}`;
    let known = parts.get(at);
    if (!known) {
      known = { id: `sn${parts.size + 1}`, ...file, start, stop };
      parts.set(at, known);
    }
    return { id: known.id, name: file.name };
  };
  return {
    sound,
    /** Each part asked for so far, with its file's bytes. */
    all: (bytes: ReadonlyMap<string, Uint8Array>): AliceSound[] =>
      [...parts.values()].map(({ path, ...s }) => ({
        ...s,
        bytes: bytes.get(path) ?? new Uint8Array(),
      })),
  };
}
