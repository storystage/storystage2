/**
 * What every form in Change step is made of (spec 04 sections 6.9 and 6.13): the choices the panel
 * gives for one place in the plan, a setting's control, and the values a setting starts from.
 */
import {
  bracedName,
  namesFor,
  splitJoint,
  type PlanStep,
  type StepBlock,
  type StepInput,
  type StepName,
  type StepQuestion,
} from '@storystage/prompter';
import { jointWord, skeletonOf } from '@storystage/backstage';
import {
  enumValues,
  isEnumName,
  type JointName,
  type StoryClass,
  type TypeName,
} from '@storystage/story-api';
import { arrowOf, splitWords, word } from '@storystage/story-api/editing';
import { Button } from '@storystage/ui';
import { useId } from 'react';
import { SpokenField } from '../speech/SpokenField.tsx';
import { words } from '../strings.ts';

/** What a step is edited against beyond what the panel gives: the scene's script lines. */
export interface StepWorld {
  /** The scene's script lines, in order, with their words. */
  readonly lines: readonly { readonly id: string; readonly words: string }[];
  /**
   * An object's class, for a joint's words ("penguin’s mouth" for `penguin.jaw`, from its joint
   * map, as the editors word it). Without it, or for one it doesn't know, the id is split.
   */
  readonly classOf?: (name: string) => StoryClass | null;
}

/** What the panel gives for one place in the plan (spec 04 section 6.9, "The studio's half"). */
export interface StepChoices {
  /** Who can do a step there: `this`, the scene's objects and those earlier steps add. */
  readonly actors: readonly string[];
  /** Every block a `do` step of that actor's can use there, the learner's own first. */
  readonly blocks: (actor: string) => readonly StepBlock[];
  /** Who and what a question can be about there (spec 04 section 6.13). */
  readonly questionActors: readonly string[];
  /** What can be asked of one of them. */
  readonly questions: (actor: string) => readonly StepQuestion[];
  /** The variables there, and what its event gives, as names in braces with their words. */
  readonly names: readonly StepName[];
  /** Whether the film is interactive, so somebody can answer a question and see a score. */
  readonly hasViewer: boolean;
}

export type Detail = PlanStep['details'][number];

/** One setting the editor shows: a block's input or an optional detail the step has. */
export interface Shown {
  readonly name: string;
  readonly words: string;
  readonly type: TypeName | null;
  readonly objects: readonly string[] | null;
  /** Whether it edits the step's target, not one of its details. */
  readonly isTarget?: boolean;
  /** Whether only a fixed value will do: no variable, nor anything an event gives. */
  readonly fixed?: boolean;
  /** A line of help under the field. */
  readonly help?: string;
  /** For a list: whether it says to choose while the value isn't one of its own. */
  readonly choose?: boolean;
}

/** A first value for a setting a block needs, as `propose_plan` would write it. */
export function startValue(input: Pick<StepInput, 'type' | 'objects' | 'start'>): string {
  if (input.start !== undefined) return input.start;
  if (input.objects) return input.objects.find((n) => n !== 'this') ?? input.objects[0] ?? '';
  const { type } = input;
  if (!type) return '';
  if (isEnumName(type)) return enumValues(type)[0] ?? '';
  if (type === 'Number' || type === 'WholeNumber') return '1';
  if (type === 'Boolean') return 'true';
  return '';
}

/** Whether a step's field fills this input, as the plan check reads it (spec 04 section 6.3). */
const filledByStep = (
  input: StepInput,
  before: readonly Detail[],
  step: Pick<PlanStep, 'line' | 'target'>,
) =>
  !before.some((d) => d.name === input.name) &&
  ((input.filledBy === 'line' && step.line !== '') ||
    (input.filledBy === 'target' && step.target !== ''));

/**
 * The block's inputs as details, keeping any value the step already had, then the optional
 * details it had that this block takes too. An input the step's line or target fills is left to
 * them; a block of the learner's takes no optional details.
 */
export function settingsFor(
  block: StepBlock | undefined,
  before: readonly Detail[],
  step: Pick<PlanStep, 'line' | 'target'>,
): Detail[] {
  if (!block) return [...before];
  const inputs = block.inputs
    .filter((i) => !filledByStep(i, before, step))
    .map((i) => ({
      name: i.name,
      value: before.find((d) => d.name === i.name)?.value ?? startValue(i),
    }));
  const extra = before.filter(
    (d) => !block.inputs.some((i) => i.name === d.name) && block.details.includes(d.name),
  );
  return [...inputs, ...extra];
}

/**
 * The target a step keeps with this block: its own when an input of the block is filled by it,
 * else none, so a step moved to a block that acts on nothing doesn't keep "on the fox".
 */
export const targetFor = (
  block: StepBlock | undefined,
  details: readonly Detail[],
  target: string,
) =>
  block?.inputs.some((i) => i.filledBy === 'target' && !details.some((d) => d.name === i.name))
    ? target
    : '';

/**
 * Who or what, in the editors' words: the scene, an object's name, or an object's joint
 * (`penguin.head`, spec 04 section 6.11) as "penguin’s head", by its class's joint map. A name in
 * braces has its own words: "score", or "the one clicked" (section 6.13).
 */
export const objectWords = (
  name: string,
  world?: StepWorld,
  names: readonly StepName[] = [],
): string => {
  if (name === 'this' || name === 'scene') return word('words.scene');
  const named = bracedName(name);
  if (named !== null) return names.find((n) => n.value === name)?.words ?? named;
  const joint = splitJoint(name);
  if (!joint) return name;
  const cls = world?.classOf?.(joint.object);
  const skeleton = cls ? skeletonOf(cls) : null;
  return words.t('prompter.step.joint', {
    object: joint.object,
    joint: skeleton ? jointWord(skeleton, joint.joint as JointName) : splitWords(joint.joint),
  });
};

/** An actor the step's place offers, or a joint of one (the panel lists objects only). */
export const offered = (actors: readonly string[], name: string) =>
  actors.includes(name) || actors.includes(splitJoint(name)?.object ?? '');

/** The names to choose from, with the one the step has kept even when it no longer fits. */
export const withCurrent = (names: readonly string[], current: string) =>
  current === '' || names.includes(current) ? names : [current, ...names];

/** One setting's control: the block's own choices for its type, and the names that fit it. */
export function Setting({
  shown,
  value,
  onChange,
  names = [],
}: {
  shown: Shown;
  value: string;
  onChange: (value: string) => void;
  /** The names in braces in scope at the step (spec 04 section 6.13). */
  names?: readonly StepName[];
}) {
  const id = useId();
  const { type, objects } = shown;
  const fitting = type && !shown.fixed ? namesFor(type, names) : [];
  const help = shown.help && (
    <p className="pm-field-note" id={`${id}-help`}>
      {shown.help}
    </p>
  );
  let control;
  const select = (options: readonly (readonly [string, string])[]) => (
    <select id={id} className="pm-select" value={value} onChange={(e) => onChange(e.target.value)}>
      {[
        ...options,
        ...fitting.map((n) => [n.value, n.words] as const),
        // A name that's gone stays chosen until it's changed; the check says why it can't be used.
        ...(bracedName(value) !== null &&
        !fitting.some((n) => n.value === value) &&
        !options.some(([v]) => v === value)
          ? [
              [
                value,
                words.t('prompter.step.missingBlock', {
                  name: objectWords(value, undefined, names),
                }),
              ] as const,
            ]
          : []),
      ].map(([v, text]) => (
        <option key={v} value={v}>
          {text}
        </option>
      ))}
    </select>
  );
  if (objects) {
    control = select(
      withCurrent(objects, bracedName(value) === null ? value : '').map(
        (n) => [n, objectWords(n)] as const,
      ),
    );
  } else if (type && isEnumName(type)) {
    control = select([
      // Nothing chosen yet, or one there isn't: said, not shown as the first (S5's review).
      ...(shown.choose && !enumValues(type).includes(value)
        ? [[value, words.t('prompter.step.choose')] as const]
        : []),
      ...enumValues(type).map(
        (v) =>
          [v, [arrowOf(type, v), word(`value.${type}.${v}`)].filter(Boolean).join(' ')] as const,
      ),
    ]);
  } else if (type === 'Boolean') {
    control = select([
      ['true', word('words.true')],
      ['false', word('words.false')],
    ]);
  } else if (!type || type === 'Text') {
    // Words, with Talk to type's mic where it's offered (spec 06 section 1: plan steps are among
    // the fields a learner can dictate into). Only words: a colour code, a clip's or a sound's
    // name is a reference, typed as before (S7's review). One step editor is open at a time, so
    // the setting's name is enough to name the take's field.
    return (
      <div className="pm-field" data-text>
        <SpokenField
          field={`prompter.step.${shown.name}`}
          label={shown.words}
          {...(shown.help ? { description: shown.help } : {})}
          value={value}
          maxLength={300}
          onChange={onChange}
        />
        {/* Each name that can go among the words, put at their end, so nobody types braces. */}
        {fitting.length > 0 && (
          <div
            className="pm-field-names"
            role="group"
            aria-label={words.t('prompter.step.putInName', { setting: shown.words })}
          >
            <span aria-hidden="true">{words.t('prompter.step.putIn')}</span>
            {fitting.map((n) => (
              <Button
                key={n.value}
                variant="secondary"
                onPress={() => onChange(`${value}${/\S$/.test(value) ? ' ' : ''}${n.value}`)}
              >
                {n.words}
              </Button>
            ))}
          </div>
        )}
      </div>
    );
  } else {
    const number = type === 'Number' || type === 'WholeNumber';
    const isNamed = bracedName(value) !== null;
    const input = (label?: string) => (
      <input
        {...(label ? { 'aria-label': label } : { id })}
        {...(shown.help ? { 'aria-describedby': `${id}-help` } : {})}
        className="pm-input"
        type={number ? 'number' : 'text'}
        {...(number ? { step: type === 'WholeNumber' ? 1 : 'any' } : {})}
        value={value}
        maxLength={300}
        onChange={(e) => onChange(e.target.value)}
      />
    );
    // A number is typed, or a name picked from a list (spec 04 section 6.13).
    if (number && (fitting.length > 0 || isNamed)) {
      const typed = words.t('prompter.step.typed');
      return (
        <div className="pm-field" data-typed>
          <label htmlFor={id}>{shown.words}</label>
          <select
            id={id}
            className="pm-select"
            value={isNamed ? value : ''}
            onChange={(e) => onChange(e.target.value || startValue({ type, objects: null }))}
          >
            <option value="">{typed}</option>
            {isNamed && !fitting.some((n) => n.value === value) && (
              <option value={value}>
                {words.t('prompter.step.missingBlock', {
                  name: objectWords(value, undefined, names),
                })}
              </option>
            )}
            {fitting.map((n) => (
              <option key={n.value} value={n.value}>
                {n.words}
              </option>
            ))}
          </select>
          {!isNamed && input(words.t('prompter.step.typedName', { setting: shown.words }))}
          {!isNamed && help}
        </div>
      );
    }
    control = input();
  }
  return (
    <div className="pm-field">
      <label htmlFor={id}>{shown.words}</label>
      {control}
      {help}
    </div>
  );
}

/**
 * A number left empty keeps the value it had, or the block's first, so the step's words and its
 * build never read "move forward ." (S7, #519).
 */
export function filledNumber(d: Detail, type: TypeName | null, before: readonly Detail[]): Detail {
  if ((type !== 'Number' && type !== 'WholeNumber') || d.value.trim() !== '') return d;
  const was = before.find((b) => b.name === d.name)?.value ?? '';
  // Not a name it had: the learner has just said they'd type a number.
  return { ...d, value: was.trim() !== '' && bracedName(was) === null ? was : '1' };
}

/** A detail's value set, added at the end when the step hasn't got it. */
export const withDetail = (details: readonly Detail[], name: string, value: string): Detail[] =>
  details.some((d) => d.name === name)
    ? details.map((d) => (d.name === name ? { ...d, value } : d))
    : [...details, { name, value }];

/** A number as typed, as a whole number from `min` to `max`; `min` when it isn't one. */
export const clamp = (typed: string, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.round(Number(typed)) || min));
