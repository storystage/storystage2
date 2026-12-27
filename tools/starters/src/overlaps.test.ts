/**
 * Nobody is in anybody else in the films we ship: the automatic check's note (spec 08 section 9.4;
 * the owner's ask, 27 Dec 2026), over every starter and class film, with Backstage's own models.
 * When this fails, look at the end of the frame it names. Either move one of the two in the film's
 * spec and run `pnpm starters:build`, or the check is wrong about them: tell S2.
 *
 * It needs the fetched Backstage (`pnpm backstage:fetch`), which `BACKSTAGE_DIR` names: CI's
 * `check` sets it, and without it the test is skipped.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkFilm, isOverlap } from '@storystage/check';
import type { Production } from '@storystage/production';
import { inMemoryPorts, serve } from '@storystage/runtime';
import { BabylonStage, modelsFromManifest, type ModelSource } from '@storystage/stage/babylon';
import { headlessEngine, quietEngine } from '@storystage/stage/headless';
import { STORY_LIBRARY } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { buildStarter } from './build.ts';
import { LISTS } from './lists.ts';

/** Until the narwhal and the shark are moved apart (#1401). */
const KNOWN: Readonly<Record<string, readonly string[]>> = {
  'under-the-waves': ['Shark and Narwhal are partly inside each other at the end of this frame'],
};

const folder = process.env.BACKSTAGE_DIR;
quietEngine();

/** Backstage's models, read from the fetched folder, whose files the fetch has checked. */
function shippedModels(dir: string): ModelSource {
  const manifest = JSON.parse(readFileSync(join(dir, 'backstage.json'), 'utf8')) as Parameters<
    typeof modelsFromManifest
  >[0];
  const source = modelsFromManifest(manifest, dir);
  return {
    async find(id) {
      const file = await source.find(id);
      if (!file) return null;
      const url = `data:model/gltf-binary;base64,${readFileSync(file.url).toString('base64')}`;
      return { ...file, url };
    },
  };
}

function startWorker() {
  const { main, worker } = inMemoryPorts();
  serve(worker, STORY_LIBRARY, { now: () => 0, every: () => () => undefined });
  return { port: main, terminate: () => undefined };
}

/** What the check notes about characters in each other, once each. */
async function overlaps(production: Production, models: ModelSource) {
  const stage = new BabylonStage(headlessEngine(), { models });
  try {
    const results = await checkFilm({ production, stage, startWorker });
    const items = [...results.values()].flatMap((r) => r.items);
    // The models really are there: a stand-in has no body to be in.
    expect(items.filter((i) => i.id.startsWith('missing:'))).toEqual([]);
    return [...new Set(items.filter(isOverlap).map((i) => i.words))];
  } finally {
    stage.dispose();
  }
}

describe.skipIf(!folder)('characters in each other', () => {
  const models = folder ? shippedModels(folder) : null;
  for (const spec of LISTS.flatMap((list) => list.specs))
    it(`${spec.id} has none`, { timeout: 120_000 }, async () => {
      expect(await overlaps(buildStarter(spec), models!)).toEqual(KNOWN[spec.id] ?? []);
    });
});
