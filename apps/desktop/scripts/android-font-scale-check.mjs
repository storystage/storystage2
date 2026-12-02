// The Android job's check that a change to the system's font size keeps the studio open and
// resizes its text (android-font-scale.mjs; owner's decision, 2 Dec 2026). With the app running on
// an emulator and its webview's DevTools forwarded to `port`, it sets Android's font scale to 1.3
// and back to 1, and checks each time that:
//
// - the studio's page is the same one (its timeOrigin): the activity wasn't recreated;
// - the native layer still answers it;
// - 16 px text shows at 16 × the scale, as after a fresh start at that scale (probe #922).
//
//   node apps/desktop/scripts/android-font-scale-check.mjs <port>
import { execFileSync } from 'node:child_process';

// Only a port number: every address this asks is on 127.0.0.1 at that port.
const port = Number.parseInt(process.argv[2] ?? '', 10);
if (!(port >= 1 && port <= 65535)) {
  console.error('usage: android-font-scale-check.mjs <port>');
  process.exit(2);
}
const DEVTOOLS = `http://127.0.0.1:${port}`;
// A page's socket, from its id alone, rather than an address the target list gives.
const pageSocket = (id) => `ws://127.0.0.1:${port}/devtools/page/${encodeURIComponent(id)}`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const setFontScale = (scale) =>
  execFileSync('adb', ['shell', 'settings', 'put', 'system', 'font_scale', String(scale)]);

let nextId = 1;
function evaluate(socketUrl, expression, seconds = 20) {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    const socket = new WebSocket(socketUrl);
    const timer = setTimeout(() => {
      socket.close();
      reject(new Error(`No answer from the page in ${seconds} s.`));
    }, seconds * 1000);
    socket.onerror = () => {
      clearTimeout(timer);
      reject(new Error("The page's DevTools socket failed."));
    };
    socket.onopen = () =>
      socket.send(
        JSON.stringify({
          id,
          method: 'Runtime.evaluate',
          params: { expression, awaitPromise: true, returnByValue: true },
        }),
      );
    socket.onmessage = (message) => {
      const reply = JSON.parse(message.data);
      if (reply.id !== id) return;
      clearTimeout(timer);
      socket.close();
      if (reply.error || reply.result?.exceptionDetails) reject(new Error(JSON.stringify(reply)));
      else resolve(reply.result.result.value);
    };
  });
}

// The page's timeOrigin, and the size 16 px text shows at.
const MEASURE = `(() => {
  const span = document.createElement('span');
  span.textContent = 'Mg';
  span.style.cssText = 'font-size:16px;position:absolute;visibility:hidden';
  document.body.append(span);
  const size = parseFloat(getComputedStyle(span).fontSize);
  span.remove();
  return JSON.stringify({ timeOrigin: performance.timeOrigin, size });
})()`;

const NATIVE = `Promise.race([
  window.__TAURI_INTERNALS__.invoke('speech_models').then((models) => models.length + ' speech models'),
  new Promise((_, no) => setTimeout(() => no(new Error('no answer in 10 s')), 10000)),
])`;

async function studioPages() {
  const targets = await (await fetch(`${DEVTOOLS}/json`)).json();
  const pages = [];
  for (const t of targets) {
    if (t.type !== 'page' || typeof t.id !== 'string') continue;
    if (!/^https?:\/\/tauri\.localhost\//.test(t.url)) continue;
    const socket = pageSocket(t.id);
    const measured = await evaluate(socket, MEASURE).catch(() => null);
    if (measured) pages.push({ socket, ...JSON.parse(measured) });
  }
  return pages;
}

let failed = 0;
function result(ok, line) {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${line}`);
}

// The studio's page now: the newest, if the assets check met a recreated activity (#915).
const start = (await studioPages()).sort((a, b) => b.timeOrigin - a.timeOrigin)[0];
if (!start) throw new Error("The studio's page didn't answer.");
console.log(
  `The studio's page (timeOrigin ${start.timeOrigin}) shows 16 px text at ${start.size} px.`,
);

for (const scale of [1.3, 1]) {
  setFontScale(scale);
  const wanted = Math.round(16 * scale * 100) / 100;
  let pages = [];
  for (let i = 0; i < 15; i++) {
    await sleep(1000);
    pages = await studioPages();
    if (pages.some((p) => p.timeOrigin === start.timeOrigin && p.size === wanted)) break;
  }
  const same = pages.find((p) => p.timeOrigin === start.timeOrigin);
  const others = pages.filter((p) => p !== same).map((p) => p.timeOrigin);
  result(
    same && others.length === 0,
    `font scale ${scale}: the studio stayed open${others.length ? ` (but newer pages appeared: ${others.join(', ')})` : same ? '' : ' (its page is gone)'}`,
  );
  if (!same) break;
  result(
    same.size === wanted,
    `font scale ${scale}: 16 px text shows at ${same.size} px (wanted ${wanted})`,
  );
  const native = await evaluate(same.socket, NATIVE).catch(String);
  result(
    /speech models$/.test(native),
    `font scale ${scale}: the native layer answers (${native})`,
  );
}
setFontScale(1);
process.exit(failed ? 1 : 0);
