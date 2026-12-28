/**
 * The questions a program puts to the film's viewer (`docs/spec/22-games-and-rides.md`, section 7;
 * `docs/spec/18-runtime.md`, section 3.2). The program stops at one until it's answered, and the
 * scene's clock with it. Where nobody can answer, it gets the empty answer.
 */
import { choicesToShow } from '@storystage/story-api';
import { RuntimeFault } from './scheduler.ts';
import type { StoryCall } from './story.ts';

export type QuestionKind = 'yesOrNo' | 'words' | 'number' | 'wholeNumber' | 'choice';

export interface Question {
  readonly kind: QuestionKind;
  /** The maker's words. */
  readonly message: string;
  /** For `choice`: at least one, none empty, each different, in the maker's order. */
  readonly choices: readonly string[];
}

/** A choice's answer is its words. */
export type Answer = boolean | string | number;

/** The Story API's functions that ask, by name. */
const KINDS: Readonly<Record<string, QuestionKind>> = {
  getBooleanFromUser: 'yesOrNo',
  getStringFromUser: 'words',
  getDoubleFromUser: 'number',
  getIntegerFromUser: 'wholeNumber',
  getChoiceFromUser: 'choice',
};

export const isQuestion = (name: string): boolean => Object.hasOwn(KINDS, name);

/** What a call to one of them asks. Throws a fault at its block if it can't be asked. */
export function questionOf(call: StoryCall): Question {
  const kind = KINDS[call.name]!;
  const { message, choices } = call.args;
  if (typeof message !== 'string')
    throw new RuntimeFault('bad_value', call.node, 'A question needs its words.');
  if (kind !== 'choice') return { kind, message, choices: [] };
  if (
    !Array.isArray(choices) ||
    choices.length === 0 ||
    !choices.every((c) => typeof c === 'string')
  )
    throw new RuntimeFault('bad_choices', call.node, 'A choice needs a list of words.');
  // The list may be worked out as the film plays, so it's looked at again here (spec 22, 7.1).
  const shown = choicesToShow(choices);
  if (!shown.ok) throw new RuntimeFault('bad_choices', call.node, shown.problem);
  return { kind, message, choices: shown.choices };
}

/** What a question gives when nobody can answer: no, nothing, or 0. */
export function emptyAnswer(kind: QuestionKind): Answer {
  switch (kind) {
    case 'yesOrNo':
      return false;
    case 'words':
    case 'choice':
      return '';
    case 'number':
    case 'wholeNumber':
      return 0;
  }
}

/** Whether `answer` is one this question can have. */
export function fitsQuestion({ kind, choices }: Question, answer: unknown): answer is Answer {
  switch (kind) {
    case 'yesOrNo':
      return typeof answer === 'boolean';
    case 'words':
      return typeof answer === 'string';
    case 'number':
      return typeof answer === 'number' && Number.isFinite(answer);
    case 'wholeNumber':
      return Number.isSafeInteger(answer);
    case 'choice':
      return typeof answer === 'string' && choices.includes(answer);
  }
}
