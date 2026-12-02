import { voiceFor, type AudioOut, type SpeechEngine } from '@storystage/speech';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { learnVoice } from '../learn/recordings.ts';
import { deviceVoiceSetting } from './deviceVoiceSetting.ts';
import { readingVoice, ReadingVoiceContext, type ReadingVoice } from './readingVoice.ts';
import { useReadAloud } from './useReadAloud.ts';

// Learn's Read aloud (decision 0077) in StoryStage's own voices (0068), the owner's choices of
// 30 Nov: a woman's voice in the device's accent; the browser's voice until the browser version
// has downloaded the voices; the study's card unchanged (it passes no voice).

afterEach(() => {
  delete (globalThis as { speechSynthesis?: unknown }).speechSynthesis;
  window.localStorage.clear();
  vi.useRealTimers();
});

function Reader({
  text = 'Press Rehearse.',
  shown = true,
}: {
  text?: string | readonly string[];
  shown?: boolean;
}) {
  const reader = useReadAloud(shown);
  if (!reader) return <p>No voice</p>;
  return (
    <button type="button" onClick={() => reader.toggle(text)}>
      {reader.reading ? 'Stop reading' : 'Read aloud'}
    </button>
  );
}

function fakeVoice(kept: boolean, recorded: readonly string[] = []) {
  const keptCheck = vi.fn(async () => kept);
  const looked: { piece: string; base: string; accent: string }[] = [];
  const asked: { text: string; base: string; accent: string }[] = [];
  const engine: SpeechEngine & { dispose(): void } = {
    sampleRate: 1000,
    speak: async (text, v) => {
      asked.push({ text, base: v.base, accent: v.accent });
      return new Float32Array(2000);
    },
    dispose: vi.fn(),
  };
  const out: AudioOut = { play: vi.fn(), stop: vi.fn() };
  const voice = readingVoice({
    engine,
    accent: () => 'american',
    kept: keptCheck,
    rest: 60_000,
    out: () => out,
    recordings: {
      has: (accent) => recorded.length > 0 && accent === 'american',
      get: async (piece, v) => {
        looked.push({ piece, base: v.base, accent: v.accent });
        return recorded.includes(piece) ? { samples: new Float32Array(3000), rate: 1500 } : null;
      },
    },
  });
  return { voice, engine, out, asked, looked, keptCheck };
}

const page = (voice: ReadingVoice | null) =>
  render(
    <ReadingVoiceContext value={voice}>
      <Reader />
    </ReadingVoiceContext>,
  );

/** A browser with one on-device voice, saying each utterance at once: its words @ its rate. */
function browserVoice(names: readonly string[] = ['Libby'], by: string[] = []) {
  const spoken: string[] = [];
  const synth = {
    getVoices: () =>
      names.map((name, i) => ({
        voiceURI: name === 'Libby' ? 'v' : name,
        name,
        lang: 'en-GB',
        localService: true,
        default: i === 0,
      })),
    speak: (u: {
      text: string;
      rate: number;
      voice: { name: string } | null;
      onend: (() => void) | null;
    }) => {
      spoken.push(`${u.text} @ ${u.rate}`);
      by.push(u.voice?.name ?? '');
      queueMicrotask(() => u.onend?.());
    },
    cancel: vi.fn(),
    addEventListener() {},
    removeEventListener() {},
  };
  (globalThis as { speechSynthesis?: unknown }).speechSynthesis = synth;
  (globalThis as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance = class {
    text: string;
    voice: unknown = null;
    lang = '';
    rate = 1;
    onend: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(text: string) {
      this.text = text;
    }
  };
  return spoken;
}

describe('Read aloud', () => {
  it('reads in a woman’s voice of StoryStage’s own, in the device’s accent', async () => {
    const { voice, asked, out } = fakeVoice(true);
    page(voice);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Read aloud' }));
    const woman = learnVoice(voiceFor('woman', 'american', 0));
    await waitFor(() =>
      expect(asked).toEqual([{ text: 'Press Rehearse.', base: woman.base, accent: 'american' }]),
    );
    expect(out.play).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Stop reading' })).toBeTruthy();
    await waitFor(() => screen.getByRole('button', { name: 'Read aloud' }), { timeout: 4000 });
  });

  it('plays the recording, with no Kokoro and no browser voice on the device', async () => {
    const { voice, asked, looked, out } = fakeVoice(false, ['Press Rehearse.']);
    page(voice);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Read aloud' }));
    const woman = learnVoice(voiceFor('woman', 'american', 0));
    await waitFor(() => expect(out.play).toHaveBeenCalledWith(expect.any(Float32Array), 1500));
    expect(looked).toEqual([{ piece: 'Press Rehearse.', base: woman.base, accent: 'american' }]);
    expect(asked).toEqual([]);
  });

  it('offers Read aloud with no browser voice, where StoryStage’s are', async () => {
    page(fakeVoice(true).voice);
    expect(await screen.findByRole('button', { name: 'Read aloud' })).toBeTruthy();
  });

  it('reads in the device’s voice chosen in Settings (spec 06 section 2.1)', async () => {
    const by: string[] = [];
    browserVoice(['Libby', 'Hazel'], by);
    deviceVoiceSetting.set('Hazel');
    page(null);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Read aloud' }));
    await waitFor(() => expect(by).toEqual(['Hazel']));
    // Chosen again while open: the next reading is in the new one.
    act(() => deviceVoiceSetting.set('v'));
    await user.click(await screen.findByRole('button', { name: 'Read aloud' }));
    await waitFor(() => expect(by).toEqual(['Hazel', 'Libby']));
  });

  it('reads in the browser’s voice, slowed as Learn’s is, until the voices are downloaded', async () => {
    const spoken = browserVoice();
    const { voice, asked } = fakeVoice(false);
    page(voice);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Read aloud' }));
    await waitFor(() => expect(spoken).toEqual(['Press Rehearse. @ 0.85']));
    expect(asked).toEqual([]);
  });

  it('loads nothing while there is nothing to read, as the step card with no film open', async () => {
    const { voice, keptCheck } = fakeVoice(true, ['Press Rehearse.']);
    const getVoices = vi.fn(() => []);
    (globalThis as { speechSynthesis?: unknown }).speechSynthesis = {
      getVoices,
      addEventListener() {},
      removeEventListener() {},
    };
    const shown = (on: boolean) => (
      <ReadingVoiceContext value={voice}>
        <Reader shown={on} />
      </ReadingVoiceContext>
    );
    const { rerender } = render(shown(false));
    await act(async () => {});
    expect(keptCheck).not.toHaveBeenCalled();
    expect(getVoices).not.toHaveBeenCalled();
    rerender(shown(true));
    expect(await screen.findByRole('button', { name: 'Read aloud' })).toBeTruthy();
  });

  it('reads several texts one after another, as the step card’s intro, words and hint', async () => {
    const spoken = browserVoice();
    render(<Reader text={['Every film starts with a plan.', 'Press Rehearse.']} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Read aloud' }));
    await waitFor(() =>
      expect(spoken).toEqual(['Every film starts with a plan. @ 1', 'Press Rehearse. @ 1']),
    );
    await waitFor(() => screen.getByRole('button', { name: 'Read aloud' }));
  });

  it('has no button with neither voice', async () => {
    page(fakeVoice(false).voice);
    expect(await screen.findByText('No voice')).toBeTruthy();
    await act(async () => {});
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('reads in the browser’s voice with no StoryStage voice given, as the study’s card', async () => {
    const spoken = browserVoice();
    page(null);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Read aloud' }));
    await waitFor(() => expect(spoken).toEqual(['Press Rehearse. @ 1']));
  });

  it('lets Kokoro go a while after the last reading, not while reading', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { voice, engine } = fakeVoice(true);
    voice.busy();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(engine.dispose).not.toHaveBeenCalled();
    voice.idle();
    await vi.advanceTimersByTimeAsync(59_000);
    expect(engine.dispose).not.toHaveBeenCalled();
    voice.busy();
    voice.idle();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(engine.dispose).toHaveBeenCalledTimes(1);
  });
});
