/**
 * What Read aloud reads on the step card: what the card shows, in its order (the owner's choice of
 * 30 Nov 2026, D's suggestion: the hint is the help a 6 year old most needs read). The film's intro
 * on its first step, the step's words (or the film's last words), and the hint once Check my step
 * or Show me where has shown it. Each is read as its own text, so its pieces are the ones
 * `pnpm learn:voice` recorded.
 */
import { words } from '../strings.ts';
import type { GuidedFilm, GuidedStep } from './films.ts';
import type { Said } from './useGuide.ts';

/** What the card says under the step's words, in its pieces: nothing until a button has said it. */
export function saidWords(step: GuidedStep, said: Said): string[] {
  switch (said?.kind) {
    case 'notYet':
      return [step.notYet];
    case 'notShown':
      return [words.t('learn.notShown'), step.notYet];
    case 'rolledUp':
      return [words.t('learn.rolledUp'), step.notYet];
    default:
      return [];
  }
}

export function cardReading(
  film: GuidedFilm,
  step: number,
  finished: boolean,
  said: Said,
): string[] {
  if (finished) return [film.done ?? words.t('learn.finished')];
  const now = film.steps[step]!;
  return [...(step === 0 ? [film.intro] : []), now.say, ...saidWords(now, said)];
}
