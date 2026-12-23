/**
 * `pnpm moves:record [name…]`: records the menus' moving pictures (README.md). With no names it
 * records every one and writes the list; with names (`chop`, `Way.sneaking`), only those.
 *
 * It opens Edge with software rendering, so it needs no particular graphics card, and gives the
 * same pictures on any computer. `MOVES_CHANNEL` picks another installed browser.
 */
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { createServer } from 'vite';
import { loadHumanLibrary } from '../../../packages/stage/src/humanoid/library.ts';
import type { Look, Recorder } from '../page/page.ts';
import { PICTURE_SIZE, pictures, squareFor } from './pictures.ts';
import { shots, type Shot } from './shots.ts';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const BACKSTAGE = join(ROOT, '.backstage');
const PLACE = join(ROOT, 'apps/studio/public/moves');
/** For looking at, not committed: each picture's frames in a row. */
const OUT = fileURLToPath(new URL('../out', import.meta.url));

/** Niamh: a jacket and jeans of different colours, and long limbs, so a small picture is clear. */
const LOOK: Omit<Look, 'pebbles'> = {
  character: 'makehuman/Biped/p06',
  pebble: 'polyhaven/Prop/flat-stone',
  size: 288,
  paper: '#e8f0f7',
};
/** Pages recording at once. Each draws on the processor, so more isn't faster. */
const PAGES = 3;
const IN_A_ROW = 8;

if (!existsSync(join(BACKSTAGE, 'backstage.json')))
  throw new Error('Fetch the Backstage first: pnpm backstage:fetch');
const names = process.argv.slice(2);
const clips = await loadHumanLibrary();
const all = shots((name) => {
  const clip = clips.get(name);
  if (!clip) throw new Error(`The stage has no clip called ${name}.`);
  return clip;
});
const asked = all.filter(
  ({ key }) => names.length === 0 || names.some((n) => key === n || key.split('.')[1] === n),
);
if (asked.length === 0) throw new Error(`There is no move called ${names.join(' or ')}.`);

mkdirSync(PLACE, { recursive: true });
mkdirSync(OUT, { recursive: true });
const server = await createServer({
  configFile: false,
  root: fileURLToPath(new URL('../page', import.meta.url)),
  publicDir: BACKSTAGE,
  server: { port: 0, fs: { allow: [ROOT] } },
  logLevel: 'warn',
});
await server.listen();
const browser = await chromium.launch({
  channel: process.env.MOVES_CHANNEL ?? 'msedge',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

const queue = [...asked];
const bytes = new Map<string, number>();
async function recorder(): Promise<void> {
  const page = await browser.newPage();
  await page.goto(server.resolvedUrls!.local[0]!);
  await page.waitForFunction(() => 'recorder' in window, null, { timeout: 60_000 });
  const take = async (shot: Shot, size: number, pebbles: boolean) => {
    const frames = await page.evaluate(
      ([shot, look]) => (window as unknown as { recorder: Recorder }).recorder.record(shot, look),
      [shot, { ...LOOK, size, pebbles }] as const,
    );
    return frames.map((f) => Buffer.from(f, 'base64'));
  };
  for (let shot = queue.shift(); shot; shot = queue.shift()) {
    // A close-up is a small part of the frame, so it's drawn bigger to be as sharp.
    const size = shot.on === 'head' ? LOOK.size * 2 : LOOK.size;
    const alone = await take(shot, size, false);
    const frames = shot.going ? await take(shot, size, true) : alone;
    const { moving, still, small } = await pictures(
      frames,
      size,
      squareFor(shot.on, alone, size, shot.key),
      shot.seconds,
    );
    writeFileSync(join(PLACE, `${shot.key}.webp`), moving);
    writeFileSync(join(PLACE, `${shot.key}.still.webp`), still);
    bytes.set(shot.key, moving.length + still.length);
    await sharp({
      create: {
        width: PICTURE_SIZE * IN_A_ROW,
        height: PICTURE_SIZE,
        channels: 3,
        background: LOOK.paper,
      },
    })
      .composite(
        Array.from({ length: IN_A_ROW }, (_, i) => ({
          input: small[Math.floor((i * small.length) / IN_A_ROW)]!,
          left: i * PICTURE_SIZE,
          top: 0,
        })),
      )
      .png()
      .toFile(join(OUT, `${shot.key}.png`));
  }
}
try {
  await Promise.all(Array.from({ length: Math.min(PAGES, asked.length) }, recorder));
} finally {
  await browser.close();
  await server.close();
}

if (names.length === 0) {
  // A move that's gone from the menus takes its pictures with it.
  const wanted = new Set(all.flatMap(({ key }) => [`${key}.webp`, `${key}.still.webp`]));
  for (const file of readdirSync(PLACE))
    if (file.endsWith('.webp') && !wanted.has(file)) rmSync(join(PLACE, file));
  const made = new Date().toISOString().slice(0, 10);
  const list = { made, size: PICTURE_SIZE, pictures: all.map(({ key }) => key) };
  writeFileSync(join(PLACE, 'index.json'), `${JSON.stringify(list, null, 2)}\n`);
}
const total = [...bytes.values()].reduce((a, b) => a + b, 0);
const [biggest, most] = [...bytes].sort((a, b) => b[1] - a[1])[0]!;
console.log(
  `${bytes.size} moves, ${Math.round(total / 1024)} KB; the biggest is ${biggest}, ${Math.round(most / 1024)} KB.`,
);
