/**
 * Full screen for the player (spec 08, section 2). Where the browser gives it, that's all there is
 * to it. Where it doesn't, the player fills the app's own window instead: Android's web view, in the
 * Google Play version, accepts the request and then drops it, so the answer alone can't be trusted.
 */
import { useEffect, useRef, useState, type RefObject } from 'react';

/** Full screen that goes again this soon was dropped, not left by the viewer. */
export const DROPPED_WITHIN_MS = 500;
/**
 * The same, where the window never became as big as the screen: a slow device takes longer. Past
 * `DROPPED_WITHIN_MS` it's counted in pictures drawn (`onceDrawnFor`), not by a timer.
 */
export const SMALL_WITHIN_MS = 3_000;
/** How long a request may go without an answer. */
export const NO_ANSWER_MS = 2_000;

/** Sizes are rounded where the screen's scale isn't a whole number. */
const ROUNDING_PX = 2;

/** The most one picture counts for, in ms: a longer wait is the page held up. */
const PICTURE_COUNTS_MS = 250;

/**
 * Calls `then` once the page has been drawing for `ms`. A page is told of full screen just before
 * it draws, so one held up (as when a stage starts on a slow device) hasn't been told yet, while a
 * timer goes off first. Returns a function that stops it.
 */
function onceDrawnFor(view: Window, ms: number, then: () => void): () => void {
  let left = ms;
  let last: number | undefined;
  const draw = (now: number) => {
    if (last !== undefined) left -= Math.min(now - last, PICTURE_COUNTS_MS);
    last = now;
    if (left <= 0) then();
    else next = view.requestAnimationFrame(draw);
  };
  let next = view.requestAnimationFrame(draw);
  return () => view.cancelAnimationFrame(next);
}

/** Asks for full screen, and calls `fill` if it isn't given. Returns a function that stops looking. */
function askForFullScreen(player: HTMLElement, fill: () => void): () => void {
  const page = player.ownerDocument;
  const view = page.defaultView!;
  const given = () => page.fullscreenElement === player;
  let over = false;
  let seen = false;
  let early = true;
  /** The window has been as big as the screen, so full screen is real, or can't be told by size. */
  let whole = false;
  let check: ReturnType<typeof setTimeout> | undefined;
  let stopCounting: (() => void) | undefined;
  const measure = () => {
    whole ||=
      Math.max(view.outerWidth, view.innerWidth) >= view.screen.width - ROUNDING_PX &&
      Math.max(view.outerHeight, view.innerHeight) >= view.screen.height - ROUNDING_PX;
  };
  const stop = () => {
    clearTimeout(check);
    stopCounting?.();
    view.removeEventListener('resize', measure);
    page.removeEventListener('fullscreenchange', look);
    over = true;
  };
  const settle = () => {
    if (over) return;
    stop();
    if (!given()) fill();
  };
  /** The window is filled by now, or has been left again, so full screen on top would be in the way. */
  const tooLate = () => {
    if (given()) page.exitFullscreen().catch(() => undefined);
  };
  const giveUpWaiting = () => {
    // Given at the last moment, before the page has been told.
    if (given()) return look();
    settle();
    page.addEventListener('fullscreenchange', tooLate);
  };
  const settleIfWhole = () => {
    early = false;
    if (whole || !given()) settle();
    else stopCounting = onceDrawnFor(view, SMALL_WITHIN_MS - DROPPED_WITHIN_MS, settle);
  };
  function look() {
    if (over) return;
    if (!given()) {
      // Once it has lasted, a window that was as big as the screen was left by the viewer.
      if (seen && whole && !early) stop();
      else if (seen) settle();
      return;
    }
    if (seen) return;
    seen = true;
    measure();
    clearTimeout(check);
    check = setTimeout(settleIfWhole, DROPPED_WITHIN_MS);
  }
  page.addEventListener('fullscreenchange', look);
  view.addEventListener('resize', measure);
  check = setTimeout(giveUpWaiting, NO_ANSWER_MS);
  try {
    // Older web views have no such method, whatever the types say.
    const request = player.requestFullscreen as HTMLElement['requestFullscreen'] | undefined;
    if (!request) settle();
    else request.call(player).then(() => (given() ? look() : settle()), settle);
  } catch {
    settle();
  }
  return () => {
    stop();
    page.removeEventListener('fullscreenchange', tooLate);
  };
}

/** Marks our entry in the page's history. */
const ENTRY = 'storystageFullScreen';

/** Set from asking the page to go back until it has, which a busy page may take a second over. */
let goingBack: Promise<void> | null = null;

function goBack(view: Window): void {
  goingBack = new Promise((done) => {
    const went = () => {
      goingBack = null;
      done();
    };
    view.addEventListener('popstate', went, { once: true });
  });
  view.history.back();
}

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
  let entered = false;
  const enter = () => {
    if (over) return;
    entered = true;
    view.history.pushState({ [ENTRY]: true }, '');
    view.addEventListener('popstate', wentBack);
  };
  const leave = (back = false) => {
    if (over) return;
    over = true;
    added.disconnect();
    view.removeEventListener('keydown', key, true);
    view.removeEventListener('popstate', wentBack);
    for (const other of hidden) other.removeAttribute('inert');
    player.removeAttribute('data-filled');
    if (!back && entered && (view.history.state as Record<string, unknown> | null)?.[ENTRY])
      goBack(view);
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
  view.addEventListener('keydown', key, true);
  // A step back still to come from last time would take a new entry away, and leave at once.
  if (goingBack) void goingBack.then(enter);
  else enter();
  return () => leave();
}

export interface FullScreen {
  /** The player fills the window, as there's no real full screen: it needs a button to leave. */
  readonly filled: boolean;
  /** The player is all there is to see, either way. */
  readonly on: boolean;
  open(): void;
  leave(): void;
}

/** The focus goes to the button in `leaveButton` when the window fills, and back when it's left. */
export function useFullScreen(
  player: RefObject<HTMLElement | null>,
  leaveButton: RefObject<HTMLElement | null>,
): FullScreen {
  const [filled, setFilled] = useState(false);
  const [real, setReal] = useState(false);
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
    const changed = () =>
      setReal(!!player.current && document.fullscreenElement === player.current);
    document.addEventListener('fullscreenchange', changed);
    return () => document.removeEventListener('fullscreenchange', changed);
  }, [player]);

  useEffect(() => {
    if (filled) leaveButton.current?.querySelector('button')?.focus();
    else if (from.current instanceof HTMLElement) {
      from.current.focus();
      from.current = null;
    }
  }, [filled, leaveButton]);

  return {
    filled,
    on: filled || real,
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
