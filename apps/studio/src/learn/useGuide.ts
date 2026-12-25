/**
 * The guided film under way (decision 0077; 13b): which film and step, the film as the step began,
 * and Check my step's answer. A `changed` check remembers a change it saw while its step was open.
 */
import { useEffect, useState } from 'react';
import { CHECKS, changedFrom, passes, type LearnView } from './checks.ts';
import { filmNamed } from './films.ts';
import { readProgress, writeProgress, type Progress } from './progress.ts';
import { dropHints, useScreen } from './signals.ts';
import { dropFor, findWhere, foldedOver } from './where.ts';

/**
 * What the card last said: not yet, not on the screen (Show me where found nothing), inside a
 * rolled-up card, or done.
 */
export type Said = { readonly kind: 'notYet' | 'notShown' | 'rolledUp' | 'done' } | null;

export interface Guide {
  /** The film and step showing, or nothing. */
  readonly open: { readonly film: string; readonly step: number } | null;
  readonly progress: Progress;
  /** What Check my step last said for this step. */
  readonly said: Said;
  start(film: string, again?: boolean): void;
  check(): void;
  /**
   * Show me where: the control the step names, if it's on the screen. If it isn't, the card says
   * so, then the step's `notYet`, which says how to get there (D's words, 29 Nov); if it's in a
   * rolled-up card, that card's Unfold, and the card says to press it. A step that
   * drags a block into the code also shows the Code editor where it goes (`dropHints`), until
   * the step moves on or the film closes.
   */
  showWhere(): Element | null;
  back(): void;
  close(): void;
}

/** What the studio shows that a check reads: all but the screen's own reports (`signals.ts`). */
export type StudioView = Omit<LearnView, 'screen'>;

export function useGuide(studio: StudioView, learner: string | null): Guide {
  const now: LearnView = { ...studio, screen: useScreen() };
  const [progress, setProgress] = useState<Progress>(() => readProgress(learner));
  const [open, setOpen] = useState<Guide['open']>(null);
  const [start, setStart] = useState<LearnView>(now);
  const [seen, setSeen] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  /** Show me where was pressed on this step: its drop target shows. */
  const [dropping, setDropping] = useState(false);
  const [forLearner, setForLearner] = useState(learner);
  if (forLearner !== learner) {
    // Another learner's folder: their own progress, and no film left open.
    setForLearner(learner);
    setProgress(readProgress(learner));
    setOpen(null);
    setDropping(false);
  }

  const entry = open ? filmNamed(open.film) : undefined;
  const step = open && entry ? entry.film.steps[open.step] : undefined;
  const stepCheck = step && open ? CHECKS[open.film]?.[step.id] : undefined;
  // A change a `changed` check saw while its step was open counts, even if it's changed back.
  const changed = stepCheck !== undefined && changedFrom(stepCheck, now, start);
  if (changed && !seen) setSeen(true);

  // Worked out again as the film changes, so it stays at its place as other blocks come and go.
  const hint = dropping && open && step ? dropFor(open.film, step.id, now) : null;
  useEffect(() => dropHints.set(hint));
  useEffect(() => () => dropHints.set(null), []);

  const keep = (next: Progress) => {
    setProgress(next);
    writeProgress(learner, next);
  };
  const go = (film: string, to: number) => {
    setOpen({ film, step: to });
    setStart(now);
    setSeen(false);
    setSaid(null);
    setDropping(false);
  };

  return {
    open,
    progress,
    said,
    start(film, again = false) {
      const at = again ? 0 : (progress[film]?.step ?? 0);
      const length = filmNamed(film)?.film.steps.length ?? 0;
      go(film, Math.min(at, Math.max(0, length - 1)));
    },
    check() {
      if (!open || !entry || !stepCheck) return;
      if (!passes(stepCheck, now, start, seen)) return setSaid({ kind: 'notYet' });
      const last = open.step === entry.film.steps.length - 1;
      const before = progress[open.film];
      if (last) {
        keep({ ...progress, [open.film]: { step: 0, done: true } });
        setSaid({ kind: 'done' });
        return;
      }
      keep({ ...progress, [open.film]: { step: open.step + 1, done: before?.done ?? false } });
      go(open.film, open.step + 1);
    },
    showWhere() {
      if (!open || !step) return null;
      const target = findWhere(open.film, step.id, now);
      const unfold = target ? null : foldedOver(open.film, step.id);
      setSaid(target ? null : { kind: unfold ? 'rolledUp' : 'notShown' });
      if (target) setDropping(true);
      return target ?? unfold;
    },
    back() {
      if (!open || open.step === 0) return;
      go(open.film, open.step - 1);
    },
    close() {
      setOpen(null);
      setSaid(null);
      setDropping(false);
    },
  };
}
