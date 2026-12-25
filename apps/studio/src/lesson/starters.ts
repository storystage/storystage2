/**
 * The story starters bundled with the app (WP16e, decision 0081): seven films in
 * `starters/`, written by `pnpm starters:build`, listed in `starters/starters.json` as
 * `[{ id, title, ages: [from, to], logline, picture, filmKind }]`. New film offers them; one chosen opens
 * as a copy in the learner's films, as Open a copy… opens a file, so the bundled file never
 * changes. A build without them offers none, and New film opens a blank film as before.
 */
import { FILE_LIMIT } from '@storystage/host';
import type { FilmKind } from '@storystage/production';

export interface Starter {
  /** Also the file's name: `<id>.storystage`. */
  readonly id: string;
  readonly title: string;
  /** The ages it's for, both included. */
  readonly ages: readonly [number, number];
  /** What it's about, in a sentence, as the website says it. */
  readonly logline: string;
  /** A storyboard frame for the card, in `starters/`. */
  readonly picture: string;
  /** Linear or interactive (0097), as its film says; one the list doesn't say is linear. */
  readonly filmKind: FilmKind;
}

/** Where the starters are served from: beside the studio, in every build. */
export const STARTERS_PLACE = `${import.meta.env.BASE_URL}starters/`;

/** A plain id or file name, so an entry can only name a file in `starters/`. */
const PLAIN = /^[a-z0-9][a-z0-9-]*$/;
const PICTURE = /^[a-z0-9][a-z0-9-]*\.webp$/;

const isAge = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0;

function starterOf(entry: unknown): Starter | null {
  if (typeof entry !== 'object' || entry === null) return null;
  const e = entry as Record<string, unknown>;
  const { id, title, ages, logline, picture } = e;
  if (typeof id !== 'string' || !PLAIN.test(id)) return null;
  if (typeof title !== 'string' || title.trim() === '') return null;
  if (typeof logline !== 'string') return null;
  if (typeof picture !== 'string' || !PICTURE.test(picture)) return null;
  if (!Array.isArray(ages) || ages.length !== 2 || !isAge(ages[0]) || !isAge(ages[1])) return null;
  const filmKind = e.filmKind === 'interactive' ? 'interactive' : 'linear';
  return { id, title, ages: [ages[0], ages[1]], logline, picture, filmKind };
}

/** The bundled starters, in the list's order; none if the list is missing or can't be read. */
export async function loadStarters(): Promise<Starter[]> {
  try {
    const answer = await fetch(`${STARTERS_PLACE}starters.json`);
    if (!answer.ok) return [];
    const list: unknown = await answer.json();
    if (!Array.isArray(list)) return [];
    return list.flatMap((entry) => {
      const starter = starterOf(entry);
      return starter ? [starter] : [];
    });
  } catch {
    return [];
  }
}

/** A starter's film, as bytes for `openProduction`; `null` if it can't be fetched whole. */
export async function starterBytes(starter: Starter): Promise<Uint8Array | null> {
  try {
    const answer = await fetch(`${STARTERS_PLACE}${starter.id}.storystage`);
    if (!answer.ok) return null;
    const bytes = new Uint8Array(await answer.arrayBuffer());
    return bytes.byteLength > 0 && bytes.byteLength <= FILE_LIMIT ? bytes : null;
  } catch {
    return null;
  }
}

/** The card's picture's address. */
export const pictureOf = (starter: Starter) => `${STARTERS_PLACE}${starter.picture}`;
