/**
 * The studio's one Kokoro (spec 06 section 4.6): speak lines (`Voices`) and Learn's Read aloud
 * (decision 0077) each have a user of it, so it loads once, on the first line either asks for,
 * and is let go only when every user that has spoken has let it go. It never sits in memory twice,
 * beside whisper, on a 4 GB Chromebook.
 *
 * It's loaded by `load`, which imports the speech package, so nothing of Kokoro is in the studio's
 * first download.
 */
import type { SpeechEngine } from '@storystage/speech';

type Engine = SpeechEngine & { dispose(): void };

export class SharedEngine {
  readonly #load: () => Promise<Engine>;
  readonly #sampleRate: number;
  #engine: Promise<Engine> | null = null;
  #loaded: Engine | null = null;
  /** The users that have spoken since they last let it go. */
  readonly #using = new Set<object>();

  /** `sampleRate` is Kokoro's, known before it loads (`KOKORO_SAMPLE_RATE`). */
  constructor(load: () => Promise<Engine>, sampleRate: number) {
    this.#load = load;
    this.#sampleRate = sampleRate;
  }

  /** A user's own handle: its `dispose` lets the engine go unless another user is speaking. */
  user(): Engine {
    const me = {};
    return {
      sampleRate: this.#sampleRate,
      speak: async (text, voice) => {
        this.#using.add(me);
        return (await this.#get()).speak(text, voice);
      },
      dispose: () => {
        this.#using.delete(me);
        if (this.#using.size === 0) this.#loaded?.dispose();
      },
    };
  }

  #get(): Promise<Engine> {
    this.#engine ??= this.#load().then(
      (engine) => (this.#loaded = engine),
      (e: unknown) => {
        // Tried again for the next line.
        this.#engine = null;
        throw e;
      },
    );
    return this.#engine;
  }
}
