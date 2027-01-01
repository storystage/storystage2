import { describe, expect, it } from 'vitest';
import {
  LineCache,
  LinePlayer,
  NOT_RECORDED,
  lineKey,
  lineSeconds,
  makeLine,
  sayLine,
  type AudioOut,
  type Line,
  type SpeechEngine,
} from './lines.ts';
import { VOICE_LEVELS } from './loudness.ts';
import { PAUSE_SECONDS } from './pauses.ts';
import { voiceFor } from './presets.ts';
import { changeVoice } from './voice-change.ts';

const RATE = 24_000;

/** A fake engine: a second of a 200 Hz tone for every word, and a log of what it was asked. */
function fakeEngine() {
  const asked: string[] = [];
  const waiting: (() => void)[] = [];
  let hold = false;
  const engine: SpeechEngine = {
    sampleRate: RATE,
    async speak(text, voice) {
      asked.push(`${voice.base}: ${text}`);
      if (hold) await new Promise<void>((r) => waiting.push(r));
      const n = text.split(' ').length * RATE * 0.3;
      return Float32Array.from(
        { length: n },
        (_, i) => 0.5 * Math.sin((2 * Math.PI * 200 * i) / RATE),
      );
    },
  };
  return {
    engine,
    asked,
    holdNext: () => (hold = true),
    release: () => {
      hold = false;
      waiting.splice(0).forEach((r) => r());
    },
  };
}

const emma = voiceFor('woman', 'british', 0);
const line = (text: string, voice = emma): Line => ({ text, voice, seconds: lineSeconds(text) });

describe('lineSeconds', () => {
  it('times a line from its words, unless the block gives a duration', () => {
    expect(lineSeconds('Here is the key.')).toBe(2);
    expect(lineSeconds('Here is the key.', 5)).toBe(5);
  });
});

describe('LineCache', () => {
  it('makes each line once, and shares a sound between identical lines', async () => {
    const f = fakeEngine();
    const cache = new LineCache(f.engine);
    await cache.prepare([line('Here is the key.'), line('Here is the key.'), line('Thank you.')]);
    await cache.prepare([line('Here is the key.'), line('Thank you.')]);
    expect(f.asked).toEqual(['bf_emma: Here is the key.', 'bf_emma: Thank you.']);
    expect(cache.size).toBe(2);
    expect(cache.get(line('Thank you.'))!.length).toBeGreaterThan(0);
  });

  it('fits each sound to its line’s time', async () => {
    const cache = new LineCache(fakeEngine().engine);
    const short = { ...line('one two three four five six seven eight'), seconds: 1.5 };
    await cache.prepare([short]);
    expect(cache.get(short)!.length).toBe(1.5 * RATE);
  });

  it('lets go of lines no longer in the code, and makes a new voice’s line again', async () => {
    const f = fakeEngine();
    const cache = new LineCache(f.engine);
    await cache.prepare([line('Hello.')]);
    const george = voiceFor('man', 'british', 0);
    await cache.prepare([line('Hello.', george)]);
    expect(cache.size).toBe(1);
    expect(cache.get(line('Hello.'))).toBeUndefined();
    expect(f.asked).toEqual(['bf_emma: Hello.', 'bm_george: Hello.']);
  });

  describe('with lines recorded ahead', () => {
    const LEVEL = 0.25;
    /** A recording, `seconds` long, for these words alone. */
    const recordings = (words: readonly string[], seconds = 1) => {
      const asked: string[] = [];
      const get = async (l: Line, rate: number) => {
        asked.push(l.text);
        return words.includes(l.text) ? new Float32Array(seconds * rate).fill(LEVEL) : null;
      };
      return { get, asked };
    };

    it('uses them, and never asks the engine for one', async () => {
      const f = fakeEngine();
      const cache = new LineCache(f.engine, recordings(['Hello.', 'Goodbye.']).get);
      let made = 0;
      expect(await cache.prepare([line('Hello.'), line('Goodbye.')], () => made++)).toEqual([]);
      expect(cache.get(line('Hello.'))![0]).toBe(LEVEL);
      expect([cache.size, made]).toEqual([2, 2]);
      expect(f.asked).toEqual([]);
    });

    it('has the engine make the others, and one whose recording fails', async () => {
      const f = fakeEngine();
      const cache = new LineCache(f.engine, async (l, rate) => {
        if (l.text === 'Broken.') throw new Error('no');
        return recordings(['Hello.']).get(l, rate);
      });
      const all = [line('Broken.'), line('Hello.'), line('New.')];
      expect(await cache.prepare(all)).toEqual([]);
      expect(f.asked).toEqual(['bf_emma: Broken.', 'bf_emma: New.']);
      expect(cache.size).toBe(3);
    });

    it('fits one to its line’s time, so a changed length keeps the recording', async () => {
      const f = fakeEngine();
      const cache = new LineCache(f.engine, recordings(['Hello.'], 3).get);
      const short = { ...line('Hello.'), seconds: 1.5 };
      await cache.prepare([line('Hello.')]);
      await cache.prepare([short]);
      expect(cache.get(short)!.length).toBe(1.5 * RATE);
      expect(f.asked).toEqual([]);
    });

    it('can go by them alone, and says which lines have none', async () => {
      const f = fakeEngine();
      const cache = new LineCache(f.engine, recordings(['Hello.']).get);
      const all = [line('Hello.'), line('New.')];
      expect(await cache.prepare(all, undefined, { recordedOnly: true })).toEqual([
        { line: line('New.'), message: NOT_RECORDED },
      ]);
      expect(f.asked).toEqual([]);
      // Once the voices are here, only what's missing is made.
      expect(await cache.prepare(all)).toEqual([]);
      expect(f.asked).toEqual(['bf_emma: New.']);
    });

    it('doesn’t keep one that comes after the code has lost its line', async () => {
      let give = () => {};
      const cache = new LineCache(fakeEngine().engine, (l, rate) =>
        l.text === 'Gone.'
          ? new Promise((r) => (give = () => r(new Float32Array(rate))))
          : Promise.resolve(null),
      );
      const first = cache.prepare([line('Gone.')]);
      await cache.prepare([line('Kept.')]);
      give();
      await first;
      expect(cache.get(line('Gone.'))).toBeUndefined();
      expect(cache.size).toBe(1);
    });
  });

  it('stops making lines the newer code deleted', async () => {
    const f = fakeEngine();
    const cache = new LineCache(f.engine);
    f.holdNext();
    const first = cache.prepare([line('Gone soon.'), line('Also gone.')]);
    await Promise.resolve();
    const second = cache.prepare([line('Kept.')]);
    f.release();
    await Promise.all([first, second]);
    expect(f.asked).toEqual(['bf_emma: Gone soon.', 'bf_emma: Kept.']);
    expect(cache.get(line('Gone soon.'))).toBeUndefined();
    expect(cache.get(line('Kept.'))).toBeDefined();
  });

  it('carries on past a line it can’t make, and says which', async () => {
    const f = fakeEngine();
    const failing: SpeechEngine = {
      sampleRate: RATE,
      speak: (text, voice) =>
        text === 'Broken.' ? Promise.reject(new Error('no sound')) : f.engine.speak(text, voice),
    };
    const cache = new LineCache(failing);
    const failures = await cache.prepare([line('Before.'), line('Broken.'), line('After.')]);
    expect(failures).toEqual([{ line: line('Broken.'), message: 'no sound' }]);
    expect(cache.get(line('Before.'))).toBeDefined();
    expect(cache.get(line('After.'))).toBeDefined();
    expect(cache.get(line('Broken.'))).toBeUndefined();
  });

  it('forgets everything on clear, as after an accent change', async () => {
    const cache = new LineCache(fakeEngine().engine);
    await cache.prepare([line('Hello.')]);
    cache.clear();
    expect(cache.size).toBe(0);
  });

  it('keys a line by its words, voice and time', () => {
    expect(lineKey(line('Hi.'))).toBe(lineKey(line('Hi.')));
    expect(lineKey(line('Hi.'))).not.toBe(lineKey({ ...line('Hi.'), seconds: 3 }));
  });
});

describe('LinePlayer', () => {
  function fakeOut() {
    const log: string[] = [];
    const out: AudioOut = {
      play: (s, rate, delay = 0) =>
        log.push(`play ${s.length / rate}s${delay ? ` in ${delay}s` : ''}`),
      stop: () => log.push('stop'),
    };
    return { out, log };
  }

  it('plays a ready line, cutting the one before, and stops on cue', async () => {
    const cache = new LineCache(fakeEngine().engine);
    await cache.prepare([line('Here is the key.'), line('Thank you.')]);
    const { out, log } = fakeOut();
    const player = new LinePlayer(cache, out);
    expect(player.start(line('Here is the key.'))).toBe(true);
    expect(player.start(line('Thank you.'))).toBe(true);
    player.stop();
    expect(log).toEqual(['stop', 'play 1.2s', 'stop', 'play 0.6s', 'stop']);
  });

  it('passes a delay on, for a line known ahead of its picture', async () => {
    const cache = new LineCache(fakeEngine().engine);
    await cache.prepare([line('Thank you.')]);
    const { out, log } = fakeOut();
    expect(new LinePlayer(cache, out).start(line('Thank you.'), 0.1)).toBe(true);
    expect(log).toEqual(['stop', 'play 0.6s in 0.1s']);
  });

  it('is silent for a line not ready yet: the caption shows without it', () => {
    const { out, log } = fakeOut();
    const player = new LinePlayer(new LineCache(fakeEngine().engine), out);
    expect(player.start(line('Not made yet.'))).toBe(false);
    expect(log).toEqual(['stop']);
  });
});

describe('a voice with its own loudness', () => {
  it('is as loud from a recording as when the same line is made live', async () => {
    const george = voiceFor('big-animal', 'british', 0);
    expect(VOICE_LEVELS[george.base]).not.toBe(0);
    const said = line('I am very hungry', george);
    const live = new LineCache(fakeEngine().engine);
    await live.prepare([said]);

    // As the recordings are made: the engine's sound, changed. It's then played as it is.
    const plain = await fakeEngine().engine.speak(said.text, george);
    const file = changeVoice(plain, RATE, george);
    const { engine, asked } = fakeEngine();
    const recorded = new LineCache(engine, () => Promise.resolve(file));
    await recorded.prepare([said]);

    expect(asked).toEqual([]);
    expect(recorded.get(said)).toEqual(live.get(said));
  });
});

describe('a pause at "…"', () => {
  const text = 'I mean… nothing at all.'; // the fake engine says a word in 0.3 s
  const said = (seconds: number): Line => ({ text, voice: emma, seconds });

  it('is in the line, which is said in parts', async () => {
    const { engine, asked } = fakeEngine();
    const sound = await makeLine(engine, said(5));
    expect(asked).toEqual([`${emma.base}: I mean…`, `${emma.base}: nothing at all.`]);
    expect(sound.length / RATE).toBeCloseTo(5 * 0.3 + PAUSE_SECONDS, 2);
  });

  it('is left out where it would cost the line its end', async () => {
    const { engine, asked } = fakeEngine();
    // 1.5 s of words fit in 1.5 s; with the pause, 1.9 s can't be sped up enough.
    const sound = await makeLine(engine, said(1.5));
    expect(asked.at(-1)).toBe(`${emma.base}: ${text}`);
    expect(sound.length / RATE).toBeCloseTo(1.5, 3);
    expect(sound).toEqual(await engine.speak(text, emma)); // as it was: not sped up, nor faded
  });

  it('is the same in a recording as in the line made live', async () => {
    const file = await sayLine(fakeEngine().engine, { text, voice: emma });
    const { engine, asked } = fakeEngine();
    const recorded = new LineCache(engine, () => Promise.resolve(file));
    await recorded.prepare([said(5)]);
    expect(asked).toEqual([]);
    expect(recorded.get(said(5))).toEqual(await makeLine(fakeEngine().engine, said(5)));
  });
});
