// EXPERIMENT, to be removed: with the activity handling fontScale and density itself, does the
// studio's page stay (same timeOrigin, still answered by the native layer), and does it see the
// new font size and display density? And what does a fresh start with those settings show, to
// compare?
//
//   node apps/desktop/scripts/android-config-probe.mjs <port>
import { execFileSync } from 'node:child_process';

let [port] = process.argv.slice(2);
const APP = 'org.storystage.storystage2';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8' }).trim();
const shell = (...args) => adb('shell', ...args);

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
  const h1 = document.querySelector('h1, h2, button');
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
    client: document.documentElement.clientWidth + 'x' + document.documentElement.clientHeight,
    screen: screen.width + 'x' + screen.height,
    visual: visualViewport ? Math.round(visualViewport.width) + 'x' + Math.round(visualViewport.height) + '@' + visualViewport.scale : null,
    textHeight: Math.round(box.height * 100) / 100,
    computed,
    uiText: h1 ? h1.tagName + ' ' + getComputedStyle(h1).fontSize + ' ' + Math.round(h1.getBoundingClientRect().height) : null,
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
  console.log(`PROBE ${when}: ${(await pages().catch((e) => [`error: ${e}`])).join(' | ')}`);
}

// Starts the app afresh and forwards its webview's DevTools to a new port.
async function relaunch() {
  shell('am', 'force-stop', APP);
  await sleep(2000);
  shell('monkey', '-p', APP, '-c', 'android.intent.category.LAUNCHER', '1');
  for (let i = 0; i < 60; i++) {
    await sleep(2000);
    const pid = shell('pidof', APP).split(/\s+/)[0];
    if (!pid) continue;
    const socket = shell('cat', '/proc/net/unix').match(
      new RegExp(`webview_devtools_remote_${pid}`),
    );
    if (!socket) continue;
    port = String(Number(port) + 1);
    adb('forward', `tcp:${port}`, `localabstract:${socket[0]}`);
    await sleep(15000);
    return;
  }
  throw new Error('no devtools socket after relaunch');
}

await report('before');
shell('settings', 'put', 'system', 'font_scale', '1.3');
await sleep(8000);
await report('after font_scale 1.3 (live)');
await relaunch();
await report('fresh start at font_scale 1.3');
shell('settings', 'put', 'system', 'font_scale', '1.0');
await relaunch();
await report('fresh start at font_scale 1.0');
shell('wm', 'density', '300');
await sleep(15000);
await report('after density 300 (live, 15 s)');
await relaunch();
await report('fresh start at density 300');
shell('wm', 'density', 'reset');
await sleep(15000);
await report('after density reset (live, 15 s)');
