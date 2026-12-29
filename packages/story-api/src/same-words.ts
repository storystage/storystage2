/**
 * "=, ignoring capitals" (spec 22, section 7.2): whether two texts are the same words, as somebody
 * who typed one of them would see it. Capitals, extra spaces and the shape of an apostrophe don't
 * count. Spelling and accents do.
 */

/** The apostrophes a keyboard types: straight, curly either way, and the letter one. */
const APOSTROPHES = /[‘’ʼ＇]/gu;

/**
 * A text with what doesn't count taken out. "é" can be stored in two ways that look alike, so it's
 * put into one of them first (NFC). `toLowerCase` goes by no language, so every device agrees.
 */
const plain = (text: string): string =>
  text.normalize('NFC').toLowerCase().replace(APOSTROPHES, "'").replace(/\s+/gu, ' ').trim();

export const sameWords = (a: string, b: string): boolean => plain(a) === plain(b);
