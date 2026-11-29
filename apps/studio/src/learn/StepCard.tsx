/**
 * A guided film's step card (Direction A screen 13b; decision 0077), over the studio while the
 * learner works: the film, Step n of N with its progress, the step's words, Read aloud, Check my
 * step and Back. Check my step says what to do when the step isn't done yet, and moves on when it
 * is. Closing keeps the learner's place for Continue.
 */
import { Button, Icon } from '@storystage/ui';
import { useEffect, useRef } from 'react';
import { useReadAloud } from '../speech/useReadAloud.ts';
import { words } from '../strings.ts';
import { FILMS, filmNamed } from './films.ts';
import type { Guide } from './useGuide.ts';
import './learn.css';

export function StepCard({ guide }: { guide: Guide }) {
  const reader = useReadAloud();
  const said = useRef<HTMLParagraphElement>(null);
  const open = guide.open;
  const entry = open ? filmNamed(open.film) : undefined;
  const stepId = open && entry ? entry.film.steps[open.step]?.id : undefined;
  const finished = guide.said?.kind === 'done';
  // A new step's words take focus, and the film's last words, so a screen reader reads them and
  // Tab goes on to the buttons.
  useEffect(() => {
    if (stepId) said.current?.focus();
  }, [stepId, finished]);
  if (!open || !entry) return null;
  const { film } = entry;
  const number = FILMS.findIndex((f) => f.film.id === film.id) + 1;
  const total = film.steps.length;
  const step = film.steps[open.step]!;
  const text = finished ? (film.done ?? words.t('learn.finished')) : step.say;
  return (
    <section className="ln-card" aria-label={words.t('learn.card', { number, title: film.title })}>
      <div className="ln-card-head">
        <Icon name="school" size={22} />
        <h2 className="ln-card-title">
          {words.t('learn.cardTitle', { number, title: film.title })}
        </h2>
        <Button
          variant="quiet"
          icon="close"
          aria-label={words.t('learn.close')}
          onPress={() => guide.close()}
        />
      </div>
      <div className="ln-card-progress">
        <span>{words.t('learn.stepOf', { step: open.step + 1, total })}</span>
        <span className="ln-bars" aria-hidden="true">
          {film.steps.map((s, i) => (
            <span
              key={s.id}
              className="ln-bar"
              data-state={i < open.step || finished ? 'done' : i === open.step ? 'now' : 'later'}
            />
          ))}
        </span>
      </div>
      {open.step === 0 && !finished && <p className="ln-card-intro">{film.intro}</p>}
      <p className="ln-card-words" ref={said} tabIndex={-1}>
        {text}
      </p>
      <p className="ln-card-said" role="status">
        {guide.said?.kind === 'notYet' ? step.notYet : ''}
      </p>
      <div className="ln-card-actions">
        {reader && (
          <Button
            variant="secondary"
            icon={reader.reading ? 'stop' : 'play_arrow'}
            onPress={() => reader.toggle(text)}
          >
            {words.t(reader.reading ? 'learn.stopReading' : 'learn.readAloud')}
          </Button>
        )}
        {finished ? (
          <Button variant="primary" icon="check_circle" onPress={() => guide.close()}>
            {words.t('learn.finish')}
          </Button>
        ) : (
          <>
            <Button variant="primary" icon="check_circle" onPress={() => guide.check()}>
              {words.t('learn.check')}
            </Button>
            {open.step > 0 && (
              <Button variant="quiet" icon="arrow_back" onPress={() => guide.back()}>
                {words.t('learn.back')}
              </Button>
            )}
          </>
        )}
      </div>
    </section>
  );
}
