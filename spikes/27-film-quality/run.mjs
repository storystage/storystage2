// Runs the study on this PC in Edge, on its graphics card. `pnpm dev` first.
// node run.mjs picture|time|film|repeat <item> [webgl2|webgpu] [low|standard] [variants, such as 0+2]
import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(new URL('../../package.json', import.meta.url))(
  '@playwright/test',
);
const [what, item, renderer = 'webgl2', quality = 'standard', only] = process.argv.slice(2);
mkdirSync('results', { recursive: true });
const browser = await chromium.launch({
  channel: 'msedge',
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
page.on('pageerror', (e) => console.log('ERROR', String(e).slice(0, 300)));
page.on('console', (m) => m.type() === 'error' && console.log('console', m.text().slice(0, 300)));
await page.goto('http://localhost:5190/');
await page.waitForFunction(() => document.title === 'Film quality: ready', undefined, {
  timeout: 60000,
});
const names = (await page.evaluate(() => window.study.names()))[item];
const list = only ? only.split('+').map(Number) : names.map((_, i) => i);
for (const i of list) {
  const t = Date.now();
  try {
    const got = await page.evaluate(
      ([w, a, b, r, q]) =>
        w === 'time'
          ? window.study.time(a, b, r, q)
          : w === 'film'
            ? window.study.film(a, b, r)
            : w === 'repeat'
              ? window.study.repeat(a, b, r)
              : window.study.picture(a, b, r),
      [what, item, i, renderer, quality],
    );
    if (got.url) {
      writeFileSync(
        `results/${item}-${i}-${renderer}.jpg`,
        Buffer.from(got.url.split(',')[1], 'base64'),
      );
      delete got.url;
    }
    const line = { what, item, i, name: names[i], renderer, quality, ...got };
    appendFileSync('results/all.jsonl', JSON.stringify(line) + '\n');
    console.log(JSON.stringify(line).slice(0, 420), `${((Date.now() - t) / 1000).toFixed(1)}s`);
  } catch (e) {
    console.log('FAILED', names[i], String(e).slice(0, 500));
  }
}
await browser.close();
