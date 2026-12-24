/**
 * Dictation in a real browser (spec 06, section 5): whisper.cpp built from pinned sources, in
 * the real worker, hearing a recorded clip; and the browser's microphone through the real
 * worklet. And speak line: Kokoro speaking through the real worker, heard by whisper. Run by
 * `.github/workflows/speech.yml`, which builds whisper and fetches Kokoro's files first.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/** Word error rate: how many words were wrong, as a share of what was said. */
function wordErrorRate(said: string, heard: string): number {
  const words = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9' ]+/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
  const a = words(said);
  const b = words(heard);
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i]![j] = Math.min(
        d[i - 1]![j]! + 1,
        d[i]![j - 1]! + 1,
        d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
  return d[a.length]![b.length]! / Math.max(1, a.length);
}

const KENNEDY =
  'And so my fellow Americans, ask not what your country can do for you, ask what you can do for your country.';

async function resultOf(page: Page, run: string, timeout = 90_000) {
  page.on('console', (m) => console.log(`page ${m.type()}: ${m.text()}`));
  page.on('worker', (worker) =>
    worker.on('console', (m) => console.log(`worker ${m.type()}: ${m.text()}`)),
  );
  page.on('pageerror', (error) => console.log('page error:', error.stack ?? error.message));
  await page.goto(`/?run=${run}`);
  try {
    const handle = await page.waitForFunction(
      () => (window as unknown as { harnessResult?: unknown }).harnessResult,
      undefined,
      { timeout },
    );
    return (await handle.jsonValue()) as Record<string, unknown>;
  } finally {
    // How far it got, for a run that hangs.
    console.log(
      'stages:',
      JSON.stringify(
        await page.evaluate(
          () => (window as unknown as { harnessStages?: string[] }).harnessStages,
        ),
        null,
        2,
      ),
    );
  }
}

test('dictation hears a recorded clip through the real whisper worker', async ({ page }) => {
  test.setTimeout(300_000);
  const r = await resultOf(page, 'clip');
  mkdirSync('test-results', { recursive: true });
  writeFileSync('test-results/dictation-clip.json', JSON.stringify(r, null, 2));
  console.log(JSON.stringify(r));
  expect(r.error).toBeUndefined();
  expect(wordErrorRate(KENNEDY, String(r.text))).toBeLessThan(0.25);
  // As the apps hear (APP_HEARING): this build sized whisper's window to the 11 s clip, above the
  // 10 s floor, rather than quietly keeping its 30 s.
  const stages = await page.evaluate(
    () => (window as unknown as { harnessStages?: string[] }).harnessStages ?? [],
  );
  const sized = stages.find((s) => s.includes('worker: window: '));
  expect(sized).toMatch(/window: (\d+) of 1500 /);
  const frames = Number(/window: (\d+) of/.exec(sized!)![1]);
  expect(frames).toBeGreaterThan(500);
  expect(frames).toBeLessThan(1500);
});

test('the browser microphone passes on samples, and stops when closed', async ({ page }) => {
  test.setTimeout(60_000);
  const r = await resultOf(page, 'microphone');
  console.log(JSON.stringify(r));
  expect(r.error).toBeUndefined();
  expect(r.blocks).toBeGreaterThan(10);
  expect(r.rate).toBeGreaterThan(0);
  expect(r.afterClose).toBe(0);
});

interface Spoken {
  text: string;
  preset: string;
  accent: string;
  seconds: number;
  soundSeconds: number;
  peak: number;
  heard: string;
}

test('speak line: Kokoro speaks in the real worker, British and American, and whisper understands it', async ({
  page,
}) => {
  test.setTimeout(900_000);
  const r = await resultOf(page, 'speak', 880_000);
  mkdirSync('test-results', { recursive: true });
  writeFileSync('test-results/speak-line.json', JSON.stringify(r, null, 2));
  console.log(JSON.stringify(r, null, 2));
  expect(r.error).toBeUndefined();
  // Downloaded once (the model alone is 92 MB), then nothing left: the worker read the kept copy.
  expect(r.downloadBytes).toBeGreaterThan(90_000_000);
  expect(r.leftBytes).toBe(0);
  const lines = r.lines as Spoken[];
  expect(lines).toHaveLength(8);
  for (const l of lines) {
    const what = `${l.accent} ${l.preset}: ${l.text}`;
    // Real sound, fitted to the block's time (spec 06, 4.2).
    expect(l.peak, what).toBeGreaterThan(0.05);
    expect(l.soundSeconds, what).toBeLessThanOrEqual(l.seconds + 0.01);
    expect(l.soundSeconds, what).toBeGreaterThan(0.5);
  }
  // Understood: whisper gets most words right, across all eight.
  const wer = lines.map((l) => wordErrorRate(l.text, l.heard));
  expect(wer.reduce((a, b) => a + b, 0) / wer.length).toBeLessThan(0.2);
});

/** What the trial compares: whisper's own window, one sized with a 10 s floor, and that without its fallback. */
const WINDOWS = ['full', 'floor10', 'noFallback'] as const;
type WindowName = (typeof WINDOWS)[number];

type WindowTake = { text: string; voice: string; seconds: number } & Record<
  WindowName,
  { words: string; ms: number; fallbacks: number; passes: number | null }
>;

/** A word or phrase said again straight after itself, as in "Jump it. Jump it.": whisper looping. */
const repeats = (heard: string) => /\b(\w[\w ']*?)\b[\s.,!?]+\1\b/i.test(heard);

const mean = (xs: number[]) =>
  Math.round((xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length)) * 1000) / 1000;

// The window trial (S7, 24 Dec 2026): whisper's 30 s window against one sized to the take with a
// 10 s floor, with and without whisper's temperature fallback, on the same trial build, in
// children's and adults' voices, short takes and long. Only when the workflow is started by hand
// (WINDOW_TRIAL=1), as it takes about half an hour; it measures, and fails only on an error.
test('window trial: the words with a window sized to the take, against whisper’s 30 s', async ({
  page,
}) => {
  test.skip(!process.env['WINDOW_TRIAL'], 'only when the speech workflow is started by hand');
  test.setTimeout(4_500_000);
  const r = await resultOf(page, 'windows', 4_480_000);
  mkdirSync('test-results', { recursive: true });
  writeFileSync('test-results/window-trial.json', JSON.stringify(r, null, 2));
  expect(r.error).toBeUndefined();
  const takes = r.takes as WindowTake[];
  const spoken = takes.filter((t) => t.text !== '');
  const wer = (t: WindowTake, w: WindowName) => wordErrorRate(t.text, t[w].words);
  const of = (list: WindowTake[]) =>
    Object.fromEntries(
      WINDOWS.map((w) => [
        w,
        {
          wer: mean(list.map((t) => wer(t, w))),
          ms: mean(list.map((t) => t[w].ms)),
          slowestMs: Math.max(...list.map((t) => t[w].ms)),
          worseThanFull: list.filter((t) => wer(t, w) > wer(t, 'full')).length,
          repeats: list.filter((t) => repeats(t[w].words)).length,
          over8s: list.filter((t) => t[w].ms > 8000).length,
          fallbacks: list.reduce((n, t) => n + t[w].fallbacks, 0),
          // Takes whisper went back over: its encoder ran more than once.
          morePasses: list.filter((t) => (t[w].passes ?? 1) > 1).length,
          mostPasses: Math.max(...list.map((t) => t[w].passes ?? 1)),
        },
      ]),
    );
  const summary = {
    takes: spoken.length,
    all: of(spoken),
    // One- and two-word takes, where the first run found the trouble.
    short: of(spoken.filter((t) => t.seconds < 2)),
    // Takes over 8 s, where the 10 s floor makes no difference.
    long: of(spoken.filter((t) => t.seconds > 8)),
    byVoice: Object.fromEntries(
      [...new Set(spoken.map((t) => t.voice))].map((v) => [
        v,
        of(spoken.filter((t) => t.voice === v)),
      ]),
    ),
    silence: takes
      .filter((t) => t.text === '')
      .map((t) => Object.fromEntries(WINDOWS.map((w) => [w, t[w].words]))),
  };
  writeFileSync('test-results/window-trial-summary.json', JSON.stringify(summary, null, 2));
  console.log('window trial summary:', JSON.stringify(summary, null, 2));
});
