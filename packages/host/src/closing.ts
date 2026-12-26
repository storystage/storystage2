/**
 * Contract: closing the window, in the desktop apps (spec 05 section 6.7). The app holds a close
 * and asks the studio, which saves the film and answers. A page's `beforeunload` question never
 * comes when an app's window is closed, so this does its work there.
 *
 * Owners: S8 (the native side) and S5 (saving, and the question after a failed save). A change
 * here is a `contract` pull request reviewed by both.
 */
import type { ChannelClass, Invoke } from './speech.ts';

/**
 * - `close`: nothing is left to lose. The film is saved, or none needs it.
 * - `stay`: it couldn't be saved, or something else isn't finished, such as an exported film that
 *   hasn't been saved yet. The studio then says why and asks the person.
 */
export const CLOSE_ANSWERS = ['close', 'stay'] as const;
export type CloseAnswer = (typeof CLOSE_ANSWERS)[number];

export interface AppClosing {
  /**
   * Starts listening, with one handler at a time: a later one takes over. It's called each time
   * the window is asked to close, and answers within 5 seconds, or the app asks the person itself.
   * If it throws, the answer is `stay`. Returns how to stop: then a close is answered `close`.
   */
  onClose(handler: () => Promise<CloseAnswer>): () => void;
  /** Close without saving, once the person has chosen that. The handler isn't asked again. */
  closeNow(): Promise<void>;
}

/** The Tauri commands. `close_watch` takes a channel, and `close_answer` a `CloseAnswer`. */
export const CLOSE_COMMANDS = {
  watch: 'close_watch',
  answer: 'close_answer',
  now: 'close_now',
} as const;

/** What the channel carries. Anything else is ignored. */
export const CLOSING_MESSAGE = 'closing';

export function tauriClosing(invoke: Invoke, Channel: ChannelClass): AppClosing {
  let current: (() => Promise<CloseAnswer>) | null = null;
  let watching = false;

  const watch = () => {
    if (watching) return;
    watching = true;
    const channel = new Channel();
    channel.onmessage = (message) => {
      if (message !== CLOSING_MESSAGE) return;
      void (async () => {
        let answer: CloseAnswer;
        try {
          answer = current ? await current() : 'close';
        } catch {
          answer = 'stay';
        }
        await invoke(CLOSE_COMMANDS.answer, { answer }).catch(() => {});
      })();
    };
    // An app with no such command closes as it always did.
    invoke(CLOSE_COMMANDS.watch, { channel }).catch(() => {});
  };

  return {
    onClose(handler) {
      current = handler;
      watch();
      return () => {
        if (current === handler) current = null;
      };
    },
    async closeNow() {
      await invoke(CLOSE_COMMANDS.now);
    },
  };
}
