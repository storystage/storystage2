/**
 * Gets Carnegie Mellon's Alice models ready for the shipped Backstage (`shipped.ts`; decision 0096):
 *
 *   node tools/convert-alice-models/src/shipped-cli.ts <converted folder> <backstage folder>
 *
 * It writes `sources/alice.json`, and copies each converted model it names into `generated/alice/`,
 * which must never be committed. Then build that list alone:
 *
 *   node tools/backstage-sources/src/cli.ts <backstage folder> --only alice
 */
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { FinishedModel } from './finish.ts';
import { NEW_ART, refuseOldArt, repaint } from './repaint.ts';
import { planShipped } from './shipped.ts';

const [from, to] = process.argv.slice(2);
if (!from || !to) {
  console.error('usage: shipped-cli.ts <converted folder> <backstage folder>');
  process.exit(2);
}
const json = async (path: string): Promise<unknown> => JSON.parse(await readFile(path, 'utf8'));

const { models } = (await json(join(from, 'alice-models.json'))) as { models: FinishedModel[] };
const makers = (await json(join(import.meta.dirname, 'makers.json'))) as Record<
  string,
  [string, string]
>;
const taken = new Set<string>();
for (const file of await readdir(join(to, 'sources'))) {
  if (!file.endsWith('.json') || file === 'alice.json') continue;
  const list = (await json(join(to, 'sources', file))) as {
    items: { section: string; displayName: string }[];
  };
  for (const i of list.items) taken.add(`${i.section}/${i.displayName.trim().toLowerCase()}`);
}

const { items, files, held } = planShipped(models, makers, taken);
await writeFile(
  join(to, 'sources/alice.json'),
  `${JSON.stringify({ source: 'alice', items }, null, 2)}\n`,
);
// The looks with new artwork (`repaint.ts`), whose pictures are in the Backstage repository.
const art = new Map(
  items.map((i) => [i.fetch.generated, NEW_ART[`${i.alice.key}/${i.alice.variant}`]]),
);
for (const [generated, file] of files) {
  const path = join(to, 'generated', generated);
  await mkdir(dirname(path), { recursive: true });
  const glb = await readFile(join(from, file));
  const picture = art.get(generated);
  const out = picture
    ? await repaint(glb, await readFile(join(to, 'originals/alice', picture)))
    : glb;
  // Only the posters, by their folder: reading all 878 again would be slow.
  if (generated.includes('circus-poster')) await refuseOldArt(generated, out);
  await writeFile(path, out);
}
console.log(`${items.length} looks of ${new Set(items.map((i) => i.alice.key)).size} models.`);
for (const h of held) console.log(`Held back: ${h.alice.key}/${h.alice.variant}: ${h.why}.`);
