/** Films for the set-up offer's tests. Tests only. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openProduction, type Production } from '@storystage/production';

/** The film with no code in it, listeners included. */
export const uncoded = (p: Production): Production => ({
  ...p,
  frames: p.frames.map((f) => ({ ...f, links: [] })),
  program: {
    ...p.program,
    types: p.program.types.map((t) => ({
      ...t,
      methods: t.methods.map((m) => ({ ...m, body: [] })),
      listeners: [],
    })),
  },
});

const STUDIO = join(import.meta.dirname, '../..');
/** The folders of the films we make: the story starters, and the class films. */
export const STARTERS = join(STUDIO, 'public/starters');
export const CLASS_FILMS = join(STUDIO, '../../docs/curriculum/teacher-pack/class-films');

/** One of our films, opened from its file. */
export function openFilm(folder: string, file: string): Production {
  const opened = openProduction(new Uint8Array(readFileSync(join(folder, file))));
  if (opened.status !== 'ok') throw new Error(`${file} is ${opened.status}`);
  return opened.production;
}
