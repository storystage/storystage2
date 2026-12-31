/**
 * Keys for a scene that listens for them (`keyPress`, the arrows), without clicking the picture
 * first: that click could set off the scene's own click block (D's find, 25 Dec 2026). Straight
 * after Play or Rehearse, the focus is on that button or on nothing, so a letter, a number or an
 * arrow pressed there goes to the picture. Space and Enter still work the button, and a key typed
 * anywhere else stays there.
 */
import { viewerActs, type Production, type SceneId } from '@storystage/production';
import { useEffect, useRef, type RefObject } from 'react';

const PASSED = /^(?:[a-z0-9]|Arrow(?:Left|Right|Up|Down))$/i;
/**
 * The buttons that play a film or a scene: the Screening room's, with the one that leaves the player
 * filling the window, the scene view's, and the buttons for the scene's own keys.
 */
const CONTROLS = '.sr-controls, .sr-leave, .pr-scene-controls, .ss-keys';

const byButton = new WeakSet<Event>();
/**
 * Sends the picture a key that an on-screen button pressed or let go. The button lets go of its own,
 * so it's never counted as one that a keyboard holds: the space bar on the on-screen Space would let
 * it go twice.
 */
export function sendFromButton(canvas: Element, type: 'keydown' | 'keyup', key: string): void {
  const event = new KeyboardEvent(type, { key });
  byButton.add(event);
  canvas.dispatchEvent(event);
}

export interface ViewerKeys {
  /** What holds the stage's canvas. */
  readonly host: RefObject<HTMLElement | null>;
  readonly production: Production;
  /** The scene on the stage; `null` for none. */
  readonly scene: SceneId | null;
  readonly playing: boolean;
}

export function useViewerKeys({ host, production, scene, playing }: ViewerKeys): void {
  // The arrows and letters steer a joystick too, and 1 and 2 press its buttons (spec 22, 5.2).
  const acts = scene === null ? null : viewerActs(production.program, production, scene);
  const listens = playing && acts !== null && (acts.keys || acts.joystick);
  const on = useRef(listens);
  useEffect(() => {
    on.current = listens;
  }, [listens]);
  useEffect(() => {
    // The keys the picture has heard pressed and not let go, here or on the picture itself, each with
    // its own name, as `ArrowUp`.
    const down = new Map<string, string>();
    const pass = (e: KeyboardEvent) => {
      if (byButton.has(e)) return;
      const canvas = host.current?.querySelector('canvas');
      if (!canvas) return;
      // Shift may have come or gone since the press.
      const key = e.key.toLowerCase();
      const heard = e.target === canvas;
      const send = () =>
        canvas.dispatchEvent(
          // Which key it is, and that the computer repeats it, for two held at once (`HeldKeys`).
          new KeyboardEvent(e.type, {
            key: e.key,
            code: e.code,
            repeat: e.repeat,
            shiftKey: e.shiftKey,
          }),
        );
      if (e.type === 'keyup') {
        // Let go wherever the focus is by now, playing or paused, so none is stuck down. One the
        // picture never heard pressed isn't the viewer's doing (S5).
        if (down.delete(key) && !heard) send();
        return;
      }
      if (heard) {
        down.set(key, e.key);
        return;
      }
      if (!PASSED.test(e.key)) return;
      if (!on.current || e.ctrlKey || e.altKey || e.metaKey) return;
      const from = e.target;
      const idle =
        from === document.body ||
        (from instanceof HTMLButtonElement && from.closest(CONTROLS) !== null);
      if (!idle) return;
      send();
      // Afterwards, as a button for the same key that was kept on lets go of it first (spec 22, 5.1).
      down.set(key, e.key);
      // The arrows would scroll the page as well.
      if (e.key.startsWith('Arrow')) e.preventDefault();
    };
    // A key let go in another window is never heard here, so it's let go as this one loses the focus.
    // Not when only the picture does: pressing an on-screen key takes it (S3).
    const left = (e: FocusEvent) => {
      const canvas = host.current?.querySelector('canvas');
      if (!canvas || e.target instanceof Node) return;
      const keys = [...down.values()];
      down.clear();
      for (const key of keys) canvas.dispatchEvent(new KeyboardEvent('keyup', { key }));
    };
    window.addEventListener('keydown', pass, true);
    window.addEventListener('keyup', pass, true);
    window.addEventListener('blur', left, true);
    return () => {
      window.removeEventListener('keydown', pass, true);
      window.removeEventListener('keyup', pass, true);
      window.removeEventListener('blur', left, true);
    };
  }, [host]);
}
