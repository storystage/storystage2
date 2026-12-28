/**
 * The words beside a score the viewer sees (spec 22, section 2.1), counted in one place for the
 * program check, both editors and the Prompter.
 */

/** The most letters and spaces they can have, as a score has one line. */
export const SHOWN_LIMIT = 30;

export type ShownProblem = 'empty' | 'long';

/** Why the viewer can't be shown `words` beside a value, or `null` if they can. */
export function shownProblem(words: string): ShownProblem | null {
  if (words.trim() === '') return 'empty';
  return [...words.trim()].length > SHOWN_LIMIT ? 'long' : null;
}
