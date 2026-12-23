/**
 * The AAC encoder's files for the browser version (WP11.5, decision 0094), served at
 * `aac-encoder/` beside the app, where `src/aacFallback.ts` points the export:
 *
 * - `mediabunny-aac-encoder.worker.js`: @mediabunny/aac-encoder's worker, with FFmpeg's AAC
 *   encoder inside as WebAssembly (LGPL-2.1-or-later). A file of its own, so it can be replaced;
 *   the package's JS, which carries a second, inline copy, is never imported.
 * - `COPYING.LGPLv2.1.txt` and `LICENSE-MPL-2.0.txt`: its licences, from the package.
 * - `SOURCE.txt`: what it is and where its exact source is (`aac-encoder-source.txt`).
 *
 * `vite` and `vite preview` serve them from the package; `vite build` copies them into
 * `dist/aac-encoder/`, for the browser version only: when Tauri is building (it sets
 * `TAURI_ENV_PLATFORM`), nothing is copied, as the apps leave the encoder out (0094).
 */
import { cpSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';
import type { Plugin } from 'vite';

/** Where the files are served, beside the app. */
export const AAC_ENCODER_DIR = 'aac-encoder';
export const AAC_WORKER = 'mediabunny-aac-encoder.worker.js';

/** The package's folder: its `main` is `dist/bundles/mediabunny-aac-encoder.mjs`. */
export const aacEncoderPackage = (): string =>
  resolve(dirname(createRequire(import.meta.url).resolve('@mediabunny/aac-encoder')), '../..');

/** Each served file, by its name in `aac-encoder/`, and where it comes from. */
export function aacEncoderFiles(pkg = aacEncoderPackage()): Record<string, string> {
  return {
    [AAC_WORKER]: join(pkg, 'dist', 'bundles', AAC_WORKER),
    'COPYING.LGPLv2.1.txt': join(pkg, 'licenses', 'ffmpeg', 'COPYING.LGPLv2.1'),
    'LICENSE-MPL-2.0.txt': join(pkg, 'LICENSE'),
    'SOURCE.txt': resolve(import.meta.dirname, 'aac-encoder-source.txt'),
  };
}

const typeOf = (name: string) =>
  name.endsWith('.js') ? 'text/javascript' : 'text/plain; charset=utf-8';

/** The Vite plugin: serves the files in dev and preview, and copies them on a browser build. */
export function shippedAacEncoder(files = aacEncoderFiles()): Plugin {
  // Four files from three places, so not backstage.ts's serveFrom, which serves one folder.
  const serve = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const prefix = `/${AAC_ENCODER_DIR}/`;
    const url = (req.url ?? '').split(/[?#]/)[0] ?? '';
    const file = url.startsWith(prefix) ? files[url.slice(prefix.length)] : undefined;
    if (!file || (req.method !== 'GET' && req.method !== 'HEAD')) return next();
    const name = url.slice(prefix.length);
    const body = readFileSync(file);
    res.setHeader('Content-Type', typeOf(name));
    res.setHeader('Content-Length', body.length);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(req.method === 'HEAD' ? undefined : body);
  };
  let outDir = 'dist';
  let building = false;
  return {
    name: 'storystage-shipped-aac-encoder',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
      building = config.command === 'build';
    },
    configureServer(server) {
      server.middlewares.use(serve);
    },
    configurePreviewServer(server) {
      server.middlewares.use(serve);
    },
    closeBundle() {
      if (!building) return;
      if (process.env.TAURI_ENV_PLATFORM) return; // the apps leave the encoder out (0094)
      const dir = join(outDir, AAC_ENCODER_DIR);
      mkdirSync(dir, { recursive: true });
      for (const [name, from] of Object.entries(files)) cpSync(from, join(dir, name));
      console.log(`[aac-encoder] Copied the AAC encoder into ${dir}.`);
    },
  };
}

/**
 * The WebAssembly inside the worker: Emscripten embeds it as a JS string of bytes, `SA(`…`)`.
 * For the test that it's the build its source names (SHA-256 in `aac-encoder-source.txt`).
 */
export function wasmInWorker(worker: string): Uint8Array {
  const start = worker.indexOf('SA(`\\0asm');
  if (start < 0) throw new Error('No WebAssembly in the worker.');
  // The literal ends at the first backtick that isn't escaped.
  let i = start + 4;
  while (worker[i] !== '`') i += worker[i] === '\\' ? 2 : 1;
  const literal = worker.slice(start + 3, i + 1);
  const text = new Function(`return ${literal};`)() as string;
  return Uint8Array.from(text, (c) => c.charCodeAt(0));
}

/**
 * A stretch of the worker's own WebAssembly string, 200 characters from 1,000 characters into it,
 * as raw text (read as latin1). It's in the browser version's build only in the worker file, and
 * in no app's (S1's check, decision 0094): a marker such as "\0asm" would be no use, as the apps
 * rightly carry other WebAssembly, and this string's raw bytes aren't in the file at all.
 */
export function workerFingerprint(workerText: string): string {
  // Where the string starts: its escaped text, \0asm, is in the file once.
  const start = workerText.indexOf('SA(`\\0asm');
  if (start < 0) throw new Error('No WebAssembly in the worker.');
  // The string ends at the first backtick that isn't escaped; the stretch must lie inside it.
  let end = start + 4;
  while (end < workerText.length && workerText[end] !== '`')
    end += workerText[end] === '\\' ? 2 : 1;
  if (end < start + 1_200) throw new Error('The worker’s WebAssembly is too short.');
  return workerText.slice(start + 1_000, start + 1_200);
}

/** The files under `dir` holding `text` (all read as latin1), by their paths from `dir`. */
export function filesHolding(dir: string, text: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    if (readFileSync(path, 'latin1').includes(text))
      found.push(relative(dir, path).split(sep).join('/'));
  }
  return found.sort();
}

/** Where the encoder is in a build: only the worker (`present`), or nowhere (`absent`). */
export function checkBuild(dist: string, want: 'present' | 'absent', pkg = aacEncoderPackage()) {
  const worker = readFileSync(join(pkg, 'dist', 'bundles', AAC_WORKER), 'latin1');
  const found = filesHolding(dist, workerFingerprint(worker));
  const expected = want === 'present' ? [`${AAC_ENCODER_DIR}/${AAC_WORKER}`] : [];
  return { ok: JSON.stringify(found) === JSON.stringify(expected), found, expected };
}
