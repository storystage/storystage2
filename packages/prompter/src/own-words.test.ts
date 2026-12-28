import { describe, expect, it } from 'vitest';
import type { NameTypes } from './names.ts';
import { theirOwn } from './own-words.ts';

const names: NameTypes = (name) =>
  ({
    e: 'Text',
    reply: 'Text',
    guesses: 'WholeNumber',
    n: 'Number',
    total: 'Number',
    model: 'Model',
  })[name] as ReturnType<NameTypes> | undefined;
const wizard = 'make a guessing game where the wizard says something when you win';

describe('whose words they are (sections 6.5 and 6.13)', () => {
  it.each([
    ['You took {guesses} guesses', 'it says you took 5 guesses'],
    ['You took {guesses} guesses', 'it says "You took N guesses" at the end'],
    ['You took {guesses} guesses', 'it says You took {guesses} guesses'],
    ['You took {guesses} guesses', 'it says you took guesses, with the number'],
    ['You took {guesses} guesses', 'It says You took, then how many guesses I took, then guesses.'],
    ['Hello {reply}, you win!', 'say hello Sam, you win!'],
    ['{guesses}!', wizard],
    ['{guesses}/{total}', wizard],
    ['You win', wizard],
    ["I'm dizzy", "have it say 'I'm dizzy'."],
    ['Woof', 'Make the dog bark 5 times by saying Woof.'],
    // A name beside another, or in a word, only as the learner has it.
    ['{e}{reply}', 'say {e}{reply}'],
    ['room{n}', 'say room{n}'],
  ])('takes “%s” from “%s”', (words, text) => {
    expect(theirOwn(words, names, [text])).toBe(true);
  });

  it.each([
    // S1's two (28 Dec 2026): with `e` empty, sentences nobody wrote.
    ['you {e}h{e}a{e}t{e}e {e}game{e}s', wizard],
    ['wizard {e}win {e}you', wizard],
    ['you hate games', wizard],
    // Words where the learner had none: "you never win" (S1's second review).
    ['you {e} win', 'make a game where you win'],
    // Out of order, and too far apart with nothing said of a value.
    ['win {n} you', wizard],
    ['wizard {n} you win', wizard],
    // Never over a "not".
    ['you {e} hate games', "say you don't hate games"],
    ['you {n} hate games', 'say you do not hate games'],
    // Part of a word, with names or without.
    ['hat', 'say that'],
    ['don', "say don't"],
    ['{n} hat', 'say that'],
    ['room{n}', 'say room 5'],
    ['{e} {reply}', wizard],
    ['{e}, {reply}', wizard],
    ['', wizard],
    [' ', wizard],
  ])('doesn’t take “%s” from “%s”', (words, text) => {
    expect(theirOwn(words, names, [text])).toBe(false);
  });

  it('takes every piece from one text, never some from each', () => {
    expect(theirOwn('you {n} win', names, ['you 5 win'])).toBe(true);
    expect(theirOwn('you {n} win', names, ['say you', 'they win'])).toBe(false);
  });

  it('takes a number where the learner left no gap, but not words', () => {
    const text = 'say you took guesses, with the number';
    expect(theirOwn('you took {guesses} guesses', names, [text])).toBe(true);
    expect(theirOwn('you took {e} guesses', names, [text])).toBe(false);
    expect(theirOwn('you took {e} guesses', names, ['say you took five guesses'])).toBe(true);
  });

  it('is quick with a word said many times over (S1’s second review)', () => {
    const text = 'ha '.repeat(60);
    const start = performance.now();
    expect(theirOwn(`${'ha {n} '.repeat(12)}hee`, names, [text])).toBe(false);
    expect(theirOwn('ha {n} '.repeat(12), names, [text])).toBe(true);
    expect(performance.now() - start).toBeLessThan(100);
  });

  it('looks for a later place when the first doesn’t fit', () => {
    const text = 'you can guess. When it ends say you took 3 guesses';
    expect(theirOwn('you {n} guesses', names, [text])).toBe(true);
  });

  it('reads braces round anything else as words', () => {
    expect(theirOwn('{door}', names, [wizard])).toBe(false);
    expect(theirOwn('{door}', names, ['say {door}'])).toBe(true);
    // Who an event gives can't be said (section 6.13).
    expect(theirOwn('you {model} win', names, ['you 5 win'])).toBe(false);
  });
});
