/**
 * Apostrophes, as the phonemiser's dictionary writes them (spec 06, 4.3). It has `I'LL` with a
 * straight one, and the vendored code drops a curly one before it looks: "I’ll" was said "ill" (the
 * owner, 1 Jan 2027). Only the sound goes by this: captions and the script keep their own.
 */

/** The marks people and their keyboards use for an apostrophe or a single quote. */
const MARKS = /[‘’‛ʼ′＇`´]/g;
/** A word that starts with a letter, with any marks and hyphens inside it, and a mark at either end. */
const WORD = /'?\p{L}[\p{L}\p{M}\p{N}]*(?:['-][\p{L}\p{M}\p{N}]+)*'?/gu;

/**
 * `text` with straight apostrophes, and none at a word's edge but the ones that are part of it
 * ('em, 'twas): the others are quotes, and a word with a quote on it isn't found. `has` says
 * whether the dictionary has a word.
 */
export function straightApostrophes(text: string, has: (word: string) => boolean): string {
  return text.replace(MARKS, "'").replace(WORD, (found) => {
    const word = found.replace(/'$/, '');
    return word.startsWith("'") && !has(word) ? word.slice(1) : word;
  });
}

/** Every word in `text` that ends in 's, without it: `penguin` for "the penguin's fish". */
export function owners(text: string): string[] {
  return [...text.matchAll(WORD)].flatMap(([word]) => /^(.+)'s$/i.exec(word)?.[1] ?? []);
}

/**
 * How 's sounds after a word, from the word's last phoneme: "Rose's", "Pip's", "penguin's". The
 * dictionary has the possessives of common words only.
 */
export function possessive(phonemes: string): string {
  const last = phonemes.at(-1) ?? '';
  if ('szʃʒʧʤ'.includes(last)) return 'ɪz';
  return 'ptkfθ'.includes(last) ? 's' : 'z';
}
