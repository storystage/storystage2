import { describe, expect, it } from 'vitest';
import { FILMS } from './films.ts';
import { cardReading } from './reading.ts';

// Read aloud reads what the step card shows (the owner's choice of 30 Nov, D's suggestion): the
// film's intro on its first step, the step's words, and the hint once it shows.

const film = FILMS[0]!.film;
const [first, second] = film.steps;

describe('what Read aloud reads on the step card', () => {
  it('reads the intro, then the first step’s words', () => {
    expect(cardReading(film, 0, false, null)).toEqual([film.intro, first!.say]);
  });

  it('reads only the words on a later step', () => {
    expect(cardReading(film, 1, false, null)).toEqual([second!.say]);
  });

  it('reads the hint once Check my step has said not yet', () => {
    expect(cardReading(film, 1, false, { kind: 'notYet' })).toEqual([second!.say, second!.notYet]);
  });

  it('reads "You can’t see it yet." and the hint when Show me where found nothing', () => {
    expect(cardReading(film, 1, false, { kind: 'notShown' })).toEqual([
      second!.say,
      'You can’t see it yet.',
      second!.notYet,
    ]);
  });

  it('reads "Press Unfold to see it." and the hint when the step’s card is rolled up', () => {
    expect(cardReading(film, 2, false, { kind: 'rolledUp' })).toEqual([
      film.steps[2]!.say,
      'Press Unfold to see it.',
      film.steps[2]!.notYet,
    ]);
  });

  it('reads the film’s last words once it’s finished', () => {
    const last = film.steps.length - 1;
    expect(cardReading(film, last, true, { kind: 'done' })).toEqual([
      film.done ?? 'You’ve finished this guided film.',
    ]);
  });
});
