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

/** The Tauri command that opens the device's email for a Prompter report (spec 04 section 4.6). */
export const OPEN_REPORT_EMAIL_COMMAND = 'open_report_email';

/**
 * Opens the device's email with a new message to StoryStage's fixed address, for the learner to
 * send: "Report this reply" › "Email it to StoryStage" (spec 04 section 4.6). The native layer
 * chooses the address and encodes the subject and body; it refuses an empty one, a subject over
 * 200 characters, a body over 2,000 (counted as `Array.from` counts) and control characters other
 * than line breaks and tabs in the body. `true` once the system was asked to open it; `false` when
 * the text was refused or the system couldn't open it, such as with no email app. It never throws.
 */
export type OpenReportEmail = (subject: string, body: string) => Promise<boolean>;

/** The Tauri apps' `openReportEmail`, through the native layer's `open_report_email`. */
export function tauriOpenReportEmail(invoke: Invoke): OpenReportEmail {
  return async (subject, body) => {
    try {
      await invoke(OPEN_REPORT_EMAIL_COMMAND, { subject, body });
      return true;
    } catch {
      return false;
    }
  };
}
