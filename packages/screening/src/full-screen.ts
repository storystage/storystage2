/**
 * Full screen for the player (spec 08, section 2). Where the browser gives it, that's all there is
 * to it. Where it doesn't, the player fills the app's own window instead: Android's web view, in the
 * Google Play version, accepts the request and then drops it, so the answer alone can't be trusted.
 */
import { useEffect, useRef, useState, type RefObject } from 'react';

/** Full screen that goes again this soon was dropped, not left by the viewer. */
export const DROPPED_WITHIN_MS = 500;
/** How long a request may go without an answer. */
export const NO_ANSWER_MS = 2_000;

/** Asks for full screen, and calls `fill` if it isn't given. Returns a function that stops looking. */
function askForFullScreen(player: HTMLElement, fill: () => void): () => void {
  const page = player.ownerDocument;
  const given = () => page.fullscreenElement === player;
  let over = false;
  let seen = false;
  let check: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    clearTimeout(check);
    page.removeEventListener('fullscreenchange', look);
    over = true;
  };
  const settle = () => {
    if (over) return;
    stop();
    if (!given()) fill();
  };
  function look() {
    if (over) return;
    if (!given()) {
      if (seen) settle();
      return;
    }
    if (seen) return;
    seen = true;
    clearTimeout(check);
    check = setTimeout(settle, DROPPED_WITHIN_MS);
  }
  page.addEventListener('fullscreenchange', look);
  check = setTimeout(settle, NO_ANSWER_MS);
  try {
    // Older web views have no such method, whatever the types say.
    const request = player.requestFullscreen as HTMLElement['requestFullscreen'] | undefined;
    if (!request) settle();
    else request.call(player).then(() => (given() ? look() : settle()), settle);
  } catch {
    settle();
  }
  return stop;
}

/** Marks our entry in the page's history. */
const ENTRY = 'storystageFullScreen';

/**
 * Fills the window with the player, by its `data-filled` (`screening.css`), and puts everything else
 * out of reach. Escape and Back leave, as does calling what this returns; `left` hears of each.
 * Back works through the page's history, as Android's Back button goes back in it if it can.
 */
function fillWindow(player: HTMLElement, left: () => void): () => void {
  const page = player.ownerDocument;
  const view = page.defaultView!;
  const hidden: Element[] = [];
  const hide = () => {
    for (let at: Element = player; at !== page.body && at.parentElement; at = at.parentElement)
      for (const other of at.parentElement.children) {
        if (other === at || other.hasAttribute('inert')) continue;
        if (other.matches('[data-live-announcer]')) continue;
        other.setAttribute('inert', '');
        hidden.push(other);
      }
  };
  // What comes up beside the player later is out of reach too, except on the body itself: a dialog
  // opens there, over the player, and has to be answered.
  const added = new MutationObserver(hide);
  for (let at = player.parentElement; at && at !== page.body; at = at.parentElement)
    added.observe(at, { childList: true });

  let over = false;
  const leave = (back = false) => {
    if (over) return;
    over = true;
    added.disconnect();
    view.removeEventListener('keydown', key, true);
    view.removeEventListener('popstate', wentBack);
    for (const other of hidden) other.removeAttribute('inert');
    player.removeAttribute('data-filled');
    if (!back && (view.history.state as Record<string, unknown> | null)?.[ENTRY])
      view.history.back();
    left();
  };
  function key(e: KeyboardEvent) {
    // A dialog over the player has made it out of reach, and Escape is the dialog's.
    if (e.key !== 'Escape' || player.closest('[inert], [aria-hidden="true"]')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    leave();
  }
  const wentBack = () => leave(true);

  player.setAttribute('data-filled', '');
  hide();
  view.history.pushState({ [ENTRY]: true }, '');
  view.addEventListener('keydown', key, true);
  view.addEventListener('popstate', wentBack);
  return () => leave();
}

export interface FullScreen {
  /** The player fills the window, as there's no real full screen: it needs a button to leave. */
  readonly filled: boolean;
  open(): void;
  leave(): void;
}

/** The focus goes to the button in `leaveButton` when the window fills, and back when it's left. */
export function useFullScreen(
  player: RefObject<HTMLElement | null>,
  leaveButton: RefObject<HTMLElement | null>,
): FullScreen {
  const [filled, setFilled] = useState(false);
  const asking = useRef<(() => void) | null>(null);
  const filling = useRef<(() => void) | null>(null);
  const from = useRef<Element | null>(null);

  useEffect(
    () => () => {
      asking.current?.();
      filling.current?.();
    },
    [],
  );

  useEffect(() => {
    if (filled) leaveButton.current?.querySelector('button')?.focus();
    else if (from.current instanceof HTMLElement) {
      from.current.focus();
      from.current = null;
    }
  }, [filled, leaveButton]);

  return {
    filled,
    open: () => {
      const el = player.current;
      if (!el || filling.current) return;
      asking.current?.();
      from.current = el.ownerDocument.activeElement;
      asking.current = askForFullScreen(el, () => {
        filling.current = fillWindow(el, () => {
          filling.current = null;
          setFilled(false);
        });
        setFilled(true);
      });
    },
    leave: () => filling.current?.(),
  };
}
