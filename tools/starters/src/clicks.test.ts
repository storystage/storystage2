/**
 * Everything that answers a click is in the picture when its scene waits for the viewer, and not
 * hidden: in Who Took the Apple?, the cat stood outside the last shot, so nobody could ask it
 * (found 1 Jan 2027). Each scene plays alone on the real stage, with Backstage's own models, so
 * this runs only where `BACKSTAGE_DIR` names them, as in CI's `check` (`plans.test.ts`).
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { measure } from '@storystage/playback';
import { inMemoryPorts, serve } from '@storystage/runtime';
import { BabylonStage, modelsFromManifest, type ModelSource } from '@storystage/stage/babylon';
import { headlessEngine, quietEngine } from '@storystage/stage/headless';
import { STORY_LIBRARY } from '@storystage/story-api';
import { expect, it } from 'vitest';
import { buildStarter } from './build.ts';
import { LISTS } from './lists.ts';

const BACKSTAGE = process.env.BACKSTAGE_DIR;
const fetched = !!BACKSTAGE && existsSync(join(BACKSTAGE, 'backstage.json'));
const shipped = fetched
  ? (JSON.parse(readFileSync(join(BACKSTAGE, 'backstage.json'), 'utf8')) as Parameters<
      typeof modelsFromManifest
    >[0])
  : null;
const models: ModelSource = {
  async find(id) {
    const found = shipped && (await modelsFromManifest(shipped, BACKSTAGE!).find(id));
    if (!found) return null;
    const file = readFileSync(found.url).toString('base64');
    return { ...found, url: `data:model/gltf-binary;base64,${file}` };
  },
};
quietEngine();

/** What each scene's "when … is clicked" blocks listen to, by the spec's own names. */
const waiting = LISTS.flatMap((list) => list.specs)
  .filter((spec) => spec.code !== 'none')
  .flatMap((spec) =>
    spec.scenes.flatMap((scene, i) => {
      const clicked = (scene.listeners ?? [])
        .filter((l) => l.event === 'clickOnObject')
        .flatMap((l) => String(l.details?.setOfVisuals).split(', '));
      return clicked.length ? [[`${spec.id} ${scene.name}`, spec, i, clicked] as const] : [];
    }),
  );

/** Tries the picture every five pixels: the headless stage's is 640 by 360. */
const EVERY = 5;
/** The points, spread over the whole picture from the first ones, so most scenes need only a few. */
const POINTS = Array.from({ length: 64 }, (_, n) => n * 29).flatMap((n) => {
  const points: [number, number][] = [];
  for (let y = Math.floor((n % 64) / 8); y < 360 / EVERY; y += 8)
    for (let x = n % 8; x < 640 / EVERY; x += 8)
      points.push([(x + 0.5) * EVERY, (y + 0.5) * EVERY]);
  return points;
});
/**
 * The fewest points that must find an object: 12 by 12 pixels here, so 24 by 24 in a picture 1,280
 * wide, the smallest target WCAG 2.2 allows (2.5.8).
 */
const ENOUGH = (12 / EVERY) ** 2;

it.runIf(fetched).each(waiting)(
  '%s shows all that answers a click',
  { timeout: 60_000 },
  async (_, spec, i, clicked) => {
    const film = buildStarter(spec);
    const scene = film.scenes[i]!;
    const runningOrder = film.manifest.runningOrder.filter((r) => r.scene === scene.id);
    const stage = new BabylonStage(headlessEngine(), { models });
    const { main, worker } = inMemoryPorts();
    serve(worker, STORY_LIBRARY, { now: () => 0, every: () => () => undefined });
    await measure({
      production: { ...film, manifest: { ...film.manifest, runningOrder } },
      stage,
      port: main,
      seed: 1,
      shelf: [],
    });

    const unfound = new Map(clicked.map((name) => [name, ENOUGH]));
    for (const [x, y] of POINTS) {
      const { target } = stage.pick(x, y);
      const name = target && 'object' in target ? target.object : '';
      const left = unfound.get(name) ?? 0;
      if (left > 1) unfound.set(name, left - 1);
      else unfound.delete(name);
      if (!unfound.size) break;
    }
    expect([...unfound.keys()]).toEqual([]);
  },
);
