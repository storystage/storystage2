/**
 * Puts the film's models and backdrops beside the built page, from the Backstage commit that
 * `backstage.lock.json` pins, with the pinned manifest, checked (WP26.7):
 *
 *   node packages/export/browser/two-devices/fetch-models.ts <folder>
 */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import lock from '../../../../backstage.lock.json' with { type: 'json' };
import type { BackstageManifest } from '@storystage/backstage';
import { effectsFilm, filmItems } from './film.ts';

const folder = process.argv[2];
if (!folder) throw new Error('Give the folder to put the models in.');

/** Tried three times: one dropped connection would stop the whole site publishing (S1's review). */
const TRIES = 3;
const fetched = async (path: string): Promise<Buffer> => {
  const url = `https://raw.githubusercontent.com/${lock.repository}/${lock.commit}/${path}`;
  for (let tried = 1; ; tried++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      if (tried === TRIES) throw new Error(`${url}, tried ${TRIES} times`, { cause: e });
      console.log(`${path}: trying again (${String(e)})`);
      await setTimeout(2000 * tried);
    }
  }
};
const save = (path: string, bytes: Buffer) => {
  const to = resolve(folder, path);
  mkdirSync(dirname(to), { recursive: true });
  writeFileSync(to, bytes);
  console.log(`${path}: ${bytes.length} bytes`);
};

const manifest = await fetched('backstage.json');
const hash = createHash('sha256').update(manifest).digest('hex');
if (hash !== lock.manifestSha256)
  throw new Error(`backstage.json isn't the one backstage.lock.json pins: ${hash}`);
save('backstage.json', manifest);

const { items } = JSON.parse(manifest.toString('utf8')) as BackstageManifest;
for (const id of filmItems(effectsFilm())) {
  const item = items.find((i) => i.id === id);
  if (!item) {
    // Most backdrops' skies are only colours, which the stage has itself.
    if (id.startsWith('storystage/Sky/')) continue;
    throw new Error(`Backstage has no ${id}.`);
  }
  save(item.files.model, await fetched(item.files.model));
}
