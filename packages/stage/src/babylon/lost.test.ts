import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine.js';
import { Observable } from '@babylonjs/core/Misc/observable.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COMES_BACK_WITHIN, goneNow, whenLost } from './lost.ts';

const engine = (more: object = {}) =>
  ({
    isDisposed: false,
    onContextLostObservable: new Observable(),
    onContextRestoredObservable: new Observable(),
    ...more,
  }) as unknown as AbstractEngine & { isDisposed: boolean };

describe('losing the graphics', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('is told once WebGPU’s device has gone', async () => {
    let go = () => {};
    const gone = new Promise<void>((r) => (go = r));
    const lost = vi.fn();
    whenLost(engine({ _device: { lost: gone } }), lost);
    await Promise.resolve();
    expect(lost).not.toHaveBeenCalled();
    go();
    await gone;
    await Promise.resolve();
    expect(lost).toHaveBeenCalledTimes(1);
  });

  it('says nothing when the stage was closed, which ends its device too', async () => {
    const lost = vi.fn();
    whenLost(engine({ isDisposed: true, _device: { lost: Promise.resolve() } }), lost);
    await Promise.resolve();
    await Promise.resolve();
    expect(lost).not.toHaveBeenCalled();
  });

  it('waits for WebGL to come back by itself', () => {
    const [e, lost] = [engine(), vi.fn()];
    whenLost(e, lost);
    e.onContextLostObservable.notifyObservers(e);
    vi.advanceTimersByTime(COMES_BACK_WITHIN - 1);
    e.onContextRestoredObservable.notifyObservers(e);
    vi.advanceTimersByTime(COMES_BACK_WITHIN * 2);
    expect(lost).not.toHaveBeenCalled();
  });

  it('is told when WebGL doesn’t come back, once however often it goes', () => {
    const [e, lost] = [engine(), vi.fn()];
    whenLost(e, lost);
    for (let i = 0; i < 2; i++) {
      e.onContextLostObservable.notifyObservers(e);
      vi.advanceTimersByTime(COMES_BACK_WITHIN);
    }
    expect(lost).toHaveBeenCalledTimes(1);
  });

  it('is told at once for an export, which can’t leave frames out', () => {
    const [e, lost] = [engine(), vi.fn()];
    whenLost(e, lost, 0);
    e.onContextLostObservable.notifyObservers(e);
    expect(lost).toHaveBeenCalledTimes(1);
  });

  it('knows WebGL has gone before the page is told', () => {
    expect(goneNow(engine({ _gl: { isContextLost: () => true } }))).toBe(true);
    expect(goneNow(engine({ _gl: { isContextLost: () => false } }))).toBe(false);
    expect(goneNow(engine())).toBe(false);
  });
});
