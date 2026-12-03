/**
 * `pnpm starters:films [id…]`: exports each starter's film through the studio, as a learner
 * would, and takes the pictures the website and New film need (16.10, 0081).
 *
 * It drives a running studio (`STARTERS_URL`, default http://localhost:4173, `vite preview`) with
 * the Backstage fetched (`pnpm backstage:fetch`), or the films show stand-ins. For each starter:
 * Film ▸ Open a copy… with the starter file, Screening room ▸ Export film, and the files the
 * export saves; then each storyboard frame and the first scene's code, as pictures.
 *
 * Everything goes to `tools/starters/out/<id>/`, which isn't committed: the films go to the
 * website, and only New film's picture, `<id>.webp`, is copied beside the starter file.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Page } from '@playwright/test';
import { STARTERS } from './starters.ts';

const BASE = process.env.STARTERS_URL ?? 'http://localhost:4173';
const OUT = fileURLToPath(new URL('../out', import.meta.url));
const PUBLIC = fileURLToPath(new URL('../../../apps/studio/public/starters', import.meta.url));

/**
 * The system's pickers, stood in for in the page: Open hands over the starter, and each file the
 * export writes into the folder goes straight to `keep`, so nothing the page does after can lose it.
 */
async function standIns(
  page: Page,
  name: string,
  bytes: Uint8Array,
  keep: (file: string, bytes: Uint8Array) => void,
) {
  await page.exposeFunction('keepFile', (file: string, base64: string) =>
    keep(file, Buffer.from(base64, 'base64')),
  );
  return page.addInitScript(
    ({ name, bytes }) => {
      const w = window as unknown as Record<string, unknown>;
      w.showOpenFilePicker = async () => [
        { getFile: async () => new File([new Uint8Array(bytes)], name) },
      ];
      const keepFile = w.keepFile as (file: string, base64: string) => Promise<void>;
      w.showDirectoryPicker = async () => ({
        async getFileHandle(file: string) {
          return {
            async createWritable() {
              const parts: Uint8Array[] = [];
              return {
                write: async (b: Uint8Array) => void parts.push(new Uint8Array(b)),
                close: async () => {
                  const url = await new Promise<string>((done) => {
                    const reader = new FileReader();
                    reader.onload = () => done(reader.result as string);
                    reader.readAsDataURL(new Blob(parts as BlobPart[]));
                  });
                  await keepFile(file, url.slice(url.indexOf(',') + 1));
                },
              };
            },
          };
        },
      });
    },
    { name, bytes: [...bytes] },
  );
}

async function film(id: string) {
  const out = join(OUT, id);
  mkdirSync(out, { recursive: true });
  const bytes = new Uint8Array(readFileSync(join(PUBLIC, `${id}.storystage`)));
  const browser = await chromium.launch({
    channel: process.env.STARTERS_CHANNEL ?? 'msedge',
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  // Software rendering of real models is slow: the check and the export can each take minutes.
  page.setDefaultTimeout(1_200_000);
  const started = Date.now();
  const step = (what: string) =>
    console.log(`${id} ${((Date.now() - started) / 1000).toFixed(0)}s: ${what}`);
  const saved: string[] = [];
  await standIns(page, `${id}.storystage`, bytes, (file, data) => {
    saved.push(file);
    writeFileSync(join(out, file.replace(/^.*(\.\w+)$/, `${id}$1`)), data);
  });
  await page.goto(BASE);
  step('opening a copy');
  await page.getByRole('button', { name: /^Film: / }).click();
  await page.getByRole('menuitem', { name: 'Open a copy…' }).click();
  await page.getByRole('tab', { name: /Storyboard/ }).click();
  await page.screenshot({ path: join(out, 'storyboard.png') });

  step('checking the film');
  await page.getByRole('tab', { name: /Screening room/ }).click();
  await page.getByRole('button', { name: 'Export film' }).click();
  const dialog = page.getByRole('dialog', { name: 'Export film' });
  // Wait for the check's answer, not for "Checking…" to go: it may not have shown yet.
  await dialog
    .getByText(
      /Every frame matches its storyboard|The automatic check found|The check couldn’t finish/,
    )
    .first()
    .waitFor();
  await page.screenshot({ path: join(out, 'check.png') });
  step('exporting');
  await dialog.getByRole('textbox', { name: 'Under the title' }).fill('A StoryStage story starter');
  // Captions go beside the film (.vtt, .srt), not on the picture: the website's player shows them,
  // and New film's picture is taken from the film.
  const captions = dialog.getByRole('switch', { name: 'Captions on the picture' });
  if (await captions.isChecked()) await dialog.getByText('Captions on the picture').click();
  if (await captions.isChecked()) throw new Error('Captions on the picture stayed on.');
  await dialog.getByRole('button', { name: 'Export film' }).click();
  await dialog.getByText(/is saved, with its captions beside it\./).waitFor();
  step('saved');
  await browser.close();

  // A contact sheet, a frame a second, to look at before the film goes anywhere.
  const mp4 = join(out, `${id}.mp4`);
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-i',
    mp4,
    '-vf',
    'fps=1,scale=320:-1,tile=6x6',
    '-frames:v',
    '1',
    join(out, 'sheet.png'),
  ]);
  // New film's picture: 16:9 at 480×270 (S5's card), from the moment the starter chose.
  const at = String(STARTERS.find((s) => s.id === id)!.pictureAt);
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-ss',
    at,
    '-i',
    mp4,
    '-vf',
    'scale=480:270',
    '-frames:v',
    '1',
    '-quality',
    '82',
    join(PUBLIC, `${id}.webp`),
  ]);
  console.log(`${id}: ${saved.join(', ')}`);
}

const only = process.argv.slice(2);
for (const spec of STARTERS.filter((s) => only.length === 0 || only.includes(s.id)))
  await film(spec.id);
