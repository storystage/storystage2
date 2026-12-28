/**
 * Comparisons and variables in a plan (`docs/spec/04-prompter.md` section 6.13, part B): what the
 * plan check says of a `variable` step, a `set` step and a question that compares. Messages for a
 * step are shown to the learner on it, so they're in plain words.
 */
import { COMPARE_OPS } from '@storystage/ast';
import type { TypeName } from '@storystage/story-api';
import { sceneVariableNameProblem } from '@storystage/story-api/editing';
import {
  bracedName,
  isNumeric,
  isVariableType,
  looksUp,
  piecesOf,
  type NameTypes,
  type VariableType,
} from './names.ts';
import type { Stage } from './plan-stage.ts';
import { targetOf, type PlanStep, type PlanWorld } from './plans.ts';
import { valueFits } from './values.ts';

export type CompareOp = (typeof COMPARE_OPS)[number];
export const isCompareOp = (is: string): is is CompareOp =>
  (COMPARE_OPS as readonly string[]).includes(is);

/** A step's setting by its name, or undefined when it has none. */
export const given = (step: PlanStep, name: string): string | undefined =>
  step.details.find((d) => d.name === name)?.value;

const HOLDS: Readonly<Record<VariableType, string>> = {
  WholeNumber: 'a whole number',
  Number: 'a number',
  Text: 'words',
  Boolean: 'true or false',
};
/** What a variable holds, in words. */
export const holdsWords = (type: VariableType): string => HOLDS[type];

export const namesOn =
  (stage: Stage): NameTypes =>
  (name) =>
    stage.variables.get(name);

/** Something in the scene with this name in any case: an object, or a variable. */
export const nameTaken = (stage: Stage, name: string): boolean =>
  [...stage.objects.keys(), ...stage.variables.keys()].some(
    (n) => n.toLowerCase() === name.toLowerCase(),
  );

/**
 * Whether words are the learner's (section 6.5), but for the variables looked up in them: each
 * piece between the names is a script line's words or the learner's own. A piece with no letter or
 * number in it, such as a full stop, is nobody's words.
 */
export function theirWords(value: string, stage: Stage, world: PlanWorld): boolean {
  const { words } = world;
  if (!words) return true;
  if ([...world.lines.values()].includes(value)) return true;
  return piecesOf(value, (name) => stage.variables.has(name)).every(
    (p) => 'name' in p || !/[\p{L}\p{N}]/u.test(p.words) || words.learners(p.words),
  );
}
const NOT_THEIRS =
  'These words come from the script or the learner’s own words. Ask the learner what they should be.';

/** Why a value can't be the given type, or null: a name of a variable of another type, or no such. */
function valueProblem(value: string, type: VariableType, stage: Stage): string | null {
  const name = bracedName(value);
  const held = name === null ? undefined : stage.variables.get(name);
  if (name !== null && held === undefined && type !== 'Text') return NO_VARIABLE(name);
  if (valueFits(value, type, () => undefined, namesOn(stage))) return null;
  return held === undefined
    ? `${value.trim() === '' ? 'Nothing' : value} isn’t ${HOLDS[type]}.`
    : `${name} holds ${HOLDS[held]}, and this needs ${HOLDS[type]}.`;
}
const NO_VARIABLE = (name: string) =>
  `There’s no variable called ${name} yet. Make it first, or choose another.`;

/** Why a step has settings it can't, or null: only these, each once. */
function onlySettings(step: PlanStep, names: readonly string[], what: string): string | null {
  const seen = new Set<string>();
  for (const { name } of step.details) {
    if (!names.includes(name)) return `${what} has no ${name} setting.`;
    if (seen.has(name)) return `${what} can have ${name} only once.`;
    seen.add(name);
  }
  if (targetOf(step) !== '' || step.line !== '' || step.sketch !== '')
    return `${what} has only a name and a value, so no object, script line or sketch.`;
  return null;
}

/** Why a `variable` step can't be built, or null. */
export function variableProblem(step: PlanStep, stage: Stage, world: PlanWorld): string | null {
  const name = step.action;
  if (step.actor !== 'this') return 'A variable belongs to the scene, so “this” makes it.';
  if (step.together || step.repeat > 1)
    return 'A variable is made once, before the scene starts, so it can’t repeat or happen with another step.';
  const settings = onlySettings(step, ['type', 'value'], 'A variable');
  if (settings) return settings;
  const { code } = world;
  const problem = code ? sceneVariableNameProblem(code.program, code.scene.id, name) : null;
  if (problem === 'taken' || nameTaken(stage, name))
    return `There’s already something called ${name} in this scene. Choose another name.`;
  if (problem !== null)
    return problem === 'long'
      ? 'That name is too long for a variable. Choose a shorter one.'
      : `A variable can’t be called ${name}. Start with a letter, and use only letters, numbers and _.`;
  const type = given(step, 'type') ?? '';
  if (!isVariableType(type))
    return 'Say what the variable holds: a whole number, a number, words, or true or false.';
  const value = given(step, 'value');
  if (value === undefined) return 'Say what the variable starts at.';
  if (bracedName(value) !== null || looksUp(value, (n) => stage.variables.has(n)))
    return 'A variable starts at a plain value. To copy another variable, set it in a later step.';
  if (type === 'Text') return value === '' || theirWords(value, stage, world) ? null : NOT_THEIRS;
  return valueProblem(value, type, stage);
}

/** The three ways a `set` step says what to do (section 6.13). */
export type SetForm = 'to' | 'by' | 'random';
export function setForm(step: PlanStep): SetForm | null {
  const names = step.details.map((d) => d.name).sort();
  switch (names.join()) {
    case 'to':
      return 'to';
    case 'by':
      return 'by';
    case 'highest,lowest':
      return 'random';
    default:
      return null;
  }
}

/** Why a `set` step can't be built, or null. */
export function setProblem(step: PlanStep, stage: Stage, world: PlanWorld): string | null {
  const name = step.action;
  if (step.actor !== 'this') return 'A variable belongs to the scene, so “this” sets it.';
  const type = stage.variables.get(name);
  if (type === undefined) return NO_VARIABLE(name);
  const settings = onlySettings(step, ['to', 'by', 'lowest', 'highest'], 'A set step');
  if (settings) return settings;
  const form = setForm(step);
  if (form === null)
    return 'Say one thing to do: set it to a value, add a number, or choose a random whole number from the lowest to the highest.';
  if (form === 'to') {
    const to = given(step, 'to')!;
    if (type === 'Text') return to === '' || theirWords(to, stage, world) ? null : NOT_THEIRS;
    return valueProblem(to, type, stage);
  }
  if (!isNumeric(type))
    return `${name} holds ${HOLDS[type]}, so it can’t be ${form === 'by' ? 'added to' : 'a random number'}.`;
  if (form === 'by') return valueProblem(given(step, 'by')!, type, stage);
  const lowest = given(step, 'lowest')!;
  const highest = given(step, 'highest')!;
  const wrong =
    valueProblem(lowest, 'WholeNumber', stage) ?? valueProblem(highest, 'WholeNumber', stage);
  if (wrong) return wrong;
  return bracedName(lowest) === null &&
    bracedName(highest) === null &&
    Number(lowest) >= Number(highest)
    ? `The highest has to be more than ${lowest}.`
    : null;
}

/**
 * Why a question's `is` and `value` don't suit an answer of this type, or null. `asked` is what it
 * asks about, in words: a variable's name, or a function's.
 */
export function compareProblem(
  step: PlanStep,
  asked: string,
  answer: VariableType,
  stage: Stage,
  world: PlanWorld,
): string | null {
  const is = given(step, 'is');
  const value = given(step, 'value');
  if (answer === 'Boolean') {
    if (is !== undefined && is !== 'true' && is !== 'false')
      return isCompareOp(is)
        ? `${asked} is true or false, so there’s nothing to compare it with. Ask only whether it is.`
        : `A question’s answer can be true or false, not ${is}.`;
    return value === undefined ? null : `${asked} is true or false, so it needs no value.`;
  }
  if (is === undefined || !isCompareOp(is))
    return `${asked} doesn’t answer yes or no. Say how to compare it, such as equal or less, and what with.`;
  if (value === undefined) return `Say what to compare ${asked} with.`;
  if (answer === 'Text') {
    if (is !== 'equal' && is !== 'notEqual')
      return `${asked} holds words, so it can’t be less or more than something.`;
    const name = bracedName(value);
    const other = name === null ? undefined : stage.variables.get(name);
    if (other !== undefined && other !== 'Text')
      return `${asked} holds words and ${name} holds ${HOLDS[other]}, so they’re never equal.`;
    return value === '' || theirWords(value, stage, world) ? null : NOT_THEIRS;
  }
  return valueProblem(value, 'Number', stage);
}

/** A function's answer as a step can compare it, or null for one it can't. */
export const answerType = (returns: TypeName): VariableType | null =>
  isVariableType(returns) ? returns : null;
