/**
 * `pnpm learn:voice`: records Learn's words ahead in StoryStage's own voice (the owner's choice of
 * 30 Nov 2026; `apps/studio/src/learn/recordings.ts`). Kokoro takes about twice as long as the
 * speech to make it, too long for a learner to wait, so each piece Learn reads (each step's words,
 * each film's last words, each tip) is made once here, in each accent, and kept as an MP3 in
 * `apps/studio/src/learn/voice/<accent>/<key>.mp3`.
 *
 * It runs the studio's own Vite server and Kokoro in a browser, the same engine and voice as the
 * app (`learnVoice`: the woman's voice at 0.85), and ffmpeg makes the MP3s. Only pieces not recorded yet
 * are made, and recordings no piece names any more are removed. Run it after D changes Learn's
 * words; until then, changed words are made live or read in the browser's voice.
 *
 *   pnpm learn:voice [--speech <folder>] [--channel msedge] [--cache <folder>] [--check]
 *
 * - `--speech`: Kokoro's files (`pnpm speech:fetch` makes `.speech/`, the default).
 * - `--channel`: the browser Playwright starts (`msedge`, `chrome`); its own Chromium by default.
 * - `--cache`: Vite's cache folder (outside a synced folder, which locks it).
 * - `--check`: lists the pieces not recorded and the recordings not needed, and changes nothing;
 *   it exits 1 if there are any.
 */
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import type * as SpeechModule from '@storystage/speech';
import { createServer } from 'vite';
import { shippedSpeech } from '../build/speech.ts';
import type * as Recordings from '../src/learn/recordings.ts';

const ROOT = resolve(import.meta.dirname, '../../..');
const STUDIO = resolve(ROOT, 'apps/studio');
const LEARN = resolve(ROOT, 'docs/learn');
const VOICE = resolve(STUDIO, 'src/learn/voice');
const ACCENTS = ['british', 'american'] as const;

const { values: args } = parseArgs({
  options: {
    speech: { type: 'string' },
    channel: { type: 'string' },
    cache: { type: 'string' },
    check: { type: 'boolean', default: false },
  },
});

/** Every text Learn reads aloud: each film's intro, its steps' words and hints, its last words, and the tips. */
function learnTexts(): string[] {
  const texts: string[] = [];
  for (const file of readdirSync(LEARN)
    .filter((f) => f.endsWith('.json'))
    .sort()) {
    const json: unknown = JSON.parse(readFileSync(join(LEARN, file), 'utf8'));
    if (Array.isArray(json)) for (const tip of json as { say: string }[]) texts.push(tip.say);
    else {
      const film = json as {
        intro: string;
        steps: { say: string; notYet: string }[];
        done?: string;
      };
      // What the step card shows and Read aloud reads (`learn/reading.ts`).
      texts.push(film.intro);
      for (const step of film.steps) texts.push(step.say, step.notYet);
      if (film.done) texts.push(film.done);
    }
  }
  const strings = JSON.parse(
    readFileSync(join(STUDIO, 'src/strings/en-GB.json'), 'utf8'),
  ) as Record<string, string>;
  for (const key of ['learn.finished', 'learn.notShown', 'learn.rolledUp'])
    texts.push(strings[key]!);
  return texts;
}

interface Piece {
  readonly accent: string;
  readonly piece: string;
  readonly key: string;
}

const fileOf = (p: Piece) => join(VOICE, p.accent, `${p.key}.mp3`);

/** A 16-bit mono WAV of the samples, for ffmpeg. */
function wav(samples: Int16Array, rate: number): Buffer {
  const data = Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength);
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

const RECORDINGS = '/src/learn/recordings.ts';
const speechPackage = `/@fs/${resolve(ROOT, 'packages/speech/src/index.ts').replaceAll('\\', '/')}`;

const server = await createServer({
  configFile: join(STUDIO, 'vite.config.ts'),
  root: STUDIO,
  ...(args.cache ? { cacheDir: args.cache } : {}),
  // Kokoro's files from --speech; the studio's own plugin passes on what it hasn't got.
  plugins: args.speech ? [shippedSpeech(resolve(args.speech))] : [],
  server: { port: 4199, strictPort: false },
  logLevel: 'warn',
});
await server.listen();
const browser = await chromium.launch(args.channel ? { channel: args.channel } : {});
let exitCode = 0;
try {
  const page = await browser.newPage();
  // A plain page on the server, not the studio: modules are imported from it.
  const blank = new URL('src/learn/recordings.ts', server.resolvedUrls!.local[0]!).href;
  await page.goto(blank);
  /**
   * Runs `fn` in the page, again if Vite reloads it as it optimises the speech package's
   * dependencies the first time they're imported.
   */
  const inPage = async <A, R>(fn: (arg: A) => Promise<R>, arg: A): Promise<R> => {
    for (let tries = 1; ; tries++) {
      try {
        // Playwright passes the argument across as JSON: plain values only, as here.
        return (await page.evaluate(fn as (a: unknown) => Promise<unknown>, arg as unknown)) as R;
      } catch (e) {
        if (tries >= 4 || !/context was destroyed|navigat/i.test(String(e))) throw e;
        await page.waitForLoadState('load').catch(() => {});
        if (page.url() !== blank) await page.goto(blank);
      }
    }
  };
  const pieces = await inPage(
    async ({ texts, accents, speech, recordings }) => {
      const m = (await import(speech)) as typeof SpeechModule;
      const r = (await import(recordings)) as typeof Recordings;
      const all = [...new Set(texts.flatMap((t) => m.speakable(t)))];
      return accents.flatMap((accent) => {
        const voice = r.learnVoice(m.voiceFor('woman', accent, 0));
        return all.map((piece) => ({ accent, piece, key: r.recordingKey(piece, voice) }));
      });
    },
    {
      texts: learnTexts(),
      accents: [...ACCENTS],
      speech: speechPackage,
      recordings: RECORDINGS,
    },
  );
  const wanted = new Set(pieces.map(fileOf));
  const missing = pieces.filter((p) => !existsSync(fileOf(p)));
  const unneeded = ACCENTS.flatMap((a) =>
    existsSync(join(VOICE, a))
      ? readdirSync(join(VOICE, a))
          .map((f) => join(VOICE, a, f))
          .filter((f) => !wanted.has(f))
      : [],
  );
  console.log(
    `${pieces.length} pieces in ${ACCENTS.length} accents: ${missing.length} not recorded, ${unneeded.length} recordings not needed.`,
  );
  if (args.check) {
    for (const p of missing) console.log(`not recorded (${p.accent}): ${p.piece}`);
    for (const f of unneeded) console.log(`not needed: ${f}`);
    if (missing.length || unneeded.length) exitCode = 1;
  } else {
    for (const f of unneeded) rmSync(f);
    const work = mkdtempSync(join(tmpdir(), 'learn-voice-'));
    let n = 0;
    for (const p of missing) {
      const t0 = Date.now();
      const made = await inPage(
        async ({ piece, accent, speech, recordings }) => {
          const m = (await import(speech)) as typeof SpeechModule;
          const r = (await import(recordings)) as typeof Recordings;
          const w = window as unknown as { kokoro?: InstanceType<typeof m.KokoroEngine> };
          w.kokoro ??= new m.KokoroEngine({ assets: '/speech/kokoro/', wasm: '/speech/ort/' });
          const voice = r.learnVoice(m.voiceFor('woman', accent as 'british', 0));
          const plain = await w.kokoro.speak(piece, voice);
          const samples = m.changeVoice(plain, w.kokoro.sampleRate, voice);
          const pcm = new Int16Array(samples.length);
          for (let i = 0; i < samples.length; i++)
            pcm[i] = Math.max(-32768, Math.min(32767, Math.round(samples[i]! * 32767)));
          let text = '';
          const bytes = new Uint8Array(pcm.buffer);
          for (let i = 0; i < bytes.length; i += 0x8000)
            text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
          return { pcm: btoa(text), rate: w.kokoro.sampleRate };
        },
        { piece: p.piece, accent: p.accent, speech: speechPackage, recordings: RECORDINGS },
      );
      const raw = Buffer.from(made.pcm, 'base64');
      const input = join(work, 'piece.wav');
      writeFileSync(
        input,
        wav(new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2), made.rate),
      );
      mkdirSync(join(VOICE, p.accent), { recursive: true });
      const ffmpeg = spawnSync(
        'ffmpeg',
        [
          '-y',
          '-loglevel',
          'error',
          '-i',
          input,
          '-ac',
          '1',
          '-c:a',
          'libmp3lame',
          '-b:a',
          '48k',
          '-map_metadata',
          '-1',
          '-fflags',
          '+bitexact',
          '-flags:a',
          '+bitexact',
          fileOf(p),
        ],
        { stdio: 'inherit' },
      );
      if (ffmpeg.status !== 0) throw new Error(`ffmpeg failed for: ${p.piece}`);
      console.log(
        `${++n}/${missing.length} ${p.accent} ${p.key} (${Date.now() - t0} ms): ${p.piece}`,
      );
    }
    rmSync(work, { recursive: true, force: true });
  }
} finally {
  await browser.close();
  await server.close();
}
process.exit(exitCode);
