import { describe, expect, it } from 'vitest';
import { HeldKeys } from './held-keys.ts';

const NAMES: Record<string, string> = {
  ArrowUp: 'up',
  ArrowLeft: 'left',
  KeyW: 'w',
  Digit1: 'digit1',
  ShiftLeft: 'shift',
};

/** A keyboard whose computer repeats the last key that went down, and pictures drawn meanwhile. */
function keyboard({ first = 500, gap = 33, frame = 16, repeats = true } = {}) {
  const heard: { at: number; what: string }[] = [];
  let now = 0;
  const keys = new HeldKeys(
    (name) => heard.push({ at: now, what: name }),
    (name) => heard.push({ at: now, what: `${name} let go` }),
  );
  let last: { code: string; next: number } | null = null;
  const down = (code: string, more: { repeat?: boolean; shortcut?: boolean; name?: string } = {}) =>
    keys.down({ code, name: NAMES[code] ?? null, repeat: false, shortcut: false, ...more }, now);
  return {
    keys,
    heard,
    down,
    press(code: string, more: { shortcut?: boolean } = {}) {
      down(code, more);
      last = { code, next: now + first };
    },
    lift(code: string, name: string | null = NAMES[code] ?? null) {
      keys.up(code, name);
      if (last?.code === code) last = null;
    },
    /** Time passes, with a picture every `frame` milliseconds. */
    wait(ms: number) {
      for (const until = now + ms; now < until;) {
        now++;
        if (repeats && last && now >= last.next) {
          down(last.code, { repeat: true });
          last.next += gap;
        }
        if (now % frame === 0) keys.frame(now);
      }
    },
    /** How often each was heard since `at`. */
    count: (what: string, at = 0) => heard.filter((h) => h.what === what && h.at > at).length,
    now: () => now,
  };
}

describe('keys held down', () => {
  it('leaves one key to the computer, with whatever repeats it has', () => {
    for (const set of [{}, { first: 1000, gap: 400 }, { repeats: false }]) {
      const k = keyboard(set);
      k.press('ArrowUp');
      k.wait(5000);
      const {
        first = 500,
        gap = 33,
        repeats = true,
      } = set as Record<string, number> & {
        repeats?: boolean;
      };
      expect(k.count('up', -1)).toBe(repeats ? 2 + Math.floor((5000 - first) / gap) : 1);
      expect(k.keys.repeating).toBe(false);
    }
  });

  it('goes on with the first key when a second goes down, at the computer’s pace', () => {
    for (const gap of [33, 100]) {
      const k = keyboard({ gap });
      k.press('ArrowUp');
      k.wait(1000);
      k.press('ArrowLeft');
      const from = k.now();
      k.wait(3000);
      const [up, left] = [k.count('up', from), k.count('left', from)];
      expect(Math.abs(up - 3000 / gap)).toBeLessThanOrEqual(2);
      expect(Math.abs(left - 2500 / gap)).toBeLessThanOrEqual(2);
    }
  });

  it('goes on with the first key after the second is let go, and stops when it is too', () => {
    const k = keyboard();
    k.press('ArrowUp');
    k.wait(700);
    k.press('ArrowLeft');
    k.wait(700);
    k.lift('ArrowLeft');
    const alone = k.now();
    k.wait(1000);
    expect(k.count('up', alone)).toBeGreaterThan(27);
    expect(k.count('left', alone)).toBe(0);
    k.lift('ArrowUp');
    const over = k.now();
    k.wait(1000);
    expect(k.count('up', over)).toBe(0);
    expect(k.count('up let go')).toBe(1);
    expect(k.keys.repeating).toBe(false);
  });

  it('starts two pressed together when the computer first repeats one, and then after its wait', () => {
    const k = keyboard();
    k.press('ArrowUp');
    k.press('ArrowLeft');
    k.wait(499);
    expect(k.count('up', -1) + k.count('left', -1)).toBe(2);
    k.wait(500);
    expect(Math.abs(k.count('up') - k.count('left'))).toBeLessThanOrEqual(1);
    expect(k.count('up')).toBeGreaterThan(12);
    k.lift('ArrowUp');
    k.lift('ArrowLeft');
    k.wait(100);
    const from = k.now();
    k.press('ArrowUp');
    k.wait(20);
    k.press('ArrowLeft');
    k.wait(460);
    expect(k.count('up', from)).toBe(0);
    k.wait(500);
    expect(k.count('up', from)).toBeGreaterThan(12);
  });

  it('goes on with both when one is let go and pressed again', () => {
    const k = keyboard();
    k.press('ArrowUp');
    k.wait(700);
    k.press('ArrowLeft');
    k.wait(700);
    k.lift('ArrowUp');
    k.wait(200);
    k.press('ArrowUp');
    const from = k.now();
    k.wait(1500);
    expect(Math.abs(k.count('up', from) - 30)).toBeLessThanOrEqual(2);
    expect(Math.abs(k.count('left', from) - 45)).toBeLessThanOrEqual(2);
  });

  it('repeats nothing for somebody whose repeats are switched off', () => {
    const k = keyboard({ repeats: false });
    k.press('ArrowUp');
    k.wait(100);
    k.press('ArrowLeft');
    k.wait(3000);
    expect(k.count('up', -1)).toBe(1);
    expect(k.count('left', -1)).toBe(1);
  });

  it('repeats a key once for a picture on a slow computer, and saves none up', () => {
    const k = keyboard({ frame: 83 });
    k.press('ArrowUp');
    k.wait(1000);
    k.press('ArrowLeft');
    const from = k.now();
    k.wait(830);
    expect(k.count('up', from)).toBeLessThanOrEqual(10);
    // A tab in the background draws nothing for a minute, and then there's one.
    const before = k.count('up');
    k.keys.frame(60_000);
    k.keys.frame(60_001);
    expect(k.count('up') - before).toBeLessThanOrEqual(2);
    k.keys.frame(60_002);
    expect(k.count('up') - before).toBeLessThanOrEqual(2);
  });

  it('knows a key by its place, whatever Shift or Caps Lock has made of it since', () => {
    const k = keyboard();
    k.press('KeyW');
    k.wait(600);
    k.press('ShiftLeft');
    k.wait(600);
    k.lift('KeyW', 'w');
    k.press('Digit1');
    k.lift('ShiftLeft');
    // With Shift, a 1 is let go as an exclamation mark, which has no name.
    k.lift('Digit1', null);
    const over = k.now();
    k.wait(1000);
    expect(k.heard.filter((h) => h.at > over)).toEqual([]);
    expect(k.count('digit1 let go')).toBe(1);
    // One that went down with no name says nothing as it's let go with one.
    k.down('Digit1', { name: null as never });
    k.lift('Digit1');
    expect(k.count('digit1 let go')).toBe(1);
  });

  it('never repeats a shortcut, whose release may not be heard', () => {
    const k = keyboard();
    k.press('KeyW', { shortcut: true });
    k.wait(700);
    k.down('KeyW', { repeat: true, shortcut: true });
    k.press('ArrowLeft');
    const from = k.now();
    k.wait(1000);
    expect(k.count('w', from)).toBe(0);
  });

  it('lets go of everything at once, and stays quiet', () => {
    const k = keyboard();
    k.press('ArrowUp');
    k.wait(700);
    k.down('ArrowLeft');
    k.keys.clear();
    const from = k.now();
    expect(k.count('up let go') + k.count('left let go')).toBe(2);
    for (let t = 0; t < 1000; t += 16) k.keys.frame(from + t);
    expect(k.count('up', from)).toBe(0);
  });

  it('leaves the buttons on the screen to repeat by themselves', () => {
    const k = keyboard();
    k.down('', { name: 'up' });
    k.down('', { name: 'left' });
    k.press('KeyW');
    expect(k.keys.repeating).toBe(false);
    k.lift('', 'up');
    k.lift('', 'up');
    expect(k.count('up let go', -1)).toBe(1);
  });
});
