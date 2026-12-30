import { act, renderHook } from '@testing-library/react';
import type { ModelSource } from '@storystage/stage/babylon';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LosingStage } from './losing-stage.ts';
import type { ModelSourceHandle } from './useModelSource.ts';
import { SAVED_WITHIN, useShownStage } from './useShownStage.ts';

const models = { source: {} as ModelSource } as ModelSourceHandle;

/** A view whose picture was lost and couldn't be made again, on a device that then can. */
async function cannotComeBack(save: () => Promise<boolean>) {
  const stages: LosingStage[] = [];
  let asked = 0;
  const host = { current: document.createElement('div') };
  const { result } = renderHook(() =>
    useShownStage({
      host,
      make: async () => {
        if (++asked === 2) throw new Error('no graphics');
        const stage = new LosingStage();
        stages.push(stage);
        return stage.shown;
      },
      models,
      onLost: () => false,
      save,
      focusHome: () => {},
    }),
  );
  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  await wait(0);
  act(() => stages[0]!.lose());
  act(() => result.current.again());
  await wait(0);
  return { result, stages, wait };
}

describe('a picture that can’t come back', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('waits a while for a save that never answers, then says it isn’t saved, and can be asked again', async () => {
    const { result, stages, wait } = await cannotComeBack(() => new Promise(() => {}));
    await wait(SAVED_WITHIN - 1);
    expect(result.current.trouble?.kind).toBe('lost');
    await wait(1);
    expect(result.current.trouble).toEqual({ kind: 'still', saved: false });
    act(() => result.current.again());
    await wait(0);
    expect(result.current.stage).toBe(stages[1]);
  });

  it('keeps its words when the save answers late', async () => {
    let answer = (_saved: boolean) => {};
    const { result, wait } = await cannotComeBack(
      () => new Promise((done) => void (answer = done)),
    );
    await wait(SAVED_WITHIN);
    answer(true);
    await wait(0);
    expect(result.current.trouble).toEqual({ kind: 'still', saved: false });
  });

  it('says it isn’t saved when the save fails', async () => {
    const { result } = await cannotComeBack(() => Promise.reject(new Error('no disk')));
    expect(result.current.trouble).toEqual({ kind: 'still', saved: false });
  });

  it('says it’s saved as soon as it is', async () => {
    const { result } = await cannotComeBack(async () => true);
    expect(result.current.trouble).toEqual({ kind: 'still', saved: true });
  });
});
