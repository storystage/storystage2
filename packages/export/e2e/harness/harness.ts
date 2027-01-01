/**
 * Runs real exports in the browser and reads each MP4 back with Mediabunny, so the end-to-end
 * test can check the file itself: codec, size, frames, duration and the sound track.
 */
import {
  ALL_FORMATS,
  AudioSampleSink,
  BufferSource,
  Input,
  type InputAudioTrack,
} from 'mediabunny';
import {
  enableAacFallback,
  exportMp4,
  probeExport,
  type ExportError,
  type Frame,
} from '../../src/index.ts';

const W = 1280;
const H = 720;

function canvasFrames() {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  return (i: number): Frame => {
    ctx.fillStyle = '#87b5e0';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#e07a3a';
    ctx.beginPath();
    ctx.arc(100 + i * 18, H / 2, 60, 0, Math.PI * 2);
    ctx.fill();
    return { kind: 'canvas', canvas };
  };
}

function rgbaFrames() {
  const data = new Uint8ClampedArray(W * H * 4);
  return (i: number): Frame => {
    for (let p = 0; p < data.length; p += 4) {
      data[p] = (i * 8) % 256;
      data[p + 1] = 120;
      data[p + 2] = 200;
      data[p + 3] = 255;
    }
    return { kind: 'rgba', width: W, height: H, data };
  };
}

function tone(seconds: number, sampleRate = 48_000) {
  const n = seconds * sampleRate;
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  for (let i = 0; i < n; i++)
    left[i] = right[i] = 0.2 * Math.sin((2 * Math.PI * 440 * i) / sampleRate);
  return { channels: [left, right], sampleRate };
}

/**
 * The loudest sample in the track's first half second, decoded, or null where the browser can't
 * decode AAC (CI's Chromium on Linux can't): the tone is 0.2, so a silent track shows here.
 */
async function peakOf(track: InputAudioTrack): Promise<number | null> {
  if (!(await track.canDecode())) return null;
  let peak = 0;
  for await (const sample of new AudioSampleSink(track).samples(0, 0.5)) {
    const values = new Float32Array(sample.allocationSize({ format: 'f32', planeIndex: 0 }) / 4);
    sample.copyTo(values, { format: 'f32', planeIndex: 0 });
    for (const v of values) peak = Math.max(peak, Math.abs(v));
    sample.close();
  }
  return Math.round(peak * 100) / 100;
}

async function inspect(bytes: ArrayBuffer) {
  const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) });
  const video = await input.getPrimaryVideoTrack();
  const audio = await input.getPrimaryAudioTrack();
  return {
    bytes: bytes.byteLength,
    duration: Math.round((await input.computeDuration()) * 1000) / 1000,
    video: video && {
      codec: video.codec,
      width: video.codedWidth,
      height: video.codedHeight,
      frames: (await video.computePacketStats()).packetCount,
    },
    audio: audio && {
      codec: audio.codec,
      channels: audio.numberOfChannels,
      sampleRate: audio.sampleRate,
      peak: await peakOf(audio),
    },
  };
}

const params = new URLSearchParams(location.search);

// `?noNativeAac`: as a browser without AAC of its own, such as the Chromebook's, on any machine.
if (params.has('noNativeAac') && typeof AudioEncoder !== 'undefined') {
  const own = AudioEncoder.isConfigSupported.bind(AudioEncoder);
  AudioEncoder.isConfigSupported = (config) =>
    config.codec.startsWith('mp4a') ? Promise.resolve({ supported: false, config }) : own(config);
}

/** How many times the server served the AAC worker, and a replaced one ran (`vite.config.ts`). */
type Hits = Record<'served' | 'replacedRan', number>;
const hits = async (): Promise<Hits> => (await fetch('/aac-hits')).json() as Promise<Hits>;

async function main() {
  const result: Record<string, unknown> = { userAgent: navigator.userAgent };
  const hitsBefore = await hits();
  // Whether the browser has AAC of its own, asked before the fallback is on (11.5).
  const own = await probeExport({ audio: { channels: 2, sampleRate: 48_000 } });
  result.aacNative = own.audioCodec === 'aac';
  // As the browser version does.
  enableAacFallback(new URL('/aac-encoder/mediabunny-aac-encoder.worker.js', location.href));

  result.probe = await probeExport({
    audio: { channels: 2, sampleRate: 48_000 },
    audioCodecs: ['aac', 'opus'],
  });

  const progress: number[] = [];
  const withSound = await exportMp4({
    seconds: 2,
    renderFrame: canvasFrames(),
    audio: tone(2),
    audioCodecs: ['aac', 'opus'],
    onProgress: (p) => progress.push(p.fraction),
  });
  result.withSound = {
    audioCodec: withSound.audioCodec,
    ms: withSound.ms,
    progressSteps: progress.length,
    file: await inspect(withSound.bytes),
  };

  // Written as it's made (11.11), into bytes here: the same film, in pieces, some going back.
  const written: { at: number; bytes: Uint8Array }[] = [];
  const toFile = await exportMp4({
    seconds: 2,
    renderFrame: canvasFrames(),
    audio: tone(2),
    file: {
      write: async (at, bytes) => void written.push({ at, bytes: bytes.slice() }),
      discard: async () => {
        throw new Error('discarded');
      },
    },
  });
  const whole = new Uint8Array(toFile.size);
  // Never past the end of what's written: the app refuses a gap.
  let end = 0;
  let gaps = 0;
  for (const { at, bytes } of written) {
    if (at > end) gaps++;
    end = Math.max(end, at + bytes.byteLength);
    whole.set(bytes, at);
  }
  result.toFile = {
    kept: toFile.bytes !== null,
    gaps,
    writes: written.length,
    most: Math.max(...written.map((w) => w.bytes.byteLength)),
    file: await inspect(whole.buffer),
  };

  const raw = await exportMp4({ seconds: 1, renderFrame: rgbaFrames() });
  result.rawFrames = { ms: raw.ms, file: await inspect(raw.bytes) };

  // AAC only, the film's default: with the fallback, every browser makes it (11.5).
  try {
    const aac = await exportMp4({ seconds: 1, renderFrame: canvasFrames(), audio: tone(1) });
    result.aacOnly = { made: true, audioCodec: aac.audioCodec, file: await inspect(aac.bytes) };
  } catch (e) {
    result.aacOnly = { made: false, code: (e as ExportError).code };
  }
  // This page's fetches only, so a test run before it doesn't count.
  const hitsAfter = await hits();
  result.aacHits = {
    served: hitsAfter.served - hitsBefore.served,
    replacedRan: hitsAfter.replacedRan - hitsBefore.replacedRan,
  };

  const abort = new AbortController();
  try {
    await exportMp4({
      seconds: 3,
      renderFrame: (i) => {
        if (i === 5) abort.abort();
        return canvasFrames()(i);
      },
      signal: abort.signal,
    });
    result.cancel = { stopped: false };
  } catch (e) {
    result.cancel = { stopped: true, code: (e as ExportError).code };
  }

  document.getElementById('out')!.textContent = JSON.stringify(result, null, 2);
  (window as unknown as { exportResult: unknown }).exportResult = result;
}

main().catch((e: unknown) => {
  (window as unknown as { exportResult: unknown }).exportResult = { error: String(e) };
});
