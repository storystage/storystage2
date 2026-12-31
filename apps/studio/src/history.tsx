/**
 * Undo and Redo (`07-ux.md` sections 6.8 and 7.5): the studio's one history, shared by the
 * Storyboard, the scene view and the Code editor. Ctrl+Z and Ctrl+Shift+Z (Cmd on a Mac or iPad)
 * undo and redo outside text fields and with nothing over the tab, and the buttons do the same.
 * Each says what it undid.
 */
import type { Production } from '@storystage/production';
import { Button } from '@storystage/ui';
import { useEffect } from 'react';
import { words } from './strings.ts';
import type { Studio } from './studio.ts';

/** The inputs nobody types in. One keeps the focus after it's used, so Ctrl+Z is for its choice. */
const NOT_TYPED = ['button', 'checkbox', 'color', 'file', 'radio', 'range', 'reset', 'submit'];

/** Keys typed into a text field are the field's own: there, Ctrl+Z undoes the typing. */
export const isTextEntry = (target: EventTarget | null) =>
  target instanceof HTMLInputElement
    ? !NOT_TYPED.includes(target.type)
    : target instanceof HTMLElement &&
      (target.isContentEditable || ['TEXTAREA', 'SELECT'].includes(target.tagName));

/**
 * Whether a key was pressed with something over the tab: in a menu or a popover, or with a dialog
 * open (ui's Dialog is every modal). Undo there changes what it's asking about: "Delete scene 3?"
 * became "Delete scene 1?" once scene 3's adding was undone.
 */
const overTab = (target: EventTarget | null) =>
  (target instanceof Element &&
    target.closest('[role="dialog"], [role="alertdialog"], [role="menu"]') !== null) ||
  document.querySelector('.ss-modal') !== null;

export interface History {
  readonly undoLabel: string | null;
  readonly redoLabel: string | null;
  undo(): void;
  redo(): void;
}

/**
 * The studio's history for one tab, with its keys while `enabled` (the tab showing, nothing
 * over it). `announce` says what was undone or redone.
 */
export function useHistory(
  studio: Studio,
  announce: (text: string) => void,
  enabled = true,
): History {
  const { undoLabel, redoLabel } = studio;
  const history: History = {
    undoLabel,
    redoLabel,
    undo() {
      if (!undoLabel) return;
      studio.undo();
      announce(words.t('history.undone', { step: undoLabel }));
    },
    redo() {
      if (!redoLabel) return;
      studio.redo();
      announce(words.t('history.redone', { step: redoLabel }));
    },
  };

  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== 'z') return;
      if (isTextEntry(e.target) || overTab(e.target)) return;
      e.preventDefault();
      if (e.shiftKey) history.redo();
      else history.undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return history;
}

/** The Undo and Redo buttons, each naming its step for screen readers. */
export function HistoryButtons({ history }: { history: History }) {
  const { undoLabel, redoLabel } = history;
  return (
    <>
      <Button variant="quiet" icon="undo" isDisabled={!undoLabel} onPress={history.undo}>
        {words.t('history.undo')}
        {undoLabel && <span className="ss-visually-hidden">: {undoLabel}</span>}
      </Button>
      <Button variant="quiet" icon="redo" isDisabled={!redoLabel} onPress={history.redo}>
        {words.t('history.redo')}
        {redoLabel && <span className="ss-visually-hidden">: {redoLabel}</span>}
      </Button>
    </>
  );
}

/** Undo and Redo, keys and all, where a stage that has its own can't be shown (7.20). */
export function StageHistory({
  studio,
  announce,
  onStep,
}: {
  studio: Studio;
  announce: (text: string) => void;
  /** One change undone (1) or redone (-1), and the film after it. */
  onStep: (by: 1 | -1, film: Production) => void;
}) {
  // Told of each, by button or by key, so the message can say how to get a change back.
  const told: Studio = {
    ...studio,
    undo() {
      studio.undo();
      onStep(1, studio.session.production());
    },
    redo() {
      studio.redo();
      onStep(-1, studio.session.production());
    },
  };
  return <HistoryButtons history={useHistory(told, announce)} />;
}
