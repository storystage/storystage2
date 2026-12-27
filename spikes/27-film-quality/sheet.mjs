// Lays pictures side by side with their names. node sheet.mjs <item> <renderer> [variants] [crop x,y,w,h in shares]
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(new URL('../../package.json', import.meta.url))(
  '@playwright/test',
);
const [item, renderer = 'webgl2', only, crop] = process.argv.slice(2);
const names = new Map(
  readFileSync('results/all.jsonl', 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l))
    .filter((r) => r.item === item)
    .map((r) => [r.i, r.name]),
);
const list = only ? only.split('+').map(Number) : [...names.keys()].sort((a, b) => a - b);
const [x, y, w, h] = crop ? crop.split(',').map(Number) : [0, 0, 1, 1];
const W = 800,
  H = Math.round((W * 9 * h) / (16 * w));
const html =
  `<body style="margin:0;background:#fff;font:600 20px system-ui;display:grid;grid-template-columns:${W}px ${W}px;gap:8px;width:${2 * W + 8}px">` +
  list
    .map(
      (i) =>
        `<div><div style="padding:4px 8px">${i}. ${names.get(i)}</div><div style="width:${W}px;height:${H}px;overflow:hidden;position:relative"><img style="position:absolute;width:${W / w}px;left:${(-x * W) / w}px;top:${(-y * H) / h}px" src="data:image/jpeg;base64,${readFileSync(`results/${item}-${i}-${renderer}.jpg`).toString('base64')}"></div></div>`,
    )
    .join('');
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 2 * W + 8, height: 600 } });
await page.setContent(html);
await page.screenshot({
  path: `results/sheet-${item}-${renderer}${crop ? '-close' : ''}.jpg`,
  type: 'jpeg',
  quality: 88,
  fullPage: true,
});
await browser.close();
