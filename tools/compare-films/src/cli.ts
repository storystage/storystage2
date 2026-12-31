/**
 * Plays saved films in two versions of StoryStage and says what's different:
 *
 *   node tools/compare-films/src/cli.ts --before <checkout> --after <checkout>
 *     --out <folder> [--backstage <folder>] [--pictures] <film.storystage or a film's folder>…
 *
 * Each checkout has had `pnpm install` and `pnpm backstage:fetch`; `--backstage` uses one folder of
 * models for both instead. The page (`page/`) is copied into
 * its `apps/studio/`, built there from its own packages, and taken out again. Films are played one
 * at a time in Chromium with software drawing, so one version gives the same pixels every time.
 * `--times 3.7,25.9` draws only the pictures at those seconds, and keeps them: minutes quicker.
 * `--pictures` keeps pictures and a page to look at them side by side: on this computer only.
 */
import {
  cpSync,
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { basename, extname, join, normalize, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium, type Browser } from '@playwright/test';
import { readWholeFilm, type SaveFolder } from '@storystage/production';
import { A_SECOND, KEEP_EVERY, type FilmRun } from '../page/run.ts';
import { compare, report } from './compare.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    before: { type: 'string' },
    after: { type: 'string' },
    out: { type: 'string' },
    backstage: { type: 'string' },
    pictures: { type: 'boolean', default: false },
    times: { type: 'string' },
  },
});
if (!values.before || !values.after || !values.out || positionals.length === 0)
  throw new Error('Give --before, --after, --out and at least one film.');
const out = resolve(values.out);
const versions = { before: resolve(values.before), after: resolve(values.after) };
mkdirSync(out, { recursive: true });

const commitOf = (checkout: string) =>
  execFileSync('git', ['rev-parse', '--short=8', 'HEAD'], {
    cwd: checkout,
    encoding: 'utf8',
  }).trim();

/** Builds the page from a checkout's own packages, into `to`. */
function build(checkout: string, to: string) {
  const studio = join(checkout, 'apps', 'studio');
  const page = join(studio, '.compare-films');
  rmSync(page, { recursive: true, force: true });
  cpSync(join(import.meta.dirname, '..', 'page'), page, { recursive: true });
  try {
    const vite = join(studio, 'node_modules', 'vite', 'bin', 'vite.js');
    execFileSync(
      process.execPath,
      [
        vite,
        'build',
        '--config',
        join(page, 'vite.config.ts'),
        '--outDir',
        to,
        '--logLevel',
        'warn',
      ],
      { cwd: studio, stdio: 'inherit' },
    );
  } finally {
    rmSync(page, { recursive: true, force: true });
  }
}

const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.webp': 'image/webp',
  '.css': 'text/css',
};

/** Serves the built page, with the checkout's Backstage at `backstage/`, to this computer only. */
async function serve(page: string, backstage: string): Promise<Server> {
  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
    const [root, rest] = path.startsWith('/backstage/')
      ? [backstage, path.slice('/backstage/'.length)]
      : [page, path === '/' ? 'index.html' : path.slice(1)];
    const file = normalize(join(root, rest));
    if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(response);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return server;
}

interface Film {
  readonly name: string;
  readonly bytes: string;
}

/** A saved film, or the current version in a film's folder, with its sounds put back. */
async function read(path: string): Promise<Film> {
  if (!statSync(path).isDirectory())
    return { name: basename(path, '.storystage'), bytes: readFileSync(path).toString('base64') };
  const file = async (_key: string, name: string) => new Uint8Array(readFileSync(join(path, name)));
  const { name, current } = JSON.parse(readFileSync(join(path, 'meta.json'), 'utf8')) as {
    name: string;
    current: { file: string };
  };
  const whole = await readWholeFilm(
    {
      read: (key: string) => file(key, current.file),
      readKept: file,
    } as unknown as SaveFolder,
    name,
  );
  return {
    name: `${name} (made in an earlier version)`,
    bytes: Buffer.from(whole).toString('base64'),
  };
}

async function play(
  browser: Browser,
  url: string,
  film: Film,
  pictures: string | null,
  only?: readonly number[],
): Promise<FilmRun> {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (pictures) {
    mkdirSync(pictures, { recursive: true });
    await page.exposeFunction('keepPicture', (frame: number, png: string) =>
      writeFileSync(join(pictures, `${frame}.png`), Buffer.from(png, 'base64')),
    );
  }
  try {
    await page.goto(url);
    await page.waitForFunction(() => 'playFilm' in window);
    const run = await page.evaluate(([bytes, only]) => window.playFilm(bytes, only), [
      film.bytes,
      only,
    ] as const);
    return errors.length ? { ...run, problems: [...run.problems, ...errors] } : run;
  } finally {
    await page.close();
  }
}

/** A film's name as a folder's: it may be somebody else's film, with any name. */
const folderOf = (name: string) => name.replace(/[^\p{L}\p{N} ()_-]+/gu, '-');
const escaped = (words: string) => words.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** Moments of the film, side by side. */
function sideBySide(
  name: string,
  moments: readonly { readonly words: string; readonly at: number }[],
): string {
  const from = encodeURIComponent(folderOf(name));
  const rows = moments.map(
    ({ words, at }) =>
      `<p>${escaped(words)}</p><div><img src="${from}/before/${at}.png"><img src="${from}/after/${at}.png"></div>`,
  );
  return `<!doctype html><meta charset="utf-8"><title>${escaped(name)}</title><style>div{display:grid;grid-template-columns:1fr 1fr;gap:4px}img{width:100%}</style><h1>${escaped(name)}</h1><p>Earlier version on the left.</p>${rows.join('')}`;
}

const pages = { before: join(out, 'page-before'), after: join(out, 'page-after') };
const commits = { before: commitOf(versions.before), after: commitOf(versions.after) };
const servers = {} as Record<'before' | 'after', Server>;
for (const which of ['before', 'after'] as const) {
  console.log(`Building ${which}: ${commits[which]}`);
  build(versions[which], pages[which]);
  servers[which] = await serve(
    pages[which],
    resolve(values.backstage ?? join(versions[which], '.backstage')),
  );
}
const urlOf = (which: 'before' | 'after') =>
  `http://127.0.0.1:${(servers[which].address() as AddressInfo).port}/`;
const browser = await chromium.launch({
  ...(process.env['COMPARE_CHANNEL'] ? { channel: process.env['COMPARE_CHANNEL'] } : {}),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const failed: string[] = [];
try {
  const only = values.times?.split(',').map((time) => Math.round(Number(time) * A_SECOND));
  for (const path of positionals) {
    const film = await read(resolve(path));
    const folder = folderOf(film.name);
    const runs = {} as Record<'before' | 'after', FilmRun>;
    for (const which of ['before', 'after'] as const) {
      const started = Date.now();
      runs[which] = await play(
        browser,
        urlOf(which),
        film,
        values.pictures || only ? join(out, folder, which) : null,
        only,
      );
      console.log(
        `${film.name}, ${which}: ${runs[which].pictures.hashes.length} pictures in ${Math.round((Date.now() - started) / 1000)} s`,
      );
    }
    if (only) {
      const moments = only.map((at) => ({ words: `At ${at / A_SECOND} s`, at }));
      writeFileSync(join(out, `${folder}.html`), sideBySide(film.name, moments));
      for (const which of ['before', 'after'] as const)
        for (const problem of runs[which].problems) console.error(`${which}: ${problem}`);
      if (runs.before.problems.length + runs.after.problems.length > 0) failed.push(film.name);
      continue;
    }
    const found = compare(runs.before, runs.after);
    const part = `${report(film.name, found)}\n`;
    writeFileSync(join(out, `${folder}.md`), part);
    if (values.pictures)
      writeFileSync(
        join(out, `${folder}.html`),
        sideBySide(
          film.name,
          found.differences.flatMap(({ words, frames }) =>
            frames ? [{ words, at: Math.round(frames.most / KEEP_EVERY) * KEEP_EVERY }] : [],
          ),
        ),
      );
    console.log(part);
    if (found.failed) failed.push(film.name);
  }
} finally {
  await browser.close();
  for (const server of Object.values(servers)) server.close();
}
// Differences are for somebody to look at. A film that couldn't be compared mustn't look like a pass.
if (failed.length > 0) {
  console.error(`Not compared properly: ${failed.join(', ')}. The words above say why.`);
  process.exitCode = 1;
}
