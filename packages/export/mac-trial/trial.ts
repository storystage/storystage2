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

post(`isolated ${crossOriginIsolated}, ${navigator.userAgent}`);
for (const h of [720, 2160]) {
  const w = (h * 16) / 9;
  for (const [name, make] of Object.entries(ways)) await run(`${name} ${h}`, () => encodeOne(() => make(w, h), w, h));
}
await run('offscreen2d 720 again, after 2 s', async () => { await wait(2000); return encodeOne(() => ways.offscreen2d!(1280, 720), 1280, 720); });
await run('our export 720, no sound', () => film(1280, 720, 2, false));
await run('our export 720, sound', () => film(1280, 720, 2, true));
await run('our export 2160, no sound', () => film(3840, 2160, 2, false));
await run('our export 2160, sound', () => film(3840, 2160, 5, true));
post('DONE');
