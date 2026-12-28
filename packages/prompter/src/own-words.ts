/**
 * Whether words in the film are the learner's (`docs/spec/04-prompter.md` section 6.5), when some
 * of them may be names to look up (section 6.13): "You took {guesses} guesses." The plan check
 * and the build both ask here, so neither lets through what the other refuses.
 *
 * Words with names in them are easy to stitch into a sentence nobody wrote: "you {e}hate {e}games"
 * reads "you hate games" when `e` is empty (S1's review of #1544). So all of them come from one
 * text of the learner's, as whole words, in the same order, and what stood between them there is
 * the name, or a short gap where a value would be.
 */
import { bracedName, canBeSaid, piecesOf, type NameTypes } from './names.ts';

export const squash = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

const letter = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}\p{M}]/u.test(c);
const apostrophe = (c: string | undefined) => c === "'" || c === '’';
/** Whether a word runs across place `i` in the text: "th|at" and "don|'t". */
const insideWord = (t: string, i: number): boolean =>
  (letter(t[i - 1]) && (letter(t[i]) || (apostrophe(t[i]) && letter(t[i + 1])))) ||
  (apostrophe(t[i - 1]) && letter(t[i - 2]) && letter(t[i]));

/** Every place the words are in the text as whole words, from `from`. */
function* places(text: string, words: string, from = 0): Generator<number> {
  for (let i = text.indexOf(words, from); i >= 0; i = text.indexOf(words, i + 1))
    if (!insideWord(text, i) && !insideWord(text, i + words.length)) yield i;
}

/** How a learner says that a value goes here, in more than a word or two. */
const A_VALUE = /\b(how (many|much|long|far)|number|score|total|whatever|whichever|answer|name)\b/;
const NEGATIVE = /\b(not?|never|none|nobody|nothing|cannot|without)\b|n['’]t\b/;
const SHORT_GAP = 2;
const LONG_GAP = 8;
const countWords = (s: string) => s.match(/[\p{L}\p{N}\p{M}'’]+/gu)?.length ?? 0;
/** Whether what stood between two pieces is where a value would go: the name, or a short gap. */
function fitsGap(gap: string, between: readonly string[], names: NameTypes): boolean {
  if (between.length === 1 && bracedName(gap.trim()) === squash(between[0]!)) return true;
  // Skipping a "not" would turn the learner's words round.
  if (NEGATIVE.test(gap)) return false;
  const count = countWords(gap);
  // Words put where the learner had none could do the same: "you {e} win" (S1's second review).
  if (count === 0 && between.some((name) => names(name) === 'Text')) return false;
  return count <= SHORT_GAP || (count <= LONG_GAP && A_VALUE.test(gap));
}

/** Whether `words` come from one of the learner's `texts`. `names` types what's looked up. */
export function theirOwn(words: string, names: NameTypes, texts: readonly string[]): boolean {
  if (words.trim() === '') return false;
  const own = texts.map(squash);
  const has = (w: string) => own.some((t) => !places(t, w).next().done);
  // As they wrote it, names and all.
  if (has(squash(words))) return true;

  const pieces = piecesOf(words, (name) => canBeSaid(names(name)));
  /** Each piece, with the names looked up between it and the one before. */
  const said: { readonly words: string; readonly after: string[] }[] = [];
  let run: string[] = [];
  for (const [i, p] of pieces.entries()) {
    if ('name' in p) {
      run.push(p.name);
      // Two sets of words side by side make a sentence of their own.
      if (run.filter((n) => names(n) === 'Text').length > 1) return false;
      continue;
    }
    // A name that's part of a word would finish it: "h{e}ate".
    const before = pieces[i - 1] !== undefined && letter(p.words[0]);
    const behind = pieces[i + 1] !== undefined && letter(p.words.at(-1));
    if (before || behind) return false;
    // A piece with no letter or number in it, such as a full stop, is nobody's words.
    if (!/[\p{L}\p{N}]/u.test(p.words)) continue;
    said.push({ words: squash(p.words), after: run });
    run = [];
  }
  /**
   * Whether the pieces from `i` on follow place `end`. Each question is asked once for a text, as
   * "ha ha ha ha" said many times over would otherwise be tried in every way there is.
   */
  const follows = (text: string, i: number, end: number, failed: Set<string>): boolean => {
    const next = said[i];
    if (!next) return true;
    const key = `${i}:${end}`;
    if (failed.has(key)) return false;
    for (const at of places(text, next.words, end)) {
      const gap = i === 0 ? '' : text.slice(end, at);
      // Every later place leaves a longer gap.
      if (countWords(gap) > LONG_GAP) break;
      if (
        (i === 0 || fitsGap(gap, next.after, names)) &&
        follows(text, i + 1, at + next.words.length, failed)
      )
        return true;
    }
    failed.add(key);
    return false;
  };
  return said.length === 0 || own.some((t) => follows(t, 0, 0, new Set()));
}
