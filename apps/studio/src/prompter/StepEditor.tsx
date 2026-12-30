/**
 * Changing a plan step (spec 04 sections 6.1 step 5, 6.2 and 6.9; 07-ux 2.4; WP13c): who does it,
 * which block, and each of its settings, from the same choices the plan check takes. The panel
 * gives who can do a step there and every block each of them can use, the learner's own first
 * (`stepActors`, `stepBlocks`), so a step can call "waddle" as the Prompter can. A change step
 * sets its value and a when step its objects and number, so every problem the check marks can be
 * put right here. A decision and a variable's step have forms of their own (`ValueSteps.tsx`; spec
 * 04 section 6.13). Nothing is built and nothing is asked of the Prompter; the panel checks the
 * step again and writes its words from its fields.
 */
import {
  SETTABLE_PROPERTIES,
  choiceArg,
  holdable,
  isDecision,
  objectArgs,
  settingWords,
  type PlanStep,
  type StepBlock,
} from '@storystage/prompter';
import { DETAILS, findEvent } from '@storystage/story-api';
import { Button, Checkbox, Dialog, heldWords } from '@storystage/ui';
import { useId, useState } from 'react';
import { words } from '../strings.ts';
import {
  Setting,
  clamp,
  filledNumber,
  objectWords,
  offered,
  settingsFor,
  targetFor,
  withCurrent,
  withDetail,
  type Shown,
  type StepChoices,
  type StepWorld,
} from './stepSettings.tsx';
import {
  QuestionFields,
  SetFields,
  VariableFields,
  questionTypes,
  setTypes,
} from './ValueSteps.tsx';

export type { StepChoices, StepWorld } from './stepSettings.tsx';

/** A step for the end of the plan, to change from there: the first object's first block. */
export function newStep(choices: StepChoices): PlanStep {
  const actor = choices.actors.find((n) => n !== 'this') ?? choices.actors[0] ?? 'this';
  const block = choices.blocks(actor)[0];
  return {
    words: '',
    kind: 'do',
    actor,
    action: block?.name ?? '',
    target: '',
    details: settingsFor(block, [], { line: '', target: '' }),
    line: '',
    sketch: '',
    together: false,
    repeat: 1,
    holds: 0,
    why: '',
  };
}

/** What a block's settings are, to show: each input, the target's in its place, then extras. */
function shownFor(block: StepBlock | undefined, draft: PlanStep): Shown[] {
  if (!block)
    return draft.details.map((d) => ({
      name: d.name,
      words: settingWords(d.name),
      type: DETAILS[d.name]?.type ?? null,
      objects: null,
    }));
  const inputs = block.inputs.flatMap((i): Shown[] => {
    const shown = {
      name: i.name,
      words: i.words,
      type: i.type,
      objects: i.objects,
      // The learner's own blocks can't be given who an event gives yet, and a spoken line's voice
      // is made before the scene runs, so it can't hold a value (spec 04 section 6.13).
      fixed: (block.own && i.objects !== null) || block.name === 'speakLine',
    };
    if (draft.details.some((d) => d.name === i.name)) return [shown];
    if (i.filledBy === 'target' && draft.target !== '') return [{ ...shown, isTarget: true }];
    // The line, chosen at Which line, or nothing yet.
    return [];
  });
  const extra = draft.details
    .filter((d) => !block.inputs.some((i) => i.name === d.name))
    .map((d) => ({
      name: d.name,
      words: settingWords(d.name),
      type: DETAILS[d.name]?.type ?? null,
      objects: null,
    }));
  return [...inputs, ...extra];
}

/** An event's settings that Change step shows, left out of the step when they're empty. */
const OPTIONAL = ['buttonWords', 'speed'] as const;
const OPTIONAL_HINTS = {
  buttonWords: 'prompter.step.buttonHint',
  speed: 'prompter.step.speedHint',
} as const;

/** The detail a change step's value is in: by the property's name, or as `value` (S7's check). */
const changeDetail = (step: PlanStep) =>
  step.details.find((d) => d.name === 'value') ? 'value' : step.action;

/**
 * A when step's event: how many objects it's about, the number it takes, if any, and what else it
 * has the learner choose: which of the joystick's buttons, and the settings either can go without.
 */
function eventOf(step: PlanStep) {
  const event = findEvent(step.action);
  if (!event) return null;
  const objects = objectArgs(event);
  return {
    who: event.details.includes('setOfVisuals') || objects.length > 0,
    meets: objects.length === 2,
    number: event.args.find((a) => a.type === 'Number')?.name ?? null,
    choice: choiceArg(event) ?? null,
    optional: OPTIONAL.filter((name) => event.details.includes(name)),
  };
}

/**
 * Change step N: who, which block, its settings, which line, together and how many times. A
 * repeat step (spec 04 section 6.8) has How many times and Steps inside, with the steps it holds
 * listed under it; a step inside a repeat repeats with it, so has no How many times of its own. An
 * “If” or an “Otherwise” has its question and Steps inside (section 6.13).
 */
export function StepEditor({
  step,
  number,
  world,
  choices,
  insideMax = null,
  held = null,
  inChain = false,
  following = number + 1,
  onSave,
  onClose,
}: {
  step: PlanStep;
  number: number;
  world: StepWorld;
  /** Who and which blocks, from the panel at this step's place in the plan. */
  choices: StepChoices;
  /** For a step that holds others, the most its Steps inside can be: the blocks right after it. */
  insideMax?: number | null;
  /** Inside a repeat or a decision: its first step (nothing in it is before that), or a later one. */
  held?: 'first' | 'later' | null;
  /**
   * For an “If” or an “Otherwise”, whether an “Otherwise” comes after the steps inside it. Nothing
   * can stand between a chain's parts, so its Steps inside stay as they are.
   */
  inChain?: boolean;
  /** For a step that holds others, the number of the step right after it, its first held step. */
  following?: number;
  /** The step's changed fields, without words: the panel writes them again from these. */
  onSave: (change: Partial<PlanStep>) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(step);
  // How many times, as typed: clamped to 1 to 1000 only on Save, so the field can be cleared.
  const [times, setTimes] = useState(String(step.repeat));
  // Steps inside, as typed, clamped to 1 to the most it can be on Save.
  const [inside, setInside] = useState(String(step.holds));
  const ids = {
    who: useId(),
    what: useId(),
    meets: useId(),
    line: useId(),
    repeat: useId(),
    inside: useId(),
    list: useId(),
  };
  const isRepeat = draft.kind === 'repeat';
  const decides = isDecision(draft);
  // Only a block step can repeat, or go with the step before. A step of another kind that says it
  // does, such as a `when` in an older plan, still shows that setting, so it can be put right.
  const runs = holdable(draft);
  const oneCall = !runs && !isRepeat && !decides && draft.kind !== 'variable';
  const { names } = choices;
  const most = Math.max(1, insideMax ?? 1);
  const holds = clamp(inside, 1, most);
  /** The numbers of the first `n` steps inside. */
  const numbersInside = (n: number) => Array.from({ length: n }, (_, k) => following + k);
  const set = (change: Partial<PlanStep>) => setDraft((d) => ({ ...d, ...change }));
  const isDo = draft.kind === 'do';
  const blocks = isDo ? choices.blocks(draft.actor) : [];
  const block = blocks.find((b) => b.name === draft.action);
  const shown = isDo ? shownFor(block, draft) : [];
  const event = draft.kind === 'when' ? eventOf(draft) : null;
  // Who can do it: a change step sets an object's own setting, so not the scene's.
  const actors = withCurrent(
    [
      ...choices.actors.filter((n) => draft.kind !== 'change' || n !== 'this'),
      // Whoever the event gives can do a block: "the one clicked" (spec 04 section 6.13).
      ...(isDo ? names.filter((n) => n.acts).map((n) => n.value) : []),
    ],
    draft.actor,
  );
  const own = blocks.filter((b) => b.own);
  const builtIn = blocks.filter((b) => !b.own);
  const option = (b: StepBlock) => (
    <option key={b.name} value={b.name}>
      {b.words}
    </option>
  );

  /** Who does it changed: the block kept if they have it, else their first. */
  const changeWho = (actor: string) => {
    if (!isDo) return set({ actor });
    const next = choices.blocks(actor);
    const keep = next.find((b) => b.name === draft.action) ?? next[0];
    const details = settingsFor(keep, draft.details, draft);
    set({
      actor,
      action: keep?.name ?? '',
      details,
      target: targetFor(keep, details, draft.target),
    });
  };

  const save = () => {
    if (isRepeat) return onSave({ repeat: clamp(times, 2, 1000), holds });
    const typeOf = decides
      ? questionTypes(draft, choices)
      : draft.kind === 'set'
        ? setTypes(draft, choices)
        : (name: string) =>
            block?.inputs.find((i) => i.name === name)?.type ?? DETAILS[name]?.type ?? null;
    const details = draft.details
      .filter((d) => d.value.trim() !== '' || !event?.optional.some((name) => name === d.name))
      .map((d) => filledNumber(d, typeOf(d.name), step.details));
    const { actor, action, target } = draft;
    if (decides)
      return onSave({ actor, action, target, details, holds: inChain ? step.holds : holds });
    if (draft.kind === 'variable') {
      const type = draft.details.find((d) => d.name === 'type')?.value;
      const isNumber = type === 'Number' || type === 'WholeNumber';
      return onSave({
        action: action.trim(),
        // It can have neither, so a plan that gave it one is put right.
        together: false,
        repeat: 1,
        details: details.map((d) =>
          d.name === 'value' && isNumber ? filledNumber(d, type, step.details) : d,
        ),
      });
    }
    onSave({
      actor: draft.actor,
      action: draft.action,
      // A block that acts on nothing keeps no target; one whose block went keeps its own.
      target: isDo && block ? targetFor(block, details, draft.target) : draft.target,
      details,
      line: draft.line,
      together: draft.together,
      repeat: held ? 1 : clamp(times, 1, 1000),
      // No words: the panel writes them again from what the step now does (S7).
    });
  };

  return (
    <Dialog
      isOpen
      onOpenChange={(open) => !open && onClose()}
      title={words.t('prompter.changeStep', { n: number })}
      icon="edit"
      width={520}
    >
      <form
        className="pm-editor"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        {(isDo || draft.kind === 'change' || event?.who) && (
          <div className="pm-field">
            <label htmlFor={ids.who}>{words.t('prompter.step.who')}</label>
            <select
              id={ids.who}
              className="pm-select"
              value={draft.actor}
              onChange={(e) => changeWho(e.target.value)}
            >
              {actors.map((n) => (
                <option key={n} value={n}>
                  {offered(choices.actors, n) || names.some((x) => x.value === n && x.acts)
                    ? objectWords(n, world, names)
                    : words.t('prompter.step.notHere', { name: objectWords(n, world, names) })}
                </option>
              ))}
            </select>
          </div>
        )}
        {isDo && (
          <>
            <div className="pm-field">
              <label htmlFor={ids.what}>{words.t('prompter.step.what')}</label>
              <select
                id={ids.what}
                className="pm-select"
                value={draft.action}
                onChange={(e) => {
                  const next = blocks.find((b) => b.name === e.target.value);
                  const details = settingsFor(next, draft.details, draft);
                  set({
                    action: e.target.value,
                    details,
                    target: targetFor(next, details, draft.target),
                  });
                }}
              >
                {/* One that no longer resolves stays chosen, and says so, until it's changed. */}
                {!block && draft.action !== '' && (
                  <option value={draft.action}>
                    {words.t('prompter.step.missingBlock', { name: draft.action })}
                  </option>
                )}
                {own.length > 0 ? (
                  <>
                    <optgroup label={words.t('prompter.step.yourOwn')}>{own.map(option)}</optgroup>
                    <optgroup label={words.t('prompter.step.builtIn')}>
                      {builtIn.map(option)}
                    </optgroup>
                  </>
                ) : (
                  builtIn.map(option)
                )}
              </select>
            </div>
            {shown.map((s) => (
              <Setting
                key={s.name}
                shown={s}
                names={names}
                value={
                  s.isTarget
                    ? draft.target
                    : (draft.details.find((d) => d.name === s.name)?.value ?? '')
                }
                onChange={(value) =>
                  s.isTarget
                    ? set({ target: value })
                    : set({ details: withDetail(draft.details, s.name, value) })
                }
              />
            ))}
          </>
        )}
        {decides && (
          <QuestionFields
            draft={draft}
            set={set}
            choices={choices}
            world={world}
            // One that asks nothing has to come last.
            canBePlain={draft.kind === 'otherwise' && !inChain}
          />
        )}
        {draft.kind === 'variable' && <VariableFields draft={draft} set={set} choices={choices} />}
        {draft.kind === 'set' && <SetFields draft={draft} set={set} choices={choices} />}
        {draft.kind === 'change' &&
          (SETTABLE_PROPERTIES as readonly string[]).includes(draft.action) && (
            <Setting
              shown={{
                name: changeDetail(draft),
                words: words.t('prompter.step.value', {
                  setting: settingWords(draft.action === 'turn_degrees' ? 'turn' : draft.action),
                }),
                type: null,
                // Riding on nothing is "scene" to the build's set_property, which refuses "this".
                objects:
                  draft.action === 'vehicle'
                    ? choices.actors.map((n) => (n === 'this' ? 'scene' : n))
                    : null,
              }}
              value={draft.details.find((d) => d.name === changeDetail(draft))?.value ?? ''}
              onChange={(value) =>
                set({ details: withDetail(draft.details, changeDetail(draft), value) })
              }
            />
          )}
        {event?.meets && (
          <div className="pm-field">
            <label htmlFor={ids.meets}>{words.t('prompter.step.meets')}</label>
            <select
              id={ids.meets}
              className="pm-select"
              value={draft.target}
              onChange={(e) => set({ target: e.target.value })}
            >
              {draft.target === '' && <option value="">{words.t('prompter.step.choose')}</option>}
              {withCurrent(
                choices.actors.filter((n) => n !== 'this'),
                draft.target,
              ).map((n) => (
                <option key={n} value={n}>
                  {objectWords(n, world)}
                </option>
              ))}
            </select>
          </div>
        )}
        {event?.number && (
          <Setting
            shown={{
              name: event.number,
              words: settingWords(event.number),
              type: 'Number',
              objects: null,
            }}
            value={draft.details.find((d) => d.name === event.number)?.value ?? ''}
            onChange={(value) => set({ details: withDetail(draft.details, event.number!, value) })}
          />
        )}
        {event?.choice && (
          <Setting
            shown={{
              name: event.choice.name,
              words: settingWords(event.choice.name),
              type: event.choice.type,
              objects: null,
              choose: true,
            }}
            value={draft.details.find((d) => d.name === event.choice!.name)?.value ?? ''}
            onChange={(value) =>
              set({ details: withDetail(draft.details, event.choice!.name, value) })
            }
          />
        )}
        {event?.optional.map((name) => (
          <Setting
            key={name}
            shown={{
              name,
              words: settingWords(name),
              type: DETAILS[name]!.type,
              objects: null,
              help: words.t(OPTIONAL_HINTS[name]),
            }}
            value={draft.details.find((d) => d.name === name)?.value ?? ''}
            onChange={(value) => set({ details: withDetail(draft.details, name, value) })}
          />
        ))}
        {draft.line !== '' && world.lines.length > 0 && (
          <div className="pm-field" data-text>
            <label htmlFor={ids.line}>{words.t('prompter.step.line')}</label>
            <select
              id={ids.line}
              className="pm-select"
              value={draft.line}
              onChange={(e) => set({ line: e.target.value })}
            >
              {world.lines.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.words}
                </option>
              ))}
            </select>
          </div>
        )}
        {(runs || (oneCall && step.together)) && (
          <Checkbox
            isSelected={draft.together}
            onChange={(together) => set({ together })}
            // Nothing is before the first step, nor before a repeat's first step inside it. One
            // already ticked there can be unticked, or the plan couldn't be built (S7, #629). It
            // goes by the step as opened, so unticking doesn't take keyboard focus off the box.
            isDisabled={!step.together && (number === 1 || held === 'first')}
          >
            {words.t('prompter.step.together')}
          </Checkbox>
        )}
        {held === null && (isRepeat || runs || (oneCall && step.repeat > 1)) && (
          <div className="pm-field">
            <label htmlFor={ids.repeat}>{words.t('prompter.step.repeat')}</label>
            <input
              id={ids.repeat}
              className="pm-input"
              type="number"
              // A repeat repeats at least twice, as the count block's number field.
              min={isRepeat ? 2 : 1}
              max={1000}
              step={1}
              value={times}
              onChange={(e) => setTimes(e.target.value)}
            />
          </div>
        )}
        {decides && inChain && (
          <p className="pm-field-note" data-wide>
            {words.t('prompter.step.insideFixed', { steps: heldWords(numbersInside(step.holds)) })}
          </p>
        )}
        {(isRepeat || (decides && !inChain)) && (
          <div className="pm-field">
            <label htmlFor={ids.inside}>{words.t('prompter.step.inside')}</label>
            <input
              id={ids.inside}
              className="pm-input"
              type="number"
              min={1}
              max={most}
              step={1}
              value={inside}
              aria-describedby={ids.list}
              onChange={(e) => setInside(e.target.value)}
            />
            {/* Which steps, so a child sees them: "Repeats steps 2 and 3." */}
            <p className="pm-field-note" id={ids.list} aria-live="polite">
              {words.t(isRepeat ? 'prompter.step.insideList' : 'prompter.step.insideHolds', {
                steps: heldWords(numbersInside(holds)),
              })}
            </p>
          </div>
        )}
        <div className="st-actions">
          <Button variant="primary" icon="check_circle" type="submit">
            {words.t('prompter.step.save')}
          </Button>
          <Button variant="secondary" onPress={onClose}>
            {words.t('prompter.step.cancel')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
