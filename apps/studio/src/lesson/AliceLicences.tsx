/**
 * **Where did these come from?** (decision 0095; `07-ux.md` section 9.3): the licence questions
 * for the sounds, models and pictures an Alice file brought in, all in one dialog before its film
 * opens. Each is a row (all the pictures are one) that unfolds to the questions a sound's or a model's own import asks, one at a time.
 * "Not sure about the rest" answers every row nobody has answered. Cancel opens nothing.
 *
 * **Where the models came from…** in the Film menu is the same list for a film that's open already
 * (`before`: the answers its models have), with Save in place of Open the film.
 */
import type { Production } from '@storystage/production';
import { Button, Dialog, Icon } from '@storystage/ui';
import { useLayoutEffect, useRef, useState } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import {
  LicenceProblems,
  LicenceStep,
  licenceWord,
  NO_LICENCE,
  type LicenceFields,
} from '../sound/SoundLicence.tsx';
import '../sound/sound.css';
import { words } from '../strings.ts';
import { withAnswers, type AliceAsk } from './aliceAsk.ts';

const ICONS = { sound: 'music_note', model: 'view_in_ar', picture: 'image' } as const;

/** One answer stands for them all, and what to do first if one shows somebody (D). */
function AboutPictures({ count }: { readonly count: number }) {
  return (
    <>
      {count > 1 && (
        <p className="al-summary">{words.t('alice.ask.forAll', { count: String(count) })}</p>
      )}
      <p className="al-summary">{words.plural('alice.ask.people', count)}</p>
    </>
  );
}

export function AliceLicences({
  production,
  asks,
  before,
  kept,
  onAnswers,
  problem = null,
  onDone,
  onCancel,
}: {
  readonly production: Production;
  /** What to ask about (`asksOf`): never empty, as a film with nothing to ask opens at once. */
  readonly asks: readonly AliceAsk[];
  /** The answers so far, in the order of `asks`, for a film that's open already. */
  readonly before?: readonly LicenceFields[];
  /** What was answered before the import was cancelled or couldn't be saved. */
  readonly kept?: readonly LicenceFields[] | undefined;
  /** Each time an answer changes, for `kept`. */
  readonly onAnswers?: (fields: readonly LicenceFields[]) => void;
  /** Why the film couldn't open with these answers, when that isn't about them. */
  readonly problem?: string | null;
  /** The film with every answer in it. */
  readonly onDone: (production: Production) => void;
  readonly onCancel: () => void;
}) {
  const [fields, setFields] = useState<readonly LicenceFields[]>(
    () => before ?? (kept?.length === asks.length ? kept : asks.map(() => NO_LICENCE)),
  );
  // The first one that needs an answer, else the first.
  const [open, setOpen] = useState<number | null>(() =>
    Math.max(
      0,
      fields.findIndex((f) => f.choice === (before ? 'not-sure' : '')),
    ),
  );
  const [missing, setMissing] = useState<{ at: number; problems: readonly string[] } | null>(null);
  const rows = useRef<(HTMLButtonElement | null)[]>([]);
  const list = useRef<HTMLUListElement>(null);
  // The row that was open closes above this one, which would carry it out of sight.
  useLayoutEffect(() => {
    const item = open === null ? null : rows.current[open]?.closest('li');
    if (!list.current || !item) return;
    list.current.scrollTop +=
      item.getBoundingClientRect().top - list.current.getBoundingClientRect().top;
  }, [open, missing]);
  /** How many things there are, as all the pictures are one row. */
  const count = asks.reduce((n, a) => n + (a.kind === 'picture' ? a.ids.length : 1), 0);
  const onlyPictures = asks.every((a) => a.kind === 'picture');
  const left = fields.filter((f) => f.choice === '').length;

  const answer = (next: readonly LicenceFields[]) => {
    setFields(next);
    onAnswers?.(next);
    setMissing(null);
  };
  const change = (at: number, next: LicenceFields) =>
    answer(fields.map((f, i) => (i === at ? next : f)));
  const finish = () => {
    const made = withAnswers(production, asks, fields, before);
    if (made.ok) return onDone(made.production);
    setMissing(made);
    setOpen(made.at);
    rows.current[made.at]?.focus({ preventScroll: true });
  };

  return (
    <Dialog
      isOpen
      // Not by a stray click or Escape, which would lose every answer: Cancel does it.
      isDismissable={false}
      onOpenChange={(isOpen) => !isOpen && onCancel()}
      title={before ? words.t('film.models.title') : words.plural('alice.ask.title', count)}
      icon="edit_note"
      width={680}
    >
      <p className="al-summary">
        {before
          ? words.t('film.models.intro')
          : words.plural(onlyPictures ? 'alice.ask.introPictures' : 'alice.ask.intro', count)}
      </p>
      {problem && <LicenceProblems problems={[problem]} />}
      <ul className="al-asks" ref={list}>
        {asks.map((ask, at) => {
          const value = fields[at] ?? NO_LICENCE;
          const isOpen = open === at;
          return (
            <li key={`${ask.kind}-${ask.ids[0]}`}>
              <h3 className="al-ask-head">
                <AriaButton
                  ref={(el) => {
                    rows.current[at] = el;
                  }}
                  className="al-ask-row"
                  aria-expanded={isOpen}
                  onPress={() => setOpen(isOpen ? null : at)}
                >
                  <Icon name={ICONS[ask.kind]} />
                  <span className="al-ask-name">
                    <span className="al-what">{ask.name}</span>{' '}
                    <span className="al-where">{words.t(`alice.ask.${ask.kind}`)}</span>
                  </span>{' '}
                  <span className="al-ask-answer">
                    {value.choice === ''
                      ? words.t('alice.ask.unanswered')
                      : licenceWord(value.choice)}
                  </span>
                  <Icon name={isOpen ? 'expand_circle_up' : 'expand_circle_down'} />
                </AriaButton>
              </h3>
              {isOpen && (
                <div className="al-ask-body">
                  {missing?.at === at && <LicenceProblems problems={missing.problems} />}
                  {ask.maker && (
                    <p className="al-summary">
                      {words.t('alice.ask.saidMaker', { maker: ask.maker })}
                    </p>
                  )}
                  {ask.kind === 'picture' && <AboutPictures count={ask.ids.length} />}
                  <LicenceStep
                    of={ask.kind === 'picture' && ask.ids.length > 1 ? 'pictures' : ask.kind}
                    firstNames={before !== undefined || ask.kind === 'picture'}
                    value={value}
                    onChange={(next) => change(at, next)}
                    {...(ask.maker ? { suggestedMaker: ask.maker } : {})}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <div className="sd-actions">
        <Button variant="primary" icon="check" onPress={finish}>
          {words.t(before ? 'sound.licence.save' : 'alice.ask.open')}
        </Button>
        {left > 0 && (
          <Button
            variant="secondary"
            onPress={() =>
              answer(fields.map((f) => (f.choice === '' ? { ...f, choice: 'not-sure' } : f)))
            }
          >
            {words.t('alice.ask.rest')}
          </Button>
        )}
        <Button variant="secondary" onPress={onCancel}>
          {words.t('alice.ask.cancel')}
        </Button>
      </div>
    </Dialog>
  );
}
