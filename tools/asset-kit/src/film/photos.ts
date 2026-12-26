/** Finds Edge or Chrome, and has it take pictures of a film, with nothing on the screen. */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { join, normalize } from 'node:path';
import type { Catalogue, CatalogueItem } from './catalogue.ts';
import { modelsAt } from './models.ts';
import type { Job } from './page.ts';

/** Where Edge and Chrome (and Chromium, on Linux) are put. */
export function findBrowser(own?: string): string | null {
  const { env } = process;
  const windows = [env['PROGRAMFILES(X86)'], env.PROGRAMFILES, env.LOCALAPPDATA].flatMap((d) =>
    d
      ? [
          join(d, 'Microsoft/Edge/Application/msedge.exe'),
          join(d, 'Google/Chrome/Application/chrome.exe'),
        ]
      : [],
  );
  const mac = ['', homedir()].flatMap((d) => [
    `${d}/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge`,
    `${d}/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`,
  ]);
  const linux = ['microsoft-edge', 'google-chrome', 'chromium', 'chromium-browser'].map(
    (n) => `/usr/bin/${n}`,
  );
  const places = own
    ? [own]
    : ({ win32: windows, darwin: mac }[process.platform as string] ?? linux);
  return places.find((p) => existsSync(p)) ?? null;
}

const TYPES: Readonly<Record<string, string>> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  json: 'application/json',
};

export interface Photos {
  /** JPEG bytes, by their place in `at`; one is missing if the film ended before it. */
  readonly pictures: ReadonlyMap<number, Buffer>;
  readonly problem?: string;
}

/**
 * Pictures of `film` at the times `at`. The page is served to this computer alone, at an address
 * nothing else could guess, and only for as long as the pictures take.
 */
export async function takePhotos(o: {
  readonly browser: string;
  /** The bundled `page.ts`. */
  readonly script: string;
  readonly film: Uint8Array;
  readonly items: readonly CatalogueItem[];
  readonly models: string;
  readonly catalogue: Catalogue;
  readonly at: readonly number[];
  readonly width?: number;
  /** Gives up after this long with no new picture. */
  readonly patience?: number;
}): Promise<Photos> {
  const { width = 640, patience = 120_000 } = o;
  const base = `/${randomBytes(16).toString('hex')}`;
  const job: Job = {
    film: 'film.storystage',
    models: modelsAt(o.items, 'backstage'),
    shelf: o.catalogue.sounds.map((s) => ({ id: s.id, length: s.length })),
    at: o.at,
    width,
    height: Math.round((width * 9) / 16),
  };
  const files = new Set(o.items.map((i) => i.file));
  const pictures = new Map<number, Buffer>();
  let finish: (problem: string | null) => void;
  const finished = new Promise<string | null>((done) => (finish = done));
  let timer: NodeJS.Timeout | undefined;
  const alive = () => {
    clearTimeout(timer);
    timer = setTimeout(() => finish('The browser took too long.'), patience);
  };
  const server = createServer((ask, answer) => {
    const path = decodeURIComponent((ask.url ?? '').split('?')[0]!);
    const give = (type: string, body: string | Uint8Array) =>
      answer.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }).end(body);
    if (!path.startsWith(`${base}/`)) return void answer.writeHead(404).end();
    const file = path.slice(base.length + 1);
    if (ask.method === 'POST') {
      const parts: Buffer[] = [];
      ask.on('data', (d: Buffer) => parts.push(d));
      ask.on('end', () => {
        const body = Buffer.concat(parts);
        answer.writeHead(204).end();
        alive();
        const n = /^picture\/(\d+)$/.exec(file)?.[1];
        if (n) pictures.set(+n, body);
        else if (file === 'done') finish(body.toString() || null);
        else if (file === 'failed') finish(body.toString() || 'The page stopped.');
      });
      return;
    }
    if (file === '')
      return void give(
        TYPES.html!,
        '<!doctype html><meta charset="utf-8"><title>StoryStage</title><script type="module" src="page.js"></script>',
      );
    if (file === 'job.json') return void give(TYPES.json!, JSON.stringify(job));
    if (file === job.film) return void give('application/octet-stream', o.film);
    if (file === 'page.js') return void give(TYPES.js!, readFileSync(o.script));
    const model = normalize(file.replace(/^backstage\//, '')).replaceAll('\\', '/');
    if (files.has(model) && existsSync(join(o.models, model)))
      return void give('application/octet-stream', readFileSync(join(o.models, model)));
    answer.writeHead(404).end();
  });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  const profile = mkdtempSync(join(tmpdir(), 'storystage-browser-'));
  const { port } = server.address() as AddressInfo;
  const child = spawn(
    o.browser,
    [
      '--headless=new',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-sync',
      '--disable-background-networking',
      '--mute-audio',
      '--ignore-gpu-blocklist',
      '--enable-unsafe-swiftshader',
      ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : []),
      `http://127.0.0.1:${port}${base}/`,
    ],
    { stdio: 'ignore', windowsHide: true },
  );
  child.on('error', (e) => finish(e.message));
  alive();
  const problem = await finished;
  clearTimeout(timer);
  await new Promise<void>((gone) => {
    if (child.exitCode !== null || !child.pid) return gone();
    const enough = setTimeout(gone, 5000);
    child.once('exit', () => {
      clearTimeout(enough);
      gone();
    });
    child.kill();
  });
  server.closeAllConnections();
  server.close();
  // The browser can hold its folder a moment longer; it's only a temporary one.
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch {
    /* Windows clears its own temporary folder. */
  }
  return { pictures, ...(problem ? { problem } : {}) };
}
