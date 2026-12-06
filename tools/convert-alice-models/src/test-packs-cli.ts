/**
 * Writes the private Alice test packs (`test-packs.ts`) from the converted, finished models:
 *
 *   node tools/convert-alice-models/src/test-packs-cli.ts <converted folder> <output folder> [pack]
 *
 * With no pack, lists the packs. With one, imports each of its variants as the studio does, with
 * its `alice`, writes the pack, opens it again as the studio does and checks every item kept its
 * Alice model and variant, and writes its import report and a sheet of its thumbnails to look at.
 *
 * **SUBJECT TO CARNEGIE MELLON'S PERMISSION BEFORE DISTRIBUTION.** The output folder must be
 * outside every repository (the owner's is `Dropbox/6 - IT/dev/alice-out`).
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { BackstageItem } from '@storystage/backstage';
import type { StoryClass } from '@storystage/story-api';
// The files, not the package: its index brings in the worker files, whose types need the DOM's
// (Transferable), which this Node tool's tsconfig hasn't got.
import { classModelId, importModel } from '../../../packages/backstage-import/src/import.ts';
import {
  writeModelPack,
  type PackModel,
} from '../../../packages/backstage-import/src/model-pack-file.ts';
import { openModelPack } from '../../../packages/backstage-import/src/model-pack.ts';
// sharp's encoders, as `tools/makehuman-export` reaches them: a tool, not a package's export.
import {
  sharpDecoder,
  sharpEncoder,
  thumbnailWebp,
} from '../../backstage-sources/src/sharp-encoder.ts';
import type { FinishedModel } from './finish.ts';
import { TEST_PACK_NOTE, insideRepository, planTestPacks, testPackFile } from './test-packs.ts';

const [from, to, only] = process.argv.slice(2);
if (!from || !to) {
  console.error('usage: test-packs-cli.ts <converted folder> <output folder> [pack]');
  process.exit(2);
}
const repo = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
const inside = insideRepository(to);
if (inside)
  throw new Error(
    `The packs need CMU’s permission before distribution: ${resolve(to)} is in the repository at ${inside}. Write them outside every repository.`,
  );

const { models } = JSON.parse(await readFile(join(from, 'alice-models.json'), 'utf8')) as {
  models: FinishedModel[];
};
const packs = planTestPacks(models, (cls, name, taken) =>
  classModelId(cls as StoryClass, name, taken),
);
if (!only) {
  for (const p of packs) console.log(p.slug, p.entries.length, p.title);
  process.exit(0);
}
const pack = packs.find((p) => p.slug === only);
if (!pack) throw new Error(`No pack ${only}: ${packs.map((p) => p.slug).join(', ')}.`);
// Every id in the packs before each entry is taken when it's imported, as when it was planned.
const order = packs.flatMap((p) => p.entries).sort((a, b) => (a.file < b.file ? -1 : 1));

const tools = {
  encodeTexture: sharpEncoder,
  decodeImage: sharpDecoder,
  encodeThumbnail: async (p: Parameters<typeof thumbnailWebp>[0]) => ({
    bytes: await thumbnailWebp(p),
    mimeType: 'image/webp' as const,
  }),
};
const made: PackModel[] = [];
const failed: string[] = [];
const lines: string[] = [];
for (const e of pack.entries) {
  const bytes = new Uint8Array(await readFile(join(from, e.file)));
  const before = new Set(order.slice(0, order.indexOf(e)).map((x) => x.id));
  const r = await importModel(
    new Map([[e.file.split('/').pop()!, bytes]]),
    {
      section: e.section,
      class: e.storyClass,
      name: e.name,
      description: TEST_PACK_NOTE,
      themes: ['alice-3'],
      licence: { choice: 'not-sure', sourceUrl: 'https://www.alice.org/' },
    } as Parameters<typeof importModel>[1],
    tools,
    before,
  ).catch((err: Error) => ({ ok: false as const, crashed: err.message }));
  if (!r.ok) {
    failed.push(`${e.file}: ${JSON.stringify(r).slice(0, 300)}`);
    continue;
  }
  if (r.item.id !== e.id) throw new Error(`${e.file}: id ${r.item.id}, planned ${e.id}.`);
  const item: BackstageItem = { ...r.item, alice: e.alice };
  made.push({ item, files: r.files });
  lines.push(
    `## ${e.name} (${e.alice.key}, ${e.alice.variant})`,
    ...r.report.lines.map((l: string) => `- ${l}`),
    '',
  );
}

await mkdir(join(to, 'reports'), { recursive: true });
await mkdir(join(to, 'sheets'), { recursive: true });
const bytes = writeModelPack(made);
const file = join(to, testPackFile(only));
await writeFile(file, bytes);
await writeFile(
  join(to, 'reports', `${only}.md`),
  [`# ${pack.title}`, '', TEST_PACK_NOTE, '', ...lines].join('\n'),
);

// Opened as the studio opens it: every item must still say which Alice model and variant it is.
const opened = await openModelPack(new Uint8Array(await readFile(file)), tools);
const back = opened.ok ? opened.models : [];
const lostAlice = back.filter((m) => {
  const planned = pack.entries.find((e) => e.id === m.item.id);
  return (
    !planned ||
    m.item.alice?.key !== planned.alice.key ||
    m.item.alice?.variant !== planned.alice.variant
  );
});

const sharp = createRequire(join(repo, 'tools/backstage-sources/package.json'))('sharp');
const cell = { w: 190, h: 218 };
const cols = 10;
const parts: { input: Buffer; left: number; top: number }[] = [];
for (const [i, m] of back.entries()) {
  const left = (i % cols) * cell.w;
  const top = Math.floor(i / cols) * cell.h;
  const thumb = m.files.find((f) => f.path === m.item.files.thumbnail)!;
  parts.push({
    input: await sharp(thumb.bytes)
      .resize(180, 180, { fit: 'contain', background: '#fff' })
      .png()
      .toBuffer(),
    left,
    top,
  });
  const label = m.item.displayName.slice(0, 32).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  parts.push({
    input: Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${cell.w}" height="34"><text x="3" y="18" font-family="sans-serif" font-size="11">${label}</text></svg>`,
    ),
    left,
    top: top + 182,
  });
}
if (back.length)
  await sharp({
    create: {
      width: cols * cell.w,
      height: Math.ceil(back.length / cols) * cell.h,
      channels: 3,
      background: '#fff',
    },
  })
    .composite(parts)
    .png()
    .toFile(join(to, 'sheets', `${only}.png`));

const result = {
  pack: only,
  asked: pack.entries.length,
  packed: made.length,
  opened: back.length,
  leftOut: opened.ok ? opened.leftOut : opened.problem,
  failed,
  lostAlice: lostAlice.map((m) => m.item.id),
  mb: +(bytes.length / 1e6).toFixed(1),
  allNotSure: back.every((m) => m.item.licence === 'not-sure'),
  allNoted: back.every((m) => m.item.description === TEST_PACK_NOTE),
};
console.log(JSON.stringify(result));
// The CMU safeguards: "not sure" is what stops a film using one being exported for distribution.
if (
  failed.length ||
  lostAlice.length ||
  back.length !== pack.entries.length ||
  !result.allNotSure ||
  !result.allNoted
)
  process.exit(1);
