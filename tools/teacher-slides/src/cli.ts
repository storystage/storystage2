/**
 * `pnpm --filter @storystage/teacher-slides build [--pdf] [--png <folder>] [names…]`
 *
 * Makes each use case's slides (`docs/curriculum/teacher-pack/slides/*.md`) into a PowerPoint
 * file beside it. With `--pdf`, PowerPoint itself (Windows, with PowerPoint installed) saves each
 * one as a PDF too. With `--png`, it saves every slide as a picture in that folder, to look at.
 * Names (such as `01`) build only the slides whose file starts with them. Where ffmpeg is installed,
 * the pictures go in as JPEGs 1600 pixels across, which keeps each file small.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { buildDeck } from './build.ts';
import { parseDeck } from './parse.ts';

const ROOT = resolve(import.meta.dirname, '../../..');
const SLIDES = join(ROOT, 'docs/curriculum/teacher-pack/slides');
const PICTURES = [join(ROOT, 'website/screenshots'), join(SLIDES, 'pictures')];

const args = process.argv.slice(2);
const pdf = args.includes('--pdf');
const pngAt = args.indexOf('--png');
const png = pngAt >= 0 ? resolve(args[pngAt + 1] ?? '') : undefined;
const names = args.filter((a, i) => !a.startsWith('--') && (pngAt < 0 || i !== pngAt + 1));

/** Pictures shrunk for the slides, as JPEGs, once per build: 1600 pixels across is plenty on a board. */
const SMALL = mkdtempSync(join(tmpdir(), 'teacher-slides-'));
let ffmpeg = true;

const picture = (name: string) => {
  const dir = PICTURES.find((d) => existsSync(join(d, name)));
  if (!dir) throw new Error(`No picture called ${name} in ${PICTURES.join(' or ')}`);
  const path = join(dir, name);
  const small = join(SMALL, name.replace(/\.(png|jpe?g)$/i, '.jpg'));
  if (existsSync(small)) return small;
  if (ffmpeg)
    try {
      execFileSync('ffmpeg', [
        '-loglevel',
        'error',
        '-y',
        '-i',
        path,
        '-vf',
        "scale='min(1600,iw)':-2",
        '-q:v',
        '3',
        small,
      ]);
      return small;
    } catch {
      ffmpeg = false;
      console.warn('No ffmpeg: the pictures go in at full size, so the files are larger.');
    }
  return path;
};

/** Asks PowerPoint to save a deck as a PDF, or each slide as a PNG. */
function powerPoint(pptx: string, out: string, format: 'pdf' | 'png') {
  const kind = format === 'pdf' ? 32 : 18; // ppSaveAsPDF, ppSaveAsPNG
  const script = [
    '$ErrorActionPreference = "Stop"',
    '$app = New-Object -ComObject PowerPoint.Application',
    `$deck = $app.Presentations.Open("${pptx}", -1, 0, 0)`,
    `$deck.SaveAs("${out}", ${kind})`,
    '$deck.Close()',
    'if ($app.Presentations.Count -eq 0) { $app.Quit() }',
  ].join('; ');
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    stdio: 'inherit',
  });
}

const files = readdirSync(SLIDES)
  .filter((f) => f.endsWith('.md') && f !== 'README.md')
  .filter((f) => !names.length || names.some((n) => f.startsWith(n)))
  .sort();
if (!files.length) throw new Error(`No slides to build in ${SLIDES}`);

for (const file of files) {
  const deck = parseDeck(readFileSync(join(SLIDES, file), 'utf8'), file);
  const base = join(SLIDES, file.replace(/\.md$/, ''));
  await buildDeck(deck, { picture }).writeFile({ fileName: `${base}.pptx` });
  console.log(`${file}: ${deck.slides.length + 1} slides`);
  if (pdf) powerPoint(`${base}.pptx`, `${base}.pdf`, 'pdf');
  if (png) {
    const dir = join(png, file.replace(/\.md$/, ''));
    mkdirSync(dir, { recursive: true });
    powerPoint(`${base}.pptx`, dir, 'png');
  }
}
rmSync(SMALL, { recursive: true, force: true });
