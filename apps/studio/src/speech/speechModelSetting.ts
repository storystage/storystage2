/**
 * Talk to type's model on this device (spec 06 section 1.3): the built-in one (`tiny.en-q5_1`,
 * bundled, decision 0057) unless the learner chose the more accurate one (`tiny.en`) in Settings.
 * Kept on the device, as the model is. Dictation uses the chosen one once it's downloaded, and
 * the built-in one until then (`Dictation`'s own fallback).
 */
import { SPEECH_MODEL_NAMES, type SpeechModelName } from '@storystage/host';
import { useSyncExternalStore } from 'react';

const KEY = 'storystage.speechModel';

/** The bundled model, always there. */
export const BUILT_IN: SpeechModelName = 'tiny.en-q5_1';

export const speechModelSetting = (() => {
  const listeners = new Set<() => void>();
  let session: SpeechModelName | undefined;
  const read = (): SpeechModelName => {
    if (session !== undefined) return session;
    try {
      const kept = window.localStorage.getItem(KEY);
      return (SPEECH_MODEL_NAMES as readonly string[]).includes(kept ?? '')
        ? (kept as SpeechModelName)
        : BUILT_IN;
    } catch {
      return BUILT_IN;
    }
  };
  return {
    get: read,
    set(name: SpeechModelName) {
      session = undefined;
      try {
        if (name === BUILT_IN) window.localStorage.removeItem(KEY);
        else window.localStorage.setItem(KEY, name);
      } catch {
        // Storage refused: the choice lasts until the page closes.
        session = name;
      }
      for (const l of [...listeners]) l();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
})();

export function useSpeechModelSetting(): [SpeechModelName, (name: SpeechModelName) => void] {
  const chosen = useSyncExternalStore(
    speechModelSetting.subscribe,
    speechModelSetting.get,
    () => BUILT_IN,
  );
  return [chosen, speechModelSetting.set];
}
