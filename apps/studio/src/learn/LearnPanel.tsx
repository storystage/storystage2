/**
 * Learn (Direction A screen 13a; decision 0077): the guided films, each with its mode, its steps
 * and how far the learner got, and Start, Continue or Again. Starting one closes Learn and opens
 * its step card over the studio. During a study task the films aren't offered (spec 14 section 6),
 * since the study logs Learn as help.
 */
import { Button, Icon, NeutralNote, messages, type IconName, type Mode } from '@storystage/ui';
import { words } from '../strings.ts';
import { FILMS } from './films.ts';
import type { Progress } from './progress.ts';
import './learn.css';

export const MODE_ICON: Readonly<Record<Mode, IconName>> = {
  storyboard: 'draw',
  production: 'videocam',
  screening: 'theaters',
};

export interface LearnPanelProps {
  readonly progress: Progress;
  /** A study task is under way: no guided films. */
  readonly studying: boolean;
  onStart(film: string, again: boolean): void;
}

export function LearnPanel({ progress, studying, onStart }: LearnPanelProps) {
  const offered = FILMS.filter((f) => f.offered);
  return (
    <div className="ln-panel">
      <section className="ln-films" aria-labelledby="ln-films-title">
        <h2 className="ln-heading">
          <span id="ln-films-title">{words.t('learn.films')}</span>
          <span className="ln-heading-help">{words.t('learn.filmsHelp')}</span>
        </h2>
        {studying ? (
          <NeutralNote>{words.t('learn.study')}</NeutralNote>
        ) : (
          <ul className="ln-list" aria-labelledby="ln-films-title">
            {offered.map(({ film, mode }) => {
              const number = FILMS.findIndex((f) => f.film.id === film.id) + 1;
              const at = progress[film.id];
              const done = at?.done === true;
              const going = !done && (at?.step ?? 0) > 0;
              const total = film.steps.length;
              const title = words.t('learn.filmTitle', { number, title: film.title });
              return (
                <li key={film.id} className="ln-film">
                  <span className="ln-mode">
                    <Icon name={MODE_ICON[mode]} size={18} />
                    {messages.t(`mode.${mode}`)}
                  </span>
                  <h3 className="ln-film-title">{title}</h3>
                  <span className="ln-film-meta">
                    {words.t('learn.steps', { count: total })}
                    {' · '}
                    {done ? (
                      <span className="ln-done">
                        <Icon name="check_circle" size={18} />
                        {words.t('learn.done')}
                      </span>
                    ) : going ? (
                      words.t('learn.stepsDone', { done: at!.step, total })
                    ) : (
                      words.t('learn.notStarted')
                    )}
                  </span>
                  <Button
                    variant={going ? 'primary' : 'secondary'}
                    icon={done ? 'replay' : 'play_arrow'}
                    aria-label={words.t(
                      done
                        ? 'learn.againNamed'
                        : going
                          ? 'learn.continueNamed'
                          : 'learn.startNamed',
                      { title: film.title },
                    )}
                    onPress={() => onStart(film.id, done)}
                  >
                    {words.t(done ? 'learn.again' : going ? 'learn.continue' : 'learn.start')}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <NeutralNote>{words.t('learn.note')}</NeutralNote>
    </div>
  );
}
