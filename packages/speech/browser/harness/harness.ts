/**
 * The dictation harness for the browser test (not shipped). `?run=clip` dictates a recorded
 * clip through the real path: dictation, the whisper worker and whisper.cpp itself, with only
 * the microphone replaced by the clip; `&threads=1` limits whisper to one thread. `?run=page`
 * runs whisper.cpp on the page instead, as spike 1.3 did, for diagnosis by hand. `?run=speak`
 * speaks four lines with Kokoro (speak line) and has whisper hear them; `&only=sound` stops
 * before whisper, reporting each line's sound (for a machine without the whisper build).
 * `?run=microphone` opens the browser's microphone (a fake device in CI) through the real
 * worklet. `?run=windows` is the window trial: Kokoro speaks learners' requests in children's and
 * adults' voices, and the trial whisper build (`trial/whisper.js`, WHISPER_AUDIO_CTX=1) hears
 * each with whisper's 30 s window and with one sized to the take. The result goes on
 * `window.harnessResult`.
 */
import type { SpeechModels } from '@storystage/host';
import { createDictation, type Microphone } from '../../src/dictation.ts';
import { browserMicrophone, defaultMicrophoneBrowser } from '../../src/microphone.ts';
import { KokoroEngine } from '../../src/speak-line/kokoro-engine.ts';
import { downloadKokoro, kokoroToDownload } from '../../src/speak-line/kokoro-files.ts';
import { LineCache, lineSeconds } from '../../src/speak-line/lines.ts';
import { castVoices, switchAccent, voiceFor } from '../../src/speak-line/presets.ts';
import { WhisperCore, type WhisperModule } from '../../src/whisper-core.ts';
import { APP_HEARING, whisperRecogniser } from '../../src/worker-recogniser.ts';

const params = new URLSearchParams(location.search);
const out = document.getElementById('out')!;
const stages: string[] = [];
const stage = (s: string) => {
  stages.push(`${Math.round(performance.now())} ms: ${s}`);
  (window as unknown as { harnessStages: string[] }).harnessStages = stages;
  console.log(s);
};
const finish = (result: unknown) => {
  (window as unknown as { harnessResult: unknown }).harnessResult = result;
  out.textContent = JSON.stringify(result);
};
const script = new URL('/whisper.js', location.href).href;

async function assets() {
  stage(`isolated: ${String(crossOriginIsolated)}`);
  const model = await (await fetch('/model.bin')).arrayBuffer();
  stage(`model fetched, ${model.byteLength} bytes`);
  const decoded = await new AudioContext().decodeAudioData(
    await (await fetch('/jfk.wav')).arrayBuffer(),
  );
  return { model, decoded };
}

async function clip() {
  const { model, decoded } = await assets();
  const channels = Array.from({ length: decoded.numberOfChannels }, (_, i) =>
    decoded.getChannelData(i),
  );
  // The clip stands in for the microphone, in blocks of 128 as a worklet gives them.
  const microphone: Microphone = {
    open: async (onSamples) => {
      for (let at = 0; at < decoded.length; at += 128)
        onSamples(
          channels.map((c) => c.slice(at, at + 128)),
          decoded.sampleRate,
        );
    },
    close: () => {},
  };
  const threads = Number(params.get('threads')) || undefined;
  const speech = { load: async () => model.slice(0) } as unknown as SpeechModels;
  const dictation = createDictation(speech, {
    microphone,
    // As the apps hear (APP_HEARING), so CI dictates with what ships.
    recogniser: whisperRecogniser({
      script,
      ...APP_HEARING,
      ...(threads ? { threads } : {}),
      onLog: (line) => stage(`worker: ${line}`),
    }),
  })!;
  const started = performance.now();
  await dictation.start();
  stage('listened');
  const { text } = await dictation.stop();
  stage('heard');
  return { text, ms: Math.round(performance.now() - started), rate: decoded.sampleRate };
}

/** whisper.cpp on the page, as spike 1.3 ran it, with the same core and the same build. */
async function pageWhisper(model: ArrayBuffer): Promise<WhisperCore> {
  let core: WhisperCore | null = null;
  const module = await new Promise<WhisperModule>((resolve, reject) => {
    const Module: Record<string, unknown> = {
      print: (line: string) => {
        stage(`page: ${line}`);
        core?.print(line);
      },
      printErr: (line: string) => {
        stage(`page: ${line}`);
        core?.print(line);
      },
      mainScriptUrlOrBlob: script,
      onRuntimeInitialized: () => resolve(Module as unknown as WhisperModule),
    };
    (window as unknown as { Module: unknown }).Module = Module;
    const tag = document.createElement('script');
    tag.src = script;
    tag.onerror = () => reject(new Error('whisper.js did not load'));
    document.body.append(tag);
  });
  core = new WhisperCore(module, 4, (line) => stage(`page: ${line}`));
  core.load(new Uint8Array(model));
  return core;
}

async function page() {
  const { model, decoded } = await assets();
  const core = await pageWhisper(model);
  const started = performance.now();
  const text = await core.transcribe(decoded.getChannelData(0).slice(), decoded.sampleRate);
  return { text, ms: Math.round(performance.now() - started) };
}

async function microphone() {
  const browser = defaultMicrophoneBrowser();
  if (!browser) return { error: 'no browser microphone' };
  const mic = browserMicrophone(browser);
  let blocks = 0;
  let rate = 0;
  await mic.open((channels, sampleRate) => {
    blocks += 1;
    rate = sampleRate;
    void channels;
  });
  await new Promise((resolve) => setTimeout(resolve, 1000));
  mic.close();
  const after = blocks;
  await new Promise((resolve) => setTimeout(resolve, 300));
  return { blocks, rate, afterClose: blocks - after };
}

window.addEventListener('error', (e) =>
  stage(`error: ${e.message} at ${e.filename}:${e.lineno}:${e.colno}`),
);
window.addEventListener('unhandledrejection', (e) => stage(`unhandled: ${String(e.reason)}`));

/**
 * Speak line (spec 06, section 4): Kokoro in the real worker speaks four lines through the line
 * cache, each character's voice from `castVoices`, in British and then American English; then
 * whisper, on the page, hears every one.
 */
async function speak() {
  const places = {
    assets: new URL('/kokoro/', location.href).href,
    wasm: new URL('/ort/', location.href).href,
  };
  // The browser version's one download (spec 06, 4.6), so the worker then reads the kept copy.
  const downloadBytes = await kokoroToDownload(places);
  let shown = -1;
  await downloadKokoro(places, {
    onProgress: (done, total) => {
      const tenth = Math.floor((10 * done) / total);
      if (tenth !== shown) stage(`download: ${(shown = tenth) * 10}%`);
    },
  });
  const leftBytes = await kokoroToDownload(places);
  stage(`downloaded ${downloadBytes} bytes; ${leftBytes} left`);
  const threads = Number(params.get('threads')) || undefined;
  const engine = new KokoroEngine(places, {
    ...(threads ? { threads } : {}),
    onLog: (line) => stage(`kokoro: ${line}`),
  });
  const loadMs = await engine.load();
  stage(`kokoro loaded in ${loadMs} ms`);
  const cast = castVoices([
    { id: 'child', storyClass: 'Biped' },
    { id: 'teacher', storyClass: 'Biped' },
    { id: 'owl', storyClass: 'Flyer' },
    { id: 'sister', storyClass: 'Biped', preset: 'girl' },
  ]);
  const texts = [
    'Here is the key.',
    'Thank you, Mr Fox.',
    'We had a lovely picnic by the river.',
    'Can you help me find my little brother?',
  ];
  const lines = [...cast.values()].flatMap((voice, i) =>
    (['british', 'american'] as const).map((accent) => ({
      text: texts[i]!,
      voice: switchAccent(voice, accent),
      seconds: lineSeconds(texts[i]!),
    })),
  );
  const cache = new LineCache(engine);
  const started = performance.now();
  await cache.prepare(lines);
  const prepareMs = Math.round(performance.now() - started);
  stage(`${cache.size} lines prepared in ${prepareMs} ms`);
  // Each line's sound before whisper, so a bad one shows even where whisper isn't built.
  for (const line of lines) {
    const s = cache.get(line);
    const bad = s ? s.filter((x) => !Number.isFinite(x)).length : -1;
    stage(
      `${line.voice.accent} ${line.voice.preset}: ${s ? s.length : 'none'} samples, ${bad} not finite`,
    );
  }
  if (params.get('only') === 'sound')
    return { downloadBytes, leftBytes, prepareMs, sounds: lines.length };
  const whisper = await pageWhisper(await (await fetch('/model.bin')).arrayBuffer());
  const heard = [];
  for (const line of lines) {
    const sound = cache.get(line)!;
    heard.push({
      text: line.text,
      preset: line.voice.preset,
      base: line.voice.base,
      accent: line.voice.accent,
      seconds: line.seconds,
      soundSeconds: Math.round((sound.length / engine.sampleRate) * 100) / 100,
      peak: Math.round(Math.max(...sound.map(Math.abs)) * 100) / 100,
      heard: await whisper.transcribe(sound.slice(), engine.sampleRate),
    });
  }
  engine.dispose();
  return { downloadBytes, leftBytes, loadMs, prepareMs, lines: heard };
}

/**
 * Requests as learners say them to Talk to type: long and short, and single words. The owner's
 * Chromebook took 15.4 s then 5.9 s for a 3.7 s request with whisper's 30 s window (23 Dec 2026);
 * a window sized to the take was four times faster on a PC (S1), so this checks what it costs in
 * words before anything changes in the apps.
 */
const REQUESTS = [
  'Make the cat walk to the tree and then wave.',
  'Jump.',
  'Go left.',
  'Make it rain.',
  'Turn around.',
  'Stop.',
  'The dragon breathes fire on the castle.',
  'Can the owl fly over the house?',
  'Put the princess next to the horse.',
  'Make the robot dance three times.',
  'Zoom in on the boat.',
  'The boy says hello to his grandma.',
  'Move the car forward two metres.',
  'Make it snow at night, and the fox runs into the forest.',
  // Longer ones, of about 8 to 25 s, where a 10 s floor makes no difference (S1, 24 Dec).
  'First the dragon flies over the castle, then it lands on the tower and breathes fire, and the princess runs away into the woods.',
  'Make the cat walk slowly to the tree, then climb up it, sit on a branch and look down at the dog, who barks three times.',
  'Can you make it rain in the second scene, and then make the sun come out, and a rainbow, and the frog jumps into the pond?',
  'I want the robot to say hello to the girl, and then she says hello back, and they both dance together in the middle of the stage until the music stops.',
  'Put the boat on the water near the island, and make the pirate stand at the front, and then the camera zooms in on his face when he shouts land ahoy.',
  'When the owl hoots, the fox should hide behind the big rock, and the rabbit runs back to its home under the tree, and then it gets dark and the stars come out.',
  'Make the knight ride the horse across the bridge and stop at the gate, then he knocks on the door twice and waits, and the old man opens it and says who is there.',
  'Um, can you, um, make the bird fly up really high and then come back down and land on the roof of the house, and then, um, make it sing a song.',
  'Okay so in my story the boy finds a key in the garden, and he goes inside the house and up the stairs, and he opens the old box in the attic, and inside there is a map, and then he shows the map to his grandma, and she says that she has seen it before, a long time ago, when she was a girl.',
];

/** Children's voices first, as Talk to type mostly hears them; then a woman's and a man's. */
const TRIAL_VOICES = [
  voiceFor('girl', 'british', 0),
  voiceFor('boy', 'british', 0),
  voiceFor('woman', 'british', 0),
  voiceFor('man', 'american', 0),
];

async function windows() {
  const places = {
    assets: new URL('/kokoro/', location.href).href,
    wasm: new URL('/ort/', location.href).href,
  };
  await downloadKokoro(places);
  const engine = new KokoroEngine(places, { onLog: (line) => stage(`kokoro: ${line}`) });
  await engine.load();
  const lines = TRIAL_VOICES.flatMap((voice) =>
    REQUESTS.map((text) => ({ text, voice, seconds: lineSeconds(text) })),
  );
  const cache = new LineCache(engine);
  const failed = await cache.prepare(lines);
  stage(`${cache.size} lines prepared, ${failed.length} failed`);
  const { model, decoded } = await assets();
  const takes = [
    ...lines.flatMap((line) => {
      const sound = cache.get(line);
      return sound
        ? [
            {
              text: line.text,
              voice: `${line.voice.preset} ${line.voice.accent}`,
              sound,
              rate: engine.sampleRate,
            },
          ]
        : [];
    }),
    {
      text: 'And so my fellow Americans, ask not what your country can do for you, ask what you can do for your country.',
      voice: 'JFK, recorded',
      sound: decoded.getChannelData(0),
      rate: decoded.sampleRate,
    },
    // Nothing said: whisper should give nothing, not words it made up.
    { text: '', voice: 'silence, 2 s', sound: new Float32Array(32_000), rate: 16_000 },
  ];
  engine.dispose();
  const trial = new URL('/trial/whisper.js', location.href).href;
  type Heard = { words: string; ms: number; fallbacks: number; passes: number | null };
  const heard: Record<string, Heard[]> = {};
  // Whisper's 30 s window; one sized to the take with a 10 s floor (the owner's choice, from the
  // first runs, where windows under 10 s sometimes took 30 to 51 s); and that with whisper's
  // temperature fallback off (one temperature for each pass), as a guard against runaway decoding.
  const WINDOWS = {
    full: {},
    floor10: { fitWindow: true, windowFloor: 10 },
    noFallback: { fitWindow: true, windowFloor: 10, fallback: false },
  } as const;
  for (const [name, hearing] of Object.entries(WINDOWS)) {
    // whisper_reset_timings leaves the fallbacks, so they count from the worker's start; the
    // encoder's runs are reset for each take, and count its passes.
    let fallbacks = 0;
    let passes: number | null;
    const recogniser = await whisperRecogniser({
      script: trial,
      ...hearing,
      onLog: (line) => {
        if (line.startsWith('window:') || line.startsWith('fallback:')) stage(`${name}: ${line}`);
        // whisper_print_timings: "fallbacks =   0 p /   0 h" (logprob and entropy failures).
        const failed = /fallbacks =\s*(\d+) p \/\s*(\d+) h/.exec(line);
        if (failed) fallbacks = Number(failed[1]) + Number(failed[2]);
        const encoded = /encode time =\s*[\d.]+ ms \/\s*(\d+) runs/.exec(line);
        if (encoded) passes = Number(encoded[1]);
      },
    })(model.slice(0));
    // One take first, so the slow first take (the optimising compile) isn't in the times.
    await recogniser.transcribe(new Float32Array(16_000), 16_000);
    const list: Heard[] = (heard[name] = []);
    for (const take of takes) {
      const before = fallbacks;
      passes = null;
      const started = performance.now();
      const words = await recogniser.transcribe(take.sound.slice(), take.rate);
      const ms = Math.round(performance.now() - started);
      list.push({ words, ms, fallbacks: fallbacks - before, passes });
      stage(`${name} ${take.voice} (${Math.round(performance.now() - started)} ms): ${words}`);
    }
    recogniser.end();
  }
  return {
    takes: takes.map((take, i) => ({
      text: take.text,
      voice: take.voice,
      seconds: Math.round((take.sound.length / take.rate) * 10) / 10,
      full: heard['full']![i]!,
      floor10: heard['floor10']![i]!,
      noFallback: heard['noFallback']![i]!,
    })),
  };
}

const which = params.get('run');
const run =
  which === 'page'
    ? page
    : which === 'microphone'
      ? microphone
      : which === 'speak'
        ? speak
        : which === 'windows'
          ? windows
          : clip;
run().then(finish, (error: unknown) =>
  finish({ error: String((error as { code?: string }).code ?? error) }),
);
