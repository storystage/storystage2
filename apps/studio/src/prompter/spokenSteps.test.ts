import { afterEach, describe, expect, it, vi } from 'vitest';
import { deviceVoiceSetting } from '../speech/deviceVoiceSetting.ts';
import { deviceVoice, type StepsNarrator } from './spokenSteps.ts';

// Spoken steps' voice (spec 06 section 2.1; the owner's choice of 1 Dec): the device's own
// on-device English voice, chosen again only when the voices change.

const voice = (name: string, localService = true) => ({
  name,
  lang: 'en-GB',
  localService,
  default: false,
  voiceURI: name,
});

function fakeSynth(voices: ReturnType<typeof voice>[]) {
  const listeners = new Set<() => void>();
  const synth = {
    voices,
    getVoices: () => synth.voices,
    speak: vi.fn(),
    cancel: vi.fn(),
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
    changed: () => listeners.forEach((l) => l()),
  };
  vi.stubGlobal('speechSynthesis', synth);
  return synth;
}

async function watching() {
  const given: StepsNarrator[] = [];
  const stop = deviceVoice.watch((n) => given.push(n));
  // The speech package loads.
  await vi.waitFor(() => expect(given.length).toBeGreaterThan(0), { timeout: 10_000 });
  return { given, stop };
}

describe('deviceVoice', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it('gives the voice once, and not again when the wait for late voices is over', async () => {
    fakeSynth([voice('Hazel')]);
    const { given, stop } = await watching();
    expect(given).toHaveLength(1);
    expect(given[0]!.speaker).not.toBeNull();
    // A new narrator would make a new queue, stopping what's being read.
    await new Promise((r) => setTimeout(r, 1700));
    expect(given).toHaveLength(1);
    stop();
  });

  it('waits for voices that come late, and says there are none after the wait', async () => {
    const synth = fakeSynth([]);
    const given: StepsNarrator[] = [];
    const stop = deviceVoice.watch((n) => given.push(n));
    await new Promise((r) => setTimeout(r, 300));
    expect(given).toHaveLength(0);
    synth.voices = [voice('Hazel')];
    synth.changed();
    expect(given).toHaveLength(1);
    expect(given[0]!.speaker).not.toBeNull();
    stop();

    fakeSynth([]);
    const none: StepsNarrator[] = [];
    const stop2 = deviceVoice.watch((n) => none.push(n));
    await vi.waitFor(() => expect(none).toHaveLength(1), { timeout: 3000 });
    expect(none[0]!.speaker).toBeNull();
    stop2();
  });

  it('chooses again only when the voice it would choose changes', async () => {
    const synth = fakeSynth([voice('Hazel')]);
    const { given, stop } = await watching();
    synth.changed();
    expect(given).toHaveLength(1);
    // An online voice is never used: still Hazel.
    synth.voices = [voice('Hazel'), voice('Cloud', false)];
    synth.changed();
    expect(given).toHaveLength(1);
    synth.voices = [voice('Amy')];
    synth.changed();
    expect(given).toHaveLength(2);
    stop();
  });

  it('speaks in the voice chosen in Settings, and in the new one when it changes', async () => {
    const synth = fakeSynth([voice('Daniel'), voice('Hazel')]);
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        voice: unknown = null;
        text: string;
        constructor(text: string) {
          this.text = text;
        }
      },
    );
    const heard = (n: StepsNarrator) => {
      n.speaker!.speak('Step 1.', () => {});
      return (synth.speak.mock.calls.at(-1)![0] as { voice: { name: string } }).voice.name;
    };
    deviceVoiceSetting.set('Hazel');
    const { given, stop } = await watching();
    expect(given).toHaveLength(1);
    expect(heard(given[0]!)).toBe('Hazel');
    deviceVoiceSetting.set('Daniel');
    expect(given).toHaveLength(2);
    expect(heard(given[1]!)).toBe('Daniel');
    // A voice no longer on the device is the first one offered: still Daniel, so nothing changes.
    deviceVoiceSetting.set('Gone');
    expect(given).toHaveLength(2);
    stop();
    // Once stopped, a new choice gives nothing.
    deviceVoiceSetting.set('Hazel');
    expect(given).toHaveLength(2);
  });
});
