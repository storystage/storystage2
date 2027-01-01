/**
 * The first-time tips under way (decision 0077; 13c): it watches what the learner uses and, the
 * first time it's a control with a tip, shows that tip. A tip counts as seen as it shows. Nothing
 * shows while tips are off, Learn or Settings is open, a guided film's card is open (its step says
 * what to do), or during a study task, which logs Learn as help (spec 14 section 6): then a use
 * isn't counted, so its tip waits for the next one. The mark "made with AI" and "change the words to"
 * aren't pressed, so each one's tip shows as one first comes into view: one of them each time
 * StoryStage is opened, as two in a row is a lot for a young reader (D, 31 Dec).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  readTips,
  sightTip,
  tipAt,
  waitsForSight,
  writeTips,
  type TipAt,
  type TipSettings,
} from './tips.ts';

/** How often a badge "AI", or "change the words to", is looked for, until its tip has shown. */
const LOOK_MS = 1000;

export interface Tips {
  readonly settings: TipSettings;
  /** The tip showing, and what it's drawn beside. */
  readonly open: TipAt | null;
  /** Tips are on and nothing holds them back: a tip can show. */
  readonly watching: boolean;
  setShow(show: boolean): void;
  setRead(read: boolean): void;
  /** Got it, Escape, or a press anywhere else. */
  dismiss(): void;
}

export function useTips(learner: string | null, blocked: boolean): Tips {
  const [settings, setSettings] = useState<TipSettings>(() => readTips(learner));
  const [open, setOpen] = useState<TipAt | null>(null);
  const [forLearner, setForLearner] = useState(learner);
  if (forLearner !== learner) {
    setForLearner(learner);
    setSettings(readTips(learner));
    setOpen(null);
  }
  const keep = (next: TipSettings) => {
    setSettings(next);
    writeTips(learner, next);
  };

  const watching = settings.show && !blocked;
  if (!watching && open) setOpen(null);
  useEffect(() => {
    if (!watching) return;
    // One use can be a click and a change: its tip is counted, and shown, once.
    const seen = new Set(settings.seen);
    const used = (e: Event) => {
      const found = tipAt(e.target);
      if (!found || seen.has(found.tip.control)) return;
      seen.add(found.tip.control);
      const next = { ...settings, seen: [...seen] };
      setSettings(next);
      writeTips(learner, next);
      setOpen({ ...found, box: found.anchor.getBoundingClientRect() });
    };
    const isBox = (target: EventTarget | null) =>
      target instanceof Element &&
      target.matches('input[type="text"], input:not([type]), textarea, [contenteditable="true"]');
    // Into a box, to write in it.
    const typed = (e: Event) => {
      if (isBox(e.target)) used(e);
    };
    // Enter or Space on a control: React Aria's buttons press on the key, with no click.
    const keyed = (e: KeyboardEvent) => {
      if ((e.key === 'Enter' || e.key === ' ') && !isBox(e.target)) used(e);
    };
    const opener = (e: Event) => {
      if (e.target instanceof Element && e.target.closest('[aria-haspopup]')) used(e);
    };
    // Heard as they start, before the page sees them: React Aria stops a press's click there.
    // The tip is drawn after the press has done its work.
    const events = [
      ['click', used],
      // A menu's button (Pin) opens its menu as it's pressed down, so its click never comes.
      ['pointerdown', opener],
      ['change', used],
      ['focusin', typed],
      ['keydown', keyed],
    ] as const;
    for (const [type, listen] of events)
      document.addEventListener(type, listen as EventListener, true);
    return () => {
      for (const [type, listen] of events)
        document.removeEventListener(type, listen as EventListener, true);
    };
  }, [watching, learner, settings]);

  /** Who has had a tip nobody pressed for, since StoryStage was opened. */
  const hadOne = useRef<{ readonly learner: string | null } | null>(null);
  useEffect(() => {
    if (!watching || open || !waitsForSight(settings.seen)) return;
    if (hadOne.current?.learner === learner) return;
    // It waits while a pointer is down: it would cover where a dragged block goes.
    let held = false;
    const hold = (e: Event) => {
      held = e.type === 'pointerdown';
    };
    const presses = ['pointerdown', 'pointerup', 'pointercancel'];
    for (const type of presses) document.addEventListener(type, hold, true);
    const timer = setInterval(() => {
      const found = held ? null : sightTip(settings.seen);
      if (!found) return;
      hadOne.current = { learner };
      const next = { ...settings, seen: [...settings.seen, found.tip.control] };
      setSettings(next);
      writeTips(learner, next);
      setOpen({ ...found, box: found.anchor.getBoundingClientRect() });
    }, LOOK_MS);
    return () => {
      clearInterval(timer);
      for (const type of presses) document.removeEventListener(type, hold, true);
    };
  }, [watching, open, learner, settings]);

  return {
    settings,
    open,
    watching,
    setShow: (show) => keep({ ...settings, show }),
    setRead: (read) => keep({ ...settings, read }),
    dismiss: useCallback(() => setOpen(null), []),
  };
}
