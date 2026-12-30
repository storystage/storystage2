/**
 * Plays one film in the version of StoryStage this page was built from, and keeps what it did
 * (`run.ts`). It uses the studio's own parts: the file's reader, the automatic check, and the
 * export's hidden stage at 720p. No video is encoded, and nothing is heard.
 */
import { combineBackstages, filmBackstage, openBackstage } from '@storystage/backstage';
import { checkFilmInWorker, type ImportWorker } from '@storystage/backstage-import/worker-client';
import { checkFilm, traceScene } from '@storystage/check';
import { exportFilm, type Compositor, type EncoderBackend } from '@storystage/export';
import { measure, startRuntimeWorker } from '@storystage/playback';
import { VIEWER_WAIT, openProduction } from '@storystage/production';
import { createBabylonStage } from '@storystage/stage/babylon';
import type { Transform } from '@storystage/story-api';
import {
  ACROSS,
  DOWN,
  EVERY,
  GRID,
  KEEP_EVERY,
  endWords,
  type FilmRun,
  type Line,
  type ScenePlaces,
} from './run.ts';

declare global {
  interface Window {
    /** Given by the CLI, when it keeps pictures. */
    keepPicture?: (frame: number, png: string) => Promise<void>;
    /** `only`: draw these pictures alone, by number, to look at moments quickly. */
    playFilm: (film: string, only?: readonly number[]) => Promise<FilmRun>;
  }
}

const SIZE = { width: 1280, height: 720 };
/** Every run of a film plays the same way, as the Screening room's does. */
const SEED = 1;

const startImportWorker = () =>
  new Worker(new URL('@storystage/backstage-import/worker', import.meta.url), {
    type: 'module',
  }) as unknown as ImportWorker;

const toBase64 = (bytes: Uint8Array): string => {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
};
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** Encodes nothing: only the stage's pictures are compared. */
const NO_ENCODER: EncoderBackend = {
  canEncodeVideo: async () => true,
  canEncodeAudio: async () => false,
  open: async () => ({
    addFrame: async () => {},
    addAudio: async () => {},
    finish: async () => new ArrayBuffer(0),
    cancel: async () => {},
  }),
};

interface Pixels {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray | Uint8Array;
}

/** A hash of a picture's colours (FNV-1a over each pixel), for "exactly the same". */
function pictureHash({ data }: Pixels): string {
  let h = 0x811c9dc5;
  for (let p = 0; p < data.length; p += 4)
    h = Math.imul(h ^ (data[p]! | (data[p + 1]! << 8) | (data[p + 2]! << 16)), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** The average colour of each block of a picture. */
function blocksOf({ width, height, data }: Pixels): Uint8Array {
  const sums = new Float64Array(GRID);
  const counts = new Uint32Array(ACROSS * DOWN);
  for (let y = 0; y < height; y++) {
    const row = Math.floor((y * DOWN) / height) * ACROSS;
    for (let x = 0; x < width; x++) {
      const block = row + Math.floor((x * ACROSS) / width);
      const p = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) sums[block * 3 + c]! += data[p + c]!;
      counts[block]!++;
    }
  }
  return Uint8Array.from(sums, (sum, i) => Math.round(sum / counts[Math.floor(i / 3)]!));
}

async function png({ width, height, data }: Pixels): Promise<string> {
  const solid = new Uint8ClampedArray(data);
  for (let p = 3; p < solid.length; p += 4) solid[p] = 255;
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext('2d')!.putImageData(new ImageData(solid, width, height), 0, 0);
  const blob = await canvas.convertToBlob({ type: 'image/png' });
  return toBase64(new Uint8Array(await blob.arrayBuffer()));
}

/** To a tenth of a millimetre, so the file stays small. */
const near = (n: number) => Math.round(n * 1e4) / 1e4;
const numbers = ({ position: p, rotation: r, scale: s }: Transform, showing: boolean) => [
  ...[p.x, p.y, p.z, r.x, r.y, r.z, r.w, s.x, s.y, s.z].map(near),
  showing ? 1 : 0,
];

const line = ({ object, text, start }: Line): Line => ({ object, text, start });

window.playFilm = async (film, only) => {
  const opened = openProduction(fromBase64(film));
  const nothing: FilmRun = {
    opened: 'broken',
    problems: [],
    length: 0,
    end: '',
    scenes: [],
    blocks: [],
    missing: [],
    sounds: [],
    places: [],
    checks: [],
    pictures: { hashes: [], grids: '' },
  };
  if (opened.status === 'broken')
    return { ...nothing, problems: [opened.message, ...opened.problems] };
  const { production, files } = opened;
  const problems: string[] = [];

  const shipped = await openBackstage(new URL('backstage', document.baseURI).href);
  // The film's own models, checked first, as the studio does.
  const { models } = production.manifest;
  const { checked } =
    models.length === 0
      ? { checked: [] }
      : await checkFilmInWorker(startImportWorker, models, files.models);
  const packed = filmBackstage(models, files.models, { checked });
  const backstage = combineBackstages(shipped, packed.backstage);
  const canvas = document.createElement('canvas');
  Object.assign(canvas, SIZE);
  // As the studio's `makeStage` makes an export's.
  const stage = await createBabylonStage({
    canvas,
    models: backstage,
    offscreen: true,
    renderer: 'webgl2',
  });
  try {
    const base = { production, stage, startWorker: startRuntimeWorker, shelf: shipped.sounds };

    // How long everything takes, as the export measures it.
    const playing = startRuntimeWorker();
    const timeline = await measure({
      production,
      stage,
      port: playing.port,
      terminate: playing.terminate,
      seed: SEED,
      shelf: shipped.sounds,
      viewerWait: VIEWER_WAIT,
    });

    // Where things are, each scene from its start, then the automatic check's items.
    const places: ScenePlaces[] = [];
    for (const { scene } of only ? [] : production.manifest.runningOrder) {
      const run = await traceScene({ ...base, scene });
      const things: Record<string, number[]> = {};
      run.samples.forEach((sample) => {
        (things['camera'] ??= []).push(...numbers(sample.camera, true));
        for (const [name, { transform, showing }] of sample.characters)
          (things[name] ??= []).push(...numbers(transform, showing));
      });
      places.push({
        scene,
        times: run.samples.map((s) => s.at),
        things,
        lens: run.samples.map((s) => near(s.lens)),
        said: run.said.map(line),
        captions: run.captions.map(line),
        error: run.error?.words ?? null,
      });
    }
    const checks = [...(only ? [] : await checkFilm(base))].flatMap(([frame, { items }]) =>
      items.map(({ id, outcome, words }) => ({ frame, id, outcome, words })),
    );

    // The pictures, as the export draws them, before the captions: one in `EVERY`. The film itself
    // still goes on frame by frame.
    const draw = stage.renderFrame.bind(stage);
    let last: Awaited<ReturnType<typeof draw>> | null = null;
    let asked = 0;
    let fresh = false;
    stage.renderFrame = async () => {
      const at = asked++ / EVERY;
      fresh = last === null || (only ? only.includes(at) : Number.isInteger(at));
      if (fresh) last = await draw();
      return last!;
    };
    const hashes: string[] = [];
    const grids: Uint8Array[] = [];
    const drawn = new OffscreenCanvas(16, 16);
    drawn.getContext('2d');
    await exportFilm({
      production,
      find: backstage.item,
      stage,
      startWorker: startRuntimeWorker,
      shelf: shipped.sounds,
      seed: SEED,
      titleCard: false,
      backend: NO_ENCODER,
      compositor: (): Compositor => ({
        async frame(_part, picture) {
          if (picture && fresh) {
            const frame = Math.floor((asked - 1) / EVERY);
            hashes.push(pictureHash(picture));
            grids.push(blocksOf(picture));
            if (window.keepPicture && (only || frame % KEEP_EVERY === 0))
              await window.keepPicture(frame, await png(picture));
          }
          return { kind: 'canvas', canvas: drawn };
        },
      }),
    }).catch((e: unknown) => {
      problems.push(`The film couldn’t be drawn. ${e instanceof Error ? e.message : String(e)}`);
    });
    const all = new Uint8Array(grids.length * GRID);
    grids.forEach((grid, i) => all.set(grid, i * GRID));

    return {
      opened: 'open',
      problems,
      length: timeline.length,
      end: endWords(timeline.end),
      scenes: timeline.scenes.map(({ scene, start, length, own }) => ({
        scene,
        start,
        length,
        own,
      })),
      blocks: timeline.blocks.map(({ scene, node, at }) => ({ scene, node, at })),
      missing: timeline.missing.flatMap(({ scene, missing }) =>
        missing.map((m) => `${scene}: ${JSON.stringify(m)}`),
      ),
      sounds: (timeline.sounds ?? []).map(({ scene, sound, start, duration }) => ({
        scene,
        sound,
        start,
        duration,
      })),
      places,
      checks,
      pictures: { hashes, grids: toBase64(all) },
    };
  } finally {
    stage.dispose();
    packed.dispose();
  }
};
