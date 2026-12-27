import type { AppClosing, CloseAnswer } from '../closing.ts';

/** Closing for tests and the browser tests' page: no window. `press` is the person's X. */
export interface PretendClosing extends AppClosing {
  /**
   * Asks to close, as the X does, and gives the studio's answer. A press while the studio is still
   * answering asks nothing more, and gives `null`.
   */
  press(): Promise<CloseAnswer | null>;
  /** Whether the window has closed: after `close`, or `closeNow`. */
  closed(): boolean;
}

export function pretendClosing(): PretendClosing {
  let handler: (() => Promise<CloseAnswer>) | null = null;
  let waiting = false;
  let closed = false;
  return {
    onClose(next) {
      handler = next;
      return () => {
        if (handler === next) handler = null;
      };
    },
    async closeNow() {
      closed = true;
    },
    async press() {
      if (waiting) return null;
      waiting = true;
      const answer = await (handler?.() ?? Promise.resolve('close' as const)).catch(
        () => 'stay' as const,
      );
      waiting = false;
      if (answer === 'close') closed = true;
      return answer;
    },
    closed: () => closed,
  };
}
