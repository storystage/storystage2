import type { FilmVoices } from '@storystage/export';
import type { Timeline } from '@storystage/playback';
import { exampleProduction } from '@storystage/production';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ModelSourceHandle } from '../stage/useModelSource.ts';
import { useFilmCredits } from './useFilmCredits.ts';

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
