/**
 * Links out of StoryStage, to the system's browser (spec 05 section 7b; spec 07 section 9.6a).
 * About's credits link to each licence's deed and each item's own page. In the browser version
 * a plain link opens them; in the Tauri apps the native layer opens them, and only those.
 */
import type { Invoke } from './speech.ts';

/** The Tauri command that opens a credit's link in the system's browser. */
export const OPEN_LINK_COMMAND = 'open_link';

/**
 * Opens a link in the system's browser. `true` once the system was asked to open it; `false`
 * when the native layer refused it (`not_allowed`: not one of the shipped credits' links) or
 * couldn't open it. It never throws.
 */
export type OpenLink = (url: string) => Promise<boolean>;

/** The Tauri apps' `openLink`, through the native layer's `open_link`. */
export function tauriOpenLink(invoke: Invoke): OpenLink {
  return async (url) => {
    try {
      await invoke(OPEN_LINK_COMMAND, { url });
      return true;
    } catch {
      return false;
    }
  };
}
