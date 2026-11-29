/**
 * The guided film under way (decision 0077; 13b): which film and step, the film as the step began,
 * and Check my step's answer. A `changed` check remembers a change it saw while its step was open.
 */
import type { Production } from '@storystage/production';
import type { Mode } from '@storystage/ui';
import { useState } from 'react';
import { CHECKS, changedFrom, passes, type LearnView } from './checks.ts';
import { filmNamed } from './films.ts';
import { readProgress, writeProgress, type Progress } from './progress.ts';

export type Said = { readonly kind: 'notYet' } | { readonly kind: 'done' } | null;

export interface Guide {
  /** The film and step showing, or nothing. */
  readonly open: { readonly film: string; readonly step: number } | null;
  readonly progress: Progress;
  /** What Check my step last said for this step. */
  readonly said: Said;
  start(film: string, again?: boolean): void;
  check(): void;
  back(): void;
  close(): void;
}

export function useGuide(production: Production, mode: Mode, learner: string | null): Guide {
  const [progress, setProgress] = useState<Progress>(() => readProgress(learner));
  const [open, setOpen] = useState<Guide['open']>(null);
  const [start, setStart] = useState<LearnView>({ production, mode });
  const [seen, setSeen] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  const [forLearner, setForLearner] = useState(learner);
  if (forLearner !== learner) {
    // Another learner's folder: their own progress, and no film left open.
    setForLearner(learner);
    setProgress(readProgress(learner));
    setOpen(null);
  }

  const entry = open ? filmNamed(open.film) : undefined;
  const step = open && entry ? entry.film.steps[open.step] : undefined;
  const stepCheck = step && open ? CHECKS[open.film]?.[step.id] : undefined;
  // A change a `changed` check saw while its step was open counts, even if it's changed back.
  const now: LearnView = { production, mode };
  const changed = stepCheck !== undefined && changedFrom(stepCheck, now, start);
  if (changed && !seen) setSeen(true);

  const keep = (next: Progress) => {
    setProgress(next);
    writeProgress(learner, next);
  };
  const go = (film: string, to: number) => {
    setOpen({ film, step: to });
    setStart({ production, mode });
    setSeen(false);
    setSaid(null);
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
    back() {
      if (!open || open.step === 0) return;
      go(open.film, open.step - 1);
    },
    close() {
      setOpen(null);
      setSaid(null);
    },
  };
}
