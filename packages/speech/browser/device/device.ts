/**
 * Talk to type on a device (not shipped): S7's real whisper path, for the reference devices.
 * S8's spike 1.3 run on the Chromebook (23 Dec 2026) took 18.7 s for its first take and 3.4 s for
 * the next, so this times each part of the shipped path: fetching the model, the worker loading
 * whisper.js and the model, and each take, with whisper's own printed times and its memory
 * (spec 06 sections 1.2 and 1.8). It uses the app's whisper worker, the published whisper.js and
 * the bundled model. What differs from the app: the native layer isn't there, so the model comes
 * from spike 1.3's copy on this site (checked against the same pin when the site is built), and
 * the page loads the model when asked instead of while the learner talks, so the times are apart.
 * Nothing is sent anywhere; the audio is zeroed once heard, as in the app.
 *
 * The owner's run (23 Dec 2026, the apps' build, a 3.7 s clip) took 15.4 s for the first take and
 * 5.9 s for the next, nearly all in whisper's encoder. S1's PC run of the trial builds (#1216)
 * found only a window sized to the take made a clear difference, and the window trial (#1231)
 * found windows under 10 s can run away. So the page offers the apps' build and the one the apps
 * would get (`scripts/build-whisper.sh`, WHISPER_AUDIO_CTX=1: the same single file, which can size
 * whisper's window and turn off its temperature fallback), with whisper's 30 s window, a window
 * sized to the take but never under 10 s (the owner's choice, 24 Dec 2026), and that without
 * whisper's temperature fallback. The apps change only once the owner's Chromebook confirms it.
 */
import { DictationError, type Recogniser } from '../../src/dictation.ts';
import { browserMicrophone, defaultMicrophoneBrowser } from '../../src/microphone.ts';
import { toMono } from '../../src/resample.ts';
import { whisperRecogniser } from '../../src/worker-recogniser.ts';
import { timedTake, wipe } from './take.ts';

const here = (path: string) => new URL(path, location.href).href;
const MODEL = here('../1.3-whisper/models/ggml-tiny.en-q5_1.bin');
const CLIPS = {
  short: here('../1.3-whisper/clips/request.wav'),
  long: here('../1.3-whisper/clips/jfk.wav'),
};
/** The apps' published build, and the trial builds the site builds beside it. */
const BUILDS = {
  apps: {
    label: "The apps' build (its WebAssembly inside whisper.js)",
    script: here('whisper.js'),
  },
  sized: {
    label: "Trial: the apps' build, able to size whisper's window",
    script: here('builds/sized/whisper.js'),
  },
} as const;
type Build = keyof typeof BUILDS;

/** How whisper hears each take: its own window, or one sized to the take (the trial build). */
const WINDOWS = {
  full: { label: "whisper's 30 s (as the apps)", hearing: {} },
  floor10: {
    label: 'sized to the take, at least 10 s (trial build)',
    hearing: { fitWindow: true, windowFloor: 10 },
  },
  noFallback: {
    label: "sized, at least 10 s, without whisper's fallback (trial build)",
    hearing: { fitWindow: true, windowFloor: 10, fallback: false },
  },
} as const;
type Window = keyof typeof WINDOWS;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const started = performance.now();
const seconds = () => ((performance.now() - started) / 1000).toFixed(2);

interface Take {
  n: number;
  what: string;
  build: Build;
  /** How whisper heard it: its 30 s window, or one sized to the take (the trial build only). */
  window: Window;
  /** whisper's temperature fallbacks in this take: each one decodes again, hotter. */
  fallbacks: number | null;
  /** whisper's passes over the take: its encoder's runs. More than one, it went back to decode the rest. */
  passes: number | null;
  audioSeconds: number;
  threads: number;
  /** From handing whisper the audio to getting its words. */
  heardMs: number | null;
  whisper: Record<string, number>;
  memoryMb: number | null;
  pageMemoryMb: number | null;
  words: string;
  error?: string;
}

const results = {
  page: 'packages/speech/browser/device',
  device: {
    userAgent: navigator.userAgent,
    cores: navigator.hardwareConcurrency,
    deviceMemoryGb: (navigator as { deviceMemory?: number }).deviceMemory ?? null,
    crossOriginIsolated,
  },
  whisperJs: null as unknown,
  loads: [] as {
    build: Build;
    window: Window;
    threads: number;
    modelBytes: number;
    fetchMs: number;
    loadMs: number;
  }[],
  takes: [] as Take[],
  steps: [] as string[],
  problem: null as string | null,
};

let whisperMemoryMb: number | null = null;
let whisperTimes: Record<string, number> = {};
/** whisper's fallbacks since the worker started: whisper_reset_timings leaves them. */
let whisperFallbacks = 0;
let whisperPasses: number | null = null;

function step(line: string): void {
  results.steps.push(`${seconds()} s: ${line}`);
  const log = $('log');
  log.textContent += `${seconds()} s: ${line}\n`;
  log.scrollTop = log.scrollHeight;
  const memory = /^memory [a-z ]+: ([\d.]+) MB$/.exec(line);
  if (memory) whisperMemoryMb = Number(memory[1]);
  const timed = /whisper_print_timings:\s+(\w+) time =\s+([\d.]+) ms/.exec(line);
  if (timed) whisperTimes[timed[1]!] = Math.round(Number(timed[2]));
  const failed = /fallbacks =\s*(\d+) p \/\s*(\d+) h/.exec(line);
  if (failed) whisperFallbacks = Number(failed[1]) + Number(failed[2]);
  const encoded = /encode time =\s*[\d.]+ ms \/\s*(\d+) runs/.exec(line);
  if (encoded) whisperPasses = Number(encoded[1]);
}

function status(text: string): void {
  $('status').textContent = text;
}

function problem(what: string, error: unknown): void {
  const code = error instanceof DictationError ? error.code : String(error);
  const last = results.steps.slice(-3).map((s) => `"${s}"`);
  const text = `${what} stopped: ${code}. The last steps reached: ${last.join(', then ')}.`;
  results.problem = text;
  const box = $('problem');
  box.hidden = false;
  box.textContent = text;
  step(`stopped: ${code}`);
  status('Stopped. See the box below, and Copy the results.');
}

window.addEventListener('error', (e) =>
  step(`page error: ${e.message} at ${e.filename}:${e.lineno}:${e.colno}`),
);
window.addEventListener('unhandledrejection', (e) => step(`unhandled: ${String(e.reason)}`));

/** The whole page's memory, the worker's included, where the browser can measure it. */
async function pageMemoryMb(): Promise<number | null> {
  const measure = (
    performance as { measureUserAgentSpecificMemory?: () => Promise<{ bytes: number }> }
  ).measureUserAgentSpecificMemory;
  if (!crossOriginIsolated || !measure) return null;
  try {
    return Math.round((await measure.call(performance)).bytes / 1048576);
  } catch {
    return null;
  }
}

// --- whisper ------------------------------------------------------------------------------------

let recogniser: Recogniser | null = null;
let loading: Promise<Recogniser> | null = null;
let busy = false;

const threadsChosen = () => Number(($('threads') as HTMLSelectElement).value);
const buildChosen = () => ($('build') as HTMLSelectElement).value as Build;
const windowChosen = () => ($('window') as HTMLSelectElement).value as Window;

function load(): Promise<Recogniser> {
  if (recogniser) return Promise.resolve(recogniser);
  loading ??= (async () => {
    const threads = threadsChosen();
    const build = buildChosen();
    const heardIn = windowChosen();
    status(`Loading whisper (${build}) with ${threads} threads…`);
    step(`build: ${BUILDS[build].label}; window: ${WINDOWS[heardIn].label}`);
    step(`fetching the model`);
    const fetchStart = performance.now();
    const reply = await fetch(MODEL);
    if (!reply.ok) throw new Error(`the model's address answered ${reply.status}`);
    const model = await reply.arrayBuffer();
    // A server that answers a missing file with a page gives a few kilobytes, not a model.
    if (model.byteLength < 1_000_000)
      throw new Error(`the model isn't on this site (${model.byteLength} bytes came back)`);
    const fetchMs = Math.round(performance.now() - fetchStart);
    step(`model fetched: ${model.byteLength} bytes in ${fetchMs} ms`);
    const modelBytes = model.byteLength;
    // A new worker's whisper counts its fallbacks from 0 again.
    whisperFallbacks = 0;
    const loadStart = performance.now();
    const made = await whisperRecogniser({
      script: BUILDS[build].script,
      threads,
      onLog: step,
      ...WINDOWS[heardIn].hearing,
    })(model);
    const loadMs = Math.round(performance.now() - loadStart);
    step(`whisper ready in ${loadMs} ms`);
    results.loads.push({ build, window: heardIn, threads, modelBytes, fetchMs, loadMs });
    recogniser = made;
    status(`Loaded: the model took ${fetchMs} ms to fetch, whisper ${loadMs} ms to load.`);
    return made;
  })().finally(() => {
    loading = null;
  });
  return loading;
}

function endWorker(): void {
  recogniser?.end();
  recogniser = null;
  step('worker ended');
  status('The worker is ended, as after 30 seconds without a take. The next take loads again.');
}

/** One take: whisper hears `audio`, and the row shows how long and how much memory. */
async function hear(what: string, audio: Float32Array, rate: number): Promise<void> {
  const take: Take = {
    n: results.takes.length + 1,
    what,
    build: buildChosen(),
    window: windowChosen(),
    fallbacks: null,
    passes: null,
    audioSeconds: Math.round((audio.length / rate) * 10) / 10,
    threads: threadsChosen(),
    heardMs: null,
    whisper: {},
    memoryMb: null,
    pageMemoryMb: null,
    words: '',
  };
  try {
    const r = await load();
    const loaded = results.loads.at(-1);
    take.threads = loaded?.threads ?? take.threads;
    take.build = loaded?.build ?? take.build;
    take.window = loaded?.window ?? take.window;
    status(`Take ${take.n}: hearing ${take.audioSeconds} s…`);
    whisperTimes = {};
    const fallbacksBefore = whisperFallbacks;
    whisperPasses = null;
    const heard = await timedTake(r, audio, rate);
    take.words = heard.words;
    take.heardMs = heard.heardMs;
    take.whisper = whisperTimes;
    take.fallbacks = whisperFallbacks - fallbacksBefore;
    take.passes = whisperPasses;
    take.memoryMb = whisperMemoryMb;
    step(`take ${take.n} heard in ${take.heardMs} ms`);
    status(`Take ${take.n} heard in ${take.heardMs} ms.`);
  } catch (error) {
    take.error = error instanceof DictationError ? error.code : String(error);
    take.memoryMb = whisperMemoryMb;
    // A fresh worker for the next take, so one failure can't spoil the next take's times.
    recogniser?.end();
    recogniser = null;
    problem(`Take ${take.n}`, error);
  } finally {
    // The worker took the audio if whisper heard it; otherwise it is still here to zero.
    wipe(audio);
  }
  results.takes.push(take);
  const row = showTake(take);
  void pageMemoryMb().then((mb) => {
    take.pageMemoryMb = mb;
    row.cells[6]!.textContent = mb === null ? 'not measured' : `${mb} MB`;
  });
}

function showTake(take: Take): HTMLTableRowElement {
  const row = ($('rows') as HTMLTableSectionElement).insertRow();
  const times = Object.entries(take.whisper)
    .filter(([name]) => ['load', 'mel', 'encode', 'decode', 'total'].includes(name))
    .map(([name, ms]) => `${name} ${ms}`)
    .join(', ');
  for (const text of [
    String(take.n),
    `${take.what} (${take.build}, ${take.window === 'full' ? '30 s window' : take.window === 'noFallback' ? 'window at least 10 s, no fallback' : 'window at least 10 s'}, ${take.threads} threads)`,
    `${take.audioSeconds} s`,
    take.heardMs === null ? 'failed' : `${take.heardMs} ms`,
    times ? `${times} ms` : '',
    take.memoryMb === null ? '' : `${take.memoryMb} MB`,
    'measuring…',
    take.error ? `(stopped: ${take.error})` : take.words,
  ])
    row.insertCell().textContent = text;
  return row;
}

async function clip(which: keyof typeof CLIPS, what: string): Promise<void> {
  step(`fetching the ${what}`);
  const context = new AudioContext();
  try {
    const decoded = await context.decodeAudioData(await (await fetch(CLIPS[which])).arrayBuffer());
    await hear(what, decoded.getChannelData(0).slice(), decoded.sampleRate);
  } finally {
    void context.close();
  }
}

/** Runs one action at a time, as the studio does. */
function action(button: string, run: () => Promise<void>): void {
  $(button).addEventListener('click', () => {
    if (busy) return;
    busy = true;
    run()
      .catch((error: unknown) => problem($(button).textContent ?? button, error))
      .finally(() => {
        busy = false;
      });
  });
}

// --- the microphone -----------------------------------------------------------------------------

const browser = defaultMicrophoneBrowser();
const microphone = browser ? browserMicrophone(browser) : null;
let chunks: Float32Array[] = [];
let rate = 0;
let listening = false;

$('talk').addEventListener('click', () => {
  const talk = $('talk');
  if (!microphone) {
    problem('Talk', new Error('this browser has no microphone for pages'));
    return;
  }
  if (!listening) {
    if (busy) return;
    busy = true;
    chunks = [];
    rate = 0;
    microphone
      .open((channels, sampleRate) => {
        chunks.push(toMono(channels));
        rate = sampleRate;
      })
      .then(() => {
        listening = true;
        talk.classList.add('listening');
        talk.textContent = 'Stop and hear';
        step('listening');
        status('Listening. Talk, then press Stop and hear.');
      })
      .catch((error: unknown) => {
        busy = false;
        problem('Talk', error);
      });
    return;
  }
  listening = false;
  microphone.close();
  talk.classList.remove('listening');
  talk.textContent = 'Talk';
  const length = chunks.reduce((n, c) => n + c.length, 0);
  const audio = new Float32Array(length);
  let at = 0;
  for (const chunk of chunks) {
    audio.set(chunk, at);
    at += chunk.length;
    chunk.fill(0);
  }
  chunks = [];
  step(`stopped listening: ${(length / Math.max(1, rate)).toFixed(1)} s at ${rate} Hz`);
  void hear('your voice', audio, rate).finally(() => {
    busy = false;
  });
});

// --- the page -----------------------------------------------------------------------------------

const cores = navigator.hardwareConcurrency || 4;
const appThreads = Math.max(1, Math.min(4, cores));
const select = $('threads') as HTMLSelectElement;
for (let n = 1; n <= Math.max(4, appThreads); n++)
  select.add(new Option(n === appThreads ? `${n} (as the app)` : String(n), String(n)));
select.value = String(appThreads);
const builds = $('build') as HTMLSelectElement;
for (const [id, { label }] of Object.entries(BUILDS)) builds.add(new Option(label, id));
const windows = $('window') as HTMLSelectElement;
for (const [id, { label }] of Object.entries(WINDOWS)) windows.add(new Option(label, id));
// A change of threads, build or window needs a fresh worker.
for (const chosen of [select, builds, $('window')])
  chosen.addEventListener('change', () => {
    if (recogniser) endWorker();
  });

action('load', async () => {
  await load();
});
action('clip', () => clip('short', 'short test clip'));
action('long', () => clip('long', 'long test clip'));
action('three', async () => {
  for (let i = 0; i < 3; i++) await clip('short', `short test clip, run ${i + 1} of 3`);
});
/**
 * The apps now, and what they would get, each from a fresh worker: the short clip three times,
 * then the long one (11 s, where the 10 s floor makes no difference) three times. Without
 * whisper's fallback is left out: in the CI trial (#1241) a 9 s take looped for 8.7 s without it.
 */
const TRIAL: readonly { build: Build; window: Window }[] = [
  { build: 'apps', window: 'full' },
  { build: 'sized', window: 'floor10' },
];
action('trial', async () => {
  for (const [i, { build, window: heardIn }] of TRIAL.entries()) {
    if (recogniser) endWorker();
    builds.value = build;
    windows.value = heardIn;
    step(`trial ${i + 1} of ${TRIAL.length}: ${build}, window ${heardIn}`);
    for (let n = 1; n <= 3; n++)
      await clip('short', `trial ${i + 1}: short test clip, run ${n} of 3`);
    for (let n = 1; n <= 3; n++)
      await clip('long', `trial ${i + 1}: long test clip, run ${n} of 3`);
  }
  status('The trial is done. Copy the results, then reload the page and run it once more.');
});
action('warm', () => hear('silent warm-up', new Float32Array(16000), 16000));
action('end', async () => endWorker());

$('copy').addEventListener('click', () => {
  const text = JSON.stringify(results, null, 1);
  const fallback = () => {
    const area = $('copied') as HTMLTextAreaElement;
    area.hidden = false;
    area.value = text;
    area.select();
    status('Select all the text in the box below and copy it.');
  };
  if (!navigator.clipboard) return fallback();
  navigator.clipboard.writeText(text).then(() => status('Copied. Paste it to S7 or S8.'), fallback);
});

void (async () => {
  try {
    results.whisperJs = await (await fetch(here('whisper/files.json'))).json();
  } catch {
    results.whisperJs = 'not listed';
  }
  const d = results.device;
  $('env').textContent =
    `Cross-origin isolated: ${d.crossOriginIsolated ? 'yes' : 'NO (whisper needs it: reload the page)'}. ` +
    `Cores: ${d.cores}. Memory: ${d.deviceMemoryGb ?? '?'} GB. Microphone: ${microphone ? 'yes' : 'no'}. ` +
    `${d.userAgent}`;
  step(`page ready; isolated ${String(d.crossOriginIsolated)}, ${d.cores} cores`);
})();
