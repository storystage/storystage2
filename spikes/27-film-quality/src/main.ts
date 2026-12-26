/* eslint-disable @typescript-eslint/no-explicit-any */
import type { BabylonStage } from '@storystage/stage/babylon';
import { micros } from '@storystage/story-api';
import { inside, rememberFiles, STUDY, type Variant } from './improve.ts';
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
    picture: (item: string, i: number, r: Renderer, seconds?: number) =>
      picture(at(item, i), r, seconds),
  },
});

// The page itself, for a person on a device.
const LABELS: Record<string, string> = {
  light: 'Light',
  lamps: 'Light with lamps',
  surfaces: 'Surfaces',
  corners: 'Dark corners',
  distance: 'Haze and mountains',
  faces: 'Faces',
};
const status = document.getElementById('status')!;
const results = document.getElementById('results')!;
const copy = document.getElementById('copy')!;
const all: unknown[] = [];
async function press(item: string) {
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('#buttons button')];
  for (const b of buttons) b.disabled = true;
  const renderers: Renderer[] =
    'gpu' in navigator && (await (navigator as any).gpu.requestAdapter())
      ? ['webgpu', 'webgl2']
      : ['webgl2'];
  for (const renderer of renderers)
    for (const quality of ['low', 'standard'] as const)
      for (const v of STUDY[item]!) {
        status.textContent = `${LABELS[item]}: ${v.name}, ${quality}, ${renderer}…`;
        let got: object;
        try {
          const { ms, cpu, fps } = await time(v, renderer, quality, 20, 3);
          got = { ms: +ms.toFixed(1), cpu: +cpu.toFixed(1), fps: +fps!.toFixed(1) };
        } catch (e) {
          got = { failed: String(e) };
        }
        all.push({ item, name: v.name, renderer, quality, ...got });
        results.textContent = JSON.stringify(
          {
            page: PAGE_COMMIT,
            device: navigator.userAgent,
            screen: [screen.width, screen.height, devicePixelRatio],
            all,
          },
          null,
          1,
        );
      }
  document.getElementById('stage')!.replaceChildren();
  status.textContent = 'Done. Copy the results into a chat with S3.';
  copy.hidden = false;
  for (const b of buttons) b.disabled = false;
}
for (const item of Object.keys(STUDY)) {
  const b = document.createElement('button');
  b.textContent = LABELS[item]!;
  b.onclick = () => void press(item);
  document.getElementById('buttons')!.append(b);
}
copy.onclick = () => void navigator.clipboard.writeText(results.textContent!);
document.title = 'Film quality: ready';
