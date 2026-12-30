import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pressing } from './pressing.ts';

describe('one press from the screen, a keyboard and a gamepad', () => {
  const sent: string[] = [];
  beforeEach(() => {
    sent.length = 0;
    vi.useFakeTimers();
  });
  afterEach(() => void vi.useRealTimers());
  const make = () => pressing((kind, button) => sent.push(`${kind} ${button}`));

  it('is down until the last of them lets go', () => {
    const p = make();
    p.set('screen', 1, true);
    p.set('gamepad', 1, true);
    p.set('gamepad', 1, true);
    p.set('screen', 1, false);
    expect(sent).toEqual(['button 1']);
    p.set('gamepad', 1, false);
    p.set('gamepad', 1, false);
    expect(sent).toEqual(['button 1', 'buttonRelease 1']);
  });

  it('comes again while it’s held, as a key does, and stops', () => {
    const p = make();
    p.set('keyboard', 2, true);
    vi.advanceTimersByTime(499);
    expect(sent).toHaveLength(1);
    vi.advanceTimersByTime(1 + 33 + 33);
    expect(sent).toEqual(['button 2', 'button 2', 'button 2', 'button 2']);
    p.set('screen', 1, true);
    p.letGo();
    expect(sent.slice(-2)).toEqual(['buttonRelease 1', 'buttonRelease 2']);
    vi.advanceTimersByTime(2000);
    expect(sent).toHaveLength(7);
  });
});
