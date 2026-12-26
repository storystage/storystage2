/**
 * Updates a test steps through, with no app and no download: `set` moves to any state, and `asked`
 * says what the studio asked for. Nothing moves by itself, so a test decides what each one leads
 * to. Not for a release.
 */
import {
  UpdateError,
  type AppUpdates,
  type UpdateErrorCode,
  type UpdateState,
} from '../updates.ts';

export interface PretendUpdates extends AppUpdates {
  /** Changes part of the state and tells the listeners, as the native layer would. */
  set(change: Partial<UpdateState>): void;
  /** Every request so far, in order, such as `check` or `installOnClose true`. */
  readonly asked: readonly string[];
  /** The next request is refused with this code. */
  refuseNext(code: UpdateErrorCode): void;
}

const START: UpdateState = {
  phase: 'idle',
  managedBy: null,
  heldAt: null,
  withdrawn: null,
  automatic: false,
  automaticLocked: false,
  onClose: false,
  notice: false,
  checkedAt: null,
  offer: null,
  received: 0,
  needed: null,
  error: null,
};

export function pretendUpdates(start: Partial<UpdateState> = {}): PretendUpdates {
  const listeners = new Set<() => void>();
  const asked: string[] = [];
  let state: UpdateState = { ...START, ...start };
  let refusal: UpdateErrorCode | null = null;
  const set = (change: Partial<UpdateState>) => {
    state = { ...state, ...change };
    for (const listener of [...listeners]) listener();
  };
  const ask = async (what: string, change?: Partial<UpdateState>) => {
    asked.push(what);
    if (refusal) {
      const code = refusal;
      refusal = null;
      throw new UpdateError(code);
    }
    if (change) set(change);
  };
  return {
    state: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    check: () => ask('check'),
    download: () => ask('download'),
    cancel: () => ask('cancel'),
    notNow: () => ask('notNow', { notice: false }),
    installNow: () => ask('installNow'),
    installOnClose: (on) => ask(`installOnClose ${on}`, { onClose: on }),
    setAutomatic: (on) => ask(`setAutomatic ${on}`, state.automaticLocked ? {} : { automatic: on }),
    set,
    asked,
    refuseNext(code) {
      refusal = code;
    },
  };
}
