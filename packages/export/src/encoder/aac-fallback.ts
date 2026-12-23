/*!
 * Adapted from @mediabunny/aac-encoder 1.66.8 (src/encoder.ts and src/shared.ts),
 * Copyright (c) 2026-present, Vanilagy and contributors.
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */
/**
 * WP11.5: AAC for a browser that can't encode it itself, such as Chrome on the reference
 * Chromebook, so its films have sound (decision 0094; docs/spikes/aac-encoder.md, section 6).
 *
 * The encoding is done by the package's own worker file, `mediabunny-aac-encoder.worker.js`,
 * which holds FFmpeg's AAC encoder (LGPL-2.1-or-later) as WebAssembly. The browser version serves
 * it as a file of its own, beside its licence and where its source is (`aac-encoder/`), so anyone
 * can put their own build in its place. This file holds none of FFmpeg's code: it only talks to
 * the worker. Changes from the original: MP4 only (no ADTS); the worker from the URL the browser
 * version gives, never the package's inline copy; and the worker must load before the fallback
 * counts as there, so a film that can't have sound says so before it's made.
 *
 * Only the browser version turns it on (`enableAacFallback`, in `aac-worker.ts`), and it's used
 * only where `canEncodeAudio('aac')` is false: the iPad, the desktop apps and Chrome on Windows
 * or a Mac use their own AAC.
 */
import {
  CustomAudioEncoder,
  EncodedPacket,
  registerEncoder,
  type AudioCodec,
  type AudioSample,
} from 'mediabunny';
import { aacWorkerUrl } from './aac-worker.ts';

/** What the worker understands (the package's `src/shared.ts`). */
type WorkerCommand =
  | {
      type: 'init';
      data: { numberOfChannels: number; sampleRate: number; bitrate: number };
    }
  | { type: 'encode'; data: { ctx: number; audioData: ArrayBuffer; timestamp: number } }
  | { type: 'flush'; data: { ctx: number } };
type PacketInfo = { encodedData: ArrayBuffer; pts: number; duration: number };
type WorkerResponseData =
  | { type: 'init'; ctx: number; frameSize: number; extradata: ArrayBuffer }
  | { type: 'encode'; packets: PacketInfo[] }
  | { type: 'flush'; packets: PacketInfo[] };
type WorkerResponse = { id: number } & (
  { success: true; data: WorkerResponseData } | { success: false; error: unknown }
);

const AAC_SAMPLE_RATES = [
  96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350,
];

/** How long the worker may take to load and start, on a slow school connection. */
const START_LIMIT_MS = 30_000;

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
function startWorker(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(url);
    const done = (error?: unknown) => {
      clearTimeout(timer);
      worker.terminate();
      if (error === undefined) resolve();
      else reject(error instanceof Error ? error : new Error(String(error)));
    };
    const timer = setTimeout(
      () => done(new Error('The AAC encoder took too long to start.')),
      START_LIMIT_MS,
    );
    worker.addEventListener('message', (e: MessageEvent<WorkerResponse>) => {
      if (e.data?.id === 0) done(e.data.success ? undefined : (e.data.error ?? 'failed'));
    });
    worker.addEventListener('error', (e) =>
      done(new Error(e.message || 'The AAC encoder failed to load.')),
    );
    const command: WorkerCommand = {
      type: 'init',
      data: { numberOfChannels: 1, sampleRate: 48_000, bitrate: 128_000 },
    };
    worker.postMessage({ id: 0, command });
  });
}

/** The package's encoder, as described above. */
class AacFallbackEncoder extends CustomAudioEncoder {
  private worker: Worker | null = null;
  private workerError: Error | null = null;
  private nextMessageId = 0;
  private pendingMessages = new Map<
    number,
    { resolve: (value: WorkerResponseData) => void; reject: (reason?: unknown) => void }
  >();

  private ctx = 0;
  private encoderFrameSize = 0;
  private sampleRate = 0;
  private numberOfChannels = 0;
  private chunkMetadata: EncodedAudioChunkMetadata = {};
  private description: Uint8Array | null = null;

  // Interleaved f32 samples, gathered until there's a whole frame.
  private pendingBuffer = new Float32Array(2 ** 16);
  private pendingFrames = 0;
  private nextSampleTimestampInSamples: number | null = null;
  private inFlightEncode: Promise<void> | null = null;

  static override supports(codec: AudioCodec, config: AudioEncoderConfig): boolean {
    return (
      codec === 'aac' &&
      working !== null &&
      config.numberOfChannels >= 1 &&
      config.numberOfChannels <= 8 &&
      AAC_SAMPLE_RATES.includes(config.sampleRate) &&
      config.bitrate !== undefined
    );
  }

  async init() {
    this.worker = new Worker(working!);
    this.worker.addEventListener('message', (event: MessageEvent<WorkerResponse>) => {
      const data = event.data;
      const pending = this.pendingMessages.get(data.id);
      assert(pending !== undefined);
      this.pendingMessages.delete(data.id);
      if (data.success) pending.resolve(data.data);
      else pending.reject(data.error);
    });
    // Any worker error is fatal: it rejects what's waiting and anything after.
    this.worker.addEventListener('error', (event) => {
      const error = new Error(event.message || 'The AAC encoder failed to load or stopped.');
      this.workerError = error;
      for (const pending of this.pendingMessages.values()) pending.reject(error);
      this.pendingMessages.clear();
      this.worker?.terminate();
      this.worker = null;
    });

    assert(this.config.bitrate !== undefined);
    this.sampleRate = this.config.sampleRate;
    this.numberOfChannels = this.config.numberOfChannels;
    const result = await this.sendCommand({
      type: 'init',
      data: {
        numberOfChannels: this.config.numberOfChannels,
        sampleRate: this.config.sampleRate,
        bitrate: this.config.bitrate,
      },
    });
    this.ctx = result.ctx;
    this.encoderFrameSize = result.frameSize;
    // FFmpeg's encoder gives its AudioSpecificConfig as extradata, which the MP4 needs.
    this.description = new Uint8Array(result.extradata);
    this.resetInternalState();
  }

  private resetInternalState() {
    this.pendingFrames = 0;
    this.nextSampleTimestampInSamples = null;
    this.chunkMetadata = {
      decoderConfig: {
        codec: 'mp4a.40.2',
        numberOfChannels: this.config.numberOfChannels,
        sampleRate: this.config.sampleRate,
        ...(this.description ? { description: this.description } : {}),
      },
    };
  }

  async encode(audioSample: AudioSample) {
    this.nextSampleTimestampInSamples ??= Math.round(audioSample.timestamp * this.sampleRate);
    const channels = this.numberOfChannels;
    const incomingFrames = audioSample.numberOfFrames;

    const totalBytes = audioSample.allocationSize({ format: 'f32', planeIndex: 0 });
    const audioBytes = new Uint8Array(totalBytes);
    audioSample.copyTo(audioBytes, { format: 'f32', planeIndex: 0 });
    const incomingData = new Float32Array(audioBytes.buffer);

    const requiredSamples = (this.pendingFrames + incomingFrames) * channels;
    if (requiredSamples > this.pendingBuffer.length) {
      let newSize = this.pendingBuffer.length;
      while (newSize < requiredSamples) newSize *= 2;
      const newBuffer = new Float32Array(newSize);
      newBuffer.set(this.pendingBuffer.subarray(0, this.pendingFrames * channels));
      this.pendingBuffer = newBuffer;
    }
    this.pendingBuffer.set(incomingData, this.pendingFrames * channels);
    this.pendingFrames += incomingFrames;

    let encodedFrames = 0;
    while (this.pendingFrames - encodedFrames >= this.encoderFrameSize) {
      await this.encodeOneFrame(encodedFrames);
      encodedFrames += this.encoderFrameSize;
    }
    this.pendingBuffer.copyWithin(0, encodedFrames * channels, this.pendingFrames * channels);
    this.pendingFrames -= encodedFrames;
  }

  async flush() {
    // The last part frame, padded with silence.
    if (this.pendingFrames > 0) {
      const channels = this.numberOfChannels;
      this.pendingBuffer.fill(0, this.pendingFrames * channels, this.encoderFrameSize * channels);
      this.pendingFrames = 0;
      await this.encodeOneFrame(0);
    }
    await this.inFlightEncode;
    this.inFlightEncode = null;
    const result = await this.sendCommand({ type: 'flush', data: { ctx: this.ctx } });
    this.emitPackets(result.packets);
    this.resetInternalState();
  }

  close() {
    this.worker?.terminate();
  }

  private async encodeOneFrame(startFrame: number) {
    assert(this.nextSampleTimestampInSamples !== null);
    const channels = this.numberOfChannels;
    const frameData = this.pendingBuffer.slice(
      startFrame * channels,
      (startFrame + this.encoderFrameSize) * channels,
    );
    const audioData = frameData.buffer;
    const encode = this.sendCommand(
      {
        type: 'encode',
        data: { ctx: this.ctx, audioData, timestamp: this.nextSampleTimestampInSamples },
      },
      [audioData],
    ).then((result) => this.emitPackets(result.packets));
    encode.catch(() => {}); // it surfaces through whatever awaits it next
    this.nextSampleTimestampInSamples += this.encoderFrameSize;
    // One frame in flight, so the worker has the next by the time it's done with this one.
    const previousEncode = this.inFlightEncode;
    this.inFlightEncode = encode;
    await previousEncode;
  }

  private emitPackets(packets: PacketInfo[]) {
    for (const p of packets) {
      const packet = new EncodedPacket(
        new Uint8Array(p.encodedData),
        'key',
        p.pts / this.sampleRate,
        p.duration / this.sampleRate,
      );
      this.onPacket(packet, this.chunkMetadata);
      this.chunkMetadata = {};
    }
  }

  private sendCommand<T extends WorkerCommand['type']>(
    command: WorkerCommand & { type: T },
    transferables?: Transferable[],
  ) {
    return new Promise<WorkerResponseData & { type: T }>((resolve, reject) => {
      if (this.workerError) return reject(this.workerError);
      const id = this.nextMessageId++;
      this.pendingMessages.set(id, {
        resolve: resolve as (value: WorkerResponseData) => void,
        reject,
      });
      assert(this.worker);
      this.worker.postMessage({ id, command }, transferables ?? []);
    });
  }
}

function assert(x: unknown): asserts x {
  if (!x) throw new Error('Assertion failed.');
}
