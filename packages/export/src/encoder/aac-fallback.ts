/**
 * WP11.5: AAC for a browser that can't encode it itself, such as Chrome on the reference
 * Chromebook, so its films have sound (decision 0094; docs/spikes/aac-encoder.md, section 6).
 *
 * The encoding is done by `@mediabunny/aac-encoder`'s own worker file, unmodified, which holds
 * FFmpeg's AAC encoder (LGPL-2.1-or-later) as WebAssembly. The browser version serves it as a
 * file of its own, beside its licences and where its source is (`aac-encoder/`), so anyone can
 * put their own build in its place. This file is our own code: a Mediabunny `CustomAudioEncoder`,
 * written to Mediabunny's public API and the three messages the worker understands (`init`,
 * `encode`, `flush`). It holds none of FFmpeg's code or the package's, and never loads the
 * package's JavaScript, which carries a second, inline copy of the worker.
 *
 * Only the browser version turns it on (`enableAacFallback`, in `aac-worker.ts`), and it's used
 * only where `canEncodeAudio('aac')` is false: the iPad, the desktop apps and Chrome on Windows
 * or a Mac use their own AAC. A worker that can't load isn't used, so the film is saved silent
 * and says so. A worker that stops part-way fails what's waiting on it, so the export ends with
 * an error rather than waiting for ever.
 */
import {
  CustomAudioEncoder,
  EncodedPacket,
  registerEncoder,
  type AudioCodec,
  type AudioSample,
} from 'mediabunny';
import { aacWorkerUrl } from './aac-worker.ts';

/** What we ask the worker. Each request carries an id; its reply carries the same id. */
type Request =
  | { type: 'init'; data: { numberOfChannels: number; sampleRate: number; bitrate: number } }
  | { type: 'encode'; data: { ctx: number; audioData: ArrayBuffer; timestamp: number } }
  | { type: 'flush'; data: { ctx: number } };
/** A packet as the worker gives it, its times in samples. */
interface WorkerPacket {
  encodedData: ArrayBuffer;
  pts: number;
  duration: number;
}
type Reply =
  | { type: 'init'; ctx: number; frameSize: number; extradata: ArrayBuffer }
  | { type: 'encode' | 'flush'; packets: WorkerPacket[] };
type WorkerMessage =
  { id: number; success: true; data: Reply } | { id: number; success: false; error: unknown };

/** How long the worker may take to load and start, on a slow school connection. */
const START_LIMIT_MS = 30_000;
/** The film's track is 48 kHz (spec 08 section 4); 44.1 kHz is the other rate browsers take. */
const RATES: readonly number[] = [48_000, 44_100];
/** Frames sent ahead of the packets handed on, so the worker is never idle and memory stays low. */
const AHEAD = 16;

const asError = (e: unknown, otherwise: string) =>
  e instanceof Error ? e : new Error(typeof e === 'string' && e ? e : otherwise);

/**
 * One worker, and the requests waiting on it. If it can't load, stops, or sends a reply that can't
 * be read, every request waiting, and any after, fails with that error; `end` stops it.
 */
export class EncoderWorker {
  private readonly worker: Worker;
  private readonly waiting = new Map<
    number,
    { resolve: (reply: Reply) => void; reject: (error: Error) => void }
  >();
  private nextId = 0;
  private failure: Error | null = null;

  constructor(url: string) {
    this.worker = new Worker(url);
    this.worker.addEventListener('message', (e: MessageEvent<WorkerMessage>) => {
      const waiting = this.waiting.get(e.data?.id);
      if (!waiting) return;
      this.waiting.delete(e.data.id);
      if (e.data.success) waiting.resolve(e.data.data);
      else waiting.reject(asError(e.data.error, 'The AAC encoder failed.'));
    });
    this.worker.addEventListener('error', (e: ErrorEvent) => {
      e.preventDefault();
      this.fail(new Error(e.message || 'The AAC encoder failed to load, or stopped.'));
    });
    this.worker.addEventListener('messageerror', () =>
      this.fail(new Error('A reply from the AAC encoder couldn’t be read.')),
    );
  }

  ask(request: Request, transfer: Transferable[] = []): Promise<Reply> {
    if (this.failure) return Promise.reject(this.failure);
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.worker.postMessage({ id, command: request }, transfer);
    });
  }

  /** Stops the worker, failing whatever is waiting on it. */
  fail(error: Error): void {
    this.failure ??= error;
    for (const waiting of this.waiting.values()) waiting.reject(this.failure);
    this.waiting.clear();
    this.worker.terminate();
  }

  end(): void {
    this.fail(new Error('The AAC encoder was closed.'));
  }
}

/** The worker file seen to load and start, which the encoder then uses. */
let working: string | null = null;
let checking: { readonly url: string; readonly ready: Promise<boolean> } | null = null;
let registered = false;

/**
 * Whether the fallback can encode: on, and its worker file loads and starts. Checked when the
 * export first asks; on success the encoder is registered with Mediabunny, which then uses it for
 * AAC. A file that couldn't load (offline, say) is tried again at the next export. `start` is
 * for tests.
 */
export function aacFallbackReady(
  start: (url: string) => Promise<void> = startWorker,
): Promise<boolean> {
  const url = aacWorkerUrl();
  if (url === null) return Promise.resolve(false);
  if (working === url) return Promise.resolve(true);
  if (checking?.url !== url) {
    const check = {
      url,
      ready: start(url).then(
        () => {
          working = url;
          if (!registered) registerEncoder(AacFallbackEncoder);
          registered = true;
          return true;
        },
        () => false,
      ),
    };
    checking = check;
    void check.ready.finally(() => {
      if (checking === check) checking = null;
    });
  }
  return checking!.ready;
}

/** Loads the worker and starts one encoder in it, then lets it go: the check before use. */
export async function startWorker(url: string): Promise<void> {
  const worker = new EncoderWorker(url);
  const timer = setTimeout(
    () => worker.fail(new Error('The AAC encoder took too long to start.')),
    START_LIMIT_MS,
  );
  try {
    await worker.ask({
      type: 'init',
      data: { numberOfChannels: 1, sampleRate: 48_000, bitrate: 128_000 },
    });
  } finally {
    clearTimeout(timer);
    worker.end();
  }
}

/**
 * Mediabunny's encoder for AAC in MP4 (`mp4a.40.2`) through the worker. It gathers the samples
 * into the worker's frames, sends each whole frame as it fills, pads the last with silence, and
 * hands the packets on in order, the first with the encoder's AudioSpecificConfig.
 */
export class AacFallbackEncoder extends CustomAudioEncoder {
  private worker: EncoderWorker | null = null;
  private ctx = 0;
  private channels = 0;
  private frameSize = 0;
  /** The frame being filled, interleaved, and how many of its samples (per channel) are in. */
  private frame = new Float32Array(0);
  private filled = 0;
  /** The first sample's time, in samples, and how many frames have been sent since. */
  private start: number | null = null;
  private sent = 0;
  /** The packets handed on so far, in order; and those of the last few frames sent. */
  private handed: Promise<void> = Promise.resolve();
  private inFlight: Promise<void>[] = [];
  private decoderConfig: AudioDecoderConfig | null = null;

  static override supports(codec: AudioCodec, config: AudioEncoderConfig): boolean {
    return (
      codec === 'aac' &&
      working !== null &&
      config.numberOfChannels >= 1 &&
      config.numberOfChannels <= 2 &&
      RATES.includes(config.sampleRate) &&
      config.bitrate !== undefined
    );
  }

  override async init(): Promise<void> {
    const { numberOfChannels, sampleRate, bitrate } = this.config;
    this.worker = new EncoderWorker(working!);
    const reply = await this.worker.ask({
      type: 'init',
      data: { numberOfChannels, sampleRate, bitrate: bitrate! },
    });
    if (reply.type !== 'init') throw new Error('The AAC encoder didn’t start.');
    this.ctx = reply.ctx;
    this.channels = numberOfChannels;
    this.frameSize = reply.frameSize;
    this.frame = new Float32Array(reply.frameSize * numberOfChannels);
    this.decoderConfig = {
      codec: 'mp4a.40.2',
      numberOfChannels,
      sampleRate,
      description: new Uint8Array(reply.extradata),
    };
  }

  override async encode(sample: AudioSample): Promise<void> {
    this.start ??= Math.round(sample.timestamp * this.config.sampleRate);
    const samples = new Float32Array(sample.allocationSize({ format: 'f32', planeIndex: 0 }) / 4);
    sample.copyTo(samples, { format: 'f32', planeIndex: 0 });
    for (let at = 0; at < samples.length;) {
      const room = this.frame.length - this.filled * this.channels;
      const take = Math.min(room, samples.length - at);
      this.frame.set(samples.subarray(at, at + take), this.filled * this.channels);
      this.filled += take / this.channels;
      at += take;
      if (this.filled === this.frameSize) this.sendFrame();
    }
    while (this.inFlight.length > AHEAD) await this.inFlight.shift();
  }

  override async flush(): Promise<void> {
    if (this.filled > 0) {
      this.frame.fill(0, this.filled * this.channels);
      this.sendFrame();
    }
    this.handOn(this.worker!.ask({ type: 'flush', data: { ctx: this.ctx } }));
    const handed = this.handed;
    this.inFlight = [];
    this.start = null;
    this.sent = 0;
    await handed;
  }

  override close(): void {
    this.worker?.end();
    this.worker = null;
  }

  private sendFrame() {
    const audioData = this.frame.slice().buffer;
    const timestamp = this.start! + this.sent * this.frameSize;
    this.sent += 1;
    this.filled = 0;
    this.handOn(
      this.worker!.ask({ type: 'encode', data: { ctx: this.ctx, audioData, timestamp } }, [
        audioData,
      ]),
    );
  }

  /** Hands a reply's packets on after those before it; a failure stops all that follow. */
  private handOn(reply: Promise<Reply>) {
    const handed = Promise.all([this.handed, reply]).then(([, r]) => {
      if (r.type === 'init') return;
      for (const p of r.packets) {
        const packet = new EncodedPacket(
          new Uint8Array(p.encodedData),
          'key',
          p.pts / this.config.sampleRate,
          p.duration / this.config.sampleRate,
        );
        if (this.decoderConfig) this.onPacket(packet, { decoderConfig: this.decoderConfig });
        else this.onPacket(packet);
        this.decoderConfig = null;
      }
    });
    handed.catch(() => {}); // it surfaces through whatever awaits it: encode or flush
    this.handed = handed;
    this.inFlight.push(handed);
  }
}
