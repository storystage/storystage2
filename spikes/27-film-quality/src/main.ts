/* eslint-disable @typescript-eslint/no-explicit-any */
import type { BabylonStage } from '@storystage/stage/babylon';
import { micros } from '@storystage/story-api';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { inside, rememberFiles, DEVICE, STUDY, type Variant } from './improve.ts';
import { openScene } from './scenes.ts';

declare const PAGE_COMMIT: string;
type Renderer = 'webgpu' | 'webgl2';
type Quality = 'low' | 'standard';
/** What the studio draws at on the reference Chromebook, at its largest (23 Dec 2026). */
const SIZE = [938, 528] as const;
const FILM = [1280, 720] as const;

const middle = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]!;
const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

async function open(v: Variant, renderer: Renderer, quality: Quality, offscreen: boolean) {
  const canvas = document.createElement('canvas');
  if (offscreen) [canvas.width, canvas.height] = FILM;
  else {
    canvas.style.width = `${SIZE[0]}px`;
    canvas.style.height = `${SIZE[1]}px`;
    canvas.style.maxWidth = 'none';
    document.getElementById('stage')!.replaceChildren(canvas);
  }
  const stage = await openScene(v.scene, canvas, renderer, quality, offscreen, v.options);
  if (stage.renderer !== renderer) throw new Error(`no ${renderer} here`);
  await rememberFiles(stage);
  const note = v.put?.(stage);
  await ready(stage);
  return { stage, canvas, note };
}

/** Until every shader is ready, the passes the study added included. */
async function ready(stage: BabylonStage) {
  const s = inside(stage);
  for (let i = 0, still = 0; i < 400 && still < 4; i++) {
    await stage.renderFrame();
    const passes = s.camera._postProcesses.filter(Boolean);
    still = passes.every((p: any) => p.isReady()) && s.scene.isReady() ? still + 1 : 0;
    await pause(15);
  }
}

/** Milliseconds a frame, drawn as fast as it can and waited for, and the frames a second live. */
async function time(
  v: Variant,
  renderer: Renderer,
  quality: Quality,
  frames: number,
  live: number,
  heavy = false,
) {
  const { stage, note } = await open(v, renderer, quality, false);
  const s = inside(stage);
  let at = 1;
  stage.startLive(() => stage.seek(micros(Math.round(at * 1e6))));
  const { drawing, engine } = s;
  stage.stopLive();
  const draw = async (n: number) => {
    const start = performance.now();
    for (let f = 0; f < n; f++) {
      at = 1 + f / 30;
      engine.beginFrame();
      drawing();
      engine.endFrame();
    }
    const given = performance.now() - start;
    await engine.readPixels(0, 0, 1, 1);
    return [(performance.now() - start) / n, given / n] as const;
  };
  await draw(15);
  const runs: (readonly [number, number])[] = [];
  for (let i = 0; i < 5; i++) runs.push(await draw(frames));
  // A fast card waits for the processor, so the time above hides what a slow one would feel. At 16
  // times the pixels it can't keep up, and the clock shows the card's own work.
  let big: number | undefined;
  if (heavy) {
    const level = engine.getHardwareScalingLevel();
    engine.setHardwareScalingLevel(level / 4);
    stage.resize();
    await ready(stage);
    await draw(5);
    const slow: number[] = [];
    for (let i = 0; i < 5; i++) slow.push((await draw(12))[0]);
    big = middle(slow);
    engine.setHardwareScalingLevel(level);
    stage.resize();
  }
  let fps: number | undefined;
  if (live) {
    let shown = 0;
    const start = performance.now();
    stage.startLive(() => {
      shown++;
      stage.seek(micros(Math.round((1 + (performance.now() - start) / 1000) * 1e6)));
    });
    await pause(live * 1000);
    fps = shown / ((performance.now() - start) / 1000);
    stage.stopLive();
  }
  const map = s.shadows?.shade?.generator.getShadowMap();
  const into = new Set<unknown>();
  const each = s.shadows?.shade?.generator.onBeforeShadowMapRenderMeshObservable.add((m: unknown) =>
    into.add(m),
  );
  let maps = 0;
  const seen = map?.onAfterRenderObservable.add(() => maps++);
  await draw(1);
  map?.onAfterRenderObservable.remove(seen);
  s.shadows?.shade?.generator.onBeforeShadowMapRenderMeshObservable.remove(each);
  const mountainsCast = [...into].filter((m) => /^m\d/.test(String(s.owners.get(m)))).length;
  const triangles = Math.round(stage.measure().triangles);
  stage.dispose();
  return {
    ms: middle(runs.map((r) => r[0])),
    cpu: middle(runs.map((r) => r[1])),
    big,
    fps,
    shadowMapsDrawn: maps,
    meshesInShadowMap: into.size,
    mountainsCast,
    triangles,
    note,
  };
}

const hash = (pixels: Uint8ClampedArray, from: number) => {
  let h = from;
  const words = new Uint32Array(pixels.buffer, pixels.byteOffset, pixels.byteLength >> 2);
  for (const w of words) h = Math.imul(h ^ w, 0x01000193) >>> 0;
  return h;
};

/** An export's frames at 720p, made twice from nothing: seconds each, and whether they match. */
async function film(v: Variant, renderer: Renderer, frames: number) {
  const hashes: number[][] = [];
  const ms: number[] = [];
  for (let run = 0; run < 2; run++) {
    const { stage } = await open(v, renderer, 'standard', true);
    const own: number[] = [];
    const start = performance.now();
    for (let f = 0; f < frames; f++) {
      stage.seek(micros(Math.round(1e6 + (f * 1e6) / 30)));
      own.push(hash((await stage.renderFrame()).data as Uint8ClampedArray, 0x811c9dc5));
    }
    ms.push((performance.now() - start) / frames);
    hashes.push(own);
    stage.dispose();
  }
  const same = hashes[0]!.every((h, i) => h === hashes[1]![i]);
  return {
    msAFrame: Math.min(...ms),
    secondsAMinute: (Math.min(...ms) * 1800) / 1000,
    same,
    different: hashes[0]!.filter((h, i) => h !== hashes[1]![i]).length,
  };
}

/** How far apart one export frame is from the same one made again: pixels, and the biggest step. */
async function repeat(v: Variant, renderer: Renderer, seconds = 1.6) {
  const twice: Uint8ClampedArray[] = [];
  for (let run = 0; run < 2; run++) {
    const { stage } = await open(v, renderer, 'standard', true);
    stage.seek(micros(Math.round(seconds * 1e6)));
    twice.push(new Uint8ClampedArray((await stage.renderFrame()).data as Uint8ClampedArray));
    stage.dispose();
  }
  let pixels = 0;
  let most = 0;
  for (let i = 0; i < twice[0]!.length; i += 4) {
    let d = 0;
    for (let k = 0; k < 4; k++) d = Math.max(d, Math.abs(twice[0]![i + k]! - twice[1]![i + k]!));
    if (d) pixels++;
    most = Math.max(most, d);
  }
  return { pixels, most, of: twice[0]!.length / 4 };
}

/**
 * Each face's lightness, 0 to 100, in one 720p frame: its middle, its darkest and lightest tenths,
 * and how much detail there is (how far each point is from the ones beside it).
 */
async function skins(v: Variant, renderer: Renderer) {
  const { stage } = await open(v, renderer, 'standard', true);
  stage.seek(micros(1.6e6));
  const { width, height, data } = (await stage.renderFrame()) as any;
  const s = inside(stage);
  const heads: { x: number; y: number; size: number }[] = [];
  for (const [id, view] of s.views)
    if (/^p\d/.test(id)) {
      const at = view.jointNodes.get('head').getAbsolutePosition();
      const put = (dy: number) =>
        Vector3.Project(
          at.add(new Vector3(0, dy, 0)),
          Matrix.IdentityReadOnly,
          s.scene.getTransformMatrix(),
          s.camera.viewport.toGlobal(width, height),
        );
      const [mid, top] = [put(0.045), put(0.105)];
      heads.push({ x: mid.x, y: mid.y, size: Math.abs(top.y - mid.y) });
    }
  stage.dispose();
  const light = (x: number, y: number) => {
    const i = (Math.round(y) * width + Math.round(x)) * 4;
    const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const Y =
      0.2126 * lin(data[i] / 255) +
      0.7152 * lin(data[i + 1] / 255) +
      0.0722 * lin(data[i + 2] / 255);
    return Y > 0.008856 ? 116 * Math.cbrt(Y) - 16 : 903.3 * Y;
  };
  return heads.map(({ x, y, size }) => {
    const all: number[] = [];
    let detail = 0;
    for (let dy = -size; dy <= size; dy++)
      for (let dx = -size * 0.8; dx <= size * 0.8; dx++) {
        const l = light(x + dx, y + dy);
        all.push(l);
        detail += Math.abs(l - light(x + dx + 2, y + dy)) + Math.abs(l - light(x + dx, y + dy + 2));
      }
    all.sort((a, b) => a - b);
    const share = (k: number) => Math.round(all[Math.floor((all.length - 1) * k)]!);
    return {
      middle: share(0.5),
      dark: share(0.1),
      light: share(0.9),
      detail: +(detail / all.length / 2).toFixed(2),
      at: [Math.round(x), Math.round(y), Math.round(size)],
    };
  });
}

/** One 720p frame as an export draws it. */
async function picture(v: Variant, renderer: Renderer, seconds = 1.6) {
  const { stage, note } = await open(v, renderer, 'standard', true);
  stage.seek(micros(Math.round(seconds * 1e6)));
  const { width, height, data: pixels } = (await stage.renderFrame()) as any;
  stage.dispose();
  const out = document.createElement('canvas');
  [out.width, out.height] = [width, height];
  out
    .getContext('2d')!
    .putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0);
  return { url: out.toDataURL('image/jpeg', 0.92), note };
}

const at = (item: string, i: number) => STUDY[item]![i]!;
Object.assign(window, {
  study: {
    names: () =>
      Object.fromEntries(Object.entries(STUDY).map(([k, v]) => [k, v.map((x) => x.name)])),
    time: (item: string, i: number, r: Renderer, q: Quality, frames = 40, live = 0) =>
      time(at(item, i), r, q, frames, live, true),
    film: (item: string, i: number, r: Renderer, frames = 30) => film(at(item, i), r, frames),
    repeat: (item: string, i: number, r: Renderer) => repeat(at(item, i), r),
    skins: (item: string, i: number, r: Renderer) => skins(at(item, i), r),
    picture: (item: string, i: number, r: Renderer, seconds?: number) =>
      picture(at(item, i), r, seconds),
  },
});

// The page itself, for a person on a device: one button, every scene in turn, then one result.
const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const [go, status, results, copy] = [
  el<HTMLButtonElement>('go'),
  el('status'),
  el('results'),
  el<HTMLButtonElement>('copy'),
];
const KEPT = `film quality ${PAGE_COMMIT}`;
const JOBS = (['standard', 'low'] as const).flatMap((q) => DEVICE.map((v) => [v, q] as const));
interface Got {
  name: string;
  quality: Quality;
  [more: string]: unknown;
}
/** What has been timed so far, kept so a page that closes can carry on where it stopped. */
const got: Got[] = JSON.parse(localStorage.getItem(KEPT) ?? '[]');
const done = () => got.filter((g) => !('started' in g));
const show = () => {
  localStorage.setItem(KEPT, JSON.stringify(got));
  results.textContent = JSON.stringify({
    page: PAGE_COMMIT,
    device: navigator.userAgent,
    screen: [screen.width, screen.height, devicePixelRatio],
    done: `${done().length} of ${JOBS.length}`,
    all: got,
  });
  copy.hidden = got.length === 0;
};
const words = () => {
  const left = JOBS.length - got.length;
  go.textContent = left === 0 ? 'Start again' : got.length ? 'Carry on' : 'Start';
  if (left === 0) status.textContent = 'Done. Press "Copy the results" and paste them to Claude.';
  else if (got.length)
    status.textContent = `${got.length} of ${JOBS.length} done. Press "Carry on" for the rest.`;
};

async function run() {
  if (got.length === JOBS.length) got.length = 0;
  go.disabled = true;
  const awake = await (navigator as any).wakeLock?.request('screen').catch(() => null);
  const renderer: Renderer =
    'gpu' in navigator && (await (navigator as any).gpu.requestAdapter().catch(() => null))
      ? 'webgpu'
      : 'webgl2';
  // The first scene in a new page is slower than it will be again: one that isn't counted.
  status.textContent = 'Getting ready. The models are about 45 MB the first time…';
  await time(DEVICE[0]!, renderer, 'standard', 10, 0).catch(() => null);
  const from = got.length;
  const start = performance.now();
  while (got.length < JOBS.length) {
    const [v, quality] = JOBS[got.length]!;
    const each = (performance.now() - start) / (got.length - from);
    const left = Math.ceil((each * (JOBS.length - got.length)) / 60000);
    const wait = got.length > from ? ` About ${left} minute${left === 1 ? '' : 's'} left.` : '';
    status.textContent = `${got.length + 1} of ${JOBS.length}: ${v.name}, ${quality}.${wait}`;
    // Written down first, so a scene that closes the page is skipped when it opens again.
    const entry: Got = { name: v.name, quality, renderer, started: true };
    got.push(entry);
    show();
    try {
      const { ms, cpu, fps, triangles } = await time(v, renderer, quality, 20, 3);
      Object.assign(entry, {
        ms: +ms.toFixed(1),
        cpu: +cpu.toFixed(1),
        fps: +fps!.toFixed(1),
        triangles,
      });
    } catch (e) {
      entry['failed'] = String(e).slice(0, 200);
    }
    delete entry['started'];
    show();
  }
  el('stage').replaceChildren();
  await awake?.release();
  go.disabled = false;
  words();
}
go.onclick = () => void run();
copy.onclick = async () => {
  try {
    await navigator.clipboard.writeText(results.textContent!);
    status.textContent = 'Copied. Paste it to Claude.';
  } catch {
    getSelection()!.selectAllChildren(results);
    status.textContent = 'The results are selected: copy them, then paste them to Claude.';
  }
};
if (got.length) show();
words();
document.title = 'Film quality: ready';
