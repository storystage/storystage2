/**
 * The models and storyboard drawings one film uses, from StoryStage's public Backstage files on
 * GitHub. It fetches those files by name, at a fixed version, and sends nothing but their addresses.
 * They're kept in a folder, so each is fetched once. The kit uses the internet for one other thing:
 * making a video opens StoryStage's web app (`video.ts`).
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Production } from '@storystage/production';
import type { ModelFile, ModelSource } from '@storystage/stage/babylon';
import type { Catalogue, CatalogueItem } from './catalogue.ts';

/** Everything a film draws that has a file: its models, and its grounds and skies. */
export function usedBy(p: Production, c: Catalogue): CatalogueItem[] {
  const byId = new Map(c.items.map((i) => [i.id, i]));
  const ids = new Set<string>();
  for (const s of p.scenes) {
    for (const o of s.setup.objects) if (typeof o.model === 'string') ids.add(o.model);
    for (const b of [s.setup.backdrop.ground, s.setup.backdrop.sky]) if (b) ids.add(b);
  }
  return [...ids].flatMap((id) => {
    const item = byId.get(id);
    // A light has a model only for its picture.
    return item && item.class !== 'Light' ? [item] : [];
  });
}

const looksRight = (file: string, bytes: Uint8Array) =>
  !file.endsWith('.glb') ||
  (bytes[0] === 0x67 && bytes[1] === 0x6c && bytes[2] === 0x54 && bytes[3] === 0x46);

export class Offline extends Error {}

/**
 * Fetches those of Backstage's `files` that aren't in `folder` yet, eight at a time. Says how many
 * it fetched.
 */
export async function fetchFiles(
  files: readonly string[],
  c: Catalogue,
  folder: string,
  get: typeof fetch = fetch,
): Promise<number> {
  const wanted = [...new Set(files)].filter((f) => !existsSync(join(folder, f)));
  const waiting = [...wanted];
  const one = async () => {
    for (let file = waiting.shift(); file; file = waiting.shift()) {
      const url = `https://raw.githubusercontent.com/${c.repository}/${c.commit}/${file.split('/').map(encodeURIComponent).join('/')}`;
      let bytes: Uint8Array;
      try {
        const answer = await get(url, { signal: AbortSignal.timeout(60_000) });
        if (answer.status === 429)
          throw new Offline(
            'GitHub is busy with too many requests from this network. Wait a few minutes and run it again: what has been fetched is kept.',
          );
        if (!answer.ok) throw new Error(`GitHub answered ${answer.status}`);
        bytes = new Uint8Array(await answer.arrayBuffer());
      } catch (e) {
        if (e instanceof Offline) throw e;
        throw new Offline(
          `StoryStage's files couldn't be fetched from raw.githubusercontent.com (${file}: ${(e as Error).message}).`,
        );
      }
      if (!looksRight(file, bytes)) throw new Offline(`${file} came back damaged.`);
      const at = join(folder, file);
      mkdirSync(dirname(at), { recursive: true });
      // Whole or not at all, so a stop part-way leaves no broken model.
      writeFileSync(`${at}.part`, bytes);
      renameSync(`${at}.part`, at);
    }
  };
  await Promise.all(Array.from({ length: Math.min(8, waiting.length) }, one));
  return wanted.length;
}

const about = (i: CatalogueItem): Omit<ModelFile, 'url'> => ({
  joints: i.joints,
  ...(i.gait ? { gait: i.gait } : {}),
  ...(i.glows ? { glows: i.glows } : {}),
  ...(i.light ? { light: i.light } : {}),
});

/** The stage's models, for a film played with no screen, which needs no grounds or skies. */
export function modelsIn(folder: string, c: Catalogue): ModelSource {
  const byId = new Map(c.items.map((i) => [i.id, i]));
  const read = new Map<string, string>();
  return {
    find(id) {
      const item = byId.get(id);
      if (!item || item.section === 'backdrops') return null;
      if (item.class === 'Light') return { url: '', ...about(item) };
      let url = read.get(id);
      if (!url) {
        const file = join(folder, item.file);
        if (!existsSync(file)) return null;
        url = `data:model/gltf-binary;base64,${readFileSync(file).toString('base64')}`;
        read.set(id, url);
      }
      return { url, ...about(item) };
    },
  };
}
/** The same for the page that takes the pictures, by the address it's served at. */
export const modelsAt = (
  items: readonly CatalogueItem[],
  base: string,
): Record<string, ModelFile> =>
  Object.fromEntries(items.map((i) => [i.id, { url: `${base}/${i.file}`, ...about(i) }]));
