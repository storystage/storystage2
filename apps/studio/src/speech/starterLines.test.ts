import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { openProduction } from '@storystage/production';
import { describe, expect, it } from 'vitest';
import { lineUrl } from './recordedLines.ts';
import { recordingKey } from './recordingKey.ts';
import { filmLines } from './voices.ts';

const STARTERS = join(import.meta.dirname, '../../public/starters');
const RECORDED = join(import.meta.dirname, 'recorded');
const named = (folder: string, end: string) => readdirSync(folder).filter((f) => f.endsWith(end));

/** Each starter's speak lines, with the voices it keeps. */
const films = named(STARTERS, '.storystage').map((name) => {
  const opened = openProduction(new Uint8Array(readFileSync(join(STARTERS, name))));
  if (opened.status !== 'ok') throw new Error(`${name}: ${opened.status}`);
  return { name, film: opened.production, lines: filmLines(opened.production) };
});

// Read from the folder, not by the app's own glob: Vitest keeps that from an earlier run, so a line
// just recorded would still look missing.
const recorded = Object.fromEntries(named(RECORDED, '.mp3').map((f) => [`./recorded/${f}`, f]));

// To mend these, run `pnpm starters:voice` (`recorded/README.md`).
describe('the starters’ recorded lines', () => {
  it.each(films)('$name has one for every speak line', ({ lines }) => {
    expect(lines.filter((l) => lineUrl(l, recorded) === null).map((l) => l.text)).toEqual([]);
  });

  // Without its own voices, a film on a device set to American English would find none of them.
  it.each(films)(
    '$name sounds the same whatever accent the device is set to',
    ({ film, lines }) => {
      expect(filmLines(film, 'american')).toEqual(lines);
    },
  );

  // The player speeds a line up to fit its block: past this it sounds hurried, and past 1.25 it's
  // cut. Give such a line more time (`voiced`, tools/starters).
  it.each(films)('$name hurries none of them by more than 15%', ({ lines }) => {
    const hurried = lines.filter((l) => {
      const file = lineUrl(l, recorded);
      if (file === null) return false;
      // The recordings are 48 kb/s throughout, so a file's size gives its length, less about 400
      // bytes that hold no sound.
      return (statSync(join(RECORDED, file)).size - 400) / 6000 > l.seconds * 1.15;
    });
    expect(hurried.map((l) => l.text)).toEqual([]);
  });

  it('has none that no starter says', () => {
    const needed = films.flatMap((f) => f.lines.map((l) => recordingKey(l.text, l.voice)));
    const spare = named(RECORDED, '.mp3').filter((f) => !needed.includes(f.slice(0, -4)));
    expect(spare).toEqual([]);
  });
});
