/** Fitting words to a picture: breaking lines between words, and long words between letters. */

/**
 * `text` in lines, broken between words, each as long as `fits` allows, with where each starts
 * in `text`; a word too long for a line alone is a line of its own.
 */
export function wrapWords(
  text: string,
  fits: (line: string, start: number) => boolean,
): { line: string; start: number }[] {
  const lines: { line: string; start: number }[] = [];
  let line = '';
  let start = 0;
  let at = 0;
  for (const word of text.split(' ')) {
    const here = at;
    at += word.length + 1;
    if (word === '') continue;
    if (line === '') {
      line = word;
      start = here;
      continue;
    }
    const longer = `${line} ${word}`;
    if (fits(longer, start)) line = longer;
    else {
      lines.push({ line, start });
      line = word;
      start = here;
    }
  }
  if (line !== '') lines.push({ line, start });
  return lines;
}

const letters = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
/** The letters of some words as they're read: an accent or a joined emoji stays in one piece. */
export const lettersOf = (text: string): string[] =>
  Array.from(letters.segment(text), (s) => s.segment);

/** A word in pieces that each fit, broken between letters. A letter alone is always a piece. */
export function breakWord(word: string, fits: (piece: string) => boolean): string[] {
  if (fits(word)) return [word];
  const pieces: string[] = [];
  let piece = '';
  for (const letter of lettersOf(word)) {
    if (piece !== '' && !fits(piece + letter)) {
      pieces.push(piece);
      piece = '';
    }
    piece += letter;
  }
  return [...pieces, piece];
}

/** Chinese, Japanese and Korean letters and emoji, about twice as wide as the others. */
const WIDE =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Extended_Pictographic}]/u;

/** How many letters' room some words take across a line, a wide letter counting as two. */
export function roomOf(text: string): number {
  // Plain text, which nearly all of it is, is as long as it says.
  if (/^[\u0020-\u024f]*$/.test(text)) return text.length;
  return lettersOf(text).reduce((sum, letter) => sum + (WIDE.test(letter) ? 2 : 1), 0);
}

const FIRST_LETTER = /\p{L}/u;
const RIGHT_TO_LEFT = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}]/u;

/** Which way some words are read: as their first letter is. */
export function directionOf(text: string): 'ltr' | 'rtl' {
  const first = FIRST_LETTER.exec(text)?.[0];
  return first !== undefined && RIGHT_TO_LEFT.test(first) ? 'rtl' : 'ltr';
}
