/**
 * Film export on a device (not shipped; WP11.5, decision 0094): the owner presses it on the
 * reference Chromebook, whose browser has no AAC encoder of its own, before the browser version
 * with StoryStage's own encoder goes to app.storystage.org. It makes a test film with the real
 * export (`exportMp4`, the film's mono 48 kHz sound, AAC only), with the encoder's files at
 * `aac-encoder/` beside it as the browser version serves them, then reads the file back: its
 * sound track, length and loudness, the time taken and the page's memory. The film plays on the
 * page and can be saved. `?ours` uses StoryStage's encoder even where the browser has its own,
 * to try the page on any computer. Nothing is sent anywhere.
 */
import {
  ALL_FORMATS,
  AudioSampleSink,
  BufferSource,
  Input,
  type InputAudioTrack,
} from 'mediabunny';
import {
  ExportError,
  enableAacFallback,
  exportMp4,
  probeExport,
  type Frame,
} from '../../src/index.ts';
import { report, tune, type Run } from './film.ts';

const RATE = 48_000;
const W = 1280;
const H = 720;
const params = new URLSearchParams(location.search);
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

// `?ours`: as a browser without AAC of its own, such as the Chromebook's, on any computer.
if (params.has('ours') && typeof AudioEncoder !== 'undefined') {
  const own = AudioEncoder.isConfigSupported.bind(AudioEncoder);
  AudioEncoder.isConfigSupported = (config) =>
    config.codec.startsWith('mp4a') ? Promise.resolve({ supported: false, config }) : own(config);
}

type Heap = { usedJSHeapSize: number };
const memoryMb = (): number | null => {
  const m = (performance as unknown as { memory?: Heap }).memory;
  return m ? Math.round(m.usedJSHeapSize / 1e6) : null;
};

function frames() {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  return (i: number, time: number): Frame => {
    ctx.fillStyle = '#87b5e0';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#e07a3a';
    ctx.beginPath();
    ctx.arc(W / 2 + 400 * Math.sin(time), H / 2, 70, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1b2733';
    ctx.font = '48px system-ui, sans-serif';
    const clock = `${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}`;
    ctx.fillText(`StoryStage test film  ${clock}  frame ${i}`, 60, 90);
    return { kind: 'canvas', canvas };
  };
}

async function peakOf(track: InputAudioTrack): Promise<number | null> {
  if (!(await track.canDecode())) return null;
  let peak = 0;
  for await (const sample of new AudioSampleSink(track).samples(0, 0.5)) {
    const values = new Float32Array(sample.allocationSize({ format: 'f32', planeIndex: 0 }) / 4);
    sample.copyTo(values, { format: 'f32', planeIndex: 0 });
    for (const v of values) peak = Math.max(peak, Math.abs(v));
    sample.close();
  }
  return peak;
}

async function readBack(bytes: ArrayBuffer): Promise<Pick<Run, 'video' | 'audio'>> {
  const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) });
  const video = (await input.getPrimaryVideoTrack())!;
  const audio = await input.getPrimaryAudioTrack();
  return {
    video: {
      width: video.codedWidth,
      height: video.codedHeight,
      frames: (await video.computePacketStats()).packetCount,
    },
    audio: audio && {
      codec: audio.codec ?? 'unknown',
      channels: audio.numberOfChannels,
      sampleRate: audio.sampleRate,
      seconds: await audio.computeDuration(),
      peak: await peakOf(audio),
    },
  };
}

const facts: string[] = [];
let native = false;

async function exportFilm(seconds: number) {
  const buttons = document.querySelectorAll<HTMLButtonElement>('button.film');
  buttons.forEach((b) => (b.disabled = true));
  const status = $('status');
  const before = memoryMb();
  let highest = before;
  try {
    const film = await exportMp4({
      seconds,
      renderFrame: frames(),
      audio: { channels: [tune(seconds, RATE)], sampleRate: RATE },
      onProgress: (p) => {
        status.textContent = `Exporting the ${seconds}-second film… ${Math.round(p.fraction * 100)}%`;
        const now = memoryMb();
        if (now !== null && highest !== null) highest = Math.max(highest, now);
      },
    });
    status.textContent = 'Reading the film back…';
    const run: Run = {
      seconds,
      ms: film.ms,
      ourEncoder: !native,
      bytes: film.bytes.byteLength,
      ...(await readBack(film.bytes)),
      memoryMb: before !== null && highest !== null ? { before, highest } : null,
    };
    show(report(run), film.bytes, seconds);
    status.textContent = '';
  } catch (e) {
    const words =
      e instanceof ExportError ? `${e.message} (${e.code})` : `Something went wrong: ${String(e)}`;
    show([`Failed: the ${seconds}-second film wasn't made. ${words}`], null, seconds);
    status.textContent = '';
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
}

function show(lines: string[], bytes: ArrayBuffer | null, seconds: number) {
  const section = document.createElement('section');
  const list = document.createElement('ul');
  for (const line of lines) {
    const li = document.createElement('li');
    li.textContent = line;
    list.append(li);
  }
  section.append(list);
  if (bytes) {
    const url = URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }));
    const video = document.createElement('video');
    video.controls = true;
    video.src = url;
    const save = document.createElement('a');
    save.href = url;
    save.download = `storystage-test-film-${seconds}s.mp4`;
    save.textContent = 'Save the film';
    section.append(video, save);
  }
  const copy = document.createElement('button');
  copy.textContent = 'Copy these results';
  copy.onclick = () => {
    void navigator.clipboard.writeText([...lines, ...facts].join('\n')).then(() => {
      copy.textContent = 'Copied';
    });
  };
  section.append(copy);
  $('runs').prepend(section);
}

async function main() {
  // Asked before StoryStage's encoder is turned on, so this is the browser's own.
  native = (await probeExport({ audio: { channels: 1, sampleRate: RATE } })).audioCodec === 'aac';
  enableAacFallback(new URL('aac-encoder/mediabunny-aac-encoder.worker.js', document.baseURI));
  facts.push(
    `This browser can make AAC sound itself: ${native ? 'yes' : 'no'}${params.has('ours') ? ' (told no by ?ours)' : ''}.`,
    `Cross-origin isolated, as app.storystage.org is: ${crossOriginIsolated ? 'yes' : 'no'}.`,
    `Browser: ${navigator.userAgent}`,
  );
  const list = $('facts');
  for (const fact of facts) {
    const li = document.createElement('li');
    li.textContent = fact;
    list.append(li);
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>('button.film')) {
    b.onclick = () => void exportFilm(Number(b.dataset.seconds));
    b.disabled = false;
  }
}

void main();
