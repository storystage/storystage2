/**
 * A guided film's step card (Direction A screen 13b; decision 0077), over the studio while the
 * learner works: the film, Step n of N with its progress, the step's words, Read aloud, Show me
 * where, Check my step and Back. Check my step says what to do when the step isn't done yet, and
 * moves on when it is. Show me where rings the control the step names (`Spotlight`) until the step
 * moves on or the learner presses something else. Closing keeps the learner's place for Continue.
 */
import { Button, Icon } from '@storystage/ui';
import { useEffect, useRef, useState } from 'react';
import { useReadAloud } from '../speech/useReadAloud.ts';
import { cardReading, saidWords } from './reading.ts';
import { words } from '../strings.ts';
import { FILMS, filmNamed } from './films.ts';
import { Spotlight } from './Spotlight.tsx';
import { dropsBlock } from './where.ts';
import type { Guide } from './useGuide.ts';
import './learn.css';

export function StepCard({ guide }: { guide: Guide }) {
  // Nothing loaded for reading until a film's card is open.
  const reader = useReadAloud(guide.open !== null);
  const said = useRef<HTMLParagraphElement>(null);
  const self = useRef<HTMLElement>(null);
  const [spot, setSpot] = useState<{ readonly step: string; readonly target: Element } | null>(
    null,
  );
  const open = guide.open;
  const entry = open ? filmNamed(open.film) : undefined;
  const stepId = open && entry ? entry.film.steps[open.step]?.id : undefined;
  const finished = guide.said?.kind === 'done';
  // A new step's words take focus, and the film's last words, so a screen reader reads them and
  // Tab goes on to the buttons.
  useEffect(() => {
    if (stepId) said.current?.focus();
  }, [stepId, finished]);
  // The ring goes when the learner presses anything but the card: they've found it, or moved on.
  const ringed = spot !== null;
  useEffect(() => {
    if (!ringed) return;
    const away = (e: PointerEvent) => {
      if (!(e.target instanceof Node && self.current?.contains(e.target))) setSpot(null);
    };
    document.addEventListener('pointerdown', away, true);
    return () => document.removeEventListener('pointerdown', away, true);
  }, [ringed]);
  if (!open || !entry) return null;
  const { film } = entry;
  const number = FILMS.findIndex((f) => f.film.id === film.id) + 1;
  const total = film.steps.length;
  const step = film.steps[open.step]!;
  const text = finished ? (film.done ?? words.t('learn.finished')) : step.say;
  return (
    <section
      ref={self}
      className="ln-card"
      // A dropped block is lost if its menu closes unanswered, so on a step that drops one, the
      // card's buttons don't count as pressing outside the menu (React Aria's own mark for this).
      data-react-aria-top-layer={dropsBlock(film.id, step.id) || undefined}
      aria-label={words.t('learn.card', { number, title: film.title })}
    >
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
        {saidWords(step, guide.said).join(' ')}
      </p>
      <div className="ln-card-actions">
        {reader && (
          <Button
            variant="secondary"
            icon={reader.reading ? 'stop' : 'play_arrow'}
            onPress={() => reader.toggle(cardReading(film, open.step, finished, guide.said))}
          >
            {words.t(reader.reading ? 'learn.stopReading' : 'learn.readAloud')}
          </Button>
        )}
        {!finished && (
          <Button
            variant="secondary"
            icon="lightbulb"
            onPress={() => {
              const target = guide.showWhere();
              setSpot(target ? { step: step.id, target } : null);
            }}
          >
            {words.t('learn.showMeWhere')}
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
      {spot && spot.step === step.id && !finished && <Spotlight target={spot.target} />}
    </section>
  );
}
