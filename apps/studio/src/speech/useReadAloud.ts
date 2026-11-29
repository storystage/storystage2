/**
 * Reading words aloud with an on-device voice (spec 06 section 3.3), for the study's task card and
 * Learn's step cards and tips. The browser's voices; with none, there's no Read aloud button.
 */
import type * as Speech from '@storystage/speech';
import { useEffect, useRef, useState } from 'react';

/** Reads a text aloud with an on-device voice (spec 06 section 3.3); none, and there's no button. */
export function useReadAloud() {
  const [speech, setSpeech] = useState<typeof Speech | null>(null);
  const [voices, setVoices] = useState<readonly SpeechSynthesisVoice[]>([]);
  const stopping = useRef<(() => void) | null>(null);
  const [reading, setReading] = useState(false);
  useEffect(() => {
    const synth = globalThis.speechSynthesis;
    if (!synth) return;
    let live = true;
    void import('@storystage/speech').then((m) => live && setSpeech(m));
    const read = () => setVoices(synth.getVoices());
    read();
    synth.addEventListener('voiceschanged', read);
    return () => {
      live = false;
      synth.removeEventListener('voiceschanged', read);
      // Stopped when the card closes.
      stopping.current?.();
    };
  }, []);
  const voice = speech ? speech.chooseVoice(voices) : null;
  if (!speech || !voice) return null;
  return {
    reading,
    toggle(text: string) {
      if (stopping.current) {
        stopping.current();
        stopping.current = null;
        setReading(false);
        return;
      }
      const speaker = speech.browserSpeaker(
        globalThis.speechSynthesis,
        voice,
        // The browser's utterance, which the speaker sets as its UtteranceLike says.
        (text) => new SpeechSynthesisUtterance(text) as never,
      );
      setReading(true);
      stopping.current = speech.readAloud(speaker, text, () => {
        stopping.current = null;
        setReading(false);
      });
    },
  };
}
