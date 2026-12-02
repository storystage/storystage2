/**
 * Settings › Voices' choice of this device's own voice (spec 06 section 2.1): the on-device voice
 * that Spoken steps and Read it to me speak in. It's kept on the device, as the voices are the
 * device's. None chosen, or one no longer on the device, is the first voice offered
 * (`chooseVoice`).
 */
import { useSyncExternalStore } from 'react';

const KEY = 'storystage.deviceVoice';

/*
 * Nothing listens for the `storage` event, so another window sees a new choice only when it next
 * reads it. The apps have one window, and the browser version's second tab has no Spoken steps
 * running in the device's voice to follow it (S7's note on #902).
 */
export const deviceVoiceSetting = (() => {
  const listeners = new Set<() => void>();
  const read = (): string | null => {
    try {
      return window.localStorage.getItem(KEY);
    } catch {
      return null;
    }
  };
  let session: string | null | undefined;
  return {
    /** The chosen voice's `voiceURI`, or null for the first voice offered. */
    get: (): string | null => (session === undefined ? read() : session),
    set(voiceURI: string | null) {
      session = undefined;
      try {
        if (voiceURI === null) window.localStorage.removeItem(KEY);
        else window.localStorage.setItem(KEY, voiceURI);
      } catch {
        // Storage refused: the choice lasts until the page closes.
        session = voiceURI;
      }
      for (const l of [...listeners]) l();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
})();

export function useDeviceVoiceSetting(): [string | null, (voiceURI: string | null) => void] {
  const chosen = useSyncExternalStore(
    deviceVoiceSetting.subscribe,
    deviceVoiceSetting.get,
    () => null,
  );
  return [chosen, deviceVoiceSetting.set];
}
