/**
 * A plan step's words from its fields (`docs/spec/04-prompter.md` section 6.1, step 5). When the
 * learner changes a step with the dropdowns, or adds one from the menu, the words are written
 * again from what the step now does, so the plan on show, and the comment the build puts above
 * its blocks, never describe a different step. They use the Story API's own phrases, the ones the
 * tile editor's rows and the undo labels read ("penguin move forward 3").
 */
import { PLAN_LIMITS } from '@storystage/production';
import { jointWord, skeletonOf } from '@storystage/backstage';
import {
  DETAILS,
  enumValues,
  findEntry,
  findEvent,
  isEnumName,
  type ApiClass,
  type JointName,
  type StoryClass,
  type TypeName,
} from '@storystage/story-api';
import type { Expression, NodeId } from '@storystage/ast';
import { describer, fill, joinPhrase, word } from '@storystage/story-api/editing';
import { asks } from './decisions.ts';
import { onlyInput, type OwnMove, type PlanCode } from './own-moves.ts';
import { stageAfter, stepMove, type Stage } from './plan-stage.ts';
import {
  choiceArg,
  eventGroups,
  eventNames,
  objectArgs,
  stepKeys,
  stepNumber,
  targetOf,
  type NameValue,
  type PlanStep,
  type PlanWorld,
} from './plans.ts';
import { bracedName, type VariableType } from './names.ts';
import { classOn, given, isCompareOp, nameWords, setForm, type CompareOp } from './variables.ts';
import { asksYesOrNo, choicesOf, forFilm, shownWords } from './viewer.ts';
import { paintName, splitJoint, toValue } from './values.ts';

/** A step's words are under 20 words (section 6.2), which also keeps a kept plan in the format's limits. */
export const STEP_WORDS_MAX = 19;

/** A value's words: an enum's own words, a paint's as the menus give them, anything else as given. */
function valueWords(value: string, type: TypeName | undefined, stage: Stage): string {
  if (type && isEnumName(type) && enumValues(type).includes(value))
    return word(`value.${type}.${value}`);
  if (type === 'Paint') {
    const name = paintName(value);
    for (const paintType of ['Color', 'ModelPaint'] as const)
      if (enumValues(paintType).includes(name)) return word(`value.${paintType}.${name}`);
  }
  // A variable reads by its name: "moves forward steps". Among words, it keeps its braces.
  return type === 'Text' ? value : nameWords(value, stage);
}

/**
 * Who does it: an object's name, the scene's words for the scene itself (`this`), or an object
 * and its joint as the editors read one: the object's name and the Story API's possessive, with the
 * joint map's word for its class ("penguin’s mouth" for `penguin.jaw`, section 6.11), or the
 * joint's id split into words.
 */
function who(
  actor: string,
  classOf: (name: string) => ApiClass | null | undefined = () => null,
  stage?: Stage,
): string {
  if (stage && bracedName(actor) !== null) return nameWords(actor, stage);
  if (actor === 'this') return word('words.scene');
  const joint = splitJoint(actor);
  if (!joint) return actor;
  const cls = classOf(joint.object);
  const skeleton = cls ? skeletonOf(cls as StoryClass) : null;
  const words = skeleton
    ? jointWord(skeleton, joint.joint as JointName)
    : joint.joint.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return joinPhrase(joint.object, fill(word('entry.JointedModel.getJoint'), { joint: words }));
}

/** A call of the learner's own in the editors' words: "penguin waddle steps 3" (section 6.9). */
function ownWords(step: PlanStep, move: OwnMove, code: PlanCode, world: PlanWorld): string {
  const id = code.scene.id;
  const mint = (): NodeId => id;
  // An object's words are its name, and one added earlier in the plan has no field yet.
  const named = (name: string): Expression =>
    name === 'this' ? { id, kind: 'this' } : { id, kind: 'text', value: name };
  const given = new Map(step.details.map((d) => [d.name, d.value] as const));
  const target = targetOf(step);
  const targeted = onlyInput(move, 'object');
  if (target !== '' && targeted && !given.has(targeted.name)) given.set(targeted.name, target);
  const lined = onlyInput(move, 'text');
  const line = step.line ? world.lines.get(step.line) : undefined;
  if (line !== undefined && lined) given.set(lined.name, line);
  const args: Record<string, Expression> = {};
  for (const input of move.inputs) {
    const value = given.get(input.name);
    if (value === undefined) {
      // Every input is the step's to give (6.9), so one it leaves out reads as empty.
      args[input.id] = { id, kind: 'none' };
      continue;
    }
    const variable = input.storyType === 'Text' ? null : bracedName(value);
    if (input.kind === 'object') args[input.id] = named(value);
    else if (variable !== null) args[input.id] = named(variable);
    else if (input.storyType) {
      const made = toValue(value, input.storyType, { type: code.scene, classOf: () => null }, mint);
      args[input.id] = made.ok ? made.expression : named(value);
    }
  }
  return describer(code.program).inside(
    {
      id,
      kind: 'call',
      target: named(step.actor),
      callee: { kind: 'user', method: move.method.id },
      args,
      details: {},
    },
    code.scene.id,
  );
}

function doWords(step: PlanStep, world: PlanWorld, before: readonly PlanStep[]): string {
  const stage = stageAfter(before, world);
  const move = stepMove(step, stage, world);
  if (move) return ownWords(step, move, world.code!, world);
  const cls = splitJoint(step.actor) ? 'Joint' : classOn(stage, step.actor);
  const entry = cls ? findEntry(cls, step.action) : undefined;
  const classOf = (name: string) => stage.objects.get(name);
  if (!entry || entry.kind !== 'procedure')
    return `${who(step.actor, classOf, stage)} ${step.action}`;
  const given = new Map(step.details.map((d: NameValue) => [d.name, d.value] as const));
  const target = targetOf(step);
  if (target && !given.has('target')) given.set('target', target);
  // A line's words are the line's, exactly (section 6.5).
  const line = step.line ? world.lines.get(step.line) : undefined;
  if (line !== undefined) given.set('text', line);
  const values: Record<string, string> = {};
  for (const p of entry.params) {
    const v = given.get(p.name);
    if (v !== undefined) values[p.name] = valueWords(v, p.type, stage);
  }
  const phrase = fill(word(`entry.${entry.on}.${entry.name}`), values);
  // Details that aren't in the phrase, such as how long, follow it.
  const extra = step.details
    .filter((d) => !entry.params.some((p) => p.name === d.name) && d.name !== 'target')
    .map((d) => `${word(`detail.${d.name}`)} ${valueWords(d.value, DETAILS[d.name]?.type, stage)}`);
  return [`${who(step.actor, classOf, stage)} ${phrase}`, ...extra].join(', ');
}

/** What follows an “ignoring capitals” comparison, once it says what with. */
export const IGNORING_CAPITALS = ', ignoring capitals';
/** Each comparison's words. S6 is to add them to the editors' words, for every reader (6.13). */
export const COMPARED: Readonly<Record<CompareOp, string>> = {
  equal: 'is equal to',
  // A step says IGNORING_CAPITALS after what it's compared with.
  sameWord: 'is equal to',
  notEqual: 'isn’t equal to',
  less: 'is less than',
  lessOrEqual: 'is less than or equal to',
  greater: 'is more than',
  greaterOrEqual: 'is more than or equal to',
};
/** Whether something is somebody: "the one clicked is fox". */
export const SAME_ONE: Readonly<Partial<Record<CompareOp, string>>> = {
  equal: 'is',
  notEqual: 'isn’t',
};
const quoted = (words: string) => `“${words}”`;
/** "“left”, “right” or “neither”", in the editors' own word for or. */
const listed = (items: readonly string[]): string =>
  items.length < 2
    ? items.join('')
    : fill(word('words.or'), { left: items.slice(0, -1).join(', '), right: items.at(-1)! });
/** A value as a step says it: a variable by its name, a number or true as given, words in quotes. */
const plainOr = (value: string, isText: boolean, stage: Stage) =>
  bracedName(value) !== null ? nameWords(value, stage) : isText ? quoted(value) : value;

const STARTS: Readonly<Record<VariableType, (value: string) => string>> = {
  WholeNumber: (v) => `a whole number that starts as ${v}`,
  Number: (v) => `a number that starts as ${v}`,
  Text: (v) => (v === '' ? 'text that starts with no words' : `text that starts as ${quoted(v)}`),
  Boolean: (v) => `true or false, starting as ${v}`,
};

/**
 * A `variable` step's words: "make a scene variable, score: a whole number that starts as 0". What
 * the viewer sees beside it follows, as the learner agrees to those words: "shown as “Score”".
 */
function variableWords(step: PlanStep): string {
  const starts = STARTS[given(step, 'type') as VariableType] as
    (typeof STARTS)[VariableType] | undefined;
  const what = starts ? `: ${starts(given(step, 'value') ?? '')}` : '';
  const shown = shownWords(step);
  const seen = shown === null ? '' : `, shown on the screen as ${quoted(shown)}`;
  return `make a ${forFilm(step) ? 'film' : 'scene'} variable, ${step.action}${what}${seen}`;
}

/** A `set` step's words: "set reply to “Yes”", "add 1 to score" or a random whole number. */
function setWords(step: PlanStep, world: PlanWorld, before: readonly PlanStep[]): string {
  const name = step.action;
  const stage = stageAfter(before, world);
  const plain = (setting: string) => plainOr(given(step, setting) ?? '', false, stage);
  switch (setForm(step)) {
    case 'to': {
      const isText = stage.variables.get(name) === 'Text';
      return `set ${name} to ${plainOr(given(step, 'to')!, isText, stage)}`;
    }
    case 'by': {
      const by = given(step, 'by')!;
      return by.startsWith('-')
        ? `take ${by.slice(1)} from ${name}`
        : `add ${plain('by')} to ${name}`;
    }
    case 'ask': {
      const choices = choicesOf(step).map(quoted);
      const from = choices.length === 0 ? '' : ` with ${listed(choices)} to choose from,`;
      return `ask the viewer ${quoted(given(step, 'ask')!)},${from} and set ${name} to the answer`;
    }
    case 'random':
      return `set ${name} to a random whole number from ${plain('lowest')} to ${plain('highest')}`;
    default:
      return `set ${name}`;
  }
}

/**
 * A decision's words (section 6.13): "If penguin is facing tree:", "Otherwise, if …:" or
 * "Otherwise:". For the answer no, "is" becomes "isn’t": every yes-or-no question starts so.
 * One that compares reads "If score is more than 9:".
 */
function decisionWords(step: PlanStep, world: PlanWorld, before: readonly PlanStep[]): string {
  if (!asks(step)) return 'Otherwise:';
  const stage = stageAfter(before, world);
  const { objects, variables } = stage;
  const variable = bracedName(step.actor);
  const cls = splitJoint(step.actor) ? 'Joint' : classOn(stage, step.actor);
  const entry = cls ? findEntry(cls, step.action) : undefined;
  const values: Record<string, string> = {};
  for (const p of entry?.params ?? [])
    values[p.name] = nameWords(
      step.details.find((d) => d.name === p.name)?.value ?? targetOf(step),
      stage,
    );
  const asked = entry
    ? fill(word(`entry.${entry.on}.${entry.name}`), values)
    : `${step.action} ${targetOf(step)}`.trim();
  const is = given(step, 'is') ?? 'true';
  const isText =
    variable === null
      ? entry?.kind === 'function' && entry.returns === 'Text'
      : variables.get(variable) === 'Text';
  const someone = variable !== null && step.action === '' && classOn(stage, step.actor);
  const compared = isCompareOp(is)
    ? `${(someone ? SAME_ONE[is] : undefined) ?? COMPARED[is]} ${plainOr(given(step, 'value') ?? '', isText, stage)}${is === 'sameWord' ? IGNORING_CAPITALS : ''}`
    : null;
  const start = step.kind === 'if' ? 'If' : 'Otherwise, if';
  // Nobody in the story asks: it's between the film and its viewer.
  if (variable === null && asksYesOrNo(step.action))
    return cut(
      `${start} the viewer says ${is === 'false' ? 'no' : 'yes'} to ${quoted(given(step, 'message') ?? '')}`,
      ':',
    );
  let says: string;
  if (compared !== null) says = `${asked} ${compared}`.trim();
  else if (variable !== null) says = `is ${is}`;
  else says = is === 'false' ? asked.replace(/^is\b/, 'isn’t') : asked;
  return cut(`${start} ${who(step.actor, (name) => objects.get(name), stage)} ${says}`, ':');
}
/** Words within the format's characters for a step's (6.7), with their stop. */
const cut = (words: string, end: string): string =>
  words.length > PLAN_LIMITS.text - 1
    ? `${words.slice(0, PLAN_LIMITS.text - 2)}…${end}`
    : words + end;

/** "the A key", "the space bar", "the left arrow". */
function keyWords(key: string): string {
  const name = word(`value.Key.${key}`);
  return /arrow$|bar$/.test(name) ? `the ${name}` : `the ${name} key`;
}

/** "when the egg is dropped on the basket": an event's words, with who and what it's about. */
function eventWords(step: PlanStep): string {
  const phrase = word(`event.${step.action}`);
  const event = findEvent(step.action);
  if (!event) return phrase;
  // Everything on the one list can be moved; of any other list, whichever it happens to.
  const join = word(event.from === 'drag' ? 'words.and' : 'words.or');
  const all = (names: readonly string[]) =>
    names.reduce((left, right) => fill(join, { left, right }));
  // The block shows which in a menu, so its words don't say. The learner agrees to these, so they do.
  if (event.details.includes('setOfVisuals')) {
    const names = eventNames(step, () => false);
    return names.length > 0 ? `when ${all(names)} is clicked` : phrase;
  }
  if (event.from === 'key' && !phrase.includes('{')) {
    const keys = stepKeys(step) ?? [];
    return keys.length > 0 ? `when ${all(keys.map(keyWords))} is pressed` : phrase;
  }
  if (!phrase.includes('{')) return phrase;
  const values: Record<string, string> = {};
  const number = event.args.find((a) => a.type === 'Number');
  if (number) values[number.name] = String(stepNumber(step) ?? '');
  objectArgs(event).forEach((a, i) => {
    const names = eventGroups(step, event)[i]!;
    if (names.length > 0) values[a.name] = all(names);
  });
  // What the viewer reads on a button, and how fast they steer, are for the learner to agree to.
  const says = given(step, 'buttonWords');
  const speed = given(step, 'speed');
  const choice = choiceArg(event);
  if (choice) {
    const which = `value.${choice.type}.${given(step, choice.name) ?? ''}`;
    // None yet, or one there isn't: the plan check says so, so its words only leave a gap.
    const name = word(which) === which ? '…' : word(which);
    values[choice.name] = says === undefined ? name : `${name}, which says ${quoted(says.trim())},`;
  }
  const at =
    speed === undefined ? '' : `, at ${speed} ${Number(speed) === 1 ? 'metre' : 'metres'} a second`;
  return fill(phrase, values) + at;
}

/** The step's words, from what it does, after the steps before it. */
export function stepWords(
  step: PlanStep,
  world: PlanWorld,
  before: readonly PlanStep[] = [],
): string {
  let words: string;
  switch (step.kind) {
    case 'do':
      words = doWords(step, world, before);
      break;
    case 'add':
      words = `add ${step.actor}`;
      break;
    case 'change': {
      const value = step.details.find((d) => d.name === step.action || d.name === 'value');
      words = [who(step.actor), step.action, value?.value].filter(Boolean).join(' ');
      break;
    }
    case 'when':
      words = eventWords(step);
      break;
    case 'stage':
      words = 'set up the scene from the storyboard';
      break;
    case 'variable':
      words = variableWords(step);
      // The learner agrees to what the viewer reads, so it's all there, however many words.
      if (shownWords(step) !== null) return sentence(words);
      break;
    case 'set':
      words = setWords(step, world, before);
      if (setForm(step) === 'ask') return sentence(words);
      break;
    case 'repeat':
      // Spec 04 section 6.8: it heads the steps it holds.
      return `Repeat ${step.repeat} times:`;
    case 'if':
    case 'otherwise':
      return decisionWords(step, world, before);
  }
  if (step.repeat > 1) words += `, ${step.repeat} times`;
  if (step.together) words += ', at the same time as the step before';
  // A long script line is cut short here; the block still says all of it.
  const all = words.split(/\s+/);
  if (all.length > STEP_WORDS_MAX) words = `${all.slice(0, STEP_WORDS_MAX).join(' ')}…`;
  return sentence(words);
}

/** Words as a sentence, within the format's characters for a step's (6.7). */
function sentence(words: string): string {
  const all = words.length > PLAN_LIMITS.text - 1 ? cut(words, '') : words;
  return all[0]!.toUpperCase() + all.slice(1) + (/[.!?…]$/.test(all) ? '' : '.');
}
