// @vitest-environment node
import { QUALITY_HIGH, canEncodeAudio } from 'mediabunny';
import { describe, expect, it, vi } from 'vitest';
import { aacFallbackReady } from './aac-fallback.ts';
import { aacWorkerUrl, enableAacFallback } from './aac-worker.ts';

// Node has no WebCodecs, so, like the Chromebook's browser, it can't encode AAC itself.
// Mediabunny keeps one list of encoders for the page, so these run in order, as a page does.
// A worker file replaced by another copy is the export's e2e: it's used from the next page load.
const canAac = () =>
  canEncodeAudio('aac', { numberOfChannels: 1, sampleRate: 48_000, bitrate: QUALITY_HIGH });
const starts = () => vi.fn(async (_url: string) => {});
const fails = () => vi.fn(async (_url: string) => Promise.reject(new Error('404')));

const WORKER = 'https://app.example/aac-encoder/mediabunny-aac-encoder.worker.js';

describe('the AAC fallback (11.5, decision 0094)', () => {
  it('is off until the browser version turns it on', async () => {
    expect(aacWorkerUrl()).toBeNull();
    const start = starts();
    expect(await aacFallbackReady(start)).toBe(false);
    expect(start).not.toHaveBeenCalled();
    expect(await canAac()).toBe(false);
  });

  it("isn't there when its worker can't load (offline, or a missing file)", async () => {
    enableAacFallback(new URL(WORKER));
    expect(aacWorkerUrl()).toBe(WORKER);
    const start = fails();
    expect(await aacFallbackReady(start)).toBe(false);
    expect(start).toHaveBeenCalledWith(WORKER);
    expect(await canAac()).toBe(false);
  });

  it('tries again at the next export, once however many times it is asked meanwhile', async () => {
    let loaded!: () => void;
    const start = vi.fn((_url: string) => new Promise<void>((done) => (loaded = done)));
    const both = Promise.all([aacFallbackReady(start), aacFallbackReady(start)]);
    expect(start).toHaveBeenCalledTimes(1);
    loaded();
    expect(await both).toEqual([true, true]);
  });

  it('once its worker has started, gives Mediabunny AAC, and checks it no more', async () => {
    expect(await canAac()).toBe(true);
    const start = starts();
    expect(await aacFallbackReady(start)).toBe(true);
    expect(start).not.toHaveBeenCalled();
  });
});
