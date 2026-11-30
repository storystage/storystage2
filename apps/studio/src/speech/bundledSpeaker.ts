/**
 * A `Speaker` in StoryStage's own voice (decision 0068), for Learn's Read aloud (0077): each piece
 * `readAloud` gives it is played from its recording (`learn/recordings.ts`), or else made live by
 * Kokoro in the reading voice where Kokoro is on the device, and ends once it has been heard.
 * `prepare` gets the pieces ahead, in order, so the next is ready as one ends.
 *
 * A piece with neither is said in the browser's voice, if there is one, or skipped, so reading
 * never stalls.
 */
import {
  changeVoice,
  type AudioOut,
  type CastVoice,
  type Speaker,
  type SpeechEngine,
} from '@storystage/speech';

/** A piece's sound. */
export interface Sound {
  readonly samples: Float32Array;
  readonly rate: number;
}

export interface BundledSpeakerOptions {
  /** A piece's recording, if it has one. */
  readonly recorded: (piece: string) => Promise<Sound | null>;
  /** Kokoro, where it's on the device, for a piece with no recording; else `null`. */
  readonly engine: SpeechEngine | null;
  readonly voice: CastVoice;
  readonly out: AudioOut;
  /** The browser's voice, for a piece there's no sound for. */
  readonly browser: Speaker | null;
}

export interface BundledSpeaker extends Speaker {
  /** Starts getting these pieces, in order, before they're asked for. */
  prepare(pieces: readonly string[]): void;
}

export function bundledSpeaker(options: BundledSpeakerOptions): BundledSpeaker {
  const { recorded, engine, voice, out, browser } = options;
  let made = new Map<string, Promise<Sound | null>>();
  let heard: ReturnType<typeof setTimeout> | null = null;
  // Each speak, and each cancel, is a new turn: a piece got for an older one isn't played.
  let turn = 0;
  const live = (text: string): Promise<Sound | null> =>
    engine
      ? engine.speak(text, voice).then(
          (plain) => ({
            samples: changeVoice(plain, engine.sampleRate, voice),
            rate: engine.sampleRate,
          }),
          () => null,
        )
      : Promise.resolve(null);
  const get = (text: string) => {
    let sound = made.get(text);
    if (!sound) {
      sound = recorded(text).then(
        (r) => r ?? live(text),
        () => live(text),
      );
      made.set(text, sound);
    }
    return sound;
  };
  return {
    prepare(pieces) {
      for (const piece of pieces) void get(piece);
    },
    speak(text, onEnd) {
      const mine = ++turn;
      void get(text).then((sound) => {
        if (mine !== turn) return;
        if (!sound || sound.samples.length === 0) {
          if (browser) browser.speak(text, onEnd);
          else onEnd();
          return;
        }
        out.play(sound.samples, sound.rate);
        heard = setTimeout(
          () => {
            heard = null;
            if (mine === turn) onEnd();
          },
          (sound.samples.length / sound.rate) * 1000,
        );
      });
    },
    cancel() {
      turn++;
      if (heard) clearTimeout(heard);
      heard = null;
      out.stop();
      browser?.cancel();
      made = new Map();
    },
  };
}
