/**
 * What Read aloud reads on the step card: what the card shows, in its order (the owner's choice of
 * 30 Nov 2026, D's suggestion: the hint is the help a 6 year old most needs read). The film's intro
 * on its first step, the step's words (or the film's last words), and the hint once Check my step
 * or Show me where has shown it. Each is read as its own text, so its pieces are the ones
 * `pnpm learn:voice` recorded.
 */
import { words } from '../strings.ts';
import type { GuidedFilm } from './films.ts';
import type { Said } from './useGuide.ts';

export function cardReading(
  film: GuidedFilm,
  step: number,
  finished: boolean,
  said: Said,
): string[] {
  if (finished) return [film.done ?? words.t('learn.finished')];
  const now = film.steps[step]!;
  return [
    ...(step === 0 ? [film.intro] : []),
    now.say,
    ...(said?.kind === 'notYet' ? [now.notYet] : []),
    ...(said?.kind === 'notShown' ? [words.t('learn.notShown'), now.notYet] : []),
  ];
}
