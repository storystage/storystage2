import {
  ALL_FORMATS,
  AudioSample,
  AudioSampleSource,
  BufferSource,
  BufferTarget,
  Input,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  canEncodeAudio,
} from 'mediabunny';
import { RATE, type Run, signal, words } from './measure.ts';

const out = document.querySelector<HTMLPreElement>('#out')!;
const run = document.querySelector<HTMLButtonElement>('#run')!;
const params = new URLSearchParams(location.search);
/** `?short` (CI): 10 s only. Otherwise 10 s, then 10 minutes, the length that matters. */
const LENGTHS = params.has('short') ? [10] : [10, 600];

type Heap = { usedJSHeapSize: number };
const heapMb = () => {
  const m = (performance as unknown as { memory?: Heap }).memory;
  return m ? Math.round(m.usedJSHeapSize / 1e6) : null;
};

/** Encodes `seconds` of the test signal to an audio-only MP4, in 1-second chunks. */
async function encode(encoder: Run['encoder'], seconds: number): Promise<Run> {
  const samples = signal(seconds);
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
    target: new BufferTarget(),
  });
  const source = new AudioSampleSource({ codec: 'aac', bitrate: QUALITY_HIGH });
  output.addAudioTrack(source);
  const started = performance.now();
  await output.start();
  for (let s = 0; s < seconds; s++) {
    const sample = new AudioSample({
      data: samples.slice(s * RATE, (s + 1) * RATE),
      format: 'f32-planar',
      numberOfChannels: 1,
      sampleRate: RATE,
      timestamp: s,
    });
    try {
      await source.add(sample);
    } finally {
      sample.close();
    }
  }
  await output.finalize();
  const encodeMs = Math.round(performance.now() - started);
  const buffer = output.target.buffer!;
  const input = new Input({ source: new BufferSource(buffer), formats: ALL_FORMATS });
  const track = await input.getPrimaryAudioTrack();
  return {
    encoder,
    seconds,
    encodeMs,
    bytes: buffer.byteLength,
    codec: track?.codec ?? null,
    decodedSeconds: track ? Math.round((await track.computeDuration()) * 1000) / 1000 : null,
  };
}

async function measure() {
  const config = { numberOfChannels: 1, sampleRate: RATE, bitrate: QUALITY_HIGH };
  const native = await canEncodeAudio('aac', config);
  const runs: Run[] = [];
  const heap: Record<string, number | null> = { start: heapMb() };
  // The browser's own first, if it has one: registering the fallback replaces it for good.
  if (native) for (const seconds of LENGTHS) runs.push(await encode('native', seconds));
  const loading = performance.now();
  const { registerAacEncoder } = await import('@mediabunny/aac-encoder');
  registerAacEncoder();
  const loadMs = Math.round(performance.now() - loading);
  for (const seconds of LENGTHS) {
    runs.push(await encode('wasm', seconds));
    heap[`after ${seconds} s`] = heapMb();
  }
  const longest = runs.filter((r) => r.encoder === 'wasm').at(-1)!;
  const details = { nativeAac: native, loadMs, runs, heapMb: heap, browser: navigator.userAgent };
  (window as unknown as { spikeResult: unknown }).spikeResult = details;
  return `${words(longest)}\n\n${JSON.stringify(details)}`;
}

run.addEventListener('click', () => {
  run.disabled = true;
  out.textContent = 'Measuring… (the 10-minute run takes up to a few minutes)';
  measure()
    .then((text) => (out.textContent = text))
    .catch((e: unknown) => {
      (window as unknown as { spikeResult: unknown }).spikeResult = { error: String(e) };
      out.textContent = `It couldn't measure: ${String(e)}`;
    })
    .finally(() => (run.disabled = false));
});
