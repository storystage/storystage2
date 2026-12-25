/**
 * Draws one item's sketches, and says what a drawing depends on, so one that would come out the
 * same isn't drawn again (`drawn.ts`).
 */
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { BackstageItem } from '@storystage/backstage';
import { canPose, makeItemSketches, meshFromModel, type MadeSketch } from '@storystage/sketches';

/** What to draw: all of an item that its sketches show, and which of them are drawn simplified. */
export interface DrawJob {
  readonly item: Pick<BackstageItem, 'id' | 'section' | 'displayName' | 'themes'>;
  readonly model: string;
  readonly simplified: readonly string[];
}

export interface Drawn {
  /** Whether it can be posed, for a Cast member; true for anything else. */
  readonly posed: boolean;
  readonly sketches: readonly MadeSketch[];
}

export async function draw(job: DrawJob): Promise<Drawn> {
  const mesh = await meshFromModel(await readFile(job.model));
  return {
    posed: job.item.section !== 'cast' || canPose(mesh),
    sketches: makeItemSketches(job.item, mesh, { simplified: new Set(job.simplified) }),
  };
}

export const sha = (x: string | Uint8Array) => createHash('sha256').update(x).digest('hex');

const packages = join(dirname(fileURLToPath(import.meta.url)), '../../../packages');

/**
 * The only parts of `@storystage/backstage` that change a sketch, besides `FACINGS`. A test checks
 * that `@storystage/sketches` uses nothing else of it.
 */
export const DRAWS_WITH = ['joints.ts', 'skeleton-map.ts', 'vrm-bones.ts'] as const;

/** The code that draws, as one hash: when it changes, every sketch is drawn again. */
export async function drawingCode(): Promise<string> {
  const own = (await readdir(join(packages, 'sketches/src')))
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && f !== 'testing.ts')
    .map((f) => join('sketches/src', f));
  const files = [...own, ...DRAWS_WITH.map((f) => join('backstage/src', f))].sort();
  const texts = await Promise.all(files.map((f) => readFile(join(packages, f), 'utf8')));
  // The library that reads the models, as installed.
  const main = createRequire(join(packages, 'sketches/package.json')).resolve(
    '@gltf-transform/core',
  );
  const from = main.lastIndexOf(join('@gltf-transform', 'core'));
  const { version } = JSON.parse(
    await readFile(join(main.slice(0, from), '@gltf-transform/core/package.json'), 'utf8'),
  ) as { version: string };
  return sha(JSON.stringify([version, texts.map((t) => t.replaceAll('\r\n', '\n'))]));
}
