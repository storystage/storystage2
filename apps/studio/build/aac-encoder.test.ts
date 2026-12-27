// @vitest-environment node
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AAC_WORKER,
  aacEncoderFiles,
  aacEncoderPackage,
  checkBuild,
  shippedAacEncoder,
  wasmInWorker,
  workerFingerprint,
} from './aac-encoder.ts';

/** The WebAssembly's SHA-256, as the package's README gives it for v1.66.8 (S1's check). */
const WASM_SHA256 = '023cd419e4cf6d95ca3342f0d5b5e0ee3678bef3c393bc1bf7a8fa94f2a33b0f';

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

/** The plugin's middleware, as the dev server would call it. */
function middleware() {
  let use: ((req: IncomingMessage, res: ServerResponse, next: () => void) => void) | undefined;
  (shippedAacEncoder().configureServer as (s: unknown) => void)({
    middlewares: { use: (m: typeof use) => (use = m) },
  });
  return (url: string) =>
    new Promise<{ status: number; type?: string; size?: number; passed?: boolean }>((done) => {
      const headers: Record<string, string> = {};
      const res = {
        statusCode: 200,
        setHeader: (k: string, v: string) => (headers[k] = String(v)),
        end: (b?: Buffer) =>
          done({ status: res.statusCode, type: headers['Content-Type'], size: b?.length }),
      };
      use!({ url, method: 'GET' } as IncomingMessage, res as unknown as ServerResponse, () =>
        done({ status: 0, passed: true }),
      );
    });
}

/** Runs the plugin's build step into a new folder; `tauri` as Tauri's own build does. */
function build(tauri: boolean) {
  const outDir = mkdtempSync(join(tmpdir(), 'aac-dist-'));
  if (tauri) process.env.TAURI_ENV_PLATFORM = 'windows';
  const plugin = shippedAacEncoder();
  (plugin.configResolved as (c: unknown) => void)({
    root: outDir,
    command: 'build',
    build: { outDir },
  });
  (plugin.closeBundle as () => void)();
  return outDir;
}

describe('shippedAacEncoder (11.5, decision 0094)', () => {
  afterEach(() => delete process.env.TAURI_ENV_PLATFORM);

  it('ships the FFmpeg build its source names: the WebAssembly’s SHA-256', () => {
    const worker = readFileSync(join(aacEncoderPackage(), 'dist', 'bundles', AAC_WORKER), 'utf8');
    const wasm = wasmInWorker(worker);
    expect([...wasm.subarray(0, 4)]).toEqual([0, 0x61, 0x73, 0x6d]); // \0asm
    expect(sha256(wasm)).toBe(WASM_SHA256);
    // And SOURCE.txt, beside it, says so.
    expect(readFileSync(aacEncoderFiles()['SOURCE.txt']!, 'utf8')).toContain(WASM_SHA256);
  });

  it('is version 1.66.8 exactly, as SOURCE.txt and NOTICE say', () => {
    const pkg = JSON.parse(readFileSync(join(aacEncoderPackage(), 'package.json'), 'utf8')) as {
      version: string;
    };
    expect(pkg.version).toBe('1.66.8');
  });

  it('serves the worker, its two licences and SOURCE.txt in dev, and nothing else', async () => {
    const call = middleware();
    expect(await call(`/aac-encoder/${AAC_WORKER}`)).toMatchObject({
      status: 200,
      type: 'text/javascript',
    });
    for (const name of ['COPYING.LGPLv2.1.txt', 'LICENSE-MPL-2.0.txt', 'SOURCE.txt'])
      expect(await call(`/aac-encoder/${name}?v=1`)).toMatchObject({
        status: 200,
        type: 'text/plain; charset=utf-8',
      });
    expect(await call('/aac-encoder/mediabunny-aac-encoder.mjs')).toEqual({
      status: 0,
      passed: true,
    });
    expect(await call('/aac-encoder/../package.json')).toEqual({ status: 0, passed: true });
    expect(await call('/index.html')).toEqual({ status: 0, passed: true });
  });

  it('copies the four files into dist/aac-encoder/ for the browser version', () => {
    const dir = join(build(false), 'aac-encoder');
    expect(readdirSync(dir).sort()).toEqual([
      'COPYING.LGPLv2.1.txt',
      'LICENSE-MPL-2.0.txt',
      'SOURCE.txt',
      AAC_WORKER,
    ]);
    expect(readFileSync(join(dir, 'COPYING.LGPLv2.1.txt'), 'utf8')).toContain(
      'GNU LESSER GENERAL PUBLIC LICENSE',
    );
  });

  it('copies nothing when Tauri builds the apps, which leave the encoder out', () => {
    expect(existsSync(join(build(true), 'aac-encoder'))).toBe(false);
  });

  it('goes in the Mac app as files of its own, the same four, and in no other app (0106)', () => {
    const app = resolve(import.meta.dirname, '../../desktop/src-tauri');
    const resources = (name: string) => {
      const config = JSON.parse(readFileSync(join(app, name), 'utf8')) as {
        bundle?: { resources?: Record<string, string | null> };
      };
      return Object.entries(config.bundle?.resources ?? {}).filter(([, to]) =>
        to?.startsWith('aac-encoder/'),
      );
    };
    const mac = resources('tauri.macos.conf.json');
    expect(
      Object.fromEntries(mac.map(([from, to]) => [to, sha256(readFileSync(join(app, from)))])),
    ).toEqual(
      Object.fromEntries(
        Object.entries(aacEncoderFiles()).map(([name, from]) => [
          `aac-encoder/${name}`,
          sha256(readFileSync(from)),
        ]),
      ),
    );
    const others = readdirSync(app).filter((f) => /\.conf\.json$/.test(f) && !f.includes('macos'));
    expect(others).toContain('tauri.conf.json');
    for (const other of others) expect(resources(other)).toEqual([]);
  });

  it('finds the encoder in a build by its own WebAssembly, and only where it is', () => {
    const worker = readFileSync(join(aacEncoderPackage(), 'dist', 'bundles', AAC_WORKER), 'latin1');
    const fingerprint = workerFingerprint(worker);
    expect(fingerprint).toHaveLength(200);
    expect(worker.split(fingerprint)).toHaveLength(2); // once in the worker
    const browser = build(false);
    expect(checkBuild(browser, 'present').ok).toBe(true);
    expect(checkBuild(browser, 'absent')).toMatchObject({
      ok: false,
      found: ['aac-encoder/mediabunny-aac-encoder.worker.js'],
    });
    // An app's build: nothing, so it passes "absent" and fails "present", never by accident.
    const app = build(true);
    expect(checkBuild(app, 'absent').ok).toBe(true);
    expect(checkBuild(app, 'present').ok).toBe(false);
  });
});
