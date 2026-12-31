/**
 * Comparisons and variables in a plan (`docs/spec/04-prompter.md` section 6.13, part B): what the
 * plan check says of a `variable` step, a `set` step and a question that compares. Messages for a
 * step are shown to the learner on it, so they're in plain words.
 */
import { COMPARE_OPS } from '@storystage/ast';
import {
  ENTRIES,
  canAct,
  classOfType,
  findEntry,
  findEvent,
  type ApiClass,
  type ApiEntry,
  type TypeName,
} from '@storystage/story-api';
import {
  filmVariableNameProblem,
  sceneVariableNameProblem,
  word,
} from '@storystage/story-api/editing';
import {
  bracedName,
  inBraces,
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
import { notOffered, targetOf, type PlanStep, type PlanWorld } from './plans.ts';
import { isDecision } from './decisions.ts';
import { LISTENER_EVENTS } from './tools.ts';
import {
  NO_QUESTION,
  choiceProblem,
  choicesOf,
  forFilm,
  isChoice,
  questionFor,
  shownStepProblem,
} from './viewer.ts';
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
  Text: 'text',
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
/** What each event gives, as a step says it (D's words). The blocks' own words match them. */
const GIVEN: Readonly<Record<string, string>> = {
  a: 'the first one',
  b: 'the second one',
  number: 'the number pressed',
  key: 'the key pressed',
  moveDirection: 'the arrow’s direction',
  turnDirection: 'the arrow’s direction',
  x: 'the click’s distance from the left',
  y: 'the click’s distance from the bottom',
  seconds: 'the seconds since the last time',
  object: 'the one dropped',
  target: 'the one it was dropped on',
};
const MODEL: Readonly<Record<string, string>> = {
  clickOnObject: 'the one clicked',
  viewEnter: 'the one that came into shot',
  viewExit: 'the one that left shot',
};
const givenWords = (name: string, event: string | null): string =>
  (name === 'model' ? MODEL[event ?? ''] : GIVEN[name]) ?? name;
/** A name in braces as a step says it: a variable's name, or what the event gives. */
export function nameWords(value: string, stage: Stage): string {
  const name = bracedName(value);
  if (name === null) return value;
  return stage.given.has(name) ? givenWords(name, stage.event) : name;
}
const capital = (words: string) => words[0]!.toUpperCase() + words.slice(1);
/** The same, to start a sentence. A variable's name keeps its own letters. */
export const opening = (name: string, stage: Stage): string =>
  stage.given.has(name) ? capital(givenWords(name, stage.event)) : name;

/** A block's or question's words before its first setting: "move", "is facing". */
export function shortWords(entry: ApiEntry): string {
  const phrase = word(`entry.${entry.on}.${entry.name}`);
  return (phrase.startsWith('entry.') ? '' : phrase.split('{')[0]!.trim()) || entry.name;
}
/** The same for a block by its name alone, where nobody it's asked of has it. */
const blockWords = (action: string): string => {
  const entry = ENTRIES.find((e) => e.name === action);
  return entry ? shortWords(entry) : action;
};

/** An event's words: "when a number key is pressed", or null for one with values of its own. */
const eventWords = (event: string): string | null => {
  const words = word(`event.${event}`);
  return words.includes('{') || words.startsWith('event.') ? null : words;
};
/** An event in a message to a learner: its own words in quotes, with a gap for each value. */
export const quotedEvent = (event: string): string =>
  `“${word(`event.${event}`).replace(/\{\w+\}/g, '…')}”`;
/** Why a name in braces stands for nothing here. */
export function notHere(name: string): string {
  if (!GIVES.has(name.toLowerCase())) return NO_VARIABLE(name);
  const events = LISTENER_EVENTS.filter((e) => findEvent(e)?.gives.some((g) => g.name === name));
  const only = events.length === 1 ? eventWords(events[0]!) : null;
  return only === null
    ? 'This step uses something that only an event gives, so it has to go inside that event.'
    : `This step uses ${givenWords(name, events[0]!)}, so it has to go inside “${only}”.`;
}

/** What a name stands for, as a clause: "reply holds text", "the number pressed is a number". */
const holdsClause = (name: string, type: TypeName, stage: Stage): string =>
  `${nameWords(`{${name}}`, stage)} ${stage.given.has(name) ? 'is' : 'holds'} ${holdsWords(type)}`;

/** Why someone an event gives, named in braces, can't do or be asked something, or null. */
export function givenActorProblem(actor: string, stage: Stage): string | null {
  const name = bracedName(actor);
  if (name === null || classOn(stage, actor) !== undefined) return null;
  const held = namesOn(stage)(name);
  if (held === undefined) return notHere(name);
  const clause = holdsClause(name, held, stage);
  const start = stage.given.has(name) ? capital(clause) : clause;
  return `${start}, so it can’t do a step. Name who does this instead.`;
}

/** Why who an event gives can't do a block that only some things in a scene have. */
export function givenCant(name: string, action: string, stage: Stage): string {
  const only = onlyOne(name, stage);
  return only === null
    ? `${opening(name, stage)} could be ${anyOf(name, stage)}, so it may not be able to “${blockWords(action)}”. Name who does this step instead.`
    : `To have ${nameWords(`{${name}}`, stage)} “${blockWords(action)}”, name ${only} instead.`;
}
/** What an event could give: the things its step lists, or anything where it lists none (D). */
const anyOf = (name: string, stage: Stage): string =>
  stage.about.get(name)?.length ? 'any of the things in this event' : 'anything in the scene';
/** The one thing an event could give, or null. */
const onlyOne = (name: string, stage: Stage): string | null => {
  const about = stage.about.get(name) ?? [];
  return about.length === 1 ? about[0]! : null;
};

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
  const what = entry.kind === 'function' ? 'question' : 'block';
  if (takes) return null;
  const only = onlyOne(name!, stage);
  return only === null
    ? `${opening(name!, stage)} could be ${anyOf(name!, stage)}, so a “${shortWords(entry)}” ${what} can’t use it. Name one thing instead.`
    : `To use ${nameWords(target, stage)} in a “${shortWords(entry)}” ${what}, name ${only} instead.`;
}

/** Why a step can't compare what a name stands for: a key or a direction. */
export function cantCompare(name: string, stage: Stage): string {
  const start = `A step can’t compare ${nameWords(`{${name}}`, stage)} yet.`;
  const event = stage.event === null ? null : eventWords(stage.event);
  const keyed = findEvent(stage.event ?? '')?.details.includes('keys');
  return event !== null && keyed ? `${start} To use one key, choose it in “${event}”.` : start;
}

/** The names in braces a step has, wherever they are. */
const namesIn = (step: PlanStep): string[] =>
  [step.actor, step.target, ...step.details.map((d) => d.value)].flatMap((v) =>
    [...v.matchAll(/\{([^{}]+)\}/g)].map((m) => m[1]!),
  );

/**
 * The steps with a variable's new name wherever they used the old one, and which steps changed.
 * Inside an event that gives a value of the same name, the braces mean that value, so they stay.
 */
export function renameInSteps(
  steps: readonly PlanStep[],
  from: string,
  to: string,
): { steps: PlanStep[]; changed: number[] } {
  const swap = (v: string) => v.replaceAll(inBraces(from), () => inBraces(to));
  const changed: number[] = [];
  let hidden = false;
  const renamed = steps.map((s, i) => {
    if (s.kind === 'when') hidden = (findEvent(s.action)?.gives ?? []).some((g) => g.name === from);
    const action = s.kind === 'set' && s.action === from ? to : s.action;
    const next = hidden
      ? { ...s, action }
      : {
          ...s,
          action,
          actor: swap(s.actor),
          target: swap(s.target),
          details: s.details.map((d) => ({ ...d, value: swap(d.value) })),
        };
    if (JSON.stringify(next) === JSON.stringify(s)) return s;
    changed.push(i);
    return next;
  });
  return { steps: renamed, changed };
}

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
      const says = event === undefined ? null : eventWords(event);
      if (event !== undefined)
        found.set(
          i,
          `${says === null ? 'An event in this plan' : `“${capital(says)}”`} already gives a value called “${s.action.toLowerCase()}”. Choose another name for yours.`,
        );
      return;
    }
    const names = [...namesIn(s), ...(s.kind === 'set' ? [s.action] : [])];
    const both = names.find((n) => stage.twice.has(n.toLowerCase()));
    if (both !== undefined) {
      found.set(
        i,
        `This scene and the film each have a variable called ${both}, so this step could mean either. Rename one of them first.`,
      );
      return;
    }
    const used = namesIn(s).find((n) => gives.includes(n));
    const variable = has.find((v) => v.toLowerCase() === used?.toLowerCase());
    if (variable !== undefined)
      found.set(
        i,
        `This scene has a variable called “${variable}”, and this event gives a value with the same name. Rename the variable first.`,
      );
  });
  return found;
}

/**
 * Why a step can't use a list (27.9), by step index. A plan only reads one, in the program text, so
 * this says so: "there's no variable called board" would be untrue, and in words a character says
 * the braces would show. `{board[1]}` is the list's name too.
 */
export function listsUsed(steps: readonly PlanStep[], stage: Stage): Map<number, string> {
  const found = new Map<number, string>();
  if (stage.lists.size === 0) return found;
  steps.forEach((s, i) => {
    if (s.kind === 'variable') return;
    const own = s.actor === 'this' && (s.kind === 'set' || isDecision(s)) ? [s.action] : [];
    const list = [...namesIn(s), ...own]
      .map((n) => n.trim().split(/[[.\s]/, 1)[0]!)
      .find((n) => stage.lists.has(n));
    if (list !== undefined)
      found.set(
        i,
        `${list} holds a list, and a plan can’t use a list yet. The learner can do this part in Blocks or Tiles.`,
      );
  });
  return found;
}
const NO_LISTS =
  'A plan can’t make a list yet. The learner can make one in Blocks or Tiles, or this plan can use one variable for each item.';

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
export const NOT_THEIRS =
  'These words must come from the script, or be the learner’s own. Ask the learner what they should be.';

/** Why a value can't be the given type, or null: a name of a variable of another type, or no such. */
function valueProblem(value: string, type: VariableType, stage: Stage): string | null {
  const name = bracedName(value);
  const held = name === null ? undefined : namesOn(stage)(name);
  if (name !== null && held === undefined && type !== 'Text') return notHere(name);
  if (valueFits(value, type, () => undefined, namesOn(stage))) return null;
  if (held === undefined) return `${value.trim() === '' ? 'Nothing' : value} isn’t ${HOLDS[type]}.`;
  const clause = holdsClause(name!, held, stage);
  return `${stage.given.has(name!) ? capital(clause) : clause}, and this needs ${HOLDS[type]}.`;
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

const FIXED_START =
  'A variable has to start as a fixed value, such as 0 or “Yes”. To use another variable or a random number, set it in a later step.';

/** Why a `variable` step can't be built, or null. */
export function variableProblem(step: PlanStep, stage: Stage, world: PlanWorld): string | null {
  const name = step.action;
  if (step.actor !== 'this') return 'A variable belongs to the scene, so “this” makes it.';
  if (step.together || step.repeat > 1)
    return 'A variable is made once, before the scene starts, so this step can’t repeat, or happen at the same time as another.';
  if (given(step, 'lowest') !== undefined || given(step, 'highest') !== undefined)
    return FIXED_START;
  const settings = onlySettings(step, ['type', 'value', 'for', 'shown'], 'A variable');
  if (settings) return settings;
  const whose = given(step, 'for') ?? 'scene';
  if (whose !== 'scene' && whose !== 'film')
    return 'Say whether the variable is for this scene or for the whole film.';
  const { code } = world;
  const problem = !code
    ? null
    : forFilm(step)
      ? filmVariableNameProblem(code.program, name)
      : sceneVariableNameProblem(code.program, code.scene.id, name);
  if (problem === 'taken' || nameTaken(stage, name))
    return `There’s already something called ${name} in this ${whose}. Choose another name.`;
  if (problem !== null)
    return problem === 'long'
      ? 'That name is too long for a variable. Choose a shorter one.'
      : `A variable can’t be called “${name}”. Its name is one word that starts with a letter, with only letters, numbers and _.`;
  const type = given(step, 'type') ?? '';
  if (/\[\]|\blist\b/i.test(type)) return NO_LISTS;
  if (!isVariableType(type))
    return 'Say what the variable holds: a whole number, a number, text, or true or false.';
  const value = given(step, 'value');
  if (value === undefined) return 'Say what the variable starts as.';
  if (bracedName(value) !== null || looksUp(value, (n) => stage.variables.has(n)))
    return FIXED_START;
  const unfit =
    type === 'Text'
      ? value === '' || theirWords(value, stage, world)
        ? null
        : NOT_THEIRS
      : valueProblem(value, type, stage);
  // The words beside it are fixed, so a name in braces among them would only show its braces.
  return (
    unfit ?? shownStepProblem(step, world.interactive, (words) => theirWords(words, stage, world))
  );
}

/** The four ways a `set` step says what to do (section 6.13): `ask` keeps the viewer's answer. */
export type SetForm = 'to' | 'by' | 'random' | 'ask';
export function setForm(step: PlanStep): SetForm | null {
  if (given(step, 'ask') !== undefined)
    return step.details.every((d) => d.name === 'ask' || isChoice(d.name)) ? 'ask' : null;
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
  const choices = step.details.map((d) => d.name).filter(isChoice);
  const settings = onlySettings(
    step,
    ['to', 'by', 'lowest', 'highest', 'ask', ...choices],
    'A set step',
  );
  if (settings) return settings;
  const form = setForm(step);
  if (form === null)
    return choices.length > 0 && given(step, 'ask') === undefined
      ? NO_QUESTION
      : 'Choose one thing for this step to do: set the variable to a value, add a number to it, set it to a random whole number, or ask the viewer.';
  if (form === 'ask') return askProblem(step, type, stage, world);
  if (form === 'to') {
    const to = given(step, 'to')!;
    if (type === 'Text') return to === '' || theirWords(to, stage, world) ? null : NOT_THEIRS;
    return valueProblem(to, type, stage);
  }
  if (!isNumeric(type))
    return `${name} holds ${HOLDS[type]}, so ${form === 'by' ? 'you can’t add a number to it' : 'it can’t be set to a random number'}.`;
  if (form === 'by') return valueProblem(given(step, 'by')!, type, stage);
  const lowest = given(step, 'lowest')!;
  const highest = given(step, 'highest')!;
  const wrong =
    valueProblem(lowest, 'WholeNumber', stage) ?? valueProblem(highest, 'WholeNumber', stage);
  if (wrong) return wrong;
  return bracedName(lowest) === null &&
    bracedName(highest) === null &&
    Number(lowest) >= Number(highest)
    ? `The highest number has to be more than the lowest, which is ${lowest}.`
    : null;
}

/** Why a `set` step can't ask the viewer its question, or null. */
function askProblem(
  step: PlanStep,
  type: VariableType,
  stage: Stage,
  world: PlanWorld,
): string | null {
  const cant = notOffered(findEntry('Scene', questionFor(step, type))!, world.interactive);
  if (cant !== null) return cant;
  const ask = given(step, 'ask')!;
  if (ask.trim() === '') return NO_QUESTION;
  const problem = choiceProblem(step, type, (words) => looksUp(words, saidOn(stage)));
  if (problem !== null) return problem;
  return [ask, ...choicesOf(step)].every((words) => theirWords(words, stage, world))
    ? null
    : NOT_THEIRS;
}

/**
 * Why a question's `is` and `value` don't suit an answer of this type, or null. `asked` is what it
 * asks about, in words to start a sentence: a variable's name, or a question's words in quotes.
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
    const nothing = `${asked} is already true or false, so there’s nothing to compare it with. Ask only if it’s true, or if it’s false.`;
    if (is !== undefined && is !== 'true' && is !== 'false')
      return isCompareOp(is) ? nothing : `A question’s answer can be true or false, not ${is}.`;
    return value === undefined ? null : nothing;
  }
  if (is === undefined || !isCompareOp(is))
    return `${asked} isn’t true or false, so say what to compare it with${answer === 'Text' ? '' : ', such as “is equal to 5”'}.`;
  if (value === undefined) return `Say what to compare ${asked} with.`;
  if (answer === 'Text') {
    if (is !== 'equal' && is !== 'sameWord' && is !== 'notEqual')
      return `${asked} holds text, so it can’t be less or more than something.`;
    const name = bracedName(value);
    const other = name === null ? undefined : namesOn(stage)(name);
    if (other !== undefined && other !== 'Text')
      return `${asked} holds text and ${holdsClause(name!, other, stage)}, so they can never be equal.`;
    return value === '' || theirWords(value, stage, world) ? null : NOT_THEIRS;
  }
  if (is === 'sameWord') return noCapitals(asked);
  return valueProblem(value, 'Number', stage);
}

/** Why a number can't be compared "ignoring capitals". */
export const noCapitals = (asked: string): string =>
  `${asked} is a number, so it has no capitals to ignore. Use “is equal to” instead.`;

/** Why a question of whether someone an event gives is somebody can't be asked, or null (part C). */
export function sameOneProblem(step: PlanStep, name: string, stage: Stage): string | null {
  const is = given(step, 'is');
  const other = given(step, 'value') ?? '';
  if ((is !== 'equal' && is !== 'notEqual') || other === '') {
    const [such] =
      [...stage.objects].find(
        ([, cls]) => cls && cls !== 'Camera' && cls !== 'Scene' && canAct(cls),
      ) ?? [];
    const example = such === undefined ? '' : `, such as “is ${such}” or “isn’t ${such}”`;
    return `Say who or what ${nameWords(`{${name}}`, stage)} should be${example}.`;
  }
  if (bracedName(other) !== null) return givenActorProblem(other, stage);
  return stage.objects.has(other) && other !== 'this' ? null : `There’s no ${other} in this scene.`;
}

/** A function's answer as a step can compare it, or null for one it can't. */
export const answerType = (returns: TypeName): VariableType | null =>
  isVariableType(returns) ? returns : null;
