/**
 * The builder's lists of films, each with where its files go: the story starters New film offers
 * (16.10), and the teacher pack's class films (16.9, decision 0077), which a teacher opens with
 * Open a film… and New film doesn't offer.
 */
import { fileURLToPath } from 'node:url';
import type { StarterSpec } from './build.ts';
import { CLASS_FILMS } from './class-films.ts';
import { STARTERS } from './starters.ts';

export interface FilmList {
  readonly name: string;
  readonly specs: readonly StarterSpec[];
  /** The folder each `<id>.storystage` is written to. */
  readonly out: string;
  /** New film offers it: `starters.json` lists it, and each film has its picture, `<id>.webp`. */
  readonly offered: boolean;
  /** The words under the title of an exported film (`pnpm starters:films`). */
  readonly underTitle: string;
}

const folder = (path: string) => fileURLToPath(new URL(`../../../${path}`, import.meta.url));

export const STARTER_LIST: FilmList = {
  name: 'story starters',
  specs: STARTERS,
  out: folder('apps/studio/public/starters'),
  offered: true,
  underTitle: 'A StoryStage story starter',
};

export const CLASS_FILM_LIST: FilmList = {
  name: 'class films',
  specs: CLASS_FILMS,
  out: folder('docs/curriculum/teacher-pack/class-films'),
  offered: false,
  underTitle: 'A StoryStage class film',
};

export const LISTS: readonly FilmList[] = [STARTER_LIST, CLASS_FILM_LIST];

/** The film `id`, in whichever list has it. */
export function findFilm(id: string): { readonly spec: StarterSpec; readonly list: FilmList } {
  for (const list of LISTS) {
    const spec = list.specs.find((s) => s.id === id);
    if (spec) return { spec, list };
  }
  throw new Error(`No film ${id} in ${LISTS.map((l) => l.name).join(' or ')}.`);
}
