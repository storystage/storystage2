/**
 * `pnpm starters:films [id…]`: exports each film's film through the studio, as a learner would,
 * and takes the pictures the website and New film need (16.10, 0081): the story starters', and
 * the teacher pack's class films' (16.9), each read from its list's folder (`lists.ts`).
 *
 * It drives a running studio (`STARTERS_URL`, default http://localhost:4173, `vite preview`) with
 * the Backstage fetched (`pnpm backstage:fetch`), or the films show stand-ins. For each starter:
 * Film ▸ Open a copy… with the starter file, Screening room ▸ Export film, and the files the
 * export saves. Then the website's pictures, in `pictures/`: each storyboard frame as Print
 * storyboard lays it out, the whole storyboard as a PDF, and the first scene's code in Blocks.
 * `--pictures` takes only the pictures, without the export; `--check` takes the pictures and the
 * check's answer (`check.png`), without the export.
 *
 * Everything goes to `tools/starters/out/<id>/`, which isn't committed: the films go to the
 * website, and only New film's picture, `<id>.webp`, is copied beside a starter's file (a list New
 * film doesn't offer gets none).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Locator, type Page } from '@playwright/test';
import { LISTS, findFilm } from './lists.ts';

const BASE = process.env.STARTERS_URL ?? 'http://localhost:4173';
const OUT = fileURLToPath(new URL('../out', import.meta.url));
const PICTURES_ONLY = process.argv.includes('--pictures');
const CHECK_ONLY = process.argv.includes('--check');
/**
 * The export dialog's note of silent speak lines, from the Screening room's own words (S1's
 * review): each up to "silent", with its count as any number. If the words stop saying "silent",
 * this stops, rather than let a silent film through.
 */
const SILENT_NOTES = (() => {
  const file = new URL('../../../packages/screening/src/strings/en-GB.json', import.meta.url);
  const words = JSON.parse(readFileSync(fileURLToPath(file), 'utf8')) as Record<string, string>;
  return ['export.silent.one', 'export.silent.other'].map((key) => {
    const at = words[key]?.indexOf('silent') ?? -1;
    if (at < 0) throw new Error(`The Screening room's ${key} no longer says "silent".`);
    const escaped = words[key]!.slice(0, at + 'silent'.length).replace(
      /[.*+?^${}()|[\]\\]/g,
      '\\$&',
    );
    return new RegExp(escaped.replace('\\{count\\}', '\\d+'));
  });
})();
/** A WebVTT cue's times, `00:00:05.000 --> 00:00:09.000`. */
const CUE = /(\d+:\d+:\d+\.\d+) --> (\d+:\d+:\d+\.\d+)/g;
const seconds = (time: string) => time.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);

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
      // Print storyboard's layout stays, with no print dialog to wait on.
      w.print = () => {};
      w.showOpenFilePicker = async () => [
        { getFile: async () => new File([new Uint8Array(bytes)], name) },
      ];
      const keepFile = w.keepFile as (file: string, base64: string) => Promise<void>;
      // An empty folder. The film is written there as it's made (11.11), going back over its start
      // at the end, so each piece goes where it says.
      const files = new Set<string>();
      w.showDirectoryPicker = async () => ({
        async getFileHandle(file: string, options?: { create?: boolean }) {
          if (!options?.create && !files.has(file))
            throw new DOMException('Not there', 'NotFoundError');
          files.add(file);
          return {
            async createWritable() {
              const parts: { position: number; data: Uint8Array }[] = [];
              return {
                write: async ({ position, data }: { position: number; data: Uint8Array }) =>
                  void parts.push({ position, data: new Uint8Array(data) }),
                close: async () => {
                  const all = new Uint8Array(
                    Math.max(0, ...parts.map((p) => p.position + p.data.length)),
                  );
                  for (const { position, data } of parts) all.set(data, position);
                  const url = await new Promise<string>((done) => {
                    const reader = new FileReader();
                    reader.onload = () => done(reader.result as string);
                    reader.readAsDataURL(new Blob([all]));
                  });
                  await keepFile(file, url.slice(url.indexOf(',') + 1));
                },
                abort: async () => {},
              };
            },
          };
        },
        removeEntry: async (file: string) => void files.delete(file),
      });
    },
    { name, bytes: [...bytes] },
  );
}

/** Opens a copy of the starter in a page of its own. */
async function openCopy(page: Page, id: string, bytes: Uint8Array, out: string, saved: string[]) {
  await standIns(page, `${id}.storystage`, bytes, (file, data) => {
    saved.push(file);
    writeFileSync(join(out, file.replace(/^.*(\.\w+)$/, `${id}$1`)), data);
  });
  await page.goto(BASE);
  await page.getByRole('button', { name: /^Film: / }).click();
  await page.getByRole('menuitem', { name: 'Open a copy…' }).click();
}

/**
 * The website's pictures (16.10), at twice the pixels, each with its words for alt text: every
 * storyboard frame's sketch as Print storyboard draws it (`frames.txt`: its shot, length, caption
 * and pinned lines), the whole storyboard as the PDF it prints, and the first scene's code in
 * Blocks, whole (`blocks.txt`: the same code as the text view shows it).
 */
async function pictures(browser: Browser, id: string, bytes: Uint8Array, out: string) {
  const dir = join(out, 'pictures');
  mkdirSync(dir, { recursive: true });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1600 },
    deviceScaleFactor: 2,
  });
  await openCopy(page, id, bytes, out, []);
  await page.getByRole('tab', { name: /Storyboard/ }).click();
  await page.getByRole('button', { name: 'Print storyboard' }).click();
  await page.emulateMedia({ media: 'print' });
  const frames = page.locator('.sb-print-frame');
  await frames.first().waitFor();
  const words: string[] = [];
  for (const frame of await frames.all()) {
    // Each part's own words: innerText would give the shot in the capitals the page draws it in.
    const parts = await frame
      .locator('.sb-print-frame-head > *')
      .evaluateAll((els) => els.map((e) => e.textContent!.trim()));
    const head = parts.join(', ');
    const number = /\d+\.\d+/.exec(head)![0];
    await frame.locator('.sb-print-paper').screenshot({ path: join(dir, `frame-${number}.png`) });
    const said = await frame.locator('.sb-print-caption, .sb-print-line').allInnerTexts();
    words.push([head, ...said].join('\n'));
  }
  writeFileSync(join(dir, 'frames.txt'), `${words.join('\n\n')}\n`);
  await page.pdf({
    path: join(dir, 'storyboard.pdf'),
    preferCSSPageSize: true,
    printBackground: true,
  });
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));

  await page.getByRole('tab', { name: /Production stage/ }).click();
  await page.locator('.pr-workspace[data-ready]').waitFor();
  // The editor shows a window onto the code, so its blocks are drawn again, whole, from Blockly's
  // own drawing of them, in the same page so the editor's styles still apply.
  const size = await page.evaluate((pad) => {
    const main = document.querySelector<SVGSVGElement>(
      '.pr-workspace .injectionDiv > svg.blocklySvg',
    )!;
    const canvas = main.querySelector<SVGGElement>('.blocklyBlockCanvas')!;
    const box = canvas.getBBox();
    const svg = main.cloneNode(true) as SVGSVGElement;
    // Without the grid: its pattern is the workspace's own, and the clone draws it black.
    svg.querySelector('.blocklyMainBackground')?.remove();
    const [width, height] = [box.width + 2 * pad, box.height + 2 * pad];
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    for (const layer of svg.querySelectorAll('.blocklyBlockCanvas, .blocklyBubbleCanvas'))
      layer.setAttribute('transform', `translate(${pad - box.x}, ${pad - box.y})`);
    const host = main.parentElement!.cloneNode(false) as HTMLElement;
    host.id = 'starter-blocks';
    // The colour the editor shows behind the blocks: the first one drawn under the workspace.
    let colour = 'transparent';
    for (
      let e: Element | null = main.parentElement;
      e && colour === 'transparent';
      e = e.parentElement
    ) {
      const c = getComputedStyle(e).backgroundColor;
      if (c !== 'transparent' && c !== 'rgba(0, 0, 0, 0)') colour = c;
    }
    host.style.cssText = `position: fixed; left: 0; top: 0; z-index: 99999; width: ${width}px; height: ${height}px; background: ${colour}`;
    host.append(svg);
    document.querySelector('.pr-workspace')!.append(host);
    return { width: Math.ceil(width), height: Math.ceil(height) };
  }, 16);
  await page.setViewportSize({
    width: Math.max(1440, size.width),
    height: Math.max(1600, size.height),
  });
  await page.locator('#starter-blocks').screenshot({ path: join(dir, 'blocks.png') });
  await page.locator('#starter-blocks').evaluate((host) => host.remove());
  // The same code as text, for the picture's text alternative.
  await page.locator('.ss-toggle', { hasText: 'Show as text' }).click();
  const code = await page.locator('.pr-text').innerText();
  const lines = code.trimEnd().split('\n');
  writeFileSync(join(dir, 'blocks.txt'), `${lines.map((l) => l.trimEnd()).join('\n')}\n`);
  await page.close();
}

async function film(id: string) {
  const { spec, list } = findFilm(id);
  const out = join(OUT, id);
  mkdirSync(out, { recursive: true });
  const bytes = new Uint8Array(readFileSync(join(list.out, `${id}.storystage`)));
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
  step('pictures');
  await pictures(browser, id, bytes, out);
  if (PICTURES_ONLY) {
    await browser.close();
    return;
  }
  step('opening a copy');
  await openCopy(page, id, bytes, out, saved);
  await page.getByRole('tab', { name: /Storyboard/ }).click();
  await page.screenshot({ path: join(out, 'storyboard.png') });

  if (!CHECK_ONLY) {
    // The browser version asks once before it downloads the voices (spec 06 section 4.6), under
    // the scene view: agree, as a learner would, or every speak line is silent in the film. They
    // come from the studio's own files, so this fetches nothing from anywhere else.
    await page.getByRole('tab', { name: /Production stage/ }).click();
    const download = page.getByRole('button', { name: 'Download the voices' });
    if (
      await download.waitFor({ timeout: 20_000 }).then(
        () => true,
        () => false,
      )
    ) {
      step('downloading the voices');
      await download.click();
      // Done when neither the offer nor its progress shows: the progress may not have shown yet.
      // Between the two, a look could see neither and go on early: then the export finds its
      // lines silent, and the check of its notes below stops the run.
      const failed = page.getByRole('button', { name: 'Try again' });
      const busy = download.or(page.getByText(/Downloading the voices/)).or(failed);
      for (const until = Date.now() + 600_000; await busy.count();) {
        if (await failed.count())
          throw new Error(`${id}: the voices didn't download (the studio offers Try again).`);
        if (Date.now() > until)
          throw new Error(`${id}: the voices were still downloading after 10 minutes.`);
        await page.waitForTimeout(500);
      }
    }
  }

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
  if (CHECK_ONLY) {
    // The check's answer: the dialog's words up to its first switch (Title card).
    const [answer] = (await dialog.innerText()).split(/\n\s*Title card/);
    console.log(`${id}: ${answer!.split('\n').slice(1).join(' ').trim()}`);
    await browser.close();
    return;
  }
  step('exporting');
  await dialog.getByRole('textbox', { name: 'Under the title' }).fill(list.underTitle);
  // Captions on the picture, the studio's default, as a learner's film has them: the films are
  // silent and a say isn't drawn, so the captions are the only words on screen (D, 4 Dec). They're
  // saved beside the film (.vtt, .srt) as well.
  const captions = dialog.getByRole('switch', { name: 'Captions on the picture' });
  if (!(await captions.isChecked())) await dialog.getByText('Captions on the picture').click();
  if (!(await captions.isChecked())) throw new Error('Captions on the picture stayed off.');
  // An export that's refused, fails or can't be saved says why in an alert. That stops the run at
  // once, with its words, not when the time runs out.
  const alert = dialog.getByRole('alert');
  const exported = async (next: Locator, timeout: number) => {
    await next.or(alert).first().waitFor({ timeout });
    if (!(await alert.count())) return;
    const why = (await alert.allInnerTexts()).join(' ').trim();
    await browser.close();
    throw new Error(`${id}: the export stopped. ${why}`);
  };
  await dialog.getByRole('button', { name: 'Export film' }).click();
  // Chrome asks for a folder in that press, and the film is saved there as it's made (11.11). Here
  // the picker is `standIns`'s: each file written to it goes to `out`, with no download.
  // A long voiced film takes more than the 20 minutes a step gets (the pigs, two minutes long).
  await exported(dialog.getByText(/is saved(, with its captions beside it)?\./), 3_600_000);
  step('saved');
  // What the export says about the film. A speak line it couldn't voice stops the run: a class
  // film with a silent line is broken, and a note in a long run's output is easily missed.
  const notes = (await dialog.getByRole('note').allInnerTexts())
    .map((n) => n.trim().replace(/\s+/g, ' '))
    .filter(Boolean);
  for (const note of notes) console.log(`${id}: ${note}`);
  await browser.close();
  const silent = notes.find((n) => SILENT_NOTES.some((words) => words.test(n)));
  if (silent) throw new Error(`${id}: ${silent}`);

  // A contact sheet, a frame a second, the whole film, to look at before it goes anywhere.
  const mp4 = join(out, `${id}.mp4`);
  const length = Number(
    execFileSync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      mp4,
    ]).toString(),
  );
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-i',
    mp4,
    '-vf',
    `fps=1,scale=320:-1,tile=8x${Math.ceil(length / 8)}`,
    '-frames:v',
    '1',
    join(out, 'sheet.png'),
  ]);
  console.log(`${id}: ${saved.join(', ')}`);
  if (!list.offered) return;
  // New film's picture: 16:9 at 480×270 (S5's card), from the moment the starter chose, which
  // must fall between captions: the website's poster is taken there too.
  const { pictureAt } = spec;
  if (pictureAt === undefined)
    throw new Error(`${id}: New film offers it, so it needs a pictureAt.`);
  const cues = [...readFileSync(join(out, `${id}.vtt`), 'utf8').matchAll(CUE)].map((m) => [
    seconds(m[1]!),
    seconds(m[2]!),
  ]);
  const over = cues.find(([from, to]) => pictureAt >= from! && pictureAt <= to!);
  if (over)
    throw new Error(
      `${id}: a caption shows from ${over[0]} to ${over[1]} s, over its picture at ${pictureAt} s. ` +
        `Choose a pictureAt between captions: ${cues.map(([f, t]) => `${f}–${t}`).join(', ')}.`,
    );
  const at = String(pictureAt);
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
    join(list.out, `${id}.webp`),
  ]);
}

const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
// One starter's failure doesn't stop the others: each film takes minutes.
const failed: string[] = [];
for (const spec of LISTS.flatMap((l) => l.specs).filter(
  (s) => only.length === 0 || only.includes(s.id),
))
  await film(spec.id).catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    failed.push(spec.id);
  });
if (failed.length) throw new Error(`Not finished: ${failed.join(', ')}.`);
