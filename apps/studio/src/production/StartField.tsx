/** The boxes for what a scene variable starts as (7.18), and for a list and its items (27.9). */
import { word as storyWord } from '@storystage/story-api/editing';
import { Button, Segmented, TextField } from '@storystage/ui';
import { useId } from 'react';
import { SpokenField } from '../speech/SpokenField.tsx';
import { words } from '../strings.ts';
import { rowsOf, type ListItems, type ListStart } from './listStart.ts';
import type { Gives } from './newMethodEdits.ts';

/** A row of choices with its label seen above it, as New's Gives back has (`pr-new-gives`). */
export function Choices<K extends string>(props: {
  label: string;
  options: readonly { id: K; label: string }[];
  value: K;
  onChange: (value: K) => void;
}) {
  return (
    <div className="pr-new-gives">
      <span className="ss-field-label" aria-hidden="true">
        {props.label}
      </span>
      <Segmented {...props} />
    </div>
  );
}

/** What something starts as: a number box, a box for words, or true and false. */
export function StartField({
  type,
  field,
  label,
  help,
  problem,
  value,
  onChange,
}: {
  type: Gives;
  /** Names it for Talk to type. */
  field: string;
  label: string;
  /** What's under it, until there's a problem to say there. */
  help?: string;
  problem: string | null;
  value: string;
  onChange: (value: string) => void;
}) {
  if (type === 'Boolean')
    return (
      <Choices
        label={label}
        options={(['false', 'true'] as const).map((b) => ({
          id: b,
          label: storyWord(`words.${b}`),
        }))}
        value={value === 'true' ? 'true' : 'false'}
        onChange={onChange}
      />
    );
  const said = problem ?? help;
  const props = { label, value, onChange, ...(said ? { description: said } : {}) };
  if (type === 'Text') return <SpokenField field={field} {...props} />;
  return (
    <TextField
      {...props}
      isInvalid={problem !== null}
      validationBehavior="aria"
      inputMode={type === 'WholeNumber' ? 'numeric' : 'decimal'}
    />
  );
}

/**
 * How a list starts: how many items, what each starts as, and folded away below, a row for each one
 * to change by itself.
 */
export function ListFields({
  type,
  list,
  problems,
  onChange,
  unfolded,
  onUnfold,
}: {
  type: Gives;
  list: ListStart;
  /** Why it can't be made, once Add or Change was pressed. */
  problems: ListItems | null;
  onChange: (list: ListStart) => void;
  /** Whether the rows show. */
  unfolded: boolean;
  onUnfold: (unfolded: boolean) => void;
}) {
  const rowsId = useId();
  const fromZeroId = useId();
  const wrong = problems && 'changed' in problems ? problems : null;
  const keeps = words.t('production.sceneList.keeps');
  return (
    <>
      <TextField
        label={words.t('production.sceneList.count')}
        description={wrong?.count ? `${wrong.count} ${keeps}` : keeps}
        isInvalid={!!wrong?.count}
        validationBehavior="aria"
        inputMode="numeric"
        value={list.count}
        onChange={(count) => onChange({ ...list, count })}
      />
      <StartField
        type={type}
        field="production.sceneList.each"
        label={words.t('production.sceneList.each')}
        {...(type === 'Text' ? { help: words.t('production.sceneVariable.startsText') } : {})}
        problem={wrong?.each ?? null}
        value={list.each}
        onChange={(each) => onChange({ ...list, each })}
      />
      <div className="pr-list-items">
        <Button
          variant="quiet"
          icon={unfolded ? 'expand_circle_up' : 'expand_circle_down'}
          aria-expanded={unfolded}
          aria-controls={rowsId}
          onPress={() => onUnfold(!unfolded)}
        >
          {words.t('production.sceneList.single')}
        </Button>
        {/* Beside the rows it's about, and there while they're folded away (D's words). */}
        <p id={fromZeroId} className="pr-new-note">
          {storyWord('cascade.fromZero')}
        </p>
        <div
          id={rowsId}
          className="pr-list-rows"
          role="group"
          aria-label={words.t('production.sceneList.single')}
          aria-describedby={fromZeroId}
          hidden={!unfolded}
        >
          {unfolded &&
            rowsOf(list).map((value, i) => (
              <StartField
                key={i}
                type={type}
                field={`production.sceneList.item${i}`}
                label={words.t('production.sceneList.item', { n: i })}
                problem={wrong?.changed[i] ?? null}
                value={value}
                onChange={(typed) =>
                  onChange({ ...list, changed: { ...list.changed, [i]: typed } })
                }
              />
            ))}
        </div>
      </div>
    </>
  );
}
