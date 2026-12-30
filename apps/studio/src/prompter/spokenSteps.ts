/**
 * Spoken steps (spec 06 section 3; workplan 14.2; WP13c): the Prompter's steps read aloud as they
 * land, in the device's own voice (the owner's choice of 1 Dec 2026: the steps are new words each
 * time, so they can't be recorded ahead as Learn's are, and Kokoro makes them slower than they're
 * spoken). Off until the learner turns it on, and kept for each learner on the device.
 *
 * The panel's conversation is the captions: each change, explanation and reply shows as it always
 * has, and the one being read is marked. S7's `NarrationQueue` reads them in turn, cuts older steps
 * short when the build runs ahead, and starts afresh at each new request. Nothing is loaded until
 * Spoken steps is on.
 */
import type { PanelEntry } from '@storystage/prompter';
import type * as Speech from '@storystage/speech';
import { useEffect, useMemo, useRef, useState } from 'react';
import { deviceVoiceSetting } from '../speech/deviceVoiceSetting.ts';
import { notHereWords } from './notHere.ts';

/** The voice and the queue, loaded once Spoken steps is on. `speaker` is null with no voice. */
export interface StepsNarrator {
  readonly speaker: Speech.Speaker | null;
  readonly Queue: typeof Speech.NarrationQueue;
}

/** Where Spoken steps' voice comes from: the device's (`deviceVoice`), or a stand-in in tests. */
export interface StepsVoice {
  /** Calls `on` with the narrator, and again when the device's voices change. Returns a stop. */
  watch(on: (narrator: StepsNarrator) => void): () => void;
}

/** How long to wait for the browser's voices before saying there are none (they can come late). */
const VOICES_WAIT_MS = 1500;

/**
 * The device's on-device English voice (spec 06 section 2.1): the one chosen in Settings › Voices,
 * else en-GB first, at its usual pace.
 */
export const deviceVoice: StepsVoice = {
  watch(on) {
    const synth = globalThis.speechSynthesis;
    let live = true;
    let speech: typeof Speech | null = null;
    let waited = false;
    // The voice last given ('' for none): a new narrator makes a new queue, which stops what's
    // being read, so it's given again only when the voice it would choose changes.
    let given: string | undefined;
    const pick = () => {
      if (!live || !speech) return;
      const voices = synth?.getVoices() ?? [];
      // The voices can arrive after a moment: none yet isn't none at all, until the wait is over.
      if (voices.length === 0 && synth && !waited) return;
      const voice = speech.chooseVoice(voices, deviceVoiceSetting.get() ?? undefined);
      const now = voice?.voiceURI ?? '';
      if (now === given) return;
      given = now;
      on({
        speaker: voice
          ? speech.browserSpeaker(
              synth,
              voice,
              (text) => new SpeechSynthesisUtterance(text) as never,
            )
          : null,
        Queue: speech.NarrationQueue,
      });
    };
    void import('@storystage/speech').then((m) => {
      speech = m;
      pick();
    });
    const timer = setTimeout(() => {
      waited = true;
      pick();
    }, VOICES_WAIT_MS);
    synth?.addEventListener('voiceschanged', pick);
    // Another voice chosen in Settings.
    const unchosen = deviceVoiceSetting.subscribe(pick);
    return () => {
      live = false;
      clearTimeout(timer);
      synth?.removeEventListener('voiceschanged', pick);
      unchosen();
    };
  },
};

const keyOf = (learner: string | null) => `storystage.spokenSteps.${learner ?? 'device'}`;

/** Whether `learner` turned Spoken steps on, on this device. Off until they do. */
export function readSpokenSteps(learner: string | null): boolean {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(keyOf(learner)) ?? 'false') === true;
  } catch {
    return false;
  }
}

export function writeSpokenSteps(learner: string | null, on: boolean): void {
  try {
    globalThis.localStorage?.setItem(keyOf(learner), JSON.stringify(on));
  } catch {
    // Kept for this session only.
  }
}

/** What the queue is given for one entry, or null for one that isn't read. */
function itemOf(entry: PanelEntry, index: number): Speech.NarrationItem | null {
  const id = String(index);
  switch (entry.kind) {
    case 'change':
      return { id, text: entry.text, ...(entry.step === undefined ? {} : { step: entry.step }) };
    case 'explain':
    case 'reply':
      return { id, text: entry.text };
    // Read, as the text it stands in for isn't: a listener would miss why there's no plan.
    case 'notHere':
      return { id, text: notHereWords(entry) };
    default:
      return null;
  }
}

export interface SpokenSteps {
  readonly on: boolean;
  setOn(on: boolean): void;
  /** `none`: on, with no voice on the device; captions show alone. */
  readonly voice: 'off' | 'loading' | 'none' | 'ready';
  /** The conversation entry being read, by its place. */
  readonly speaking: number | null;
  /** Stop, or Esc: what's being read and what's waiting are dropped. It undoes nothing. */
  stop(): void;
}

export function useSpokenSteps(
  entries: readonly PanelEntry[],
  learner: string | null,
  voice: StepsVoice,
): SpokenSteps {
  const [on, setOnState] = useState(() => readSpokenSteps(learner));
  const [forLearner, setForLearner] = useState(learner);
  if (forLearner !== learner) {
    setForLearner(learner);
    setOnState(readSpokenSteps(learner));
  }
  const [narrator, setNarrator] = useState<StepsNarrator | null>(null);
  useEffect(() => {
    if (!on) return;
    const stop = voice.watch(setNarrator);
    // Turned off, or another voice: the last narrator goes with it.
    return () => {
      stop();
      setNarrator(null);
    };
  }, [on, voice]);

  const [speaking, setSpeaking] = useState<number | null>(null);
  const queue = useMemo(
    () =>
      narrator?.speaker
        ? new narrator.Queue(narrator.speaker, {
            spoken: true,
            onEvent: (e) => {
              if (e.type === 'speaking') setSpeaking(Number(e.id));
              else if (e.type === 'spoken')
                setSpeaking((now) => (now === Number(e.id) ? null : now));
              else if (e.type === 'stopped') setSpeaking(null);
            },
          })
        : null,
    [narrator],
  );
  // A queue let go of (turned off, or the voices changed) stops speaking.
  useEffect(() => () => queue?.stop(), [queue]);

  // Only what lands from now on is read: turning it on doesn't read the conversation back.
  const seen = useRef(entries.length);
  const loading = on && narrator === null;
  useEffect(() => {
    // The voice is on its way: what lands meanwhile waits for it, from the latest request on.
    if (loading) {
      const asked = entries.findLastIndex((e) => e.kind === 'asked');
      seen.current = Math.max(Math.min(seen.current, entries.length), asked);
      return;
    }
    /**
     * A new request, or a new conversation: what's left isn't read. The queue cancels with no
     * event (its `stopped` means the learner pressed Stop), so the mark goes here (S7's review).
     */
    const newRequest = () => {
      queue?.newRequest();
      setSpeaking(null);
    };
    // A new conversation drops what's left.
    if (entries.length < seen.current) newRequest();
    let said = Math.min(seen.current, entries.length);
    for (const entry of entries.slice(said)) {
      // A reply is read once it's whole.
      if (entry.kind === 'reply' && !entry.done) break;
      // A new request drops what's left of the last one.
      if (entry.kind === 'asked') newRequest();
      const item = itemOf(entry, said);
      if (item) queue?.say(item);
      said++;
    }
    seen.current = said;
  }, [entries, queue, loading]);

  return {
    on,
    setOn(next) {
      setOnState(next);
      writeSpokenSteps(learner, next);
    },
    voice: !on ? 'off' : loading ? 'loading' : narrator?.speaker ? 'ready' : 'none',
    speaking,
    stop() {
      queue?.stop();
    },
  };
}
