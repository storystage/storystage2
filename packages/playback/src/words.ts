/**
 * A run's errors in plain words (WP6.3, `CLAUDE.md` rule 9): what happened and what to do next,
 * with no apologies. English only in the first release (decision 0036). The words are all here,
 * keyed by code, so a translation replaces this one table.
 */
import { indexProgram, type NodeId, type Program } from '@storystage/ast';
import type { NoItem, RuntimeError, RuntimeErrorCode } from '@storystage/runtime';
import type { StageErrorCode } from '@storystage/story-api';

export const ERROR_WORDS: Readonly<Record<Exclude<RuntimeErrorCode, 'stage'>, string>> = {
  infinite_loop:
    'This loop goes round and round without taking any time, so StoryStage stopped it. Put a block that takes time inside it, or give it a way to end.',
  recursion_limit:
    'This block keeps starting itself again, so StoryStage stopped it. Give it a way to stop.',
  time_slice:
    'Too much is happening at the same moment, so StoryStage stopped it. Let some of it take time.',
  bad_value: 'This block got something it can’t use. Check what you’ve put in its spaces.',
  bad_choices:
    'This question needs at least one choice, and every choice needs some words. Check its list of choices.',
  many_choices: 'A question can have six choices at most. Take some out of its list of choices.',
  long_choice:
    'Each choice can have 40 letters and spaces at most. Check this question’s list of choices.',
  not_built: 'StoryStage can’t do this block yet. Take it out, or put something else in its place.',
  protocol: 'Something went wrong inside StoryStage. Press Play to try again.',
  internal: 'Something went wrong inside StoryStage. Press Play to try again.',
};

export const STAGE_WORDS: Readonly<Record<StageErrorCode, string>> = {
  unknown_object: 'This block uses something that isn’t in the scene. Add it, or choose another.',
  unknown_joint: 'This block uses a part the model hasn’t got. Choose another part.',
  unknown_model: 'A model in this scene can’t be found. Choose it again in Backstage.',
  bad_argument: 'The stage can’t do what this block asks. Check what you’ve put in its spaces.',
};

/**
 * For a film from a newer StoryStage, which is only to watch, wherever it stops (with D and S1): a
 * block, a choice or a model this one hasn't got, or a limit that has gone up since. It can't tell
 * those from a mistake of the film's own for certain, so the words are true of both.
 */
export const NEWER_WORDS =
  'This film was made with a newer StoryStage, and this one can’t play the rest of it. Update StoryStage, or ask your teacher to.';

/**
 * The error in plain words, for the learner. `newer`: the film was made with a newer StoryStage, so
 * nobody can change it here, and the other words say what to change. If the fault is the film's own,
 * the newer StoryStage says so. StoryStage's own two faults keep their words.
 */
export function errorWords(error: RuntimeError, newer = false): string {
  if (newer && error.code !== 'protocol' && error.code !== 'internal') return NEWER_WORDS;
  if (error.code === 'stage')
    return error.stageCode === undefined ? STAGE_WORDS.bad_argument : STAGE_WORDS[error.stageCode];
  return ERROR_WORDS[error.code];
}

const NO_ITEM = {
  gave0: 'this block gave 0',
  gaveNoWords: 'this block gave no words',
  gaveFalse: 'this block gave false',
  nothing: 'nothing changed',
  stopped: 'the film stopped',
} as const satisfies Record<NoItem['did'], string>;

/** Why a block couldn't use a list item, and what it did instead (spec 22, section 2.2). */
export function noItemWords({ place, length, did }: NoItem, list: string | null): string {
  const then = NO_ITEM[did];
  if (length === 0)
    return `${list ?? 'This list'} is empty, so it has no item ${place}. ${then[0]!.toUpperCase()}${then.slice(1)}.`;
  const items = length === 1 ? 'Its only item is item 0.' : `Its items go from 0 to ${length - 1}.`;
  return `There’s no item ${place} in ${list ?? 'this list'}, so ${then}. ${items}`;
}

/** The variable that holds the list whose item `node` reads or sets, or `null` if none does. */
export function listNameAt(program: Program, node: NodeId): string | null {
  const index = indexProgram(program);
  const found = index.get(node)?.node;
  const item = found?.kind === 'assign' ? found.target : found;
  if (item?.kind !== 'arrayItem') return null;
  const { array } = item;
  const held =
    array.kind === 'variableRef' ? array.variable : array.kind === 'fieldRef' ? array.field : null;
  const variable = held && index.get(held)?.node;
  return variable && 'name' in variable && typeof variable.name === 'string' ? variable.name : null;
}
