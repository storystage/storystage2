// The whole study on this PC, one thing at a time: node all.mjs time|film [passes]
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(new URL('../../package.json', import.meta.url))(
  '@playwright/test',
);
const [what = 'time', passes = '2', only] = process.argv.slice(2);
mkdirSync('results', { recursive: true });
// What an earlier run that was stopped has already measured isn't measured again.
const key = (r) => [r.what, r.pass, r.item, r.i, r.renderer, r.quality].join();
const done = new Set(
  existsSync('results/numbers.jsonl')
    ? readFileSync('results/numbers.jsonl', 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((l) => key(JSON.parse(l)))
    : [],
);
const jobs = [];
for (const item of only
  ? only.split('+')
  : ['light', 'lamps', 'surfaces', 'corners', 'distance', 'faces'])
  for (const renderer of ['webgl2', 'webgpu'])
    for (const quality of what === 'time' ? ['standard', 'low'] : ['standard'])
      jobs.push([item, renderer, quality]);
for (let pass = 0; pass < +passes; pass++)
  for (const [item, renderer, quality] of pass % 2 ? [...jobs].reverse() : jobs) {
    // A new browser for each, so nothing one leaves behind slows the next.
    const browser = await chromium.launch({
      channel: 'msedge',
      args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'],
    });
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
    await page.goto('http://localhost:5190/');
    await page.waitForFunction(() => document.title === 'Film quality: ready', undefined, {
      timeout: 60000,
    });
    const names = (await page.evaluate(() => window.study.names()))[item];
    // The first in a new browser is slower than it will be again: one that isn't counted.
    await page.evaluate(([a, r, q]) => window.study.time(a, 0, r, q), [item, renderer, quality]);
    for (let i = 0; i < names.length; i++) {
      if (done.has(key({ what, pass, item, i, renderer, quality }))) continue;
      let got;
      try {
        got = await page.evaluate(
          ([w, a, b, r, q]) =>
            w === 'time' ? window.study.time(a, b, r, q) : window.study.film(a, b, r),
          [what, item, i, renderer, quality],
        );
        delete got.note;
      } catch (e) {
        got = { failed: String(e).slice(0, 300) };
      }
      appendFileSync(
        'results/numbers.jsonl',
        JSON.stringify({
          what,
          pass,
          item,
          i,
          name: names[i],
          renderer,
          quality,
          ...got,
          ...(errors.length ? { errors: errors.splice(0) } : {}),
        }) + '\n',
      );
    }
    await browser.close();
  }
console.log('done');
