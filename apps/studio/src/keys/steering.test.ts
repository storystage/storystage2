import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NO_PUSH, pushOf, steering, type Push } from './steering.ts';

beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }));
afterEach(() => void vi.useRealTimers());

const push = (across: number, forwards: number): Push => ({ across, forwards });
function sending() {
  const sent: Push[] = [];
  return { sent, steer: steering((p) => sent.push(p)) };
}

describe('one push from everything that steers (spec 22, 5.2)', () => {
  it('hears of a change only, in steps of a tenth', () => {
    const { sent, steer } = sending();
    steer.push('joystick', push(0.52, 0));
    vi.advanceTimersByTime(100);
    steer.push('joystick', push(0.48, 0.04));
    expect(sent).toEqual([push(0.5, 0)]);
    steer.push('joystick', push(-3, 0));
    expect(sent.at(-1)).toEqual(push(-1, 0));
  });

  it('is sent at most 10 times a second, ending where it is, and a let go at once', () => {
    const { sent, steer } = sending();
    for (let ms = 0; ms < 300; ms++) {
      steer.push('joystick', push(ms / 300, 0));
      vi.advanceTimersByTime(1);
    }
    vi.advanceTimersByTime(100);
    expect(sent.length).toBeGreaterThan(2);
    expect(sent.length).toBeLessThanOrEqual(4);
    expect(sent.at(-1)).toEqual(push(1, 0));
    steer.push('joystick', push(0.3, 0));
    steer.push('joystick', push(0.6, 0));
    steer.push('joystick', NO_PUSH);
    expect(sent.at(-1)).toEqual(NO_PUSH);
    const { length } = sent;
    vi.advanceTimersByTime(1000);
    expect(sent).toHaveLength(length);
  });

  it('goes with the one pushed furthest, and back to another when that’s let go', () => {
    const { sent, steer } = sending();
    steer.push('gamepad', push(0, 0.4));
    vi.advanceTimersByTime(100);
    steer.push('keyboard', push(1, 0));
    vi.advanceTimersByTime(100);
    steer.push('keyboard', NO_PUSH);
    expect(sent).toEqual([push(0, 0.4), push(1, 0), push(0, 0.4)]);
    steer.letGo();
    expect(sent.at(-1)).toEqual(NO_PUSH);
  });

  it('adds up the directions held, and opposite ones cancel out', () => {
    expect(pushOf(new Set(['up', 'right']))).toEqual(push(1, 1));
    expect(pushOf(new Set(['up', 'down', 'left']))).toEqual(push(-1, 0));
    expect(pushOf(new Set())).toEqual(NO_PUSH);
  });
});
