import { KOKORO_SAMPLE_RATE } from '@storystage/speech';
import { describe, expect, it, vi } from 'vitest';
import { KOKORO_RATE } from './kokoroPlaces.ts';
import { SharedEngine } from './sharedEngine.ts';

// One Kokoro for the studio (spec 06 section 4.6): speak lines and Learn's Read aloud share it, and
// it's let go only once neither is using it, so it never loads twice beside whisper.

const WOMAN = { base: 'bf_emma', accent: 'british' } as const;

function fakeKokoro() {
  const made: { speak: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn> }[] = [];
  const load = vi.fn(async () => {
    const engine = {
      sampleRate: 24_000,
      speak: vi.fn(async (text: string) => new Float32Array(text.length)),
      dispose: vi.fn(),
    };
    made.push(engine);
    return engine;
  });
  return { load, made };
}

describe('SharedEngine', () => {
  it('loads one engine, on the first line, for every user', async () => {
    const { load, made } = fakeKokoro();
    const shared = new SharedEngine(load, 24_000);
    const lines = shared.user();
    const learn = shared.user();
    expect(lines.sampleRate).toBe(24_000);
    expect(load).not.toHaveBeenCalled();
    expect(await lines.speak('Hello', WOMAN)).toHaveLength(5);
    expect(await learn.speak('Hi', WOMAN)).toHaveLength(2);
    expect(load).toHaveBeenCalledTimes(1);
    expect(made[0]!.speak.mock.calls.map((c) => c[0])).toEqual(['Hello', 'Hi']);
  });

  it('lets the engine go only once every user that spoke has let it go', async () => {
    const { made, load } = fakeKokoro();
    const shared = new SharedEngine(load, 24_000);
    const lines = shared.user();
    const learn = shared.user();
    await lines.speak('Hello', WOMAN);
    await learn.speak('Hi', WOMAN);
    lines.dispose();
    expect(made[0]!.dispose).not.toHaveBeenCalled();
    learn.dispose();
    expect(made[0]!.dispose).toHaveBeenCalledTimes(1);
    // A user that never spoke doesn't hold it.
    await learn.speak('Again', WOMAN);
    shared.user().dispose();
    expect(made[0]!.dispose).toHaveBeenCalledTimes(1);
    learn.dispose();
    expect(made[0]!.dispose).toHaveBeenCalledTimes(2);
  });

  it('tries loading again after a load fails', async () => {
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error('no files'))
      .mockResolvedValue({
        sampleRate: 24_000,
        speak: async () => new Float32Array(1),
        dispose() {},
      });
    const user = new SharedEngine(load, 24_000).user();
    await expect(user.speak('Hello', WOMAN)).rejects.toThrow('no files');
    await expect(user.speak('Hello', WOMAN)).resolves.toHaveLength(1);
  });

  it('fails a line whose user let go while Kokoro was loading, as Kokoro does (S1)', async () => {
    let loaded!: (e: {
      sampleRate: number;
      speak: () => Promise<Float32Array>;
      dispose(): void;
    }) => void;
    const speak = vi.fn(async () => new Float32Array(1));
    const load = vi.fn(() => new Promise<never>((resolve) => (loaded = resolve as never)));
    const user = new SharedEngine(load, 24_000).user();
    const line = user.speak('Hello', WOMAN);
    user.dispose();
    loaded({ sampleRate: 24_000, speak, dispose() {} });
    await expect(line).rejects.toThrow('Speak line was closed.');
    expect(speak).not.toHaveBeenCalled();
  });

  it('knows Kokoro’s sample rate before it loads, the same as Kokoro’s own', () => {
    expect(KOKORO_RATE).toBe(KOKORO_SAMPLE_RATE);
  });
});
