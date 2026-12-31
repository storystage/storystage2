import type { FilmVoices } from '@storystage/export';
import type { Timeline } from '@storystage/playback';
import { exampleProduction } from '@storystage/production';
import type { Stage } from '@storystage/stage';
import { FakeStage } from '@storystage/stage/testing';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ModelSourceHandle } from '../stage/useModelSource.ts';
import { AT_REST_MS, SOON_MS, useFilmCredits } from './useFilmCredits.ts';

// When the section knows whether the voices are credited (S1's review of WP11.8).

const film = exampleProduction();
const scene = film.scenes[0]!.id;
/** A film with two voiced lines, that doesn't wait for the viewer. */
const timeline: Timeline = {
  scenes: [{ scene, transition: null, start: 0, length: 4e6, own: 4e6, waits: false }],
  blocks: [],
  lines: ['Hello.', 'Goodbye.'].map((text, i) => ({
    scene,
    object: 'penguin',
    text,
    kind: 'caption' as const,
    start: i * 2e6,
    duration: 1e6,
    length: 1e6,
  })),
  sounds: [],
  length: 4e6,
  end: { kind: 'ended' },
  missing: [],
};
const models = { item: () => undefined, shelf: [] } as unknown as ModelSourceHandle;
const OPENING: ModelSourceHandle = { ...models, opening: true };

/** Voices whose lines are made by hand, and whose `prepare` ends only with `finish`. */
function handVoices(made: string[] = []) {
  const listeners = new Set<() => void>();
  let finish!: () => void;
  const prepare = vi.fn(() => new Promise<void>((r) => (finish = r)));
  const voices: FilmVoices = {
    sampleRate: 24_000,
    prepare,
    sound: (l) => (made.includes(l.text) ? new Float32Array(1) : undefined),
    subscribe: (l) => (listeners.add(l), () => void listeners.delete(l)),
  };
  const make = (text: string) =>
    act(() => {
      made.push(text);
      for (const l of listeners) l();
    });
  return { voices, prepare, make, finish: () => act(async () => finish()) };
}

function setup(first: FilmVoices | undefined, opening = false) {
  const { result, rerender } = renderHook(
    ({ voices, opening }: { voices: FilmVoices | undefined; opening: boolean }) =>
      useFilmCredits({
        production: film,
        timeline,
        failed: false,
        models: opening ? OPENING : models,
        voices,
        makeStage: () => Promise.reject(new Error('Not needed.')),
        startWorker: () => {
          throw new Error('Not needed.');
        },
        seed: 1,
        busy: false,
        soon: false,
      }),
    { initialProps: { voices: first, opening } },
  );
  const now = () => {
    const c = result.current;
    return c.kind === 'ready' ? c.blocks.map((b) => b.heading) : c.kind;
  };
  return { now, give: (voices: FilmVoices) => rerender({ voices, opening: false }) };
}

describe('useFilmCredits: the voices (S1)', () => {
  it('is still finding out while Backstage opens, whose models it would leave out', () => {
    const v = handVoices(['Hello.']);
    const t = setup(v.voices, true);
    expect(t.now()).toBe('working');
    t.give(v.voices);
    expect(t.now()).toEqual(['Voices']);
  });

  it('goes back to finding out when the voices load after the film, never a short list', async () => {
    const v = handVoices();
    const t = setup(undefined);
    expect(t.now()).toEqual([]);
    t.give(v.voices);
    expect(t.now()).toBe('working');
    v.make('Hello.');
    // One line is enough: `prepare` hasn't finished.
    expect(t.now()).toEqual(['Voices']);
  });

  it('knows at once when a line has its sound already, and makes nothing', () => {
    const v = handVoices(['Goodbye.']);
    expect(setup(v.voices).now()).toEqual(['Voices']);
    expect(v.prepare).not.toHaveBeenCalled();
  });

  it('credits none when no line can be voiced, until one is, as after a download', async () => {
    const v = handVoices();
    const t = setup(v.voices);
    expect(t.now()).toBe('working');
    await v.finish();
    expect(t.now()).toEqual([]);
    v.make('Hello.');
    expect(t.now()).toEqual(['Voices']);
  });
});

describe('useFilmCredits: a film that waits is measured again when nothing else needs the device', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  /** The hidden stages asked for, each handed over by `give` and never loaded until let go. */
  function waiting(first: { busy?: boolean; soon?: boolean } = {}) {
    const asked: ((stage: Stage) => void)[] = [];
    const waits: Timeline = {
      ...timeline,
      scenes: timeline.scenes.map((s) => ({ ...s, waits: true })),
    };
    const { rerender, unmount } = renderHook(
      ({ busy, soon }: { busy: boolean; soon: boolean }) =>
        useFilmCredits({
          production: film,
          timeline: waits,
          failed: false,
          models,
          voices: undefined,
          makeStage: () => new Promise<Stage>((resolve) => asked.push(resolve)),
          startWorker: () => ({ port: { post: () => {}, listen: () => () => {} } }) as never,
          seed: 1,
          busy,
          soon,
        }),
      { initialProps: { busy: false, soon: false, ...first } },
    );
    /** The nth stage is made, and stays on its first load, as a big scene's does. */
    const give = async (n: number) => {
      const stage = new FakeStage();
      stage.load = () => new Promise(() => {});
      await act(async () => asked[n]!(stage as Stage));
      return { gone: () => stage.calls.some((c) => c.method === 'dispose') };
    };
    const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
    const now = (props: { busy?: boolean; soon?: boolean }) =>
      rerender({ busy: false, soon: false, ...props });
    return { asked, give, wait, now, unmount };
  }

  it('waits until the film has been at rest for a moment', async () => {
    const { asked, wait } = waiting();
    await wait(AT_REST_MS - 1);
    expect(asked).toHaveLength(0);
    await wait(1);
    expect(asked).toHaveLength(1);
  });

  it('starts that moment again after a play', async () => {
    const { asked, wait, now } = waiting();
    await wait(AT_REST_MS - 1);
    now({ busy: true });
    await wait(AT_REST_MS * 3);
    now({ busy: false });
    await wait(AT_REST_MS - 1);
    expect(asked).toHaveLength(0);
    await wait(1);
    expect(asked).toHaveLength(1);
  });

  it('lets its stage go as soon as Play is pressed, though its scene is still loading', async () => {
    const { asked, give, wait, now } = waiting();
    await wait(AT_REST_MS);
    const first = await give(0);
    expect(first.gone()).toBe(false);
    now({ busy: true });
    expect(first.gone()).toBe(true);
    // And measures it again after, so the credits still come.
    now({ busy: false });
    await wait(AT_REST_MS);
    expect(asked).toHaveLength(2);
    expect((await give(1)).gone()).toBe(false);
  });

  it('lets go a stage that comes after Play was pressed', async () => {
    const { give, wait, now } = waiting();
    await wait(AT_REST_MS);
    now({ busy: true });
    expect((await give(0)).gone()).toBe(true);
  });

  it('lets its stage go when the tab does', async () => {
    const { give, wait, unmount } = waiting();
    await wait(AT_REST_MS);
    const first = await give(0);
    unmount();
    expect(first.gone()).toBe(true);
  });

  it('hardly waits for Export film, and goes on with one that has begun', async () => {
    const { asked, give, wait, now } = waiting({ soon: true });
    await wait(SOON_MS);
    expect(asked).toHaveLength(1);
    const first = await give(0);
    now({ soon: false });
    await wait(AT_REST_MS);
    expect(first.gone()).toBe(false);
    expect(asked).toHaveLength(1);
  });
});
