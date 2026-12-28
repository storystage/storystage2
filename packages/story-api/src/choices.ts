/**
 * The choices of "ask to choose" (spec 22, section 7.1): what a list of them has to be, for the
 * program check, which reads the ones written in the block, and for whatever draws or plays it,
 * which has the ones worked out as the film plays.
 */
import { sameWords } from './same-words.ts';

/** How many choices a question can have, and the most characters in one, so they fit the picture. */
export const CHOICES = { least: 2, most: 6, longest: 40 } as const;

/** What's wrong with a list of choices, each with its words in `check.<key>`. */
export type ChoicesProblem =
  'tooFewChoices' | 'tooManyChoices' | 'emptyChoice' | 'longChoice' | 'sameChoice';

/**
 * What's wrong with a question's choices, or null. A `null` choice is one not known yet: it counts
 * as one of them, and no more is said of it. Two are the same if they read the same, as nobody
 * could tell "Left" from "left" by ear.
 */
export function choicesProblem(choices: readonly (string | null)[]): ChoicesProblem | null {
  if (choices.length < CHOICES.least) return 'tooFewChoices';
  if (choices.length > CHOICES.most) return 'tooManyChoices';
  const known = choices.filter((c) => c !== null);
  if (known.some((c) => c.trim() === '')) return 'emptyChoice';
  if (known.some((c) => [...c].length > CHOICES.longest)) return 'longChoice';
  if (withoutRepeats(known).length < known.length) return 'sameChoice';
  return null;
}

/** The choices, each kept once: the first of any that read the same. */
const withoutRepeats = (choices: readonly string[]): readonly string[] =>
  choices.filter((c, i) => !choices.slice(0, i).some((d) => sameWords(c, d)));

/**
 * What to show for a list worked out as the film plays, which the program check couldn't see. A
 * repeated choice is shown once, and one choice alone will do. An empty list, an empty choice, one
 * too long or more than fit stops the film, with the words of the problem.
 */
export function choicesToShow(
  choices: readonly string[],
):
  | { readonly ok: true; readonly choices: readonly string[] }
  | { readonly ok: false; readonly problem: ChoicesProblem } {
  const shown = withoutRepeats(choices);
  // One alone is checked as if another came with it, so it isn't too few but the rest still counts.
  const problem = choicesProblem(shown.length === 1 ? [...shown, null] : shown);
  return problem === null ? { ok: true, choices: shown } : { ok: false, problem };
}
