/**
 * The pictures of a character's moves, ways of walking and gestures, for the code editors' menus
 * (the owner's choice of 18 Dec 2026; `14-editors.md` section 2.3 item 7). S4's recorder writes
 * them to `moves/`: `<type>.<value>.webp`, which loops, and `<type>.<value>.still.webp`, with
 * `moves/index.json` listing those it made as `{ made, size, pictures: ["BodyMove.chop", …] }`.
 *
 * Only a listed picture is ever asked for, so a move without one shows its words alone, and so
 * does every move in a build without the list.
 */
import type { CascadeOptions } from '@storystage/story-api/editing';

/** Where the pictures are served from: beside the studio, in every build. */
export const MOVES_PLACE = `${import.meta.env.BASE_URL}moves/`;

/** An enumeration and one of its values, so an entry can only name a file in `moves/`. */
const KEY = /^[A-Za-z]+\.[A-Za-z0-9]+$/;

/** The pictures the build has; none if the list is missing or can't be read. */
export async function loadMovePictures(): Promise<ReadonlySet<string>> {
  try {
    const answer = await fetch(`${MOVES_PLACE}index.json`);
    if (!answer.ok) return new Set();
    const list = ((await answer.json()) as { pictures?: unknown } | null)?.pictures;
    if (!Array.isArray(list)) return new Set();
    return new Set(list.filter((key): key is string => typeof key === 'string' && KEY.test(key)));
  } catch {
    return new Set();
  }
}

/**
 * `pictureOf` for the editors, and the call that reads the list. It looks at the list each time a
 * menu opens, so an editor made before the list arrives needn't be made again.
 */
export function movePictures(load = loadMovePictures): {
  readonly pictureOf: NonNullable<CascadeOptions['pictureOf']>;
  /** Reads the list, once however often it's called. */
  ready(): Promise<void>;
} {
  let has: ReadonlySet<string> = new Set();
  let reading: Promise<void> | null = null;
  return {
    pictureOf: (type, value) => {
      const key = `${type}.${value}`;
      return has.has(key)
        ? { moving: `${MOVES_PLACE}${key}.webp`, still: `${MOVES_PLACE}${key}.still.webp` }
        : null;
    },
    ready: () =>
      (reading ??= load().then((found) => {
        has = found;
      })),
  };
}

/** The studio's own, shared by every scene's Code editor. */
export const MOVE_PICTURES = movePictures();
