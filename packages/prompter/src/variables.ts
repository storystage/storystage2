/**
 * Comparisons and variables in a plan (`docs/spec/04-prompter.md` section 6.13, part B): what the
 * plan check says of a `variable` step, a `set` step and a question that compares. Messages for a
 * step are shown to the learner on it, so they're in plain words.
 */
import { COMPARE_OPS } from '@storystage/ast';
import {
  classOfType,
  findEvent,
  type ApiClass,
  type ApiEntry,
  type TypeName,
} from '@storystage/story-api';
import { sceneVariableNameProblem, word } from '@storystage/story-api/editing';
import {
  bracedName,
  canBeSaid,
  canStandFor,
  isNumeric,
  isVariableType,
  looksUp,
  type NameTypes,
  type VariableType,
} from './names.ts';
import type { Stage } from './plan-stage.ts';
import { theirOwn } from './own-words.ts';
import { targetOf, type PlanStep, type PlanWorld } from './plans.ts';
import { LISTENER_EVENTS } from './tools.ts';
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
const holdsWords = (type: TypeName): string =>
  isVariableType(type) ? HOLDS[type] : classOfType(type) ? 'someone or something' : `a ${type}`;

/** What a name in braces stands for at a step: what its event gives, or a variable. */
export const namesOn =
  (stage: Stage): NameTypes =>
  (name) =>
    stage.given.get(name) ?? stage.variables.get(name);
/** Whether a name in braces is looked up among words. */
export const saidOn = (stage: Stage) => (name: string) => canBeSaid(namesOn(stage)(name));

/** The class of who a name stands for: an object's, or one an event gives, in braces. */
export function classOn(stage: Stage, name: string): ApiClass | null | undefined {
  const given = bracedName(name);
  if (given === null) return stage.objects.get(name);
  const type = stage.given.get(given);
  return type === undefined ? undefined : (classOfType(type) ?? undefined);
}
/** Whether someone or something goes by this name at a step. */
export const isHere = (stage: Stage, name: string): boolean =>
  stage.objects.has(name) || classOn(stage, name) !== undefined;

/** Every value an event gives, in small letters. */
const GIVES: ReadonlySet<string> = new Set(
  LISTENER_EVENTS.flatMap((e) => findEvent(e)?.gives.map((g) => g.name.toLowerCase()) ?? []),
);
/** Why a name in braces stands for nothing here. */
export const notHere = (name: string): string =>
  GIVES.has(name.toLowerCase())
    ? `Nothing gives ${name} here. A step can use it only inside an event that gives it.`
    : NO_VARIABLE(name);

/** Why someone an event gives, named in braces, can't do or be asked something, or null. */
export function givenActorProblem(actor: string, stage: Stage): string | null {
  const name = bracedName(actor);
  if (name === null || classOn(stage, actor) !== undefined) return null;
  const held = namesOn(stage)(name);
  return held === undefined
    ? notHere(name)
    : `${name} is ${holdsWords(held)}, so it can’t do a step.`;
}

/** Why a block can't take who an event gives as its object, or null. */
export function givenTargetProblem(step: PlanStep, entry: ApiEntry, stage: Stage): string | null {
  const target = targetOf(step);
  const name = bracedName(target);
  const type = name === null ? undefined : stage.given.get(name);
  if (type === undefined) return null;
  const takes = entry.params.some(
    (p) =>
      classOfType(p.type) !== null &&
      canStandFor(type, p.type) &&
      (given(step, p.name) ?? target) === target,
  );
  return takes
    ? null
    : `A ${step.action} block can’t use ${name}, as it could be anything in the scene.`;
}

/** The names in braces a step has, wherever they are. */
const namesIn = (step: PlanStep): string[] =>
  [step.actor, step.target, ...step.details.map((d) => d.value)].flatMap((v) =>
    [...v.matchAll(/\{([^{}]+)\}/g)].map((m) => m[1]!),
  );

/**
 * One name, one thing (S6's rule): why a variable's name and an event's are the same, by step
 * index. The plan makes its variables before its events, so nothing else can see it.
 */
export function sameNames(steps: readonly PlanStep[], stage: Stage): Map<number, string> {
  const found = new Map<number, string>();
  const has = [...stage.variables.keys()];
  let gives: readonly string[] = [];
  const first = new Map<string, string>();
  for (const s of steps)
    if (s.kind === 'when')
      for (const g of findEvent(s.action)?.gives ?? [])
        if (!first.has(g.name.toLowerCase())) first.set(g.name.toLowerCase(), s.action);
  steps.forEach((s, i) => {
    if (s.kind === 'when') gives = findEvent(s.action)?.gives.map((g) => g.name) ?? [];
    if (s.kind === 'variable') {
      const event = first.get(s.action.toLowerCase());
      if (event !== undefined)
        found.set(
          i,
          `“${eventWords(event)}” already gives a value called ${s.action.toLowerCase()}. Choose another name.`,
        );
      return;
    }
    const used = namesIn(s).find((n) => gives.includes(n));
    const variable = has.find((v) => v.toLowerCase() === used?.toLowerCase());
    if (variable !== undefined)
      found.set(
        i,
        `This scene has a variable called ${variable}, and this event gives a ${used} too. Rename the variable first.`,
      );
  });
  return found;
}
/** An event's words before any of its own values: "when a number key is pressed". */
const eventWords = (event: string): string => {
  const words = word(`event.${event}`);
  return words.includes('{') ? event : words[0]!.toUpperCase() + words.slice(1);
};

/** Something in the scene with this name in any case: an object, or a variable. */
export const nameTaken = (stage: Stage, name: string): boolean =>
  [...stage.objects.keys(), ...stage.variables.keys()].some(
    (n) => n.toLowerCase() === name.toLowerCase(),
  );

/** Whether words are a script line's or the learner's (section 6.5), names and all. */
export function theirWords(value: string, stage: Stage, world: PlanWorld): boolean {
  const { words } = world;
  if (!words || [...world.lines.values()].includes(value)) return true;
  return theirOwn(value, namesOn(stage), words.learners);
}
const NOT_THEIRS =
  'These words come from the script or the learner’s own words. Ask the learner what they should be.';

/** Why a value can't be the given type, or null: a name of a variable of another type, or no such. */
function valueProblem(value: string, type: VariableType, stage: Stage): string | null {
  const name = bracedName(value);
  const held = name === null ? undefined : namesOn(stage)(name);
  if (name !== null && held === undefined && type !== 'Text') return notHere(name);
  if (valueFits(value, type, () => undefined, namesOn(stage))) return null;
  return held === undefined
    ? `${value.trim() === '' ? 'Nothing' : value} isn’t ${HOLDS[type]}.`
    : `${name} ${stage.given.has(name!) ? 'is' : 'holds'} ${holdsWords(held)}, and this needs ${HOLDS[type]}.`;
}
function NO_VARIABLE(name: string): string {
  return `There’s no variable called ${name} yet. Make it first, or choose another.`;
}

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
    if (is !== 'equal' && is !== 'sameWord' && is !== 'notEqual')
      return `${asked} holds words, so it can’t be less or more than something.`;
    const name = bracedName(value);
    const other = name === null ? undefined : namesOn(stage)(name);
    if (other !== undefined && other !== 'Text')
      return `${asked} holds words and ${name} is ${holdsWords(other)}, so they’re never equal.`;
    return value === '' || theirWords(value, stage, world) ? null : NOT_THEIRS;
  }
  if (is === 'sameWord') return noCapitals(asked);
  return valueProblem(value, 'Number', stage);
}

/** Why a number can't be compared "ignoring capitals". */
export const noCapitals = (asked: string): string =>
  `${asked} is a number, so it has no capitals to ignore. Compare it with equal.`;

/** Why a question of whether someone an event gives is somebody can't be asked, or null (part C). */
export function sameOneProblem(step: PlanStep, name: string, stage: Stage): string | null {
  const is = given(step, 'is');
  const other = given(step, 'value') ?? '';
  if ((is !== 'equal' && is !== 'notEqual') || other === '')
    return `Say who or what to compare ${name} with, and whether they’re equal.`;
  if (bracedName(other) !== null) return givenActorProblem(other, stage);
  return stage.objects.has(other) && other !== 'this' ? null : `There’s no ${other} in this scene.`;
}

/** A function's answer as a step can compare it, or null for one it can't. */
export const answerType = (returns: TypeName): VariableType | null =>
  isVariableType(returns) ? returns : null;
