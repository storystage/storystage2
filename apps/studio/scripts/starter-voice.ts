/**
 * `pnpm starters:voice`: records the story starters' speak lines ahead, each in its character's
 * voice (the owner and S1, 1 Jan 2027; spec 06 section 4.6), so a browser says them at once, with no
 * voices to download. Each is kept as `apps/studio/src/speech/recorded/<key>.mp3`, found by its
 * words and its voice; `recorded/README.md` says more.
 *
 * It runs Kokoro in a browser, as the app does, on the studio's own server. Only lines not recorded
 * yet are made, and recordings no line needs any more are removed. Run it after changing a
 * starter's words or voices, and after a change to how the voices say things, when the lines it
 * changes must be deleted first: a recording's name doesn't know of that.
 *
 *   pnpm starters:voice [--speech <folder>] [--channel msedge] [--cache <folder>] [--check]
 *     [--list <file>] [--film <id>]
 *
 * `--list` only writes the lines as JSON, with their voices, lengths and recordings' names, for
 * checking them before they're recorded. `--film` records one starter's lines only. The other
 * options are `learn-voice.ts`'s.
 */
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import type * as ProductionModule from '@storystage/production';
import type * as SpeechModule from '@storystage/speech';
import type * as Keys from '../src/speech/recordingKey.ts';
import type * as Voices from '../src/speech/voices.ts';
import { STUDIO, openRecorder, saveMp3, served } from './recorder.ts';

const STARTERS = join(STUDIO, 'public/starters');
const RECORDED = join(STUDIO, 'src/speech/recorded');
const MODULES = {
  speech: served('packages/speech/src/index.ts'),
  production: served('packages/production/src/index.ts'),
  voices: '/src/speech/voices.ts',
  keys: '/src/speech/recordingKey.ts',
};

const { values: args } = parseArgs({
  options: {
    speech: { type: 'string' },
    channel: { type: 'string' },
    cache: { type: 'string' },
    check: { type: 'boolean', default: false },
    list: { type: 'string' },
    film: { type: 'string' },
  },
});

const films = readdirSync(STARTERS)
  .filter((f) => f.endsWith('.storystage'))
  .sort()
  .map((name) => ({ name, bytes: readFileSync(join(STARTERS, name)).toString('base64') }));
const fileOf = (key: string) => join(RECORDED, `${key}.mp3`);

const recorder = await openRecorder(args);
let exitCode = 0;
try {
  const lines = await recorder.inPage(
    async ({ films, modules }) => {
      const p = (await import(modules.production)) as typeof ProductionModule;
      const v = (await import(modules.voices)) as typeof Voices;
      const k = (await import(modules.keys)) as typeof Keys;
      const all = films.flatMap(({ name, bytes }) => {
        const opened = p.openProduction(Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0)));
        if (opened.status !== 'ok') throw new Error(`${name}: ${opened.status}`);
        return v
          .filmLines(opened.production)
          .map((line) => ({ name, ...line, key: k.recordingKey(line.text, line.voice) }));
      });
      // Two lines with the same words in the same voice share a recording.
      return [...new Map(all.map((l) => [l.key, l])).values()];
    },
    { films, modules: MODULES },
  );
  const wanted = new Set(lines.map((l) => `${l.key}.mp3`));
  const missing = lines.filter(
    (l) => !existsSync(fileOf(l.key)) && (!args.film || l.name === `${args.film}.storystage`),
  );
  const unneeded = existsSync(RECORDED)
    ? readdirSync(RECORDED).filter((f) => f.endsWith('.mp3') && !wanted.has(f))
    : [];
  console.log(
    `${lines.length} lines: ${missing.length} not recorded, ${unneeded.length} recordings not needed.`,
  );
  if (args.list) writeFileSync(args.list, `${JSON.stringify(lines, null, 2)}\n`);
  else if (args.check) {
    for (const l of missing) console.log(`not recorded (${l.name}): ${l.text}`);
    for (const f of unneeded) console.log(`not needed: ${f}`);
    if (missing.length || unneeded.length) exitCode = 1;
  } else {
    for (const f of unneeded) rmSync(join(RECORDED, f));
    for (const [n, line] of missing.entries()) {
      const t0 = Date.now();
      const made = await recorder.inPage(
        async ({ text, voice, modules }) => {
          const m = (await import(modules.speech)) as typeof SpeechModule;
          const w = window as unknown as { kokoro?: InstanceType<typeof m.KokoroEngine> };
          w.kokoro ??= new m.KokoroEngine({ assets: '/speech/kokoro/', wasm: '/speech/ort/' });
          // As `makeLine` makes it, but not fitted to its time, which may change.
          const plain = await w.kokoro.speak(text, voice);
          const samples = m.changeVoice(plain, w.kokoro.sampleRate, voice);
          const pcm = Int16Array.from(samples, (s) =>
            Math.max(-32768, Math.min(32767, Math.round(s * 32767))),
          );
          const bytes = new Uint8Array(pcm.buffer);
          let binary = '';
          for (let i = 0; i < bytes.length; i += 0x8000)
            binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
          return { pcm: btoa(binary), rate: w.kokoro.sampleRate };
        },
        { text: line.text, voice: line.voice, modules: MODULES },
      );
      saveMp3(fileOf(line.key), made);
      console.log(
        `${n + 1}/${missing.length} ${line.key} (${Date.now() - t0} ms) ${line.voice.preset}: ${line.text}`,
      );
    }
  }
} finally {
  await recorder.close();
}
process.exit(exitCode);
