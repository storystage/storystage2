import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LONGEST_MS, fewPictures } from './fewPictures.ts';

describe('fewPictures', () => {
  let frames: (() => void)[] = [];
  let visibility: DocumentVisibilityState = 'visible';
  beforeEach(() => {
    vi.useFakeTimers();
    frames = [];
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => frames.push(f));
    vi.stubGlobal('cancelAnimationFrame', () => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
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

  it('waits for one that takes a slow graphics card many seconds', async () => {
    const { draw, over } = waiting();
    await draw();
    await vi.advanceTimersByTimeAsync(12_000);
    expect(over()).toBe(false);
    expect([await draw(), await draw()]).toEqual([false, true]);
  });

  it('goes on without them in the end, so the film always starts', async () => {
    const { over } = waiting();
    await vi.advanceTimersByTimeAsync(LONGEST_MS - 1);
    expect(over()).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(over()).toBe(true);
  });

  it('doesn’t wait on a page that’s out of sight, or goes out of sight', async () => {
    const goes = waiting();
    await goes.draw();
    expect(goes.over()).toBe(false);
    visibility = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(goes.over()).toBe(true);
    const already = waiting();
    await vi.advanceTimersByTimeAsync(0);
    expect(already.over()).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});
