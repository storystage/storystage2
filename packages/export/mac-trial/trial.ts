// A trial only: our own exporter in the Mac's web view, and each way of making a video frame.
import { ALL_FORMATS, BufferSource, Input } from 'mediabunny';
import { exportMp4 } from '../src/encoder/index.ts';
import { canvasCompositor } from '../src/film/export-film.ts';

const post = (x: unknown) =>
  (window as any).webkit.messageHandlers.out.postMessage(typeof x === 'string' ? x : JSON.stringify(x));
const run = async (name: string, f: () => unknown) => {
  const t = performance.now();
  let r: unknown;
  try {
    r = await f();
  } catch (e) {
    r = 'FAILED ' + String(e) + ((e as any)?.cause ? ' / ' + String((e as any).cause) : '');
  }
  post(`${name}: ${typeof r === 'string' ? r : JSON.stringify(r)} (${Math.round(performance.now() - t)} ms)`);
};
const wait = (ms: number) => new Promise((z) => setTimeout(z, ms));

const paint = (g: any, w: number, h: number, i: number) => {
  g.fillStyle = `hsl(${i * 9} 60% 50%)`;
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff';
  g.fillRect((i * 40) % w, h / 3, w / 5, h / 5);
};
const ways: Record<string, (w: number, h: number) => Promise<VideoFrame> | VideoFrame> = {
  offscreen2d: (w, h) => { const c = new OffscreenCanvas(w, h); paint(c.getContext('2d'), w, h, 3); return new VideoFrame(c, { timestamp: 0 }); },
  offscreen2dSoftware: (w, h) => { const c = new OffscreenCanvas(w, h); paint(c.getContext('2d', { willReadFrequently: true }), w, h, 3); return new VideoFrame(c, { timestamp: 0 }); },
  element2d: (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h, 3); return new VideoFrame(c, { timestamp: 0 }); },
  offscreenWebgl: (w, h) => { const c = new OffscreenCanvas(w, h); const g = c.getContext('webgl2', { preserveDrawingBuffer: true })!; g.clearColor(1, 0.5, 0, 1); g.clear(g.COLOR_BUFFER_BIT); return new VideoFrame(c, { timestamp: 0 }); },
  bitmap: async (w, h) => { const c = new OffscreenCanvas(w, h); paint(c.getContext('2d'), w, h, 3); return new VideoFrame(await createImageBitmap(c), { timestamp: 0 }); },
  rgba: (w, h) => { const c = new OffscreenCanvas(w, h); const g = c.getContext('2d')!; paint(g, w, h, 3); return new VideoFrame(g.getImageData(0, 0, w, h).data, { format: 'RGBA', codedWidth: w, codedHeight: h, timestamp: 0 }); },
};
const encodeOne = async (make: () => Promise<VideoFrame> | VideoFrame, w: number, h: number) => {
  const f = await make();
  const made = `${f.format} ${f.codedWidth}x${f.codedHeight}`;
  let bytes = 0, bad: unknown = null;
  const e = new VideoEncoder({ output: (c) => void (bytes += c.byteLength), error: (x) => void (bad = x) });
  e.configure({ codec: h > 1080 ? 'avc1.640033' : 'avc1.640028', width: w, height: h, bitrate: 8e6, framerate: 24 });
  e.encode(f, { keyFrame: true });
  f.close();
  await e.flush();
  return bad ? 'FAILED encoding ' + String(bad) : `${made}, ${bytes} bytes`;
};

const tone = (seconds: number) => {
  const c = new Float32Array(seconds * 48000).map((_, i) => 0.2 * Math.sin((2 * Math.PI * 440 * i) / 48000));
  return { channels: [c, c.slice()], sampleRate: 48000 };
};
const film = async (w: number, h: number, seconds: number, sound: boolean) => {
  const compositor = canvasCompositor({ width: w, height: h });
  const data = new Uint8ClampedArray(w * h * 4);
  const pixels = new Uint32Array(data.buffer);
  const made = await exportMp4({
    seconds, width: w, height: h, steadyBitrate: true,
    renderFrame: (i: number) => {
      pixels.fill(0xff000000 | ((i * 0x030711) & 0xffffff));
      pixels.fill(0xffffffff, w * ((i * 7) % (h - 100)), w * ((i * 7) % (h - 100) + 90));
      return compositor.frame({ kind: 'scene' } as any, { data, width: w, height: h } as any);
    },
    ...(sound ? { audio: tone(seconds) } : {}),
  } as any);
  const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(made.bytes) });
  const v = await input.getPrimaryVideoTrack();
  const a = await input.getPrimaryAudioTrack();
  return `${v?.codedWidth}x${v?.codedHeight} ${v?.codec}, ${(await v!.computePacketStats()).packetCount} frames, sound ${a?.codec ?? 'none'}, ${made.bytes.byteLength} bytes`;
};

const reads = (g: any, w: number, h: number) => { const d = g.getImageData(w - 1, h - 1, 1, 1).data; return [...d].join(','); };
const software = (w: number, h: number, seconds: number, sound: boolean) => {
  // Our exporter as it would be with its canvas kept in ordinary memory.
  const own = OffscreenCanvas.prototype.getContext as any;
  (OffscreenCanvas.prototype as any).getContext = function (kind: string, o: any) { return own.call(this, kind, kind === '2d' ? { ...o, willReadFrequently: true } : o); };
  return film(w, h, seconds, sound);
};
const raw = async (w: number, h: number, seconds: number, sound: boolean) => {
  const data = new Uint8ClampedArray(w * h * 4);
  const pixels = new Uint32Array(data.buffer);
  const made = await exportMp4({ seconds, width: w, height: h, steadyBitrate: true,
    renderFrame: (i: number) => { pixels.fill(0xff000000 | ((i * 0x030711) & 0xffffff)); return { kind: 'rgba', width: w, height: h, data }; },
    ...(sound ? { audio: tone(seconds) } : {}) } as any);
  return `${made.bytes.byteLength} bytes, sound ${made.audioCodec}`;
};
const glPixels = (w: number, h: number) => { const c = new OffscreenCanvas(w, h); const g = c.getContext('webgl2')!; g.clearColor(1, 0.5, 0, 1); g.clear(g.COLOR_BUFFER_BIT); const d = new Uint8Array(4); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, d); return [...d].join(',') + ' error ' + g.getError(); };
const all: Record<string, () => unknown> = {
  read2d: () => { const g = new OffscreenCanvas(1280, 720).getContext('2d')!; paint(g, 1280, 720, 3); return reads(g, 1280, 720); },
  readElement2d: () => { const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const g = c.getContext('2d')!; paint(g, 1280, 720, 3); return reads(g, 1280, 720); },
  webglPixels: () => glPixels(1280, 720),
  ...Object.fromEntries(Object.entries(ways).map(([n, make]) => [n, () => encodeOne(() => make(1280, 720), 1280, 720)])),
  rgbaPlain: () => encodeOne(() => new VideoFrame(new Uint8ClampedArray(1280 * 720 * 4).fill(120), { format: 'RGBA', codedWidth: 1280, codedHeight: 720, timestamp: 0 }), 1280, 720),
  offscreen2dTwice: async () => { await run('  first', all.offscreen2d!); await wait(3000); return all.offscreen2d!(); },
  export720: () => film(1280, 720, 2, true),
  export720software: () => software(1280, 720, 2, true),
  export2160software: () => software(3840, 2160, 2, true),
  export720raw: () => raw(1280, 720, 2, true),
  export2160raw: () => raw(3840, 2160, 2, true),
};
// A busy picture, so the file is as big as a real film's: moving noise drawn into 4K.
all.long2160 = async () => {
  const w = 3840, h = 2160;
  const compositor = canvasCompositor({ width: w, height: h });
  const data = new Uint8ClampedArray(w * h * 4);
  const pixels = new Uint32Array(data.buffer);
  for (let i = 0; i < pixels.length; i++) pixels[i] = 0xff000000 | (Math.random() * 0xffffff);
  const t = performance.now();
  const seconds = Number(new URLSearchParams(location.search).get('s'));
  const made = await exportMp4({
    seconds, width: w, height: h, steadyBitrate: true, audio: tone(seconds),
    renderFrame: (i: number) => {
      if (i % 600 === 0) post(`  frame ${i} at ${Math.round((performance.now() - t) / 1000)} s`);
      pixels.copyWithin(0, w * (1 + (i % 7)));
      return compositor.frame({ kind: 'scene' } as any, { data, width: w, height: h } as any);
    },
  } as any);
  return `${seconds} s of film, ${Math.round(made.bytes.byteLength / 1e6)} MB, sound ${made.audioCodec}`;
};
const name = location.search.slice(1).split('&')[0]!;
if (name === '') post(Object.keys(all).filter((n) => n !== 'long2160').join(' '));
else await run(name, all[name]!);
post('DONE');
