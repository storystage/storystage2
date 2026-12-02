/**
 * Reading words aloud when the learner presses for it (spec 06 section 3.3), for the study's task
 * card and Learn's step cards and tips. Learn is given StoryStage's own voice through
 * `ReadingVoiceContext` (decision 0077, with 0068's voices; `readingVoice.ts`): its words'
 * recordings, else Kokoro where it's on the device, else the browser's on-device voice. The
 * study's card isn't given it, so it reads in the browser's voice. With no voice, there's no
 * button.
 */
import type * as Speech from '@storystage/speech';
import { useContext, useEffect, useRef, useState } from 'react';
import type * as Bundled from './bundledSpeaker.ts';
import { useDeviceVoiceSetting } from './deviceVoiceSetting.ts';
import { LEARN_SPEED, learnVoice } from '../learn/recordings.ts';
import { ReadingVoiceContext } from './readingVoice.ts';

type Loaded = typeof Speech & typeof Bundled;

/**
 * `shown`: whether there's anything to read now. Until there is, nothing is loaded: the step card
 * is there all the time, and loading the speech package as the studio started (on Android, with no
 * browser voice, since #872) left the apps' first seconds busy enough to lose a call's answer.
 */
export function useReadAloud(shown: boolean) {
  const bundled = useContext(ReadingVoiceContext);
  const [speech, setSpeech] = useState<Loaded | null>(null);
  const [voices, setVoices] = useState<readonly SpeechSynthesisVoice[]>([]);
  // Whether StoryStage's voices are on the device, as the reader opened.
  const [kept, setKept] = useState(false);
  const stopping = useRef<(() => void) | null>(null);
  const [reading, setReading] = useState(false);
  // The device's voice chosen in Settings › Voices (spec 06 section 2.1).
  const [chosen] = useDeviceVoiceSetting();
  useEffect(() => {
    const synth = globalThis.speechSynthesis;
    if (!shown || (!synth && !bundled)) return;
    let live = true;
    void Promise.all([import('@storystage/speech'), import('./bundledSpeaker.ts')]).then(
      ([m, b]) => live && setSpeech({ ...m, ...b }),
    );
    void bundled?.kept().then((k) => live && setKept(k));
    const read = () => setVoices(synth?.getVoices() ?? []);
    read();
    synth?.addEventListener('voiceschanged', read);
    return () => {
      live = false;
      synth?.removeEventListener('voiceschanged', read);
      // Stopped when the card closes.
      stopping.current?.();
    };
  }, [bundled, shown]);
  const voice = speech ? speech.chooseVoice(voices, chosen ?? undefined) : null;
  // Learn's own voice: its recordings in the device's accent, or Kokoro on the device.
  const own = bundled && (kept || bundled.recordedIn(bundled.accent())) ? bundled : null;
  if (!speech || (!own && !voice)) return null;
  return {
    reading,
    /** Reads `text`, or several texts one after another (the step card's intro, words and hint). */
    toggle(text: string | readonly string[]) {
      const texts = typeof text === 'string' ? [text] : text;
      if (stopping.current) {
        stopping.current();
        setReading(false);
        return;
      }
      const browser = voice
        ? speech.browserSpeaker(
            globalThis.speechSynthesis,
            voice,
            // The browser's utterance, which the speaker sets as its UtteranceLike says; slowed for
            // Learn as its own voice is (the owner's choice of 30 Nov), not for the study's card.
            (text) => {
              const utterance = new SpeechSynthesisUtterance(text);
              if (bundled) utterance.rate = LEARN_SPEED;
              return utterance as never;
            },
          )
        : null;
      let speaker: Speech.Speaker;
      if (own) {
        const reading = learnVoice(speech.voiceFor('woman', own.accent(), 0));
        const mine = speech.bundledSpeaker({
          recorded: (piece) => own.recorded(piece, reading),
          engine: kept ? own.engine : null,
          voice: reading,
          out: own.out(() => speech.webAudioOut()),
          browser,
        });
        mine.prepare(texts.flatMap((t) => speech.speakable(t)));
        own.busy();
        speaker = mine;
      } else speaker = browser!;
      const end = () => {
        stopping.current = null;
        own?.idle();
      };
      setReading(true);
      // Each text in turn; Stop stops the one being read.
      let stop = () => {};
      const next = (i: number): void => {
        if (i >= texts.length) {
          end();
          setReading(false);
          return;
        }
        stop = speech.readAloud(speaker, texts[i]!, () => next(i + 1));
      };
      // Set before the first, which may end at once (nothing to say).
      stopping.current = () => {
        stop();
        end();
      };
      next(0);
    },
  };
}
