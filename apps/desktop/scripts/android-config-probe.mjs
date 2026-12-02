// EXPERIMENT, to be removed: with the activity handling fontScale and density itself, does the
// studio's page stay (same timeOrigin, still answered by the native layer), and does it see the
// new font size and display density?
//
//   node apps/desktop/scripts/android-config-probe.mjs <port>
import { execFileSync } from 'node:child_process';

const [port] = process.argv.slice(2);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const adb = (...args) => execFileSync('adb', ['shell', ...args], { encoding: 'utf8' }).trim();

let nextId = 1;
function evaluate(socketUrl, expression, seconds = 20) {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    const socket = new WebSocket(socketUrl);
    const timer = setTimeout(() => {
      socket.close();
      reject(new Error(`No answer in ${seconds} s.`));
    }, seconds * 1000);
    socket.onerror = () => {
      clearTimeout(timer);
      reject(new Error('socket failed'));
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

const PROBE = `(async () => {
  const span = document.createElement('span');
  span.textContent = 'Mg';
  span.style.cssText = 'font-size:16px;line-height:normal;position:absolute;visibility:hidden';
  document.body.append(span);
  const box = span.getBoundingClientRect();
  const computed = getComputedStyle(span).fontSize;
  span.remove();
  let native;
  try {
    native = (await Promise.race([
      window.__TAURI_INTERNALS__.invoke('speech_models'),
      new Promise((_, no) => setTimeout(() => no(new Error('no answer in 10 s')), 10000)),
    ])).length + ' models';
  } catch (e) {
    native = String(e);
  }
  return JSON.stringify({
    timeOrigin: performance.timeOrigin,
    dpr: devicePixelRatio,
    inner: innerWidth + 'x' + innerHeight,
    textHeight: Math.round(box.height * 100) / 100,
    computed,
    native,
  });
})()`;

async function pages() {
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const out = [];
  for (const t of targets.filter((t) => t.type === 'page' && /tauri\.localhost/.test(t.url))) {
    out.push(await evaluate(t.webSocketDebuggerUrl, PROBE).catch((e) => `error: ${e}`));
  }
  return out;
}

async function report(when) {
  console.log(`PROBE ${when}: ${(await pages()).join(' | ')}`);
}

await report('before');
adb('settings', 'put', 'system', 'font_scale', '1.3');
await sleep(8000);
await report('after font_scale 1.3');
adb('wm', 'density', '300');
await sleep(8000);
await report('after density 300');
adb('wm', 'density', 'reset');
adb('settings', 'put', 'system', 'font_scale', '1.0');
await sleep(8000);
await report('after both reset');
