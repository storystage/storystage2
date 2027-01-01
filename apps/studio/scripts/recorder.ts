/**
 * What `learn-voice.ts` and `starter-voice.ts` share: the studio's own Vite server with a page open
 * on it, so Kokoro runs as it does in the app, and ffmpeg to make each MP3.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { shippedSpeech } from '../build/speech.ts';

export const ROOT = resolve(import.meta.dirname, '../../..');
export const STUDIO = resolve(ROOT, 'apps/studio');

/** Where the page imports a workspace file from. */
export const served = (file: string) => `/@fs/${resolve(ROOT, file).replaceAll('\\', '/')}`;

/** One recording as the page gives it: 16-bit mono samples in base64, as plain values cross. */
export interface Made {
  readonly pcm: string;
  readonly rate: number;
}

/** A 16-bit mono WAV of the samples, for ffmpeg. */
function wav(data: Buffer, rate: number): Buffer {
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

/** Saves a recording as a small MP3, the same bytes for the same sound. */
export function saveMp3(file: string, { pcm, rate }: Made): void {
  const work = mkdtempSync(join(tmpdir(), 'recorder-'));
  try {
    const input = join(work, 'piece.wav');
    writeFileSync(input, wav(Buffer.from(pcm, 'base64'), rate));
    mkdirSync(dirname(file), { recursive: true });
    const exact = ['-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact'];
    const args = ['-ac', '1', '-c:a', 'libmp3lame', '-b:a', '48k', ...exact, file];
    const ffmpeg = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', input, ...args], {
      stdio: 'inherit',
    });
    if (ffmpeg.status !== 0) throw new Error(`ffmpeg failed for ${file}`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

export interface RecorderOptions {
  /** Kokoro's files (`pnpm speech:fetch` makes `.speech/`, the default). */
  readonly speech?: string;
  /** The browser Playwright starts (`msedge`, `chrome`); its own Chromium by default. */
  readonly channel?: string;
  /** Vite's cache folder (outside a synced folder, which locks it). */
  readonly cache?: string;
}

export interface Recorder {
  /** Runs `fn` in the page. Only plain values cross, both ways. */
  inPage<A, R>(fn: (arg: A) => Promise<R>, arg: A): Promise<R>;
  close(): Promise<void>;
}

export async function openRecorder({ speech, channel, cache }: RecorderOptions): Promise<Recorder> {
  const server = await createServer({
    configFile: join(STUDIO, 'vite.config.ts'),
    root: STUDIO,
    ...(cache ? { cacheDir: cache } : {}),
    // Kokoro's files from `speech`; the studio's own plugin passes on what it hasn't got.
    plugins: speech ? [shippedSpeech(resolve(speech))] : [],
    server: { port: 4199, strictPort: false },
    logLevel: 'warn',
  });
  await server.listen();
  const browser = await chromium.launch(channel ? { channel } : {});
  const page = await browser.newPage();
  // A plain page on the server, not the studio: modules are imported from it.
  const blank = new URL('src/speech/recordingKey.ts', server.resolvedUrls!.local[0]!).href;
  await page.goto(blank);
  return {
    // Again if Vite reloads the page as it optimises the speech package's dependencies, the first
    // time they're imported.
    async inPage<A, R>(fn: (arg: A) => Promise<R>, arg: A): Promise<R> {
      for (let tries = 1; ; tries++) {
        try {
          return (await page.evaluate(fn as (a: unknown) => Promise<unknown>, arg as unknown)) as R;
        } catch (e) {
          if (tries >= 4 || !/context was destroyed|navigat/i.test(String(e))) throw e;
          await page.waitForLoadState('load').catch(() => {});
          if (page.url() !== blank) await page.goto(blank);
        }
      }
    },
    async close() {
      await browser.close();
      await server.close();
    },
  };
}
