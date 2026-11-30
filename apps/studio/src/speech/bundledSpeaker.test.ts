import { voiceFor, type AudioOut, type Speaker, type SpeechEngine } from '@storystage/speech';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bundledSpeaker, type Sound } from './bundledSpeaker.ts';

// Read aloud in StoryStage's own voice (decision 0077, with 0068's voices; the owner's choices of
// 30 Nov): each piece from its recording, else made live by Kokoro, else the browser's voice.

const RATE = 100;
const WOMAN = voiceFor('woman', 'british', 0);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** A second of sound for each word. */
const soundOf = (text: string, rate = RATE): Sound => ({
  samples: new Float32Array(text.split(' ').length * rate).fill(0.1),
  rate,
});

function fakes({
  fail = new Set<string>(),
  recorded = new Set<string>(),
}: { fail?: ReadonlySet<string>; recorded?: ReadonlySet<string> } = {}) {
  const asked: string[] = [];
  const engine: SpeechEngine = {
    sampleRate: RATE,
    speak: async (text) => {
      asked.push(text);
      if (fail.has(text)) throw new Error('Speak line was closed.');
      return soundOf(text).samples;
    },
  };
  const played: { length: number; rate: number }[] = [];
  const out: AudioOut = {
    play: vi.fn((s: Float32Array, rate: number) => played.push({ length: s.length, rate })),
    stop: vi.fn(),
  };
  const lookedUp: string[] = [];
  const recordings = async (piece: string) => {
    lookedUp.push(piece);
    return recorded.has(piece) ? soundOf(piece, 50) : null;
  };
  return { engine, out, asked, played, recordings, lookedUp };
}

const said = (speaker: Speaker, text: string) => {
  const done = vi.fn();
  speaker.speak(text, done);
  return done;
};

describe('bundledSpeaker', () => {
  it('plays a piece’s recording, with no Kokoro, and ends once it has been heard', async () => {
    const { out, played, recordings, asked, engine } = fakes({
      recorded: new Set(['Press it now']),
    });
    const speaker = bundledSpeaker({
      recorded: recordings,
      engine,
      voice: WOMAN,
      out,
      browser: null,
    });
    const done = said(speaker, 'Press it now');
    await vi.advanceTimersByTimeAsync(0);
    expect(played).toEqual([{ length: 150, rate: 50 }]);
    expect(asked).toEqual([]);
    await vi.advanceTimersByTimeAsync(2900);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('makes a piece with no recording live, in the voice', async () => {
    const { engine, out, asked, played, recordings } = fakes();
    const speaker = bundledSpeaker({
      recorded: recordings,
      engine,
      voice: WOMAN,
      out,
      browser: null,
    });
    const done = said(speaker, 'Press Rehearse now');
    await vi.advanceTimersByTimeAsync(0);
    expect(asked).toEqual(['Press Rehearse now']);
    expect(played).toEqual([{ length: 3 * RATE, rate: RATE }]);
    await vi.advanceTimersByTimeAsync(3000);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('gets the pieces ahead, each once, so the next is ready as one ends', async () => {
    const { engine, out, lookedUp, recordings } = fakes();
    const speaker = bundledSpeaker({
      recorded: recordings,
      engine,
      voice: WOMAN,
      out,
      browser: null,
    });
    speaker.prepare(['One.', 'Two words.']);
    said(speaker, 'One.');
    await vi.advanceTimersByTimeAsync(0);
    expect(lookedUp).toEqual(['One.', 'Two words.']);
  });

  it('stops at once: the sound, and pieces still coming aren’t played', async () => {
    const { engine, out, played, recordings } = fakes();
    const speaker = bundledSpeaker({
      recorded: recordings,
      engine,
      voice: WOMAN,
      out,
      browser: null,
    });
    const done = said(speaker, 'One two');
    speaker.cancel();
    await vi.advanceTimersByTimeAsync(5000);
    expect(played).toEqual([]);
    expect(out.stop).toHaveBeenCalled();
    expect(done).not.toHaveBeenCalled();
  });

  it('says a piece with no sound in the browser’s voice, or skips it with none', async () => {
    const { engine, out, played, recordings } = fakes({ fail: new Set(['Broken']) });
    const browser: Speaker = { speak: vi.fn((_t, end) => end()), cancel: vi.fn() };
    const done = said(
      bundledSpeaker({ recorded: recordings, engine, voice: WOMAN, out, browser }),
      'Broken',
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(browser.speak).toHaveBeenCalledWith('Broken', expect.any(Function));
    expect(done).toHaveBeenCalledTimes(1);
    // No Kokoro on the device: the browser's voice too.
    said(bundledSpeaker({ recorded: recordings, engine: null, voice: WOMAN, out, browser }), 'Hi');
    await vi.advanceTimersByTimeAsync(0);
    expect(browser.speak).toHaveBeenCalledWith('Hi', expect.any(Function));
    expect(played).toEqual([]);
    const alone = said(
      bundledSpeaker({ recorded: recordings, engine: null, voice: WOMAN, out, browser: null }),
      'Broken',
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(alone).toHaveBeenCalledTimes(1);
  });
});
