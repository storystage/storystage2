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
/** The buttons that play a film or a scene: the Screening room's, and the scene view's. */
const CONTROLS = '.sr-controls, .pr-scene-controls';

export interface ViewerKeys {
  /** What holds the stage's canvas. */
  readonly host: RefObject<HTMLElement | null>;
  readonly production: Production;
  /** The scene on the stage; `null` for none. */
  readonly scene: SceneId | null;
  readonly playing: boolean;
}

export function useViewerKeys({ host, production, scene, playing }: ViewerKeys): void {
  const listens =
    playing && scene !== null && viewerActs(production.program, production, scene).keys;
  const on = useRef(listens);
  useEffect(() => {
    on.current = listens;
  }, [listens]);
  useEffect(() => {
    const pass = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey || !PASSED.test(e.key)) return;
      const from = e.target;
      const idle =
        from === document.body ||
        (from instanceof HTMLButtonElement && from.closest(CONTROLS) !== null);
      // A key let go is always passed on, so one held while the film pauses isn't stuck down.
      if (!idle || (e.type === 'keydown' && !on.current)) return;
      const canvas = host.current?.querySelector('canvas');
      if (!canvas) return;
      canvas.dispatchEvent(new KeyboardEvent(e.type, { key: e.key, shiftKey: e.shiftKey }));
      // The arrows would scroll the page as well.
      if (e.type === 'keydown' && e.key.startsWith('Arrow')) e.preventDefault();
    };
    window.addEventListener('keydown', pass, true);
    window.addEventListener('keyup', pass, true);
    return () => {
      window.removeEventListener('keydown', pass, true);
      window.removeEventListener('keyup', pass, true);
    };
  }, [host]);
}
