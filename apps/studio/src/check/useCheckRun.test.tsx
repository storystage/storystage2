import type * as Check from '@storystage/check';
import { exampleProduction } from '@storystage/production';
import type { Stage } from '@storystage/stage';
import type { ModelSource } from '@storystage/stage/babylon';
import { FakeStage } from '@storystage/stage/testing';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { shelfSound } from '../sound/testing.ts';
import type { StageMaker } from '../stage/makeStage.ts';
import type { ModelSourceHandle } from '../stage/useModelSource.ts';
import { useStudio } from '../studio.ts';
import { useCheckRun } from './useCheckRun.ts';

// The check run's hand-over to S2's runner: what it's given beside the film.

const runs = vi.hoisted(() => [] as unknown[]);
vi.mock('@storystage/check', async (original) => {
  const real = await original<typeof Check>();
  const record = async (run: unknown) => {
    runs.push(run);
    return new Map();
  };
  return { ...real, checkFilm: record, checkScene: record };
});

const DOOR = shelfSound('kenney/Effect/door-creak', 'Door creak', 1.5);

function checking(shelf: ModelSourceHandle['shelf']) {
  const models: ModelSourceHandle = {
    source: {} as ModelSource,
    prepare: async () => undefined,
    item: () => undefined,
    refused: [],
    catalogue: [],
    thumbnail: () => null,
    sketch: () => null,
    shelf,
    shelfBytes: async () => null,
    credits: { models: [], sounds: [] },
  };
  const makeStage: StageMaker = async () => new FakeStage() as Stage;
  return renderHook(() => {
    const studio = useStudio(exampleProduction());
    return useCheckRun({ studio, models, makeStage, startWorker: () => ({}) as never });
  });
}

describe('useCheckRun', () => {
  it('gives the runner Backstage’s sound shelf, so a shelf sound isn’t noted as silent', async () => {
    runs.length = 0;
    const { result } = checking([DOOR]);
    await act(() => result.current.run({ kind: 'film' }));
    await act(() =>
      result.current.run({ kind: 'scene', scene: exampleProduction().scenes[0]!.id }),
    );
    expect(runs).toHaveLength(2);
    for (const run of runs) expect(run).toMatchObject({ shelf: [DOOR] });
  });
});
