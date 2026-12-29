import { afterEach, describe, expect, it, vi } from 'vitest';
import { stayAwake } from './awake.ts';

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
