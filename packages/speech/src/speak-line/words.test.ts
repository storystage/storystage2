import { describe, expect, it } from 'vitest';
import { hyphens, nounUse, RE_AGAIN, USE_NOUN } from './words.ts';

const has = (word: string) => ['uh-oh', 'liftoff', 'trex', 'resign'].includes(word.toLowerCase());

describe('hyphens', () => {
  it.each([
    ['Lift-off in…', 'Liftoff in…'], // the dictionary has it as one word
    ['the step-sister’s shoe', 'the step sister’s shoe'],
    ['Uh-oh!', 'Uh-oh!'], // and this one whole, with its hyphen
    ['a well-known owl-friend', 'a well known owl friend'], // neither is there: their parts
    ['a T-rex', 'a T rex'], // a letter is said as a letter: never "treks"
    ['Re-sign it, or resign.', `${RE_AGAIN} sign it, or resign.`], // two different words
    ['W-w-what was that?', 'W-w-what was that?'], // a stammer isn't "double-u, double-u"
    ['5 - 3, well - no', '5 - 3, well - no'],
  ])('reads “%s” as “%s”', (said, read) => expect(hyphens(said, has)).toBe(read));
});

describe('nounUse', () => {
  it('knows the noun by the word before it', () => {
    expect(nounUse('It’s no use! What use is it?')).toBe(
      `It’s no ${USE_NOUN}! What ${USE_NOUN} is it?`,
    );
  });

  it.each([
    'Use the arrow keys.',
    'Or you can use the mouse.',
    'How do I use this?',
    'She uses it.',
    'I used to sing.',
    'No useful tool.',
    'The user has no uses for it.',
  ])('leaves the verb, and longer words: %s', (text) => expect(nounUse(text)).toBe(text));
});
