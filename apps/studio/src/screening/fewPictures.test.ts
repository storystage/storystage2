import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LONGEST_MS, fewPictures } from './fewPictures.ts';

describe('fewPictures', () => {
  let frames: (() => void)[] = [];
  beforeEach(() => {
    vi.useFakeTimers();
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => frames.push(f));
    vi.stubGlobal('cancelAnimationFrame', () => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  /** Whether it's over, as each picture is drawn. */
  function waiting() {
    let over = false;
    void fewPictures().then(() => (over = true));
    const draw = async () => {
      frames.pop()?.();
      await vi.advanceTimersByTimeAsync(0);
      return over;
    };
    return { draw, over: () => over };
  }

  it('waits for three pictures', async () => {
    const { draw } = waiting();
    expect([await draw(), await draw(), await draw()]).toEqual([false, false, true]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('goes on without them in the end, as a page out of sight draws none', async () => {
    const { over } = waiting();
    await vi.advanceTimersByTimeAsync(LONGEST_MS - 1);
    expect(over()).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(over()).toBe(true);
  });
});
