/**
 * Plan before change (`docs/spec/04-prompter.md` sections 6.2 to 6.4). A plan is checked against
 * the Story API and the production before the learner sees it, so a step that can't be built
 * says so first; and during a build each change must match the agreed step it names, so code,
 * not trust, keeps the build to the plan.
 *
 * Messages for a step are shown to the learner on that step, so they are in plain words (rule 9).
 */
import type { Expression, ListenerDecl } from '@storystage/ast';
import type { PlanStep as KeptStep } from '@storystage/production';
import {
  DETAILS,
  buttonWordsFit,
  buttonWordsShown,
  classOfType,
  enumValues,
  eventDefault,
  findEvent,
  inRange,
  isBuilt,
  holdsNoBlocks,
  isKindOf,
  isViewerEvent,
  clashOf,
  isViewerQuestion,
  isEnumName,
  takesMarker,
  type ApiClass,
  type ApiEntry,
  type ParamDef,
  type TypeName,
} from '@storystage/story-api';
import { fill, word } from '@storystage/story-api/editing';
import {
  DECISION_WORDS,
  afterDecision,
  asks,
  decisionProblem,
  holdsSteps,
  isDecision,
} from './decisions.ts';
import {
  onlyInput,
  typesIn,
  unplannable,
  type OwnInput,
  type OwnMove,
  type PlanCode,
} from './own-moves.ts';
import { bracedName, inBraces, looksUp } from './names.ts';
import { stageNow, stageStep, stepMove, type Stage } from './plan-stage.ts';
import { heldBy, holdable, holderWords } from './repeats.ts';
import { LISTENER_EVENTS, type OfferedStepKind } from './tools.ts';
import { stepEntry } from './step-entry.ts';
import {
  answerType,
  cantCompare,
  classOn,
  compareProblem,
  given,
  givenActorProblem,
  givenCant,
  givenTargetProblem,
  isHere,
  NOT_THEIRS,
  nameTaken,
  nameWords,
  namesOn,
  listsUsed,
  notHere,
  opening,
  quotedEvent,
  saidOn,
  sameNames,
  sameOneProblem,
  setProblem,
  shortWords,
  theirWords,
  variableProblem,
} from './variables.ts';
import {
  NOT_A_STEP,
  NO_QUESTION,
  ONLY_YES_OR_NO,
  asksYesOrNo,
  forFilm,
  notAChoice,
} from './viewer.ts';
import {
  jointProblem,
  listItems,
  listText,
  splitJoint,
  valueFits,
  type ModelJoints,
} from './values.ts';

/**
 * A plan step, as `propose_plan` sends it (section 6.2). `""` means none. It's the format's step
 * (1.6.0), since a frame keeps its plan (6.7), with the Prompter's own kinds. The format may have a
 * kind that isn't here yet, and a kept plan never comes back here (6.6 and 6.13).
 */
export interface PlanStep extends Omit<KeptStep, 'kind'> {
  readonly kind: StepKind;
}

/** The kinds of step the Prompter's rules know: those Claude is offered. */
export type StepKind = OfferedStepKind;

export type NameValue = PlanStep['details'][number];

/** What a plan is checked against: the scene it's for and the production around it. */
export interface PlanWorld {
  /** Objects in the scene by name, with their class. `this` is the scene. */
  readonly objects: ReadonlyMap<string, ApiClass>;
  /** Script lines by id, with their words. */
  readonly lines: ReadonlyMap<string, string>;
  /** Placed sketch ids on the frame, if the plan is for one. */
  readonly sketches: ReadonlySet<string>;
  readonly scenes: ReadonlySet<string>;
  readonly isBackstageItem: (id: string) => boolean;
  /** What is known of an object's joints, for a step one of them does (section 6.11). */
  readonly jointsOf?: (object: string) => ModelJoints;
  /**
   * The code, for the learner's own procedures and moves (section 6.9) and the class of a model a
   * step adds. Without it, a step can use only the Story API's blocks.
   */
  readonly code?: PlanCode;
  /**
   * Words in the film (section 6.5): whether the plan is for a frame, where they are a script
   * line, and everything the learner has written, as they must come from outside one. Without it, a
   * step's words are checked only as they're built.
   */
  readonly words?: { readonly forFrame: boolean; readonly learners: readonly string[] };
  /**
   * Whether the film is interactive (decision 0097, section 2.6). A linear one offers no click or
   * key event. Required, so a caller can't forget it and let clicks through.
   */
  readonly interactive: boolean;
  /**
   * Whether a sound is one the film has: its own by id, or a shelf sound its code already plays.
   * Claude is never told a film's sounds, and a block with one that isn't there is silent.
   */
  readonly hasSound: (sound: string) => boolean;
}

/** Why a click or a key isn't offered in a linear film (decision 0097; spec 04, section 2.6). */
export const LINEAR_FILM =
  'This film is linear, so nothing in it waits for a click, a key or an answer, or for the viewer to move something. The learner can press "Make this film interactive" in the New menu, or choose Interactive, next to the Arc in the Storyboard; don\'t change it yourself.';

/**
 * The blocks whose `text` is words in the film, held to the script or the learner's own words
 * (section 6.5): what a character says or thinks, and on-screen text (the owner, 22 Nov 2026).
 */
export const WORDED: ReadonlySet<string> = new Set(['say', 'think', 'speakLine', 'setValue']);

export interface PlanProblem {
  /** From 1, as the learner sees the steps numbered. */
  readonly step: number;
  readonly message: string;
}

/** A setting's name as the blocks show it ("amount", "words"). */
export function settingWords(name: string): string {
  const param = word(`param.${name}`);
  if (param !== `param.${name}`) return param;
  const detail = word(`detail.${name}`);
  return detail !== `detail.${name}` ? detail : name;
}

export const SETTABLE_PROPERTIES = [
  'position',
  'turn_degrees',
  'scale',
  'paint',
  'opacity',
  'vehicle',
  // A light's own (spec 21 section 5).
  'brightness',
  'colour',
  'reach',
] as const;

/**
 * The object a step acts on, or `""` for none. A step whose target is its own actor ("the
 * penguin moves", target "penguin") acts on nothing else: the actor is the block's own object,
 * so it's read as none (the owner's first pilot, 21 Nov 2026, had Claude write every step so).
 */
export const targetOf = (step: PlanStep): string => (step.target === step.actor ? '' : step.target);

/** A setting given more than once: the step would match on one value and build the other. */
const givenTwice = (given: readonly NameValue[]): string | undefined =>
  given.find((g, i) => given.findIndex((h) => h.name === g.name) !== i)?.name;

/** The value a change step sets: by the property's name, or as `value`. */
const changeValue = (step: PlanStep): string | undefined =>
  step.details.find((d) => d.name === step.action || d.name === 'value')?.value;
const propertyWords = (name: string) => (name === 'turn_degrees' ? 'turn' : name);

/**
 * How many lists of objects a listener uses: a click's is its setOfVisuals detail, where none
 * means everything; any other event's are its arguments, where an empty one means it never runs.
 */
type Event = NonNullable<ReturnType<typeof findEvent>>;
type EventArg = Event['args'][number];
/** What an event is about: its objects, so not its number or a choice, such as which button. */
export const objectArgs = (event: Event): EventArg[] =>
  event.args.filter((a) => a.type !== 'Number' && !isEnumName(a.type));
/** What an event has the step choose, such as which of the joystick's buttons, or undefined. */
export const choiceArg = (event: Event): EventArg | undefined =>
  event.args.find((a) => isEnumName(a.type));
function eventObjects(event: Event) {
  const args = objectArgs(event);
  return {
    lists: event.details.includes('setOfVisuals') ? 1 : args.length,
    needed: args.length,
    single: args.length === 1 && !args[0]!.type.endsWith('[]'),
  };
}

/**
 * The objects a when step names: its actor, its target, and a detail's values that are objects
 * (so a setting's own value, such as "combine", isn't taken for one).
 */
export function eventNames(step: PlanStep, isObject: (name: string) => boolean): string[] {
  const listed = step.details.flatMap((d) => listItems(d.value)).filter(isObject);
  const names = [step.actor, targetOf(step), ...listed];
  return [...new Set(names.filter((n) => n !== '' && n !== 'scene' && n !== 'this'))];
}

/**
 * Who a when step names for each list its event takes, in order: its actor, then its target (both,
 * for an event with one list), and any more in a setting named after the list, such as `onto`.
 */
export function eventGroups(step: PlanStep, event: Event): string[][] {
  const lists = objectArgs(event);
  const own = [step.actor, targetOf(step)];
  return lists.map((list, i) => {
    const more = step.details.find((d) => d.name === list.name)?.value ?? '';
    const names = [...(lists.length > 1 ? [own[i]!] : own), ...listItems(more)];
    return [...new Set(names.filter((n) => n !== '' && n !== 'scene' && n !== 'this'))];
  });
}
/** The settings that name more objects for an event's lists. */
const listSettings = (event: Event) =>
  event.args.filter((a) => a.type.endsWith('[]')).map((a) => a.name);
/** A key dropped on a lock isn't a lock dropped on a key (spec 23, section 9); touching is mutual. */
export const oneWay = (event: Event) => event.from === 'dropped';
const same = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x) => b.includes(x));

/**
 * Why a step's event can't be built, or null: who it's about must be in the scene, an event with
 * lists of objects needs one for each, and one that takes a number needs the step to give it.
 */
function whenProblem(
  step: PlanStep,
  stage: Stage,
  missing: (name: string) => string,
  world: PlanWorld,
): string | null {
  const event = LISTENER_EVENTS.includes(step.action) ? findEvent(step.action) : null;
  if (!event) return `There’s no ${step.action} event.`;
  if (!world.interactive && isViewerEvent(event.name)) return LINEAR_FILM;
  const detail = eventDetailProblem(step, event, stage, world);
  if (detail) return detail;
  const { lists, needed, single } = eventObjects(event);
  if (lists > 0) {
    const { actor } = step;
    if (actor !== 'scene' && actor !== 'this' && !stage.objects.has(actor)) return missing(actor);
    const names = eventNames(step, (name) => stage.objects.has(name));
    const marker = names.find((name) => isMarker(name, stage));
    if (marker !== undefined)
      return `${quotedEvent(step.action)} can’t use ${marker}, as a marker is only a place to go to or face.`;
    const track = names.find((name) => isTrack(name, stage));
    if (track !== undefined)
      return `${quotedEvent(step.action)} can’t use ${track}, as a track is only a line to go along.`;
    const groups = eventGroups(step, event);
    const gone = groups.flat().find((name) => !stage.objects.has(name));
    if (gone !== undefined) return missing(gone);
    if (needed === 2 && groups.some((g) => g.length === 0))
      return oneWay(event)
        ? `${quotedEvent(step.action)} needs two things: what’s dropped, and what it’s dropped on.`
        : `${quotedEvent(step.action)} needs two things: who, and what it meets.`;
    if (needed === 1 && groups[0]!.length === 0)
      return `${quotedEvent(step.action)} needs ${single ? 'one thing' : 'at least one thing'}.`;
    // A list of models takes only what's drawn, so not the camera or a light (spec 23, section 2).
    const lists = objectArgs(event);
    const unseen = groups
      .filter((_, i) => lists[i]!.type === 'Model[]')
      .flat()
      .find((name) => {
        const cls = stage.objects.get(name);
        return !!cls && !isKindOf(cls, 'Model');
      });
    if (unseen !== undefined)
      return `${quotedEvent(step.action)} can’t use ${unseen}, as it can’t be seen in the film.`;
  }
  const number = event.args.find((a) => a.type === 'Number');
  return number && stepNumber(step) === null
    ? `${quotedEvent(step.action)} needs a number for ${number.name}.`
    : null;
}

/** The number a when step gives: the seconds of a timer, or the metres of a nearness. */
export function stepNumber(step: PlanStep): number | null {
  const found = step.details.find((d) => d.value.trim() !== '' && Number.isFinite(Number(d.value)));
  return found ? Number(found.value) : null;
}

/**
 * An event's own settings, as the catalogue lists them for it (spec 02, section 6): its details
 * without setOfVisuals, which is its objects (6.4).
 */
export function eventSettings(event: NonNullable<ReturnType<typeof findEvent>>): string[] {
  return event.details.filter((d) => d !== 'setOfVisuals');
}

/** Whether an event says which keys it's for, as the catalogue lists it (spec 02, section 6a). */
const keyed = (event: NonNullable<ReturnType<typeof findEvent>>) => event.details.includes('keys');

/**
 * A key as a step names it, as its Key value: by its name in any case ("Space", "W"), or by its
 * own words ("up arrow", "space bar"; S6's review). A digit is its number key, so "3" and
 * "number 3" are digit3. One that is none of these is left as it's given, to be refused.
 */
function keyValue(given: string): string {
  const digit = /^(?:number\s+)?([0-9])$/i.exec(given);
  if (digit) return `digit${digit[1]}`;
  const plain = given.toLowerCase().replace(/\s+/g, ' ');
  return (
    enumValues('Key').find(
      (v) => v.toLowerCase() === plain || word(`value.Key.${v}`).toLowerCase() === plain,
    ) ?? given
  );
}

/**
 * The keys a key event's when step is for, as Key values, or null for any key (spec 02, section
 * 6a; spec 04, section 6.10): its `keys` setting, or `key`, a list such as "space" or "w, up".
 */
export function stepKeys(step: PlanStep): string[] | null {
  const given = step.details.find((d) => d.name === 'keys' || d.name === 'key');
  return given ? listItems(given.value).map(keyValue) : null;
}

/** Why a key event's keys can't be built, or null (spec 02, section 6a). */
function keysProblem(
  step: PlanStep,
  event: NonNullable<ReturnType<typeof findEvent>>,
): string | null {
  const keys = stepKeys(step) ?? [];
  if (keys.length === 0)
    return `Say which keys ${quotedEvent(step.action)} is for, or leave keys out for any key.`;
  const own = event.keys ?? enumValues('Key');
  const other = keys.find((k) => !own.includes(k));
  if (other !== undefined)
    return event.keys
      ? `${quotedEvent(step.action)} isn’t for ${other}: it’s for ${event.keys.join(', ')}.`
      : `${other} isn’t a key. Use a Key name, such as space or w.`;
  const twice = keys.find((k, i) => keys.indexOf(k) !== i);
  return twice === undefined ? null : `${quotedEvent(step.action)} names ${twice} twice.`;
}

/** Why a when step's detail isn't one its event takes, or null (section 6.10). */
function eventDetailProblem(
  step: PlanStep,
  event: Event,
  stage: Stage,
  world: PlanWorld,
): string | null {
  const choice = choiceArg(event);
  if (choice && isEnumName(choice.type)) {
    const values = enumValues(choice.type);
    if (!values.includes(given(step, choice.name) ?? ''))
      return `Say which ${choice.name} this is for: ${values.join(' or ')}.`;
  }
  const settings = eventSettings(event);
  const lists = listSettings(event);
  const numbers = event.args.filter((a) => a.type === 'Number').map((a) => a.name);
  for (const { name, value } of step.details) {
    if (numbers.includes(name) || lists.includes(name) || name === choice?.name) continue;
    // `key` is `keys` by another name, as Claude has written it (spec 04, section 6.10).
    const keys = name === 'key' && keyed(event) ? 'keys' : name;
    if (!settings.includes(keys)) return `${quotedEvent(step.action)} has no ${name} setting.`;
    if (keys === 'keys') {
      if (step.details.filter((d) => d.name === 'key' || d.name === 'keys').length > 1)
        return `${quotedEvent(step.action)} says which keys once, as keys.`;
      const keys = keysProblem(step, event);
      if (keys) return keys;
      continue;
    }
    const type = DETAILS[name]?.type;
    if (type && isEnumName(type) && !enumValues(type).includes(value))
      return `${quotedEvent(step.action)} can’t have ${value} as its ${name}.`;
    if (type === 'Number' && !(Number(value) > 0 && Number.isFinite(Number(value))))
      return `The ${name} has to be a number more than 0.`;
    if (name === 'buttonWords') {
      const problem = buttonWordsProblem(value, stage, world);
      if (problem) return problem;
    }
  }
  return null;
}

/** Why a button can't say these words, or null (spec 22, section 5.2): the editors' own words. */
function buttonWordsProblem(words: string, stage: Stage, world: PlanWorld): string | null {
  if (buttonWordsShown(words) === null)
    return 'To show the button’s number, leave its words out (buttonWords).';
  if (/\{[^{}]+\}/.test(words)) return word('check.writtenWords');
  if (!buttonWordsFit(words)) return word('check.longButton');
  return theirWords(words, stage, world) ? null : NOT_THEIRS;
}

/**
 * Whether a step's words in the film keep section 6.5's rule, as the build holds them: a script
 * line's exact words, or, outside a frame, the learner's own (the owner's choice, 26 Nov 2026).
 * `lineFills` says the step's line, if it has one, gives these words. Words not given are the
 * line's, or are asked for by the step's other rules.
 */
function wordsProblem(
  value: string | undefined,
  step: PlanStep,
  lineFills: boolean,
  world: PlanWorld,
  stage: Stage,
): string | null {
  const { words } = world;
  if (!words) return null;
  const line = lineFills && step.line !== '' ? world.lines.get(step.line) : undefined;
  if (line !== undefined)
    return value === undefined || value === line
      ? null
      : `These words must match the script line: "${line}".`;
  if (value === undefined) return null;
  if (words.forFrame)
    return 'In a storyboard frame, words come from the script. Choose a script line for this step, or change the line in the script first.';
  return theirWords(value, stage, world)
    ? null
    : 'Words in the film come from the script or the learner’s own words. Ask the learner what they should be.';
}

/** Whether a name is one of the scene's markers (section 6.12): a place, which does nothing. */
function isMarker(name: string, stage: Stage): boolean {
  return stage.objects.get(name) === 'Marker';
}
/** Whether a name is one of the scene's tracks (spec 24): a line to go along, which does nothing. */
const isTrack = (name: string, stage: Stage): boolean => stage.objects.get(name) === 'Track';
const ONLY_A_LINE = (track: string) =>
  `${track} is a track, so it only shows the way and can’t do anything.`;

/** Why a block can't take its step's object, where either is about a track, or null (spec 24). */
function trackProblem(step: PlanStep, entry: ApiEntry, stage: Stage): string | null {
  const target = targetOf(step);
  const along = entry.params.find((p) => p.type === 'Track');
  if (!along)
    return isTrack(target, stage)
      ? `A ${entry.name} block can’t use ${target}, as a track is only a line to go along.`
      : null;
  const track = step.details.find((d) => d.name === along.name)?.value ?? target;
  if (isTrack(track, stage) && (target === '' || target === track)) return null;
  const tracks = [...stage.objects.keys()].filter((name) => isTrack(name, stage));
  return tracks.length > 0
    ? `This step goes along a track. Choose one of this scene’s: ${tracks.join(', ')}.`
    : 'This scene has no track yet. The learner can add one in the scene view, with “Add a track”.';
}

const ONLY_A_PLACE = (marker: string) =>
  `${marker} is a marker, so it only marks a place and can’t do anything.`;
const NOT_A_THING = (block: string, marker: string) =>
  `A ${block} block can’t use ${marker}, as a marker is only a place to go to or face.`;

/**
 * Why a Story API block can't be given a marker its step names, or null (section 6.12): it goes
 * only where `takesMarker` says. A step's target fills the block's object, whichever that is.
 */
function markerProblem(step: PlanStep, entry: ApiEntry, stage: Stage): string | null {
  const things = new Map<string, boolean>();
  for (const { name, type } of [
    ...entry.params,
    ...entry.details.map((name) => ({ name, type: DETAILS[name]?.type ?? 'Text' })),
  ])
    if (classOfType(type.replace(/\[\]$/, '') as TypeName) !== null)
      things.set(name, takesMarker(entry.name, name));
  const refuse = (marker: string) => NOT_A_THING(entry.name, marker);
  const target = targetOf(step);
  const given = (name: string) => step.details.find((d) => d.name === name)?.value;
  if (
    isMarker(target, stage) &&
    ![...things].some(
      ([name, takes]) =>
        takes &&
        (given(name) === target ||
          (given(name) === undefined && entry.params.some((p) => p.name === name))),
    )
  )
    return refuse(target);
  for (const d of step.details) {
    if (things.get(d.name) !== false) continue;
    const marker = listItems(d.value).find((name) => isMarker(name, stage));
    if (marker !== undefined) return refuse(marker);
  }
  return null;
}

/**
 * Why a Story API block can't be given one of its step's settings, or null (section 6.3): the build
 * would refuse it, such as an amount of "score", after the learner had agreed to it.
 */
function settingProblem(
  step: PlanStep,
  entry: ApiEntry,
  stage: Stage,
  world: PlanWorld,
): string | null {
  for (const { name, value } of step.details) {
    const def = entry.params.find((p) => p.name === name) ?? DETAILS[name];
    if (!def) continue;
    const cant = `A ${step.action} block’s ${settingWords(name)} can’t be ${value}.`;
    if (!valueFits(value, def.type, (object) => stage.objects.get(object), namesOn(stage)))
      return cant;
    if (def.type === 'Audio' && !world.hasSound(value)) return NO_SOUND(value);
    // A name in braces is a number only the film knows, as it plays.
    if (def.range && bracedName(value) === null && !inRange(Number(value), def.range))
      return `${cant} ${word(`answer.${def.range}`)}`;
  }
  return null;
}

const NO_SOUND = (sound: string) =>
  `This film has no sound called ${sound}. To use another, choose it in a “play” block in the code.`;

/** Whether a step's value fits an input of a learner's procedure (section 6.9). */
function inputFits(input: OwnInput, value: string, stage: Stage, code: PlanCode): boolean {
  if (input.kind === 'object') {
    const type = stage.types.get(value);
    return type !== undefined && typesIn(code.program).typeFits(type, input.type);
  }
  if (input.kind === 'text') return value.trim() !== '';
  // A plain value, or a variable's (section 6.13), needs no object.
  return valueFits(value, input.storyType!, () => undefined, namesOn(stage));
}

/** Why a block nothing runs yet isn't offered, or null (section 3.1; spec 02, `isBuilt`). */
export function unbuilt(entry: ApiEntry): string | null {
  return isBuilt(entry)
    ? null
    : `StoryStage can’t run ${entry.name} yet, so that block isn’t offered.`;
}

/**
 * Why a block isn't offered in this film, or null: it asks the viewer something and the film is
 * linear, with nobody to answer (decision 0097), or it isn't offered in any (`unbuilt`).
 */
export const notOffered = (entry: ApiEntry, interactive: boolean): string | null =>
  !interactive && isViewerQuestion(entry.name) ? LINEAR_FILM : unbuilt(entry);

/** The problem with a step that calls one of the learner's procedures (section 6.9). */
function ownProblem(
  step: PlanStep,
  move: OwnMove,
  stage: Stage,
  code: PlanCode,
  world: PlanWorld,
): string | null {
  const cant = unplannable(code, move);
  if (cant !== null) return cant;
  const { name } = move.method;
  const needs = (input: string) => `A ${name} block needs a value for ${input}.`;
  const unknown = step.details.find((d) => !move.inputs.some((i) => i.name === d.name));
  if (unknown) return `A ${name} block has no ${unknown.name} setting.`;

  const target = targetOf(step);
  const targeted = target === '' ? null : onlyInput(move, 'object');
  const lined = step.line === '' ? null : onlyInput(move, 'text');
  const acted: string[] = [];
  for (const input of move.inputs) {
    const given = step.details.find((d) => d.name === input.name)?.value;
    // Every text input is words in the film (6.9), and only the line's input takes its words.
    const said =
      input.kind === 'text' ? wordsProblem(given, step, input === lined, world, stage) : null;
    if (said !== null) return said;
    // A line's words can be longer than a step's value may be, so they aren't given again.
    if (given === undefined && input === lined) continue;
    const value = given ?? (input === targeted ? target : undefined);
    if (value === undefined || !inputFits(input, value, stage, code))
      return value !== undefined && isMarker(value, stage)
        ? NOT_A_THING(name, value)
        : needs(input.name);
    if (input.kind === 'object') acted.push(value);
  }
  if (target !== '' && !acted.includes(target))
    return `A ${name} block doesn’t act on the ${target}.`;
  return null;
}

/**
 * Why a decision's question can't be asked, or null (section 6.13): it's a Story API function about
 * someone in the scene, or a variable, and its answer is yes or no or is compared with something.
 * The learner's own functions aren't looked into yet. A plain "Otherwise" asks nothing.
 */
function questionProblem(
  step: PlanStep,
  stage: Stage,
  world: PlanWorld,
  missing: (name: string) => string,
): string | null {
  if (!asks(step)) return null;
  const { actor, action } = step;
  if (actor.trim() === '') return 'Say who or what this question is about.';
  // A variable, or what the event gives (section 6.13): asked about its value, not by a block.
  const variable = bracedName(actor);
  const twice = givenTwice(step.details);
  if (twice !== undefined) return `A question can have ${settingWords(twice)} only once.`;
  if (variable !== null && (action === '' || classOn(stage, actor) === undefined)) {
    const holds = namesOn(stage)(variable);
    if (holds === undefined) return notHere(variable);
    if (action !== '' || targetOf(step) !== '')
      return `This question is only about ${nameWords(actor, stage)}, so it doesn’t need a block or an object.`;
    const other = step.details.find((d) => d.name !== 'is' && d.name !== 'value');
    if (other) return `A question has no ${other.name} setting.`;
    if (classOn(stage, actor) !== undefined) return sameOneProblem(step, variable, stage);
    const answer = answerType(holds);
    return answer === null
      ? cantCompare(variable, stage)
      : compareProblem(step, opening(variable, stage), answer, stage, world);
  }
  if (action.trim() === '') return 'Say what this step asks.';
  const joint = splitJoint(actor);
  const whose = joint ? joint.object : actor;
  if (!isHere(stage, whose)) return missing(whose);
  if (joint) {
    const known = world.jointsOf?.(whose) ?? 'unknown';
    const problem = jointProblem(whose, joint.joint, stage.objects.get(whose) ?? null, known);
    if (problem) return problem;
  }
  if (isMarker(actor, stage))
    return `${ONLY_A_PLACE(actor)} Ask about someone else, such as whether they’re facing it.`;
  if (isTrack(actor, stage)) return `${ONLY_A_LINE(actor)} Ask about someone else.`;
  const target = targetOf(step);
  if (target !== '' && !isHere(stage, target)) return noTarget(target);
  const cls = joint ? 'Joint' : classOn(stage, actor);
  // An object added earlier in the plan, with no code to give its class: checked as it's built.
  if (cls === null || cls === undefined) return null;
  const who = actor === 'this' ? 'scene' : actor;
  const entry = stepEntry(cls, action);
  const notYet = entry ? notOffered(entry, world.interactive) : null;
  if (notYet) return notYet;
  if (!entry || entry.kind !== 'function')
    return `${action} isn’t a question you can ask about the ${who}.`;
  if (isViewerQuestion(action)) {
    if (!asksYesOrNo(action)) return ONLY_YES_OR_NO;
    const words = step.details.find((d) => d.name === 'message')?.value ?? '';
    if (words.trim() === '') return NO_QUESTION;
    if (!theirWords(words, stage, world)) return NOT_THEIRS;
  }
  const answer = answerType(entry.returns);
  if (answer === null) return `A step can’t ask ${action} yet.`;
  const compared = compareProblem(step, `“${shortWords(entry)}”`, answer, stage, world);
  if (compared) return compared;
  const known = new Set(['is', 'value', ...entry.params.map((p) => p.name)]);
  const unknown = step.details.find((d) => !known.has(d.name));
  if (unknown) return `A question has no ${unknown.name} setting.`;
  const empty = entry.params.find(
    (p) =>
      !step.details.some((d) => d.name === p.name && d.value.trim() !== '') &&
      (classOfType(p.type) === null || target === ''),
  );
  if (empty) return `This question needs a value for ${settingWords(empty.name)}.`;
  return (
    markerProblem(step, entry, stage) ??
    trackProblem(step, entry, stage) ??
    givenTargetProblem(step, entry, stage) ??
    settingProblem(step, entry, stage, world)
  );
}

/** Why a step's object isn't there. */
const noTarget = (target: string): string => {
  const name = bracedName(target);
  return name === null ? `There’s no ${target} in this scene.` : notHere(name);
};

/** The problem with one step, given what the steps before it leave in the scene. */
function stepProblem(step: PlanStep, stage: Stage, world: PlanWorld): string | null {
  const { objects } = stage;
  const has = (name: string) => objects.has(name);
  const missing = (name: string) =>
    `There’s no ${name} in this scene yet. Add one first, or change who does this.`;

  // Its place and shape are checked with the steps it holds (`holdProblems`).
  if (isDecision(step)) return questionProblem(step, stage, world, missing);
  if (step.kind === 'variable') return variableProblem(step, stage, world);
  if (step.kind === 'set') return setProblem(step, stage, world);
  // Only a repeat step (6.8) has no actor or action; the tool lets them be empty for it.
  if (step.kind !== 'repeat' && step.actor.trim() === '') return 'Say who does this step.';
  if (step.kind !== 'repeat' && step.action.trim() === '') return 'Say what this step does.';
  if (step.line !== '' && !world.lines.has(step.line)) return 'That line isn’t in your script.';
  if (step.sketch !== '' && !world.sketches.has(step.sketch))
    return 'That sketch isn’t on this frame.';
  const target = targetOf(step);
  if (target !== '' && !isHere(stage, target)) return noTarget(target);

  switch (step.kind) {
    case 'do': {
      // One of an object's joints does it (6.11): a Joint's blocks, checked against its model.
      const joint = splitJoint(step.actor);
      if (joint) {
        if (!has(joint.object)) return missing(joint.object);
        const known = world.jointsOf?.(joint.object) ?? 'unknown';
        const problem = jointProblem(
          joint.object,
          joint.joint,
          objects.get(joint.object) ?? null,
          known,
        );
        if (problem) return problem;
      } else if (!isHere(stage, step.actor))
        return givenActorProblem(step.actor, stage) ?? missing(step.actor);
      if (isMarker(step.actor, stage))
        return `${ONLY_A_PLACE(step.actor)} Have someone else do this, or go to the marker or face it.`;
      if (isTrack(step.actor, stage))
        return `${ONLY_A_LINE(step.actor)} Have something go along it.`;
      const move = joint ? null : stepMove(step, stage, world);
      const twice = givenTwice(step.details);
      if (twice !== undefined) {
        // An input of the learner's goes by its own name, never a built-in's word.
        const setting = move ? twice : settingWords(twice);
        return `A ${step.action} block can have ${setting} only once.`;
      }
      if (move) return ownProblem(step, move, stage, world.code!, world);
      const cls = joint ? 'Joint' : classOn(stage, step.actor);
      // Without the code, an object added earlier in the plan has no class yet: its blocks are
      // checked as it's built.
      if (cls === null || cls === undefined) return null;
      const entry = stepEntry(cls, step.action);
      if (joint && (!entry || entry.kind !== 'procedure'))
        return `A joint can turn, but it can’t ${step.action}. Turn it, or have the whole ${joint.object} do it.`;
      // A question to the viewer isn't a step's block, but say why, or how to ask one (3.1).
      const notYet = entry ? notOffered(entry, world.interactive) : null;
      if (notYet) return notYet;
      if (entry && isViewerQuestion(entry.name)) return NOT_A_STEP;
      if (!entry || entry.kind !== 'procedure') {
        const given = bracedName(step.actor);
        // What an event gives is only as much as every one of them can do.
        if (given !== null) return givenCant(given, step.action, stage);
        const who = step.actor === 'this' ? 'scene' : step.actor;
        return `The ${who} has no ${step.action} block.`;
      }
      const known = new Set([...entry.params.map((p) => p.name), ...entry.details]);
      const unknown = step.details.find((d) => !known.has(d.name));
      if (unknown) return `A ${step.action} block has no ${unknown.name} setting.`;
      // Such as how fast and how long: the editors offer one or the other.
      const names = step.details.map((d) => d.name);
      if (names.some((n) => clashOf(n, names) !== undefined)) return word('check.speedAndTime');
      const track = trackProblem(step, entry, stage);
      if (track) return track;
      // Every setting the block needs is in the step, with a value, so the learner sees and can
      // change it, and the build is held to it (6.4). The step's target and line fill the
      // block's object and its words.
      const filled = (p: ParamDef) =>
        step.details.some((d) => d.name === p.name) ||
        (p.name === 'text' && step.line !== '') ||
        (classOfType(p.type) !== null && target !== '');
      const needed =
        step.details.find((d) => d.value.trim() === '')?.name ??
        entry.params.find((p) => !filled(p))?.name;
      if (needed) return `A ${step.action} block needs a value for ${settingWords(needed)}.`;
      const given = (name: string) => step.details.find((d) => d.name === name)?.value;
      const marker = markerProblem(step, entry, stage);
      if (marker) return marker;
      const taken = givenTargetProblem(step, entry, stage);
      if (taken) return taken;
      const unfit = settingProblem(step, entry, stage, world);
      if (unfit) return unfit;
      if (!WORDED.has(step.action)) return null;
      const said = given('text') ?? world.lines.get(step.line);
      // A script line's voice is made before the scene runs, so nothing can be looked up in it.
      if (step.action === 'speakLine' && looksUp(said ?? '', saidOn(stage)))
        return 'Speak line says a line exactly as it’s written. To put a variable in the words, use say instead.';
      return wordsProblem(given('text'), step, true, world, stage);
    }
    case 'add':
      if (!world.isBackstageItem(step.action)) return `${step.action} isn’t in Backstage.`;
      if (has(step.actor) || nameTaken(stage, step.actor))
        return `There’s already something called ${step.actor} here.`;
      return null;
    case 'change':
      if (!has(step.actor)) return missing(step.actor);
      if (isMarker(step.actor, stage))
        return `${ONLY_A_PLACE(step.actor)} The learner can move it in the scene view.`;
      if (isTrack(step.actor, stage))
        return `${ONLY_A_LINE(step.actor)} The learner can change it in the scene view.`;
      if (!(SETTABLE_PROPERTIES as readonly string[]).includes(step.action))
        return `${step.action} isn’t something a step can set.`;
      return changeValue(step)?.trim()
        ? null
        : `A change step needs the value for ${propertyWords(step.action)}.`;
    case 'when':
      return whenProblem(step, stage, missing, world);
    case 'stage':
      return world.scenes.has(step.action) ? null : `There’s no scene ${step.action}.`;
    case 'repeat':
    case 'if':
    case 'otherwise':
      // Checked with the steps it holds (`holdProblems`, section 6.8), or above.
      return null;
  }
}

/**
 * Why each step after a when step that holds none can't go there, by step index (6.10): the event
 * does what it says by itself, so a step built there would never happen (`holdsNoBlocks`).
 */
function neverRuns(steps: readonly PlanStep[]): Map<number, string> {
  const found = new Map<number, string>();
  let event: string | null = null;
  steps.forEach((s, i) => {
    if (s.kind === 'when') event = s.action;
    else if (event !== null && holdsNoBlocks(event))
      found.set(
        i,
        `Nothing goes inside ${quotedEvent(event)}, so this step would never run. Put it before the first when step, to run when the scene starts, or after a when step of its own.`,
      );
  });
  return found;
}

/**
 * Why a drop in the plan could never happen, by step index: nothing in the plan or the scene lets
 * the viewer move what's dropped (spec 23, section 9). The editors say the same beside the block.
 */
function neverDropped(steps: readonly PlanStep[], world: PlanWorld): Map<number, string> {
  const found = new Map<number, string>();
  const groups = steps.map((s) => {
    const event = s.kind === 'when' ? findEvent(s.action) : null;
    return event ? eventGroups(s, event)[0] : undefined;
  });
  const movable = new Set(
    steps.flatMap((s, i) => (s.action === 'letViewerMove' ? (groups[i] ?? []) : [])),
  );
  const scene = world.code?.scene;
  const names = new Map(scene?.fields.map((f) => [f.id, f.name]));
  for (const l of scene?.listeners ?? []) {
    const list = l.event === 'letViewerMove' ? l.args['objects'] : undefined;
    // A list kept in a variable could hold anything.
    if (list && list.kind !== 'arrayOf' && list.kind !== 'none') return found;
    if (list?.kind !== 'arrayOf') continue;
    for (const e of list.items) if (e.kind === 'fieldRef') movable.add(names.get(e.field) ?? '');
  }
  steps.forEach((s, i) => {
    const dropped = s.action === 'droppedOn' ? (groups[i] ?? []) : [];
    if (dropped.length === 0 || dropped.some((n) => movable.has(n))) return;
    const said = dropped.reduce((left, right) => fill(word('words.or'), { left, right }));
    // In the editors' own words.
    found.set(i, fill(word('never.dropped'), { names: said }));
  });
  return found;
}

/** Every step that can't be built, in order. Empty means the plan can be shown. */
export function checkPlan(steps: readonly PlanStep[], world: PlanWorld): PlanProblem[] {
  const stage = stageNow(world);
  const holding = holdProblems(steps);
  const stranded = neverRuns(steps);
  const named = sameNames(steps, stage);
  const listed = listsUsed(steps, stage);
  const undropped = neverDropped(steps, world);
  const unchosen = notAChoice(steps, (words) => /\{[^{}]+\}/.test(words));
  const firstWhen = steps.findIndex((s) => s.kind === 'when');
  return steps.flatMap((step, i) => {
    // A set-up step sets how the scene starts, so inside an event it would read as something the
    // event does, and not be (section 6.10).
    const late =
      firstWhen >= 0 && i > firstWhen && ['add', 'change', 'stage', 'variable'].includes(step.kind)
        ? 'Steps that set up the scene go before any when step.'
        : null;
    const message =
      holding.get(i) ??
      late ??
      stranded.get(i) ??
      named.get(i) ??
      listed.get(i) ??
      stepProblem(step, stage, world) ??
      undropped.get(i) ??
      unchosen.get(i) ??
      null;
    // What it makes is there for the steps after it, so a problem with one isn't said again on each.
    stageStep(stage, step, world);
    return message === null ? [] : [{ step: i + 1, message }];
  });
}

/**
 * The rules a plan's repeats (section 6.8) and decisions (6.13) keep, by step index. The format keeps any plan that
 * can be read; these are the Prompter's, and some ("for now") may be lifted later.
 */
function holdProblems(steps: readonly PlanStep[]): Map<number, string> {
  const found = new Map<number, string>();
  const held = heldBy(steps);
  steps.forEach((s, i) => {
    if (s.kind === 'repeat') {
      if (s.repeat < 2) found.set(i, 'A repeat needs to run at least 2 times.');
      else if (s.holds < 1) found.set(i, 'A repeat needs at least one step inside it.');
      else if (i + s.holds >= steps.length)
        found.set(i, 'This repeat holds more steps than come after it.');
      else if (
        s.actor !== '' ||
        s.action !== '' ||
        targetOf(s) !== '' ||
        s.line !== '' ||
        s.sketch !== '' ||
        s.details.length > 0 ||
        s.together
      )
        found.set(i, 'A repeat step only says how many times, and which steps are inside.');
    } else if (isDecision(s)) {
      const problem = decisionProblem(steps, i);
      if (problem) found.set(i, problem);
    } else if (s.holds > 0) found.set(i, 'This kind of step can’t hold other steps.');
    if (found.has(i)) return;
    const holder = held[i];
    if (holder === null || holder === undefined) {
      // A step built as one call, such as a `when`, has no block for either to go around. A
      // variable's says so in its own words.
      if (!holdsSteps(s) && !holdable(s) && s.kind !== 'variable') {
        if (s.together) found.set(i, 'This kind of step can’t happen at the same time as another.');
        else if (s.repeat > 1) found.set(i, 'This kind of step can’t repeat.');
      } else if (s.together && afterDecision(steps, held, i))
        found.set(i, DECISION_WORDS.cantBeTogether);
      return;
    }
    const words = holderWords(steps[holder]!);
    if (holdsSteps(s)) found.set(i, words.cantNest(s));
    else if (!holdable(s)) found.set(i, words.cantHold);
    else if (s.repeat > 1) found.set(i, words.cantRepeat);
    else if (s.together && i === holder + 1) found.set(i, words.cantBeFirst);
  });
  return found;
}

// ---- The build matches the plan (section 6.4) ------------------------------------------------

type Input = Readonly<Record<string, unknown>>;
const pairs = (value: unknown): NameValue[] => (Array.isArray(value) ? (value as NameValue[]) : []);
const text = (value: unknown) => (typeof value === 'string' ? value : '');

/**
 * Why a change call doesn't match the agreed step it names, or `null` if it does. Supporting
 * calls are allowed for the step they serve: the `doTogether` for a step that runs together,
 * or for the step the next one runs together with, the `count` for one that repeats, a
 * `doInOrder` to hold either. `next` is the step after this one.
 * These messages go to Claude, not the learner: each says what differs, so it can build again.
 */
export function mismatch(
  tool: string,
  input: Input,
  step: PlanStep,
  next?: PlanStep,
  /** Whether a name is an object in the scene, to read a when step's details by. */
  isObject: (name: string) => boolean = () => false,
): string | null {
  const build = 'Build exactly the agreed step.';
  const wrong = `Step "${step.words}" doesn't do that. ${build}`;
  const differs = (what: string) => `Step "${step.words}" ${what}. ${build}`;
  switch (tool) {
    case 'insert_statement': {
      if (step.kind === 'repeat')
        return differs(
          `is a repeat: build it as a count block with count ${step.repeat}, then its steps inside it`,
        );
      if (isDecision(step)) return differs(DECISION_BUILDS(step));
      if (step.kind === 'set') return setDiffers(input, step, differs);
      if (step.kind !== 'do') return differs(`is a ${step.kind} step, not a block`);
      if (text(input.target) !== step.actor || text(input.procedure) !== step.action)
        return differs(`is the ${step.actor}'s ${step.action} block, with target ${step.actor}`);
      const given = [...pairs(input.arguments), ...pairs(input.details)];
      const twice = givenTwice(given);
      if (twice !== undefined)
        return differs(`has each setting once, and this gives ${twice} more than once`);
      const target = targetOf(step);
      if (target !== '' && !given.some((g) => g.value === target))
        return differs(`acts on the ${target}: give ${target} as the block's object`);
      const missing = step.details.find(
        (d) =>
          !given.some(
            (g) =>
              g.name === d.name &&
              (g.value === d.value ||
                (d.value.includes(',') && listText(g.value) === listText(d.value))),
          ),
      );
      if (missing) return differs(`sets ${missing.name} to ${missing.value}`);
      if (text(input.line) !== step.line)
        return differs(step.line === '' ? 'says no script line' : `says script line ${step.line}`);
      return null;
    }
    case 'insert_control': {
      // `next` is the step after this one at its own level: after a repeat, after all it holds.
      // A step's own blocks are a do together and a count, and no other (section 6.10).
      const kind = text(input.kind);
      if (isDecision(step)) {
        if (!asks(step) || kind !== 'if') return differs(DECISION_BUILDS(step));
        return conditionDiffers((input.condition ?? {}) as Input, step, differs);
      }
      const grouped = step.together || next?.together === true;
      if (kind === 'doTogether' && grouped) return null;
      if (kind === 'count' && step.repeat > 1 && input.count === step.repeat) return null;
      if (kind === 'count' && step.repeat > 1) return differs(`repeats ${step.repeat} times`);
      if (kind === 'doInOrder') return differs('needs no do in order: its blocks go side by side');
      return differs(
        grouped || step.repeat > 1
          ? `needs a ${step.repeat > 1 ? 'count' : 'doTogether'} block`
          : 'runs on its own, after the step before it',
      );
    }
    case 'add_variable':
      if (step.kind !== 'variable') return wrong;
      return text(input.name) === step.action &&
        step.details.every((d) => input[d.name] === d.value) &&
        // What the step doesn't say isn't built either.
        (text(input.for) === 'film') === forFilm(step) &&
        (input.shown === undefined || step.details.some((d) => d.name === 'shown'))
        ? null
        : differs(
            `makes the variable ${step.action}: ${step.details.map((d) => `${d.name} "${d.value}"`).join(', ')}`,
          );
    case 'add_event_listener':
      if (step.kind !== 'when' || text(input.event) !== step.action) return wrong;
      return eventDiffers(input, step, differs, isObject);
    case 'add_model':
      if (
        step.kind !== 'add' ||
        text(input.backstage_item) !== step.action ||
        text(input.name) !== step.actor
      )
        return wrong;
      return addDiffers(input, step, differs);
    case 'set_property': {
      if (step.kind !== 'change') return wrong;
      if (text(input.object) !== step.actor || text(input.property) !== step.action) return wrong;
      const value = changeValue(step);
      if (value === undefined) return differs('gives no value to set');
      return value === text(input.value) ? null : wrong;
    }
    case 'stage_scene':
      return step.kind === 'stage' && text(input.scene) === step.action ? null : wrong;
    default:
      return wrong;
  }
}

/** Why a set block doesn't do what its step says, or null (section 6.13). */
function setDiffers(
  input: Input,
  step: PlanStep,
  differs: (what: string) => string,
): string | null {
  const name = inBraces(step.action);
  if (text(input.target) !== name || text(input.procedure) !== 'set')
    return differs(`sets a variable: build it with target ${name} and procedure set`);
  const values = [...pairs(input.arguments), ...pairs(input.details)];
  return values.length === step.details.length &&
    step.details.every((d) => values.some((v) => v.name === d.name && v.value === d.value))
    ? null
    : differs(
        `has the arguments ${step.details.map((d) => `${d.name} "${d.value}"`).join(' and ')}`,
      );
}

/** How a decision is built (section 6.13), for a call that builds it another way. */
const DECISION_BUILDS = (step: PlanStep) =>
  asks(step)
    ? 'asks a question: build it as an if block, then the steps inside it in its then'
    : 'builds no block of its own: build the steps inside it in the else of the if block before it';

/**
 * Why an if block doesn't ask its step's question, or null (section 6.13): the same one of the same
 * object, about the same things, with the same answer. `is` is "true" where it's left out.
 */
function conditionDiffers(
  condition: Input,
  step: PlanStep,
  differs: (what: string) => string,
): string | null {
  if (text(condition.target) !== step.actor || text(condition.function) !== step.action)
    return differs(`asks ${step.action === '' ? 'about' : `${step.action} of`} ${step.actor}`);
  const setting = (name: string) => step.details.find((d) => d.name === name)?.value;
  const is = setting('is') ?? 'true';
  if ((text(condition.is) || 'true') !== is) return differs(`needs is to be ${is}`);
  const value = setting('value') ?? '';
  if (text(condition.value) !== value) return differs(`compares with "${value}": give it as value`);
  const given = pairs(condition.arguments);
  const target = targetOf(step);
  const shown = step.details.filter((d) => d.name !== 'is' && d.name !== 'value');
  if (target !== '' && !given.some((g) => g.value === target))
    return differs(`asks about the ${target}: give ${target} in the condition's arguments`);
  const missing = shown.find((d) => !given.some((g) => g.name === d.name && g.value === d.value));
  if (missing) return differs(`sets ${missing.name} to ${missing.value}`);
  const extra = given.find(
    (g) => g.value !== target && !shown.some((d) => d.name === g.name && d.value === g.value),
  );
  return extra ? differs(`has no ${extra.name} of ${extra.value}`) : null;
}

/**
 * Why an add doesn't start the model as its step shows, or null. A turn or a size the step
 * doesn't give is none, and the usual size.
 */
function addDiffers(
  input: Input,
  step: PlanStep,
  differs: (what: string) => string,
): string | null {
  const shown = (name: string) => step.details.find((d) => d.name === name)?.value;
  const near = (a: unknown, b: number) => typeof a === 'number' && Math.abs(a - b) < 1e-6;
  const position = shown('position');
  if (position !== undefined) {
    const at = (input.position ?? {}) as Input;
    const parts = position.split(',').map((p) => (p.trim() === '' ? NaN : Number(p)));
    if (parts.length !== 3 || !(['x', 'y', 'z'] as const).every((k, i) => near(at[k], parts[i]!)))
      return differs(`puts it at ${position}`);
  }
  for (const [name, usual] of [
    ['turn_degrees', 0],
    ['scale', 1],
  ] as const) {
    const given = shown(name);
    if (near(input[name] ?? usual, given === undefined ? usual : Number(given))) continue;
    return differs(given === undefined ? `gives it no ${name}` : `sets ${name} to ${given}`);
  }
  return null;
}

/**
 * Why a built-in's call has a value its step didn't show, or null (section 6.4). The step's
 * details give each value; its target is the block's object, not just any value the call holds;
 * its line is the block's words. A block with no object of its own can take the target in a
 * detail, such as whose view it moves by.
 */
export function unplanned(
  step: PlanStep,
  params: readonly ParamDef[],
  given: readonly NameValue[],
): string | null {
  const target = targetOf(step);
  const actsOn = (name: string) =>
    params.some((p) => p.name === name && classOfType(p.type) !== null);
  const carried = !params.some((p) => classOfType(p.type) !== null);
  for (const { name, value } of given) {
    if (step.details.some((d) => d.name === name)) continue;
    if (target !== '' && value === target && (actsOn(name) || carried)) continue;
    if (name === 'text' && step.line !== '' && params.some((p) => p.name === name)) continue;
    const what =
      target !== '' && actsOn(name)
        ? `acts on the ${target}: give ${target} as ${name}`
        : `has no ${name}`;
    return `Step "${step.words}" ${what}. Build exactly the agreed step.`;
  }
  return null;
}

/**
 * Why a listener isn't the event its step showed, or null (section 6.4). Its lists are read as
 * the runner uses them: objects first, and other_objects only for an event with two. It's about
 * only the objects the step names, no list an event needs is empty, and a pair has every one
 * named. Its number is the step's.
 */
function eventDiffers(
  input: Input,
  step: PlanStep,
  differs: (what: string) => string,
  isObject: (name: string) => boolean,
): string | null {
  const event = findEvent(step.action);
  if (!event) return null;
  if (event.args.some((a) => a.type === 'Number')) {
    const shown = stepNumber(step);
    if (shown === null) return differs('gives no number for the event');
    if (input.number !== shown) return differs(`gives ${shown} as the number`);
  }
  const { lists, needed, single } = eventObjects(event);
  const namesIn = (list: unknown) => (Array.isArray(list) ? (list as string[]) : []);
  const objects = namesIn(input.objects);
  const others = namesIn(input.other_objects);
  if (lists < 2 && others.length > 0)
    return differs('has no second group: give its objects in objects, and other_objects empty');
  if (lists === 0) return null;
  const named = eventNames(step, isObject);
  const built = [...objects, ...others];
  const other = built.find((name) => !named.includes(name));
  if (other !== undefined) return differs(`doesn't name ${other}`);
  const about = `is about ${named.join(', ') || 'no object'}`;
  if (objects.length === 0 && (needed > 0 || named.length > 0)) return differs(about);
  if (single && objects.length !== 1) return differs('takes one object, in objects');
  if (needed === 2) {
    if (others.length === 0)
      return differs('has two groups: give one in objects and the other in other_objects');
    if (named.some((name) => !built.includes(name))) return differs(about);
    const [first, second] = eventGroups(step, event);
    if (oneWay(event) && !(same(objects, first!) && same(others, second!)))
      return differs(
        `is about ${first!.join(', ')} dropped on ${second!.join(', ')}: give what's dropped in objects, and what it's dropped on in other_objects`,
      );
  } else if (event.from === 'drag' && !same(objects, named)) return differs(about);
  return null;
}

/**
 * Whether a listener is the event a when step describes, for Plan only's ticks (sections 6.6 and
 * 6.10): its objects are the ones the step names, its number is the step's, and each setting the
 * step gives is the listener's, or its default. `names` reads a field's name by its id.
 */
export function listenerFits(
  step: PlanStep,
  listener: ListenerDecl,
  names: ReadonlyMap<string, string>,
  isObject: (name: string) => boolean,
): boolean {
  if (listener.event !== step.action) return false;
  const event = findEvent(step.action);
  if (!event) return false;
  const objectsIn = (e: Expression | undefined): string[] => {
    if (!e) return [];
    if (e.kind === 'arrayOf') return e.items.flatMap(objectsIn);
    if (e.kind === 'fieldRef') return [names.get(e.field) ?? ''];
    return [];
  };
  const { lists, needed } = eventObjects(event);
  if (lists > 0) {
    const named = eventNames(step, isObject);
    const built = [
      ...objectArgs(event).flatMap((a) => objectsIn(listener.args[a.name])),
      ...objectsIn(listener.details.setOfVisuals),
    ];
    if (built.some((name) => !named.includes(name))) return false;
    if (named.length > 0 && built.length === 0) return false;
    if (needed === 2 && named.some((name) => !built.includes(name))) return false;
    if (event.from === 'drag' || oneWay(event)) {
      const lists = objectArgs(event);
      const groups = eventGroups(step, event);
      if (!lists.every((a, i) => same(objectsIn(listener.args[a.name]), groups[i]!))) return false;
    }
  }
  for (const arg of event.args.filter((a) => a.type === 'Number')) {
    const given = listener.args[arg.name];
    const value = given && 'value' in given ? Number(given.value) : NaN;
    if (value !== stepNumber(step)) return false;
  }
  const choice = choiceArg(event);
  if (choice) {
    const built = listener.args[choice.name];
    if (built?.kind !== 'enum' || built.value !== given(step, choice.name)) return false;
  }
  // The keys a step gives are the listener's, as one set, in any order. A listener without keys
  // runs for every key, so it isn't for space; keys a step doesn't give aren't asked for (6.10).
  const keys = keyed(event) ? stepKeys(step) : null;
  if (keys) {
    const set = listener.details['keys'];
    const built =
      set?.kind === 'arrayOf' ? set.items.flatMap((k) => (k.kind === 'enum' ? [k.value] : [])) : [];
    if (built.length !== keys.length || keys.some((k) => !built.includes(k))) return false;
  }
  for (const d of step.details) {
    if (!eventSettings(event).includes(d.name) || d.name === 'keys') continue;
    const set = listener.details[d.name];
    const value = set && 'value' in set ? set.value : (eventDefault(event.name, d.name) ?? '');
    const same = set?.kind === 'number' ? value === Number(d.value) : String(value) === d.value;
    if (!same) return false;
  }
  return true;
}
