/**
 * What the panel's step editor offers for decisions, variables and what an event gives
 * (`docs/spec/04-prompter.md` section 6.13), beside `stepBlocks` and `stepActors` (6.9): who a
 * question can be about, what can be asked, how its answer is compared, and the names in braces a
 * step can use. Each follows the plan check, so a step made from the menus is one it passes.
 */
import { COMPARE_OPS } from '@storystage/ast';
import {
  canAct,
  classOfType,
  entriesOf,
  isOffered,
  type FunctionEntry,
  type TypeName,
} from '@storystage/story-api';
import { bracedName, canStandFor, inBraces, isNumeric, isVariableType } from './names.ts';
import type { VariableType } from './names.ts';
import type { Stage } from './plan-stage.ts';
import { notOffered } from './plans.ts';
import { inputsOf, type StepInput } from './step-blocks.ts';
import { COMPARED, IGNORING_CAPITALS, SAME_ONE } from './step-words.ts';
import { asksYesOrNo, isViewerQuestion } from './viewer.ts';
import {
  answerType,
  classOn,
  nameWords,
  namesOn,
  shortWords,
  type CompareOp,
} from './variables.ts';
import { splitJoint } from './values.ts';

/** A name in braces a step can use where it stands: a variable, or what its event gives. */
export interface StepName {
  /** As a step gives it: `{score}`. */
  readonly value: string;
  /** As the learner reads it: "score", or "the number pressed". */
  readonly words: string;
  readonly type: TypeName;
  readonly from: 'variable' | 'event';
  /** Whether it can do a step: someone an event gives. `stepActors` leaves these out. */
  readonly acts: boolean;
  /** What its values mean, for a menu with room to say (D's words), or null. */
  readonly help: string | null;
}

const HELP: Readonly<Record<string, string>> = {
  x: 'From 0 at the left to 1 at the right. The middle is 0.5.',
  y: 'From 0 at the bottom to 1 at the top. The middle is 0.5.',
};

const stepBlocksOf = (actor: string, stage: Stage): number => {
  const cls = classOn(stage, actor);
  return cls && canAct(cls) ? entriesOf(cls).filter((e) => e.kind === 'procedure').length : 0;
};

/** The names in scope: what the step's event gives, then the film's and the scene's variables. */
export const stepNames = (stage: Stage): StepName[] => {
  const all = (from: StepName['from'], names: ReadonlyMap<string, TypeName>) =>
    [...names].map(([name, type]) => ({
      value: inBraces(name),
      words: nameWords(inBraces(name), stage),
      type,
      from,
      acts: stepBlocksOf(inBraces(name), stage) > 0,
      help: from === 'event' ? (HELP[name] ?? null) : null,
    }));
  // A variable named as the event's value is hidden by it, and the plan check asks for a rename.
  const given = new Set([...stage.given.keys()].map((n) => n.toLowerCase()));
  const variables = [...stage.variables].filter(([n]) => !given.has(n.toLowerCase()));
  return [...all('event', stage.given), ...all('variable', new Map(variables))];
};

/** The names a setting of this type can take. Words take them among other words. */
export const namesFor = (type: TypeName, names: readonly StepName[]): StepName[] =>
  names.filter((n) => canStandFor(n.type, type));

/** What a question's answer is: how it's compared, or `someone` for one compared with somebody. */
export type StepAnswer = VariableType | 'someone';

export interface StepQuestion {
  /** The step's `action`: "" for a question about a name's own value. */
  readonly name: string;
  /** Its short words: "is facing", "distance to"; "" for a name's own value. */
  readonly words: string;
  readonly inputs: readonly StepInput[];
  readonly answer: StepAnswer;
  /**
   * Something better has replaced its block (`isOffered`), so it isn't offered. A plan made before
   * may ask it, and Change step still shows it there.
   */
  readonly replaced?: true;
}

/** A question's settings, without `actor` among their objects: nobody is asked about themselves. */
const others = (inputs: readonly StepInput[], actor: string): StepInput[] =>
  inputs.map((i) => (i.objects ? { ...i, objects: i.objects.filter((o) => o !== actor) } : i));

/** What can be asked of `actor`, an object, one of its joints or a name in braces. */
export function stepQuestions(actor: string, stage: Stage, interactive: boolean): StepQuestion[] {
  const own: StepQuestion[] = [];
  const name = bracedName(actor);
  if (name !== null) {
    const type = namesOn(stage)(name);
    const answer = type === undefined ? null : classOfType(type) ? 'someone' : answerType(type);
    if (answer !== null) own.push({ name: '', words: '', inputs: [], answer });
  }
  const cls = splitJoint(actor) ? 'Joint' : classOn(stage, actor);
  if (!cls || !canAct(cls)) return own;
  const asked = entriesOf(cls).flatMap((entry) => {
    // Only what the plan check takes: no question to the viewer in a linear film.
    if (entry.kind !== 'function' || notOffered(entry, interactive) !== null) return [];
    // Any other answer of the viewer's is kept in a variable first, by a set step.
    if (isViewerQuestion(entry.name) && !asksYesOrNo(entry.name)) return [];
    const answer = answerType((entry as FunctionEntry).returns);
    return answer === null
      ? []
      : [
          {
            name: entry.name,
            words: shortWords(entry),
            inputs: others(inputsOf(entry, stage), actor),
            answer,
            ...(isOffered(entry) ? {} : { replaced: true as const }),
          },
        ];
  });
  return [...own, ...asked];
}

/** Who and what a question can be about: the scene, its objects, and the names it can ask about. */
export const questionActors = (stage: Stage, interactive: boolean): string[] =>
  [...stage.objects.keys(), ...stepNames(stage).map((n) => n.value)].filter(
    (actor) => stepQuestions(actor, stage, interactive).length > 0,
  );

/** One way to compare an answer: a step's `is`, and its words. True and false need no `value`. */
export interface StepComparison {
  readonly is: string;
  readonly words: string;
}

/** The ways an answer can be compared. */
export function comparisonsFor(answer: StepAnswer): StepComparison[] {
  if (answer === 'Boolean') return ['true', 'false'].map((is) => ({ is, words: is }));
  const sizes = isVariableType(answer) && isNumeric(answer);
  const fits = (op: CompareOp) =>
    // Only words have capitals to ignore.
    op === 'sameWord' ? answer === 'Text' : sizes || op === 'equal' || op === 'notEqual';
  return COMPARE_OPS.filter(fits).map((is) => ({
    is,
    words:
      (answer === 'someone' ? SAME_ONE[is] : undefined) ??
      `${COMPARED[is]}${is === 'sameWord' ? IGNORING_CAPITALS : ''}`,
  }));
}
