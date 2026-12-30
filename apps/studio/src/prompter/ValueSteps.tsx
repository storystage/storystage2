/**
 * Changing a decision or a variable's step (spec 04 section 6.13): an “If” or an “Otherwise” and its
 * question, a variable, and setting one. Plain lists, as the rest of Change step, from what
 * the panel says fits there (`questionActors`, `stepQuestions`, `stepNames`), so a step made here is
 * one the plan check passes. Nobody types braces: a name is picked, and its words are shown.
 */
import {
  VARIABLE_TYPES,
  bracedName,
  choicesOf,
  comparisonsFor,
  inBraces,
  setForm,
  type PlanStep,
  type SetForm,
  type StepAnswer,
  type StepBlock,
  type StepName,
  type StepQuestion,
  type VariableType,
} from '@storystage/prompter';
import { CHOICES, isViewerQuestion } from '@storystage/story-api';
import { Checkbox } from '@storystage/ui';
import { useId, type ReactNode } from 'react';
import { SpokenField } from '../speech/SpokenField.tsx';
import { words, type WordKey } from '../strings.ts';
import {
  Setting,
  objectWords,
  offered,
  settingsFor,
  withDetail,
  type Detail,
  type StepChoices,
  type StepWorld,
} from './stepSettings.tsx';

interface FieldsProps {
  readonly draft: PlanStep;
  readonly set: (change: Partial<PlanStep>) => void;
  readonly choices: StepChoices;
}

const valueOf = (step: PlanStep, name: string) =>
  step.details.find((d) => d.name === name)?.value ?? '';

/** A list with its name, as every choice in Change step is. */
function Choice({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="pm-field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        className="pm-select"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {children}
      </select>
    </div>
  );
}

// ---- A question ---------------------------------------------------------------------------------

/** A question as the settings' helpers read a block. */
const asBlock = (question: StepQuestion): StepBlock => ({
  name: question.name,
  words: question.words,
  own: false,
  inputs: question.inputs,
  details: [],
});

const NUMERIC: readonly StepAnswer[] = ['Number', 'WholeNumber'];

/** The names an answer can be compared with: the same kind of value, and never itself. */
export const comparedNames = (answer: StepAnswer, actor: string, names: readonly StepName[]) =>
  names.filter(
    (n) =>
      n.value !== actor &&
      (answer === 'someone'
        ? n.acts
        : answer === 'Boolean'
          ? false
          : NUMERIC.includes(answer)
            ? (NUMERIC as readonly string[]).includes(n.type)
            : n.type === answer),
  );

/** Somebody to compare with: the scene's objects, without the scene or whoever is asked about. */
const others = (choices: StepChoices, actor: string) =>
  choices.actors.filter((n) => n !== 'this' && n !== actor);

/** What a question is about beside who: the step's target, or the detail that names it. */
const targetIn = (step: PlanStep, name: string | undefined) =>
  step.target || (name === undefined ? '' : valueOf(step, name));

/** Whether a value the step had still suits this kind of answer. */
function suits(value: string, answer: StepAnswer, actor: string, choices: StepChoices): boolean {
  if (bracedName(value) !== null)
    return comparedNames(answer, actor, choices.names).some((n) => n.value === value);
  if (answer === 'someone') return others(choices, actor).includes(value);
  return !NUMERIC.includes(answer) || (value.trim() !== '' && Number.isFinite(Number(value)));
}

/**
 * The step asking `question` of `actor`, keeping each value it had that still fits, so a change of
 * mind about who it's about doesn't lose the rest.
 */
export function asking(
  step: PlanStep,
  actor: string,
  question: StepQuestion,
  choices: StepChoices,
): Partial<PlanStep> {
  const target = question.inputs.find((i) => i.filledBy === 'target');
  const fits = target?.objects ?? [];
  const onto = targetIn(step, target?.name);
  const named = choices.names.some((n) => n.value === onto && n.acts && n.value !== actor);
  const { answer } = question;
  const ways = comparisonsFor(answer);
  const is = ways.find((w) => w.is === valueOf(step, 'is')) ?? ways[0]!;
  const before = step.details.filter(
    (d) => d.name !== 'is' && d.name !== 'value' && d.name !== target?.name,
  );
  const had = step.details.find((d) => d.name === 'value')?.value;
  const start =
    answer === 'someone' ? (others(choices, actor)[0] ?? '') : answer === 'Text' ? '' : '0';
  return {
    actor,
    action: question.name,
    target: !target ? '' : named || fits.includes(onto) ? onto : (fits[0] ?? ''),
    details: [
      ...settingsFor(asBlock(question), before, { line: '', target: 'filled' }),
      { name: 'is', value: is.is },
      ...(answer === 'Boolean'
        ? []
        : [
            {
              name: 'value',
              value: had !== undefined && suits(had, answer, actor, choices) ? had : start,
            },
          ]),
    ],
  };
}

/** The question a step asks now, if it can still be asked there. */
const askedBy = (step: PlanStep, choices: StepChoices): StepQuestion | null =>
  step.actor === ''
    ? null
    : (choices.questions(step.actor).find((q) => q.name === step.action) ?? null);

/** The type of each of a decision's settings, for a number left empty. */
export function questionTypes(step: PlanStep, choices: StepChoices) {
  const question = askedBy(step, choices);
  return (name: string) =>
    name === 'value'
      ? question && NUMERIC.includes(question.answer)
        ? ('Number' as const)
        : null
      : (question?.inputs.find((i) => i.name === name)?.type ?? null);
}

/**
 * An “If”'s question, or an “Otherwise, if”'s: who or what, what's asked, and the answer it wants.
 * An “Otherwise” can also have none (`canBePlain`), as the last of its chain.
 */
export function QuestionFields({
  draft,
  set,
  choices,
  world,
  canBePlain,
}: FieldsProps & { world: StepWorld; canBePlain: boolean }) {
  // One whose block has been replaced shows only in a step that asks it already.
  const canAsk = (actor: string) =>
    choices.questions(actor).filter((q) => !q.replaced || q.name === draft.action);
  const questions = draft.actor === '' ? [] : canAsk(draft.actor);
  const question = askedBy(draft, choices);
  const isPlain = draft.kind === 'otherwise' && draft.actor === '' && draft.action === '';
  const { names } = choices;
  const here = choices.questionActors;
  const isListed = here.includes(draft.actor);
  const group = (label: WordKey, actors: readonly string[]) =>
    actors.length > 0 && (
      <optgroup label={words.t(label)}>
        {actors.map((n) => (
          <option key={n} value={n}>
            {objectWords(n, world, names)}
          </option>
        ))}
      </optgroup>
    );
  const from = (kind: StepName['from']) =>
    names.filter((n) => n.from === kind && here.includes(n.value)).map((n) => n.value);
  const questionWords = (q: StepQuestion) =>
    q.name === '' ? words.t('prompter.step.itself') : q.words;
  const changeDetail = (name: string) => (value: string) =>
    set({ details: withDetail(draft.details, name, value) });
  const target = question?.inputs.find((i) => i.filledBy === 'target');
  const settings = question?.inputs.filter((i) => i !== target) ?? [];

  return (
    <>
      <Choice
        label={words.t('prompter.step.whoOrWhat')}
        value={draft.actor}
        onChange={(actor) => {
          const can = canAsk(actor);
          const keep = can.find((q) => q.name === draft.action) ?? can[0];
          if (keep) set(asking(draft, actor, keep, choices));
        }}
      >
        {!isListed && (
          <option value={draft.actor}>
            {draft.actor === ''
              ? words.t('prompter.step.choose')
              : offered(here, draft.actor)
                ? objectWords(draft.actor, world, names)
                : words.t('prompter.step.notHere', {
                    name: objectWords(draft.actor, world, names),
                  })}
          </option>
        )}
        {group(
          'prompter.step.objects',
          here.filter((n) => bracedName(n) === null),
        )}
        {group('prompter.step.variables', from('variable'))}
        {group('prompter.step.fromEvent', from('event'))}
      </Choice>
      {/* A name with only its value to ask about needs no list. */}
      {(questions.length > 1 || canBePlain || isPlain || question === null) && (
        <Choice
          label={words.t('prompter.step.question')}
          value={isPlain ? NO_QUESTION : draft.action}
          onChange={(name) => {
            if (name === NO_QUESTION)
              return set({ actor: '', action: '', target: '', details: [] });
            const next = questions.find((q) => q.name === name);
            if (next) set(asking(draft, draft.actor, next, choices));
          }}
        >
          {(canBePlain || isPlain) && (
            <option value={NO_QUESTION}>{words.t('prompter.step.noQuestion')}</option>
          )}
          {!isPlain && question === null && (
            <option value={draft.action}>
              {draft.action === ''
                ? words.t('prompter.step.choose')
                : words.t('prompter.step.missingBlock', { name: draft.action })}
            </option>
          )}
          {questions.map((q) => (
            <option key={q.name} value={q.name}>
              {questionWords(q)}
            </option>
          ))}
        </Choice>
      )}
      {target && (
        <Setting
          shown={{
            name: target.name,
            words: words.t('prompter.step.onWhat'),
            type: target.type,
            objects: target.objects,
          }}
          names={names.filter((n) => n.acts && n.value !== draft.actor)}
          value={targetIn(draft, target.name)}
          onChange={(value) =>
            set({ target: value, details: draft.details.filter((d) => d.name !== target.name) })
          }
        />
      )}
      {settings.map((i) => (
        <Setting
          key={i.name}
          shown={{
            name: i.name,
            words: isViewerQuestion(draft.action) ? words.t('prompter.step.ask') : i.words,
            type: i.type,
            objects: i.objects,
            ...(isViewerQuestion(draft.action)
              ? { help: words.t('production.question.about') }
              : {}),
          }}
          names={names}
          value={valueOf(draft, i.name)}
          onChange={changeDetail(i.name)}
        />
      ))}
      {question && (
        <Choice
          label={words.t(
            question.answer !== 'Boolean' || question.name === ''
              ? 'prompter.step.comparison'
              : 'prompter.step.yesOrNo',
          )}
          value={valueOf(draft, 'is') || comparisonsFor(question.answer)[0]!.is}
          onChange={changeDetail('is')}
        >
          {comparisonsFor(question.answer).map((c) => (
            <option key={c.is} value={c.is}>
              {question.answer === 'Boolean' && question.name !== ''
                ? words.t(c.is === 'true' ? 'prompter.step.yes' : 'prompter.step.no')
                : c.words}
            </option>
          ))}
        </Choice>
      )}
      {question && question.answer !== 'Boolean' && (
        <Setting
          shown={{
            name: 'value',
            words: words.t('prompter.step.compared'),
            // A whole number can be compared with any number.
            type:
              question.answer === 'someone'
                ? 'Thing'
                : NUMERIC.includes(question.answer)
                  ? 'Number'
                  : question.answer,
            objects: question.answer === 'someone' ? others(choices, draft.actor) : null,
          }}
          names={comparedNames(question.answer, draft.actor, names)}
          value={valueOf(draft, 'value')}
          onChange={changeDetail('value')}
        />
      )}
    </>
  );
}
const NO_QUESTION = '-';

// ---- Variables ----------------------------------------------------------------------------------

const isVariable = (type: string): type is VariableType =>
  (VARIABLE_TYPES as readonly string[]).includes(type);
const startOf = (type: string) => (type === 'Text' ? '' : type === 'Boolean' ? 'true' : '0');

/**
 * A `variable` step: its name, which scenes it's for, what it holds and what it starts as, and what
 * the viewer sees of it, as its own dialog asks.
 */
export function VariableFields({ draft, set, choices }: FieldsProps) {
  const type = valueOf(draft, 'type');
  const isShown = draft.details.some((d) => d.name === 'shown');
  const change = (name: string, value: string) =>
    set({ details: withDetail(draft.details, name, value) });
  return (
    <>
      <div className="pm-field" data-text>
        <SpokenField
          field="prompter.step.variable"
          label={words.t('production.newName')}
          description={words.t('production.sceneVariable.nameHint')}
          value={draft.action}
          maxLength={300}
          onChange={(action) => set({ action })}
        />
      </div>
      <Choice
        label={words.t('prompter.step.whichScenes')}
        value={valueOf(draft, 'for') || 'scene'}
        onChange={(next) => change('for', next)}
      >
        <option value="scene">{words.t('prompter.step.thisScene')}</option>
        <option value="film">{words.t('prompter.step.wholeFilm')}</option>
      </Choice>
      <Choice
        label={words.t('production.inputHoldsOnly')}
        value={type}
        onChange={(next) => {
          const had = valueOf(draft, 'value');
          const keeps =
            NUMERIC.includes(type as StepAnswer) && next === 'Number' && had.trim() !== '';
          set({
            details: [
              { name: 'type', value: next },
              { name: 'value', value: keeps ? had : startOf(next) },
              // Which scenes it's for, and what the viewer sees, are the same whatever it holds.
              ...draft.details.filter((d) => d.name !== 'type' && d.name !== 'value'),
            ],
          });
        }}
      >
        {!isVariable(type) && <option value={type}>{words.t('prompter.step.choose')}</option>}
        {VARIABLE_TYPES.map((t) => (
          <option key={t} value={t}>
            {words.t(`production.gives.${t}` as WordKey)}
          </option>
        ))}
      </Choice>
      {isVariable(type) && (
        <Setting
          shown={{
            name: 'value',
            words: words.t('production.sceneVariable.starts'),
            type,
            objects: null,
            fixed: true,
          }}
          value={valueOf(draft, 'value')}
          onChange={(value) => change('value', value)}
        />
      )}
      {/* Nobody sees a score in a linear film, but one a plan has can still be taken off. */}
      {(choices.hasViewer || isShown) && (
        <Checkbox
          isSelected={isShown}
          onChange={(on) =>
            on
              ? change('shown', '')
              : set({ details: draft.details.filter((d) => d.name !== 'shown') })
          }
        >
          {words.t('prompter.step.shown')}
        </Checkbox>
      )}
      {isShown && (
        <div className="pm-field" data-text>
          <SpokenField
            field="prompter.step.shown"
            label={words.t('prompter.step.shownWords')}
            description={words.t('prompter.step.shownHint')}
            value={valueOf(draft, 'shown')}
            maxLength={300}
            onChange={(value) => change('shown', value)}
          />
        </div>
      )}
    </>
  );
}

const FORM_WORDS: Readonly<Record<SetForm, WordKey>> = {
  to: 'prompter.step.setTo',
  by: 'prompter.step.setBy',
  random: 'prompter.step.setRandom',
  ask: 'prompter.step.setAsk',
};

/** What a `set` step starts from in each of its forms. */
export function formStart(form: SetForm, type: string): Detail[] {
  if (form === 'to') return [{ name: 'to', value: startOf(type) }];
  if (form === 'by') return [{ name: 'by', value: '1' }];
  // Only the learner can say what the viewer is asked.
  if (form === 'ask') return [{ name: 'ask', value: '' }];
  return [
    { name: 'lowest', value: '1' },
    { name: 'highest', value: '10' },
  ];
}

/**
 * Which forms a variable can take: only a number can be added to, or be a random one, and only an
 * interactive film has a viewer to ask.
 */
const formsFor = (type: string, hasViewer: boolean): readonly SetForm[] => [
  'to',
  ...(NUMERIC.includes(type as StepAnswer) ? (['by', 'random'] as const) : []),
  ...(hasViewer ? (['ask'] as const) : []),
];

/** A question's words and its first `n` choices: those the step has, then empty ones to fill in. */
function asked(step: PlanStep, n: number): Detail[] {
  const had = choicesOf(step);
  return [
    { name: 'ask', value: valueOf(step, 'ask') },
    ...Array.from({ length: n }, (_, i) => ({ name: `choice${i + 1}`, value: had[i] ?? '' })),
  ];
}

/** The type of each of a `set` step's settings. */
export function setTypes(step: PlanStep, choices: StepChoices) {
  const holds = choices.names.find(
    (n) => n.from === 'variable' && n.value === inBraces(step.action),
  )?.type;
  return (name: string) =>
    name === 'lowest' || name === 'highest'
      ? ('WholeNumber' as const)
      : isAsked(name)
        ? ('Text' as const)
        : (holds ?? null);
}
/** Whether a `set` step's setting is words the viewer reads: the question, or one of its choices. */
const isAsked = (name: string) => name === 'ask' || name.startsWith('choice');

/** A setting's name: "Value", "Lowest" or "Choice 2". */
const settingName = (name: string): string =>
  name.startsWith('choice')
    ? words.t('prompter.step.choice', { n: name.slice('choice'.length) })
    : words.t(SET_WORDS[name] ?? 'prompter.step.compared');

/** A `set` step: which variable, what it does to it, and its one or two values. */
export function SetFields({ draft, set, choices }: FieldsProps) {
  const variables = choices.names.filter((n) => n.from === 'variable');
  const current = variables.find((n) => n.value === inBraces(draft.action));
  const type = current?.type ?? '';
  const form = setForm(draft);
  const forms = formsFor(type, choices.hasViewer);
  const many = choicesOf(draft).length;
  const field = (d: Detail) => (
    <Setting
      key={d.name}
      shown={{
        name: d.name,
        words: settingName(d.name),
        type: typeOf(d.name),
        objects: null,
        // A choice is words of the learner's: a value goes in the question, if anywhere.
        fixed: d.name.startsWith('choice'),
        ...(d.name === 'by' ? { help: words.t('prompter.step.takeAway') } : {}),
        ...(d.name === 'ask' ? { help: words.t('production.question.about') } : {}),
      }}
      // Words can be added to themselves ("{reply}!"); a number set to itself does nothing.
      names={
        type === 'Text' || isAsked(d.name)
          ? choices.names
          : choices.names.filter((n) => d.name !== 'to' || n.value !== current?.value)
      }
      value={d.value}
      onChange={(value) => set({ details: withDetail(draft.details, d.name, value) })}
    />
  );
  const typeOf = setTypes(draft, choices);
  return (
    <>
      <Choice
        label={words.t('prompter.step.variable')}
        value={draft.action}
        onChange={(action) => {
          const next = variables.find((n) => n.value === inBraces(action));
          const holds = next?.type ?? '';
          const isSame =
            holds === type || (NUMERIC.includes(type as StepAnswer) && holds === 'Number');
          const keep =
            form !== null && formsFor(holds, choices.hasViewer).includes(form) ? form : 'to';
          // The question stays the learner's, and its choices where the answer is still words.
          const details =
            form === 'ask' ? asked(draft, holds === 'Text' ? many : 0) : formStart(keep, holds);
          set({ action, ...(isSame ? {} : { details }) });
        }}
      >
        {!current && (
          <option value={draft.action}>
            {words.t('prompter.step.missingBlock', { name: draft.action })}
          </option>
        )}
        {variables.map((n) => (
          <option key={n.value} value={bracedName(n.value)!}>
            {n.words}
          </option>
        ))}
      </Choice>
      {(forms.length > 1 || form !== 'to') && (
        <Choice
          label={words.t('prompter.step.what')}
          value={form ?? ''}
          onChange={(next) => set({ details: formStart(next as SetForm, type) })}
        >
          {(form === null || !forms.includes(form)) && (
            <option value={form ?? ''}>
              {form ? words.t(FORM_WORDS[form]) : words.t('prompter.step.choose')}
            </option>
          )}
          {forms.map((f) => (
            <option key={f} value={f}>
              {words.t(FORM_WORDS[f])}
            </option>
          ))}
        </Choice>
      )}
      {form === 'ask' ? (
        <>
          {draft.details.filter((d) => d.name === 'ask').map(field)}
          {(type === 'Text' || many > 0) && (
            <Choice
              label={words.t('prompter.step.howTheyAnswer')}
              value={String(many)}
              onChange={(n) => set({ details: asked(draft, Number(n)) })}
            >
              {[...new Set([0, ...HOW_MANY, many])].map((n) => (
                <option key={n} value={n}>
                  {n === 0
                    ? words.t('prompter.step.theyType')
                    : words.t('prompter.step.theyChoose', { n: String(n) })}
                </option>
              ))}
            </Choice>
          )}
          {draft.details.filter((d) => d.name !== 'ask').map(field)}
        </>
      ) : (
        form !== null && draft.details.map(field)
      )}
    </>
  );
}
const SET_WORDS: Readonly<Record<string, WordKey>> = {
  to: 'prompter.step.compared',
  by: 'prompter.step.byHowMuch',
  lowest: 'prompter.step.lowest',
  highest: 'prompter.step.highest',
  ask: 'prompter.step.ask',
};
/** How many choices a question can have. */
const HOW_MANY = Array.from(
  { length: CHOICES.most - CHOICES.least + 1 },
  (_, i) => CHOICES.least + i,
);
