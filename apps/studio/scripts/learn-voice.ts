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
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type * as SpeechModule from '@storystage/speech';
import type * as Recordings from '../src/learn/recordings.ts';
import { ROOT, STUDIO, openRecorder, saveMp3, served } from './recorder.ts';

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

const RECORDINGS = '/src/learn/recordings.ts';
const speechPackage = served('packages/speech/src/index.ts');

const recorder = await openRecorder(args);
let exitCode = 0;
try {
  const { inPage } = recorder;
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
      saveMp3(fileOf(p), made);
      console.log(
        `${++n}/${missing.length} ${p.accent} ${p.key} (${Date.now() - t0} ms): ${p.piece}`,
      );
    }
  }
} finally {
  await recorder.close();
}
process.exit(exitCode);
