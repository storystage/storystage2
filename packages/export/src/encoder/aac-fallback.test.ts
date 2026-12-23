// @vitest-environment node
import { QUALITY_HIGH, canEncodeAudio, type AudioSample, type EncodedPacket } from 'mediabunny';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  AacFallbackEncoder,
  EncoderWorker,
  aacFallbackReady,
  startWorker,
} from './aac-fallback.ts';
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

/** A stand-in for the worker: it answers as the real one does, unless told to stop. */
class FakeWorker {
  static last: FakeWorker;
  readonly posted: { id: number; command: { type: string; data: Record<string, unknown> } }[] = [];
  terminated = false;
  answering = true;
  private readonly listeners: Record<string, ((e: unknown) => void)[]> = {};
  readonly url: string;
  constructor(url: string) {
    this.url = url;
    FakeWorker.last = this;
  }
  addEventListener(type: string, listener: (e: unknown) => void) {
    (this.listeners[type] ??= []).push(listener);
  }
  postMessage(message: FakeWorker['posted'][number]) {
    this.posted.push(message);
    if (this.answering) queueMicrotask(() => this.answer(message));
  }
  terminate() {
    this.terminated = true;
  }
  crash(message: string) {
    for (const l of this.listeners.error ?? []) l({ message, preventDefault() {} });
  }
  private answer({ id, command }: FakeWorker['posted'][number]) {
    const packet = (pts: number) => ({ encodedData: new ArrayBuffer(3), pts, duration: 4 });
    const data =
      command.type === 'init'
        ? { type: 'init', ctx: 7, frameSize: 4, extradata: new Uint8Array([0x11, 0x88]).buffer }
        : command.type === 'encode'
          ? { type: 'encode', packets: [packet(command.data.timestamp as number)] }
          : { type: 'flush', packets: [packet(-1)] };
    for (const l of this.listeners.message ?? []) l({ data: { id, success: true, data } });
  }
}

/** Mono samples as Mediabunny gives them. */
const monoSample = (timestamp: number, values: number[]) =>
  ({
    timestamp,
    numberOfFrames: values.length,
    allocationSize: () => values.length * 4,
    copyTo: (to: Float32Array) => to.set(values),
  }) as unknown as AudioSample;

function encoder(onPacket = vi.fn()) {
  const e = new AacFallbackEncoder();
  Object.assign(e, {
    codec: 'aac',
    config: { codec: 'mp4a.40.2', numberOfChannels: 1, sampleRate: 48_000, bitrate: 128_000 },
    onPacket,
  });
  return { e, onPacket };
}

describe('the AAC fallback’s encoder, through its worker', () => {
  beforeAll(() => vi.stubGlobal('Worker', FakeWorker));
  afterAll(() => vi.unstubAllGlobals());

  it('sends whole frames, pads the last with silence, and hands the packets on in order', async () => {
    const { e, onPacket } = encoder();
    await e.init();
    expect(FakeWorker.last.url).toBe(WORKER);
    await e.encode(monoSample(1, [1, 2, 3, 4, 5, 6]));
    await e.flush();
    const sent = FakeWorker.last.posted.map((m) => m.command);
    expect(sent.map((c) => c.type)).toEqual(['init', 'encode', 'encode', 'flush']);
    expect(sent[0]!.data).toEqual({ numberOfChannels: 1, sampleRate: 48_000, bitrate: 128_000 });
    expect([...new Float32Array(sent[2]!.data.audioData as ArrayBuffer)]).toEqual([5, 6, 0, 0]);
    expect(sent.slice(1, 3).map((c) => c.data.timestamp)).toEqual([48_000, 48_004]);
    const packets = onPacket.mock.calls.map(([p]) =>
      Math.round((p as EncodedPacket).timestamp * 48_000),
    );
    expect(packets).toEqual([48_000, 48_004, -1]);
    // The first carries what the MP4 needs to play it.
    const meta = onPacket.mock.calls[0]![1] as EncodedAudioChunkMetadata;
    expect(meta.decoderConfig?.codec).toBe('mp4a.40.2');
    expect([...(meta.decoderConfig?.description as Uint8Array)]).toEqual([0x11, 0x88]);
    expect(onPacket.mock.calls[1]![1]).toBeUndefined();
  });

  it('fails what is waiting when the worker stops, so the export ends rather than hangs', async () => {
    const { e } = encoder();
    await e.init();
    FakeWorker.last.answering = false;
    await e.encode(monoSample(0, [1, 2, 3, 4]));
    const flushed = e.flush();
    FakeWorker.last.crash('out of memory');
    await expect(flushed).rejects.toThrow('out of memory');
    expect(FakeWorker.last.terminated).toBe(true);
    await expect(e.encode(monoSample(1, [1, 2, 3, 4]))).resolves.toBeUndefined();
    await expect(e.flush()).rejects.toThrow('out of memory');
  });

  it('ends its worker when closed', async () => {
    const { e } = encoder();
    await e.init();
    e.close();
    expect(FakeWorker.last.terminated).toBe(true);
  });

  it('checks a worker starts, then lets it go; one that never answers fails, not hangs', async () => {
    await startWorker(WORKER);
    expect(FakeWorker.last.posted[0]!.command.type).toBe('init');
    expect(FakeWorker.last.terminated).toBe(true);
    const worker = new EncoderWorker(WORKER);
    const fake = FakeWorker.last;
    fake.answering = false;
    const asked = [
      worker.ask({ type: 'flush', data: { ctx: 1 } }),
      worker.ask({ type: 'flush', data: { ctx: 1 } }),
    ];
    fake.crash('');
    for (const a of asked) await expect(a).rejects.toThrow('failed to load, or stopped');
    await expect(worker.ask({ type: 'flush', data: { ctx: 1 } })).rejects.toThrow();
  });
});
