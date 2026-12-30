/**
 * The page that takes the film's pictures, in a hidden Edge or Chrome on this computer: it plays
 * the film in fixed steps on StoryStage's own stage and hands each picture back to the tool.
 */
import { openProduction } from '@storystage/production';
import { Playback } from '@storystage/playback';
import { inMemoryPorts, serve } from '@storystage/runtime';
import { createBabylonStage, type ModelFile } from '@storystage/stage/babylon';
import { STORY_LIBRARY } from '@storystage/story-api';

export interface Job {
  readonly film: string;
  readonly models: Readonly<Record<string, ModelFile>>;
  readonly shelf: readonly { readonly id: string; readonly length: number }[];
  /** When to take each picture, in seconds, in order. */
  readonly at: readonly number[];
  readonly width: number;
  readonly height: number;
}

const send = (path: string, body: BodyInit) => fetch(path, { method: 'POST', body });

async function run() {
  const job = (await (await fetch('job.json')).json()) as Job;
  const opened = await openProduction(new Uint8Array(await (await fetch(job.film)).arrayBuffer()));
  if (!('production' in opened) || !opened.production) throw new Error('The film would not open.');
  const canvas = document.createElement('canvas');
  canvas.width = job.width;
  canvas.height = job.height;
  const stage = await createBabylonStage({
    canvas,
    models: { find: (id) => job.models[id] ?? null },
    offscreen: true,
    renderer: 'webgl2',
  });
  const { main, worker } = inMemoryPorts();
  serve(worker, STORY_LIBRARY, { now: () => 0, every: () => () => undefined });
  const playback = new Playback({
    production: opened.production,
    stage,
    port: main,
    mode: 'production',
    seed: 1,
    viewerWait: 0,
    shelf: job.shelf,
  });
  let sceneStart = 0;
  let stopped = '';
  playback.on((e) => {
    if (e.kind === 'scene') sceneStart = e.at;
    if (e.kind === 'error') stopped = e.cause === undefined ? e.words : String(e.cause);
    if (e.kind === 'fault') stopped = e.message;
  });
  const picture = document.createElement('canvas');
  picture.width = job.width;
  picture.height = job.height;
  const paper = picture.getContext('2d')!;
  await playback.start();
  let n = 0;
  for (let step = 1; n < job.at.length && !playback.ended(); step++) {
    const now = Math.round((step * 1_000_000) / 30);
    await playback.frame(now);
    while (n < job.at.length && job.at[n]! * 1_000_000 <= now) {
      const image = await stage.picture(Math.max(0, now - sceneStart), job.width, job.height);
      paper.putImageData(
        new ImageData(new Uint8ClampedArray(image.data), image.width, image.height),
        0,
        0,
      );
      const jpeg = await new Promise<Blob | null>((done) =>
        picture.toBlob(done, 'image/jpeg', 0.82),
      );
      await send(`picture/${n}`, jpeg!);
      n++;
    }
  }
  playback.dispose();
  await send('done', stopped);
}
run().catch((e: unknown) => send('failed', e instanceof Error ? e.message : String(e)));
