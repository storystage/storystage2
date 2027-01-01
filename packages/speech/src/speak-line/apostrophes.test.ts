import { describe, expect, it } from 'vitest';
import { owners, possessive, straightApostrophes } from './apostrophes.ts';

const has = (word: string) => ["'em", "'twas", "'n", "i'll"].includes(word.toLowerCase());
const straight = (text: string) => straightApostrophes(text, has);

describe('straightApostrophes', () => {
  it.each(['I’ll', 'I‘ll', 'Iʼll', 'I`ll', 'I´ll', 'I′ll', 'I＇ll', "I'll"])(
    'reads %s as I’ll',
    (w) => expect(straight(w)).toBe("I'll"),
  );

  it('parts a quote from the word it is on, curly or straight', () => {
    expect(straight('‘I’ll go,’ she said')).toBe("I'll go,' she said");
    expect(straight("'I'll go,' she said")).toBe("I'll go,' she said");
    expect(straight('the pigs’ house')).toBe('the pigs house');
  });

  it('keeps one that starts a word of its own', () => {
    expect(straight('’Twas dark. Get ’em!')).toBe("'Twas dark. Get 'em!");
    expect(straight('rock ’n’ roll')).toBe("rock 'n roll");
  });

  it('leaves everything else as it is', () => {
    const text = 'A “well-made” plan: 3.5 metres, in the 1970s…';
    expect(straight(text)).toBe(text);
  });
});

describe('a possessive', () => {
  it('is found for a name, and one with a hyphen', () => {
    expect(owners("Ziggy's hat, the step-sister's shoe and the pigs")).toEqual([
      'Ziggy',
      'step-sister',
    ]);
  });

  it('sounds as the word before it ends', () => {
    expect(possessive('pˈɪp')).toBe('s'); // Pip's
    expect(possessive('ˈWl')).toBe('z'); // owl's
    expect(possessive('zɪɡi')).toBe('z'); // Ziggy's
    expect(possessive('wˈɪʧ')).toBe('ɪz'); // witch's
  });
});
