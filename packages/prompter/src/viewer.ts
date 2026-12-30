/**
 * What a plan asks the viewer and shows them (`docs/spec/04-prompter.md` section 6.13): a `set`
 * step that keeps an answer, a yes-or-no question in an `if`, and a variable's words on the screen.
 * All of it is read by the viewer, so the words are the script's or the learner's own. Messages for
 * a step are shown to the learner on it, so they're in plain words.
 */
import {
  choicesProblem,
  isViewerQuestion,
  sameWords,
  type ViewerQuestion,
} from '@storystage/story-api';
import { shownProblem, shownProblemWords, viewerWords, word } from '@storystage/story-api/editing';
import type { VariableType } from './names.ts';
import type { PlanStep } from './plans.ts';

const setting = (step: PlanStep, name: string): string | undefined =>
  step.details.find((d) => d.name === name)?.value;

const CHOICE = /^choice(\d+)$/;
/** Whether a `set` step's setting is one of its choices: `choice1`, `choice2` and so on. */
export const isChoice = (name: string): boolean => CHOICE.test(name);
/**
 * A `set` step's choices, in order. Each is a setting of its own, not one list, as a list is split
 * at its commas and a choice may have one: "Yes, please".
 */
export const choicesOf = (step: PlanStep): string[] =>
  step.details
    .filter((d) => isChoice(d.name))
    .sort((a, b) => Number(CHOICE.exec(a.name)![1]) - Number(CHOICE.exec(b.name)![1]))
    .map((d) => d.value);

const TYPED: Readonly<Record<VariableType, ViewerQuestion>> = {
  Text: 'getStringFromUser',
  Number: 'getDoubleFromUser',
  WholeNumber: 'getIntegerFromUser',
  Boolean: 'getBooleanFromUser',
};
/** The block a `set` step with `ask` builds: a choice, or the question its variable's type needs. */
export const questionFor = (step: PlanStep, type: VariableType): ViewerQuestion =>
  choicesOf(step).length > 0 ? 'getChoiceFromUser' : TYPED[type];

/** What a `do` step that asks the viewer is told: the answer has to go somewhere. */
export const NOT_A_STEP =
  'A question to the viewer needs somewhere for its answer to go. Ask a yes-or-no question in an if step, or keep any other answer in a variable, with a set step and its ask.';
export const NO_QUESTION = 'Say what this step asks the viewer.';

/** Why a `set` step's choices won't do, or null: its words' own rule is checked with the rest. */
export function choiceProblem(
  step: PlanStep,
  type: VariableType,
  looksUp: (words: string) => boolean,
): string | null {
  const choices = choicesOf(step);
  if (choices.length === 0) return null;
  if (type !== 'Text')
    return `The viewer’s choices are text, and ${step.action} doesn’t hold text. Leave out the choices, or use a variable that holds text.`;
  if (!choices.every((_, i) => setting(step, `choice${i + 1}`) !== undefined))
    return 'Number the choices from 1, with none left out: choice1, choice2 and so on.';
  // One with a variable in it isn't known until the film plays.
  const problem = choicesProblem(choices.map((c) => (looksUp(c) ? null : c)));
  return problem === null ? null : word(`check.${problem}`);
}

/**
 * Why an `if` compares an answer with words that aren't one of its choices, by step index: the
 * answer could never be those. Only where every way the variable gets its words is in the plan, so nothing else
 * in the film could have given it these.
 */
export function notAChoice(
  steps: readonly PlanStep[],
  looksUp: (words: string) => boolean,
): Map<number, string> {
  const found = new Map<number, string>();
  steps.forEach((s, i) => {
    const name = /^\{([^{}]+)\}$/.exec(s.actor)?.[1];
    const is = setting(s, 'is') ?? '';
    const value = setting(s, 'value');
    if (name === undefined || value === undefined || (s.kind !== 'if' && s.kind !== 'otherwise'))
      return;
    const made = steps.find((v) => v.kind === 'variable' && v.action === name);
    const sets = steps.filter((v) => v.kind === 'set' && v.action === name);
    if (!made || sets.length === 0 || looksUp(value)) return;
    const choices = sets.flatMap(choicesOf);
    if (choices.some(looksUp) || sets.some((v) => choicesOf(v).length === 0)) return;
    const could = [setting(made, 'value') ?? '', ...choices];
    if (could.some((c) => (is === 'sameWord' ? sameWords(c, value) : c === value))) return;
    found.set(
      i,
      `“${value}” isn’t one of the viewer’s choices, so the answer can never be “${value}”. Use one of these: ${choices.map((c) => `“${c}”`).join(', ')}.`,
    );
  });
  return found;
}

/** Why any other question to the viewer can't be an `if`'s own: an “Otherwise, if” would ask it again. */
export const ONLY_YES_OR_NO =
  'An “If” can only ask the viewer a yes-or-no question. For any other question, set a variable to the answer first, in a step of its own. Then ask about the variable.';
export const asksYesOrNo = (action: string): boolean => action === 'getBooleanFromUser';
export { isViewerQuestion };

/**
 * The words the viewer sees beside a variable a step makes, or null when it isn't shown. With none
 * given, they're the variable's name in words, as the studio's own box starts (spec 22, 2.1).
 */
export function shownWords(step: PlanStep): string | null {
  const given = setting(step, 'shown');
  if (given === undefined) return null;
  return given.trim() === '' ? viewerWords(step.action) : given.trim();
}

const NOT_SHOWN_IN_LINEAR =
  'This film is linear, so nothing shows the viewer a variable. Make this one without showing it, or the learner can make the film interactive.';

/** Why the viewer can't be shown a step's variable, or null. `theirs`: whose words may be used. */
export function shownStepProblem(
  step: PlanStep,
  interactive: boolean,
  theirs: (words: string) => boolean,
): string | null {
  const words = shownWords(step);
  if (words === null) return null;
  if (!interactive) return NOT_SHOWN_IN_LINEAR;
  // A name of 60 letters can give more words than fit, so StoryStage's own are checked too.
  const problem = shownProblem(words);
  if (problem !== null) return shownProblemWords(problem, step.action);
  return words === viewerWords(step.action) || theirs(words)
    ? null
    : 'The viewer reads these words, so they must come from the script, or be the learner’s own. Leave them empty to use the variable’s name, or ask the learner what they should be.';
}

/** Whether a `variable` step makes one for the whole film, not only its scene. */
export const forFilm = (step: PlanStep): boolean => setting(step, 'for') === 'film';
