import { describe, expect, it } from 'vitest';
import { sameWords } from './same-words.ts';

describe('"=, ignoring capitals" (spec 22, 7.2)', () => {
  it.each([
    ['Yes', 'yes'],
    ['NEW YORK', 'New York'],
    ['  yes ', 'yes'],
    // Two spaces, a no-break space, a tab.
    ['New  York', 'New York'],
    ['New\u00a0York', 'New York'],
    ['New\tYork', 'New York'],
    // A straight apostrophe, and each curly one.
    ['don\u2019t', "don't"],
    ['\u2018tis', "'tis"],
    // "é" as one character, and as an "e" with an accent after it.
    ['caf\u00e9', 'cafe\u0301'],
    ['CAF\u00c9', 'cafe\u0301'],
    ['ΣΟΦΟΣ', 'σοφος'],
    ['', '   '],
  ])('%j and %j are the same', (a, b) => {
    expect(sameWords(a, b)).toBe(true);
    expect(sameWords(b, a)).toBe(true);
  });

  it.each([
    ['caf\u00e9', 'cafe'],
    ['colour', 'color'],
    ['New York', 'NewYork'],
    ["don't", 'dont'],
    ['yes', 'yes!'],
    ['stra\u00dfe', 'strasse'],
    ['1', '1.0'],
    ['no', ''],
  ])('%j and %j aren’t', (a, b) => {
    expect(sameWords(a, b)).toBe(false);
  });
});
