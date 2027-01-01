import { afterEach, describe, expect, it, vi } from 'vitest';
import { stayAwake, stayRunning } from './awake.ts';

/** A page whose screen can be kept on: how many times it was asked, and how many are held now. */
function page(refuses = false) {
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const log = { asked: 0, held: 0 };
  const locks: { released: boolean; release: () => Promise<void> }[] = [];
  const request = async () => {
    log.asked++;
    if (refuses) throw new DOMException('Low battery', 'NotAllowedError');
    log.held++;
    const lock = {
      released: false,
      release: async () => {
        if (!lock.released) log.held--;
        lock.released = true;
      },
    };
    locks.push(lock);
    return lock;
  };
  vi.stubGlobal('document', doc);
  vi.stubGlobal('navigator', { wakeLock: { request } });
  /** The page is hidden, which lets go of the screen, as browsers do; or it's back. */
  const show = async (visible: boolean) => {
    doc.visibilityState = visible ? 'visible' : 'hidden';
    if (!visible) await Promise.all(locks.map((l) => l.release()));
    doc.dispatchEvent(new Event('visibilitychange'));
    await settled();
  };
  return { log, show };
}
const settled = () => new Promise((done) => setTimeout(done));

afterEach(() => vi.unstubAllGlobals());

describe('stayAwake', () => {
  it('keeps the screen on until it’s told to stop', async () => {
    const { log, show } = page();
    const stop = stayAwake();
    await settled();
    expect(log).toEqual({ asked: 1, held: 1 });
    stop();
    await settled();
    expect(log.held).toBe(0);
    await show(false);
    await show(true);
    expect(log.asked).toBe(1);
  });

  it('asks again when the page comes back, and holds only one at a time', async () => {
    const { log, show } = page();
    const stop = stayAwake();
    await settled();
    await show(false);
    expect(log).toEqual({ asked: 1, held: 0 });
    await show(true);
    await show(true);
    expect(log).toEqual({ asked: 2, held: 1 });
    stop();
    await settled();
    expect(log.held).toBe(0);
  });

  it('lets go of one that comes only after it was told to stop', async () => {
    const { log } = page();
    stayAwake()();
    await settled();
    expect(log).toEqual({ asked: 1, held: 0 });
  });

  it('does nothing where the device won’t, or can’t', async () => {
    const { log } = page(true);
    stayAwake()();
    await settled();
    expect(log).toEqual({ asked: 1, held: 0 });
    vi.stubGlobal('navigator', {});
    expect(() => stayAwake()()).not.toThrow();
  });
});

/**
 * A browser's locks: one holder to a name, the next in line waiting, as `navigator.locks` does it.
 * `slow` gives a lock only when it's told to.
 */
function browserLocks({ slow = false } = {}) {
  const held = new Set<string>();
  const waiting = new Set<string>();
  let give = () => {};
  const ready = slow ? new Promise<void>((done) => (give = done)) : Promise.resolve();
  const line = new Map<string, Promise<unknown>>();
  const request = async (name: string, hold: () => Promise<unknown>) => {
    const before = line.get(name) ?? ready;
    if (line.has(name)) waiting.add(name);
    const mine = before.then(async () => {
      waiting.delete(name);
      held.add(name);
      await hold();
      held.delete(name);
    });
    line.set(name, mine);
    return mine;
  };
  vi.stubGlobal('navigator', { locks: { request } });
  return { held, waiting, give };
}

describe('stayRunning', () => {
  it('holds a lock until it’s told to stop, so that a browser doesn’t freeze the page', async () => {
    const { held } = browserLocks();
    const stop = stayRunning();
    await settled();
    expect(held.size).toBe(1);
    stop();
    await settled();
    expect(held.size).toBe(0);
  });

  it('keeps two exports going at once, in two tabs, with neither waiting for the other', async () => {
    const { held, waiting } = browserLocks();
    const stops = [stayRunning(), stayRunning()];
    await settled();
    expect([held.size, waiting.size]).toEqual([2, 0]);
    stops[0]!();
    await settled();
    expect(held.size).toBe(1);
    stops[1]!();
    await settled();
    expect(held.size).toBe(0);
  });

  it('keeps none that comes only after it was told to stop', async () => {
    const { held, give } = browserLocks({ slow: true });
    stayRunning()();
    give();
    await settled();
    expect(held.size).toBe(0);
  });

  it('does nothing where the browser won’t, or can’t', async () => {
    const request = vi.fn(async () => {
      throw new DOMException('No locks here', 'SecurityError');
    });
    vi.stubGlobal('navigator', { locks: { request } });
    stayRunning()();
    await settled();
    expect(request).toHaveBeenCalledOnce();
    vi.stubGlobal('navigator', {
      locks: {
        request: () => {
          throw new TypeError('refused at once');
        },
      },
    });
    expect(() => stayRunning()()).not.toThrow();
    vi.stubGlobal('navigator', {});
    expect(() => stayRunning()()).not.toThrow();
  });
});
