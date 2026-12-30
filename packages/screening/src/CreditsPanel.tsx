import { licenceAddress, type CreditBlock } from '@storystage/export';
import type { Timeline } from '@storystage/playback';
import { TEXT_LIMITS, type CreditSection, type FilmOwnCredits } from '@storystage/production';
import { Button, NeutralNote, TextField } from '@storystage/ui';
import { useEffect, useRef, useState } from 'react';
import { CreditsRoll } from './CreditsRoll.tsx';
import {
  addSection,
  moveSection,
  namesCut,
  namesLeft,
  removeSection,
  writeHeading,
  writeNames,
  type CreditPlace,
} from './own-credits.ts';
import { words } from './strings.ts';

/** The credits the film must have, as the export will roll them, or why they aren't known. */
export type MandatoryCredits =
  /** The film is being measured, or its voices made. */
  | { readonly kind: 'working' }
  /** `roll` is the whole of the film's credits, the learners' own with them. */
  | {
      readonly kind: 'ready';
      readonly blocks: readonly CreditBlock[];
      readonly roll: readonly CreditBlock[];
      /** The film as the export will play it. */
      readonly film?: Timeline;
    }
  /** The film stops with an error, so it can't be exported and has no last scene to follow. */
  | { readonly kind: 'stops' }
  | { readonly kind: 'failed' };

export interface CreditsPanelProps {
  readonly credits: FilmOwnCredits;
  readonly mandatory: MandatoryCredits;
  /**
   * The learner's change, with its undo step's name. Changes with the same `key` are one step until
   * `onDone`: the typing in one field.
   */
  onChange(next: FilmOwnCredits, step: { readonly label: string; readonly key?: string }): void;
  /** The learner left a field: its step ends. */
  onDone(): void;
  readonly readOnly?: boolean;
}

type Focus = { readonly place: CreditPlace; readonly at: number; readonly on: string };

/**
 * The film's credits (WP11.8, spec 08 section 7a): the learners' own headings and names, the ones
 * the film must have in the middle, which can't be changed, then more of their own. Below them, the
 * roll as the film shows it. Names are never filled in from the class list, and the first-names
 * reminder is always beside the names.
 */
export function CreditsPanel(props: CreditsPanelProps) {
  const { credits, mandatory, readOnly = false } = props;
  const section = useRef<HTMLElement>(null);
  // Where focus goes once a move, a new heading or a removal has been drawn.
  const focus = useRef<Focus | null>(null);
  // The heading last worked in, so an undo that takes it away doesn't lose a keyboard's place.
  const last = useRef<{ readonly place: CreditPlace; readonly element: HTMLElement } | null>(null);
  // What the last change did, said while the credits are as it left them: an undo clears it.
  const [did, setDid] = useState<{ words: string; to: FilmOwnCredits } | null>(null);
  const said = did && did.to === credits ? did.words : '';
  // What the last typing or paste left out, said beside its box until the next change or undo.
  const [cut, setCut] = useState<{
    place: CreditPlace;
    at: number;
    words: string;
    to: FilmOwnCredits;
  } | null>(null);
  useEffect(() => {
    const to = focus.current;
    if (!to) {
      const gone = last.current;
      if (gone && !gone.element.isConnected && document.activeElement === document.body)
        section.current?.querySelector<HTMLElement>(`[data-add="${gone.place}"] button`)?.focus();
      return;
    }
    focus.current = null;
    const find = (on: string) =>
      section.current?.querySelector<HTMLElement>(
        `[data-credit="${to.place}-${to.at}"] [data-on="${on}"] :is(button:not([disabled]), input)`,
      );
    // At the end of the list its arrow can't be pressed, so the other one takes the focus.
    const target =
      find(to.on) ??
      (to.on === 'up' ? find('down') : to.on === 'down' ? find('up') : null) ??
      section.current?.querySelector<HTMLElement>(`[data-add="${to.place}"] button`);
    target?.focus();
  }, [credits]);

  const own = (place: CreditPlace) => (
    <OwnSections
      place={place}
      credits={credits}
      readOnly={readOnly}
      onDone={props.onDone}
      cut={cut?.place === place && cut.to === credits ? cut : null}
      onWrite={(next, step, cutWords = '') => {
        setDid(null);
        setCut(cutWords === '' ? null : { place, at: step.at, words: cutWords, to: next });
        props.onChange(next, { label: step.label, key: step.key });
      }}
      onAdd={() => {
        focus.current = { place, at: credits[place].length, on: 'heading' };
        setDid(null);
        setCut(null);
        props.onChange(addSection(credits, place), { label: words.t('credits.step.add') });
      }}
      onMove={(at, by) => {
        focus.current = { place, at: at + by, on: by < 0 ? 'up' : 'down' };
        setCut(null);
        const next = moveSection(credits, place, at, by);
        setDid({
          words: words.t('credits.moved', { n: at + by + 1, count: credits[place].length }),
          to: next,
        });
        props.onChange(next, {
          label: words.t('credits.step.move'),
        });
      }}
      onRemove={(at) => {
        const left = credits[place].length - 1;
        focus.current = { place, at: Math.min(at, left - 1), on: 'heading' };
        setCut(null);
        const next = removeSection(credits, place, at);
        setDid({ words: words.t('credits.removed'), to: next });
        props.onChange(next, {
          label: words.t('credits.step.remove'),
        });
      }}
    />
  );

  return (
    <section
      ref={section}
      className="sr-credits"
      aria-labelledby="sr-credits-title"
      onFocus={({ target }) => {
        const at = target.closest<HTMLElement>('[data-credit]')?.dataset.credit;
        last.current = at
          ? { place: at.startsWith('above') ? 'above' : 'below', element: target }
          : null;
      }}
    >
      <h2 id="sr-credits-title" className="sr-side-title">
        {words.t('credits.title')}
      </h2>
      <p className="sr-side-note">{words.t('credits.help')}</p>
      <span role="status" className="sr-credits-said">
        {said}
      </span>
      {own('above')}
      <section className="sr-credits-must" aria-labelledby="sr-credits-must-title">
        <h3 id="sr-credits-must-title" className="sr-credits-heading">
          {words.t('credits.must')}
        </h3>
        <Mandatory mandatory={mandatory} />
      </section>
      {own('below')}
      {mandatory.kind === 'ready' && (
        <section aria-labelledby="sr-credits-roll-title">
          <h3 id="sr-credits-roll-title" className="sr-credits-heading">
            {words.t('credits.preview')}
          </h3>
          <CreditsRoll blocks={mandatory.roll} />
        </section>
      )}
    </section>
  );
}

function Mandatory({ mandatory }: { mandatory: MandatoryCredits }) {
  const why = <p className="sr-side-note">{words.t('credits.mustWhy')}</p>;
  if (mandatory.kind !== 'ready')
    // Not read out by itself: the rough cut above says the same of the film as it happens.
    return (
      <>
        {why}
        <NeutralNote>{words.t(`credits.${mandatory.kind}`)}</NeutralNote>
      </>
    );
  if (mandatory.blocks.length === 0)
    return <p className="sr-side-note">{words.t('credits.mustNone')}</p>;
  return (
    <>
      {why}
      <dl className="sr-credits-list">
        {mandatory.blocks.map((block) => (
          <div key={block.heading}>
            <dt>{block.heading}</dt>
            {block.lines.map((line, i) => (
              // Two models can have the same words; the order never changes under a learner's hands.
              <dd key={i}>
                {line.imported ? words.t('credits.imported', { line: line.text }) : line.text}
                {line.licence && (
                  <span className="sr-credits-licence">{licenceAddress(line.licence)}</span>
                )}
              </dd>
            ))}
          </div>
        ))}
      </dl>
    </>
  );
}

interface OwnSectionsProps {
  readonly place: CreditPlace;
  readonly credits: FilmOwnCredits;
  readonly readOnly: boolean;
  /** What was just left out of one heading's names, in words. */
  readonly cut: { readonly at: number; readonly words: string } | null;
  onWrite(
    next: FilmOwnCredits,
    step: { readonly at: number; readonly label: string; readonly key: string },
    cutWords?: string,
  ): void;
  onDone(): void;
  onAdd(): void;
  onMove(at: number, by: -1 | 1): void;
  onRemove(at: number): void;
}

/** What a button calls a heading: its words, or its place in the list while it has none. */
const nameOf = (s: CreditSection, at: number) => {
  const heading = s.heading.trim();
  return heading === ''
    ? words.t('credits.unnamed', { n: at + 1 })
    : words.t('credits.named', { heading });
};

function OwnSections(props: OwnSectionsProps) {
  const { place, credits, readOnly } = props;
  const list = credits[place];
  const title = `sr-credits-${place}`;
  const full = namesLeft(credits) === 0;
  // Nothing to read and nothing to add: no heading over an empty space.
  if (readOnly && list.length === 0) return null;
  return (
    <section aria-labelledby={title}>
      <h3 id={title} className="sr-credits-heading">
        {words.t(`credits.${place}`)}
      </h3>
      {list.length > 0 && (
        <ol className="sr-credits-own">
          {list.map((s, at) => {
            const name = nameOf(s, at);
            const cutHere = props.cut?.at === at ? props.cut.words : '';
            return (
              <li key={at} data-credit={`${place}-${at}`} aria-label={s.heading.trim() || name}>
                <div data-on="heading">
                  <TextField
                    label={words.t('credits.headingLabel')}
                    placeholder={words.t('credits.headingPlaceholder')}
                    value={s.heading}
                    maxLength={TEXT_LIMITS.creditHeading}
                    isReadOnly={readOnly}
                    onChange={(text) =>
                      props.onWrite(writeHeading(credits, place, at, text), {
                        at,
                        label: words.t('credits.step.heading'),
                        key: `credits:${place}:${at}:heading`,
                      })
                    }
                    onBlur={props.onDone}
                  />
                </div>
                <div>
                  <TextField
                    label={words.t('credits.namesLabel')}
                    multiline
                    value={s.names.join('\n')}
                    isReadOnly={readOnly}
                    onChange={(text) => {
                      const { short, left } = namesCut(credits, place, at, text);
                      props.onWrite(
                        writeNames(credits, place, at, text),
                        {
                          at,
                          label: words.t('credits.step.names'),
                          key: `credits:${place}:${at}:names`,
                        },
                        [
                          short > 0 && words.t('credits.cutShort', { n: TEXT_LIMITS.creditName }),
                          left > 0 && words.t('credits.leftOff', { n: TEXT_LIMITS.creditNames }),
                        ]
                          .filter((w) => w !== false)
                          .join(' '),
                      );
                    }}
                    onBlur={props.onDone}
                    description={[
                      words.t('credits.firstNames'),
                      full &&
                        cutHere === '' &&
                        words.t('credits.full', { n: TEXT_LIMITS.creditNames }),
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  />
                  {/* Only here, not in the box's description too: a screen reader says it once,
                    and typing on past the limit leaves it as it is (D). */}
                  <p role="status" className="sr-credits-cut">
                    {cutHere}
                  </p>
                </div>
                {!readOnly && (
                  <div className="sr-credits-actions">
                    <span data-on="up">
                      <Button
                        variant="quiet"
                        icon="arrow_upward"
                        aria-label={words.t('credits.up', { name })}
                        isDisabled={at === 0}
                        onPress={() => props.onMove(at, -1)}
                      />
                    </span>
                    <span data-on="down">
                      <Button
                        variant="quiet"
                        icon="arrow_downward"
                        aria-label={words.t('credits.down', { name })}
                        isDisabled={at === list.length - 1}
                        onPress={() => props.onMove(at, 1)}
                      />
                    </span>
                    <Button
                      variant="quiet"
                      icon="delete"
                      aria-label={words.t('credits.remove', { name })}
                      onPress={() => props.onRemove(at)}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {!readOnly && (
        <span data-add={place}>
          <Button
            variant="secondary"
            icon="add"
            aria-label={words.t(`credits.addTo.${place}`)}
            isDisabled={list.length >= TEXT_LIMITS.creditSections}
            onPress={props.onAdd}
          >
            {words.t('credits.add')}
          </Button>
        </span>
      )}
    </section>
  );
}
