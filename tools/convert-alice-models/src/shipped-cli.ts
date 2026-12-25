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
import { sharpDecoder } from '../../backstage-sources/src/sharp-encoder.ts';
import type { FinishedModel } from './finish.ts';
import { NEW_ART, refuseOldArt, repaint } from './repaint.ts';
import { settleSeeThrough } from './see-through.ts';
import { turnGlb } from './turn.ts';
import { planShipped } from './shipped.ts';
import { TAKEN_OFF, takeOff } from './take-off.ts';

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
const bothSides = new Set((await json(join(import.meta.dirname, 'both-sides.json'))) as string[]);
const taken = new Set<string>();
for (const file of await readdir(join(to, 'sources'))) {
  if (!file.endsWith('.json') || file === 'alice.json') continue;
  const list = (await json(join(to, 'sources', file))) as {
    items: { section: string; displayName: string }[];
  };
  for (const i of list.items) taken.add(`${i.section}/${i.displayName.trim().toLowerCase()}`);
}

const { items, files, held } = planShipped(models, makers, taken, bothSides);
await writeFile(
  join(to, 'sources/alice.json'),
  `${JSON.stringify({ source: 'alice', items }, null, 2)}\n`,
);
// The looks with new artwork (`repaint.ts`), whose pictures are in the Backstage repository.
const byLook = <T>(changes: Readonly<Record<string, T>>) =>
  new Map(items.map((i) => [i.fetch.generated, changes[`${i.alice.key}/${i.alice.variant}`]]));
const art = byLook(NEW_ART);
const parts = byLook(TAKEN_OFF);
const turns = new Map(items.map((i) => [i.fetch.generated, i.alice.turn]));
for (const [generated, file] of files) {
  const path = join(to, 'generated', generated);
  await mkdir(dirname(path), { recursive: true });
  const whole = await readFile(join(from, file));
  const part = parts.get(generated);
  const glb = part ? await takeOff(whole, part) : whole;
  const picture = art.get(generated);
  const painted = picture
    ? await repaint(glb, await readFile(join(to, 'originals/alice', picture)))
    : glb;
  const turn = turns.get(generated);
  const settled = await settleSeeThrough(painted, sharpDecoder);
  const out = turn ? await turnGlb(settled, turn) : settled;
  await refuseOldArt(generated, out);
  await writeFile(path, out);
}
console.log(`${items.length} looks of ${new Set(items.map((i) => i.alice.key)).size} models.`);
for (const h of held) console.log(`Held back: ${h.alice.key}/${h.alice.variant}: ${h.why}.`);
