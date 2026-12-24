/**
 * The same film on two devices (not shipped; WP26.7, spec 21 section 9). It makes the film with
 * every effect (`film.ts`) with the studio's own export: the same stage, never shown, on WebGL2
 * (`apps/studio/src/stage/makeStage.ts`), at 720p. It keeps every frame small and some whole
 * (`compare.ts`), as the stage gives them, before the captions and the device's own video
 * encoder. The person saves that to a file, and compares it with another device's here.
 */
import { openBackstage } from '@storystage/backstage';
import { startRuntimeWorker } from '@storystage/playback';
import { createBabylonStage } from '@storystage/stage/babylon';
import { micros } from '@storystage/story-api';
import { RESOLUTIONS, canvasCompositor, exportFilm, type Compositor } from '../../src/index.ts';
import {
  GRID,
  KEEP_EVERY,
  blocksOf,
  compareRuns,
  leastAlike,
  notLoaded,
  pictureHash,
  readRun,
  report,
  toBase64,
  type Comparison,
  type DeviceRun,
  type Pixels,
} from './compare.ts';
import { FILM_SEED, effectsFilm } from './film.ts';

/** The commit this page was built from (`vite.config.ts`). */
declare const PAGE_COMMIT: string;
const SIZE = RESOLUTIONS['720p'];
/** `?seconds=` makes only the film's start, to try the page. */
const START = Number(new URLSearchParams(location.search).get('seconds')) || null;
/** How many of the least alike pictures the comparison shows. */
const SHOWN = 4;
/** Differences are drawn this many times stronger, or they couldn't be seen. */
const STRONGER = 16;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const said = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The graphics card, as the browser names it. */
function graphics(): string {
  const gl = document.createElement('canvas').getContext('webgl2');
  const names = gl?.getExtension('WEBGL_debug_renderer_info');
  const name = gl?.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER) as unknown;
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return typeof name === 'string' ? name : 'unknown';
}

async function encodePng({ width, height, data }: Pixels): Promise<string> {
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext('2d')!.putImageData(imageOf({ width, height, data }), 0, 0);
  const blob = await canvas.convertToBlob({ type: 'image/png' });
  return toBase64(new Uint8Array(await blob.arrayBuffer()));
}

/** Solid, so no pixel's colour is changed by how see-through it is. */
function imageOf({ width, height, data }: Pixels): ImageData {
  const solid = new Uint8ClampedArray(data);
  for (let p = 3; p < solid.length; p += 4) solid[p] = 255;
  return new ImageData(solid, width, height);
}

async function decodePng(png: Uint8Array<ArrayBuffer>): Promise<ImageData> {
  const image = await createImageBitmap(new Blob([png], { type: 'image/png' }), {
    colorSpaceConversion: 'none',
  });
  const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d', {
    willReadFrequently: true,
  })!;
  ctx.drawImage(image, 0, 0);
  image.close();
  return ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
}

export interface Made {
  readonly run: DeviceRun;
  readonly mp4: ArrayBuffer;
  readonly seconds: number;
  readonly ms: number;
}

async function make(onProgress: (words: string) => void): Promise<Made> {
  const backstage = await openBackstage(new URL('backstage', document.baseURI).href);
  const production = effectsFilm();
  const canvas = document.createElement('canvas');
  Object.assign(canvas, SIZE);
  // As the studio's `makeStage` makes an export's.
  const stage = await createBabylonStage({
    canvas,
    models: backstage,
    offscreen: true,
    renderer: 'webgl2',
  });
  const pictures: string[] = [];
  const states: number[] = [];
  const grids: Uint8Array[] = [];
  const kept: { frame: number; png: string }[] = [];
  let wrong: string | null = null;
  const started = performance.now();
  try {
    const film = await exportFilm({
      production,
      find: backstage.item,
      stage,
      startWorker: startRuntimeWorker,
      seed: FILM_SEED,
      titleCard: false,
      ...(START ? { limit: micros(START) } : {}),
      onProgress: ({ fraction }) => onProgress(`Making the film… ${Math.round(fraction * 100)}%`),
      compositor: (size): Compositor => {
        const inner = canvasCompositor(size);
        return {
          async frame(part, picture) {
            if (picture) {
              // Per scene, so asked at every frame. Throwing stops the export at once.
              wrong = notLoaded(stage.missing());
              if (wrong) throw new Error(wrong);
              const frame = pictures.length;
              pictures.push(pictureHash(picture));
              states.push(stage.stateHash());
              grids.push(blocksOf(picture));
              if (frame % KEEP_EVERY === 0) kept.push({ frame, png: await encodePng(picture) });
            }
            return inner.frame(part, picture);
          },
        };
      },
    });
    const all = new Uint8Array(grids.length * GRID);
    grids.forEach((grid, i) => all.set(grid, i * GRID));
    return {
      run: {
        kind: 'storystage-two-devices',
        version: 1,
        commit: PAGE_COMMIT,
        graphics: graphics(),
        browser: navigator.userAgent,
        start: START,
        width: SIZE.width,
        height: SIZE.height,
        pictures,
        states,
        grids: toBase64(all),
        kept,
      },
      mp4: film.mp4,
      seconds: film.seconds,
      ms: performance.now() - started,
    };
  } catch (e) {
    // The export gives its own words for anything thrown while it draws.
    throw wrong ? new Error(wrong) : e;
  } finally {
    stage.dispose();
  }
}

/** Compares two runs, and gives the report's lines. */
async function compare(a: DeviceRun, b: DeviceRun) {
  const comparison = await compareRuns(a, b, decodePng);
  return { comparison, lines: report(a, b, comparison) };
}

// ---- The page ----------------------------------------------------------------------------------

let mine: DeviceRun | null = null;

const list = (lines: readonly string[]) => {
  const ul = document.createElement('ul');
  for (const line of lines) {
    const li = document.createElement('li');
    li.textContent = line;
    ul.append(li);
  }
  return ul;
};

const saver = (words: string, name: string, blob: Blob) => {
  const a = document.createElement('a');
  a.className = 'button';
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.textContent = words;
  return a;
};

async function makeHere() {
  const button = $<HTMLButtonElement>('make');
  button.disabled = true;
  mine = null;
  $('made').replaceChildren();
  // A dimmed screen slows the page down; where it can't be kept on, the film still gets made.
  const awake = await navigator.wakeLock?.request('screen').catch(() => null);
  try {
    const { run, mp4, seconds, ms } = await make((words) => ($('status').textContent = words));
    mine = run;
    $('status').textContent = 'Done. Save the file, and take it to the other device.';
    const file = new Blob([JSON.stringify(run)], { type: 'application/json' });
    const film = new Blob([mp4], { type: 'video/mp4' });
    const video = document.createElement('video');
    video.controls = true;
    video.src = URL.createObjectURL(film);
    $('made').replaceChildren(
      list([
        `${run.pictures.length} frames of the film kept, ${run.kept.length} of them whole.`,
        `The film is ${seconds.toFixed(1)} s with its credits. It took ${(ms / 1000).toFixed(0)} s to make.`,
        `Graphics: ${run.graphics}`,
        `Browser: ${run.browser}`,
        `Page built from ${run.commit}.`,
      ]),
      saver(
        `Save this device's file (${Math.round(file.size / 1e6)} MB)`,
        `two-devices-${run.commit}-${Date.now().toString(36)}.json`,
        file,
      ),
      saver('Save the film (MP4)', 'every-effect.mp4', film),
      video,
    );
  } catch (e) {
    $('status').textContent = `The film wasn't made. ${said(e)}`;
  } finally {
    await awake?.release();
    button.disabled = false;
  }
}

/** The least alike pictures: each device's, and what differs between them, made stronger. */
async function least(a: DeviceRun, b: DeviceRun, { kept }: Comparison) {
  const worst = leastAlike(kept).slice(0, SHOWN);
  const rows: HTMLElement[] = [];
  for (const { frame } of worst) {
    const [pa, pb] = await Promise.all(
      [a, b].map((run) => {
        const { png } = run.kept.find((k) => k.frame === frame)!;
        return decodePng(Uint8Array.from(atob(png), (c) => c.charCodeAt(0)));
      }),
    );
    const between = new ImageData(pa!.width, pa!.height);
    for (let p = 0; p < between.data.length; p++)
      between.data[p] =
        p % 4 === 3 ? 255 : Math.min(255, Math.abs(pa!.data[p]! - pb!.data[p]!) * STRONGER);
    const row = document.createElement('div');
    row.className = 'three';
    for (const [words, image] of [
      [`First film, ${(frame / 30).toFixed(1)} s`, pa!],
      ['Second film', pb!],
      [`What differs, ${STRONGER} times stronger`, between],
    ] as const) {
      const figure = document.createElement('figure');
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      canvas.getContext('2d')!.putImageData(image, 0, 0);
      const caption = document.createElement('figcaption');
      caption.textContent = words;
      figure.append(canvas, caption);
      row.append(figure);
    }
    rows.push(row);
  }
  return rows;
}

async function compareFiles(files: readonly File[]) {
  const status = $('comparing');
  $('compared').replaceChildren();
  try {
    status.textContent = 'Comparing…';
    const runs = await Promise.all(files.map(async (f) => readRun(await f.text())));
    if (runs.length === 1 && mine) runs.unshift(mine);
    const [a, b] = runs;
    if (!a || !b || runs.length > 2) {
      status.textContent = 'Choose two files, or make the film here and choose one.';
      return;
    }
    const { comparison, lines } = await compare(a, b);
    const copy = document.createElement('button');
    copy.textContent = 'Copy the results';
    copy.onclick = () =>
      void navigator.clipboard.writeText(lines.join('\n')).then(() => {
        copy.textContent = 'Copied';
      });
    const heading = document.createElement('h3');
    heading.textContent = 'The least alike pictures';
    $('compared').replaceChildren(list(lines), copy, heading, ...(await least(a, b, comparison)));
    status.textContent = lines[0]!;
  } catch (e) {
    status.textContent = said(e);
  }
}

$('make').onclick = () => void makeHere();
$<HTMLInputElement>('files').onchange = (e) =>
  void compareFiles([...((e.target as HTMLInputElement).files ?? [])]);
$<HTMLButtonElement>('make').disabled = false;
