import { TEXT_LIMITS, type FilmOwnCredits } from '@storystage/production';
import { describe, expect, it } from 'vitest';
import {
  addSection,
  moveSection,
  namesLeft,
  removeSection,
  writeHeading,
  writeNames,
} from './own-credits.ts';

const film: FilmOwnCredits = {
  above: [
    { heading: 'Story', names: ['Ana', 'Sam'] },
    { heading: 'Music', names: ['Priya'] },
  ],
  below: [{ heading: 'Thanks to', names: ['Mr Khan'] }],
};

describe('the learners’ own credits', () => {
  it('adds an empty heading to one list, and leaves the other alone', () => {
    expect(addSection(film, 'below')).toEqual({
      above: film.above,
      below: [...film.below, { heading: '', names: [] }],
    });
  });

  it('stops adding at the limit', () => {
    let full = film;
    for (let i = 0; i < 30; i++) full = addSection(full, 'above');
    expect(full.above).toHaveLength(TEXT_LIMITS.creditSections);
  });

  it('moves a heading with its names, and does nothing at the ends', () => {
    expect(moveSection(film, 'above', 0, 1).above.map((s) => s.heading)).toEqual([
      'Music',
      'Story',
    ]);
    expect(moveSection(film, 'above', 1, 1)).toBe(film);
    expect(moveSection(film, 'above', 0, -1)).toBe(film);
  });

  it('removes a heading with its names', () => {
    expect(removeSection(film, 'above', 0).above).toEqual([film.above[1]]);
  });

  it('takes a name from each line, keeping a line just started', () => {
    const typed = (t: string) => writeNames(film, 'above', 0, t).above[0]!.names;
    expect(typed('Ana\nSam\n')).toEqual(['Ana', 'Sam', '']);
    expect(typed('Ana\r\nSam')).toEqual(['Ana', 'Sam']);
    expect(typed('')).toEqual([]);
    // A space at the end of a name being typed stays, so a second word can follow it.
    expect(typed('Ana ')).toEqual(['Ana ']);
  });

  it('keeps headings and names to their limits, across the whole film', () => {
    expect(writeHeading(film, 'above', 0, 'x'.repeat(60)).above[0]!.heading).toHaveLength(40);
    const many = writeNames(film, 'above', 0, Array(200).fill('y'.repeat(60)).join('\n'));
    // Priya's and Mr Khan's places are kept.
    expect(many.above[0]!.names).toHaveLength(98);
    expect(many.above[0]!.names[0]).toHaveLength(40);
    expect(namesLeft(many)).toBe(0);
    expect(namesLeft(film)).toBe(96);
  });
});
