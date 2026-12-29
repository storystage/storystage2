// Looks inside the webview through DevTools once the page has finished: saves its report, the live
// page and a full JavaScript heap snapshot for the key to be searched for, and checks the results.
// If the key was ever in the webview's memory, it would be in the snapshot.
//
//   node scan.mjs <out folder> <fake server's log> [port]

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [outDir, logFile, port = '9222'] = process.argv.slice(2);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const pins = JSON.parse(
  readFileSync(new URL('../src-tauri/speech-models.json', import.meta.url), 'utf8'),
);
const bundled = pins.models.find((model) => model.bundled);
// The whisper.js this build bundles, as pinned: a new release changes only the pin.
const pinnedWhisper = JSON.parse(
  readFileSync(new URL('../src-tauri/whisper.json', import.meta.url), 'utf8'),
).files.find((f) => f.file === 'whisper.js');
if (!Number.isInteger(pinnedWhisper?.bytes)) {
  throw new Error('src-tauri/whisper.json has no size for whisper.js, so the scan can’t check it.');
}

// Every wait has a limit, so a page or DevTools that stops answering fails the scan in minutes,
// saying what it was waiting for, instead of holding the job to its 45 minutes (as on 4 Dec, #1034).
const within = (ms, what, promise) => {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`No answer in ${ms / 1000} s: ${what}.`)), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
};

async function findPage() {
  for (let tries = 0; tries < 240; tries++) {
    const targets = await fetch(`http://127.0.0.1:${port}/json/list`, {
      signal: AbortSignal.timeout(5_000),
    })
      .then((reply) => reply.json())
      .catch(() => []);
    const page = targets.find((target) => target.type === 'page');
    if (page) return page;
    await sleep(500);
  }
  throw new Error('No page on the DevTools port.');
}

const page = await findPage();
const socket = new WebSocket(page.webSocketDebuggerUrl);
await within(
  30_000,
  'opening the DevTools connection',
  new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = () => reject(new Error('The DevTools connection failed to open.'));
  }),
);

let nextId = 0;
const waiting = new Map();
let snapshot = '';
socket.onmessage = ({ data }) => {
  const message = JSON.parse(data);
  if (message.method === 'HeapProfiler.addHeapSnapshotChunk') snapshot += message.params.chunk;
  // Only answers to requests this script sent: the id is checked before anything is called.
  if (Number.isInteger(message.id) && waiting.has(message.id)) {
    const resolve = waiting.get(message.id);
    waiting.delete(message.id);
    resolve(message.result);
  }
};
// If the page goes away (the app quits or the webview restarts), nothing more will answer.
let closed = null;
socket.onclose = () => {
  closed = new Error('The DevTools connection closed: the page went away.');
  for (const [, settle] of waiting) settle(closed);
  waiting.clear();
};
const send = (method, params = {}, ms = 30_000) => {
  if (closed) return Promise.reject(closed);
  const id = ++nextId;
  return within(
    ms,
    method,
    new Promise((resolve, reject) => {
      waiting.set(id, (result) => (result instanceof Error ? reject(result) : resolve(result)));
      socket.send(JSON.stringify({ id, method, params }));
    }),
  ).finally(() => waiting.delete(id));
};
const evaluate = async (expression) =>
  (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value;

let report;
for (let tries = 0; tries < 240 && !report; tries++) {
  report = await evaluate('window.__report');
  if (!report) await sleep(500);
}
if (!report) {
  const where = await evaluate('location.href + " (" + document.readyState + ")"').catch(String);
  throw new Error(`The page never finished: ${where}.`);
}

const html = await evaluate('document.documentElement.outerHTML');
await send('HeapProfiler.takeHeapSnapshot', { reportProgress: false }, 180_000);
writeFileSync(join(outDir, 'report.json'), JSON.stringify(report));
writeFileSync(join(outDir, 'page.html'), html);
writeFileSync(join(outDir, 'heap.heapsnapshot'), snapshot);
socket.close();

// The fake server writes its log on the first request, so no log means none reached it.
const requests = (existsSync(logFile) ? readFileSync(logFile, 'utf8') : '')
  .trim()
  .split('\n')
  .filter(Boolean)
  .map((line) => JSON.parse(line));
const refusedBy = (name, code) => report[name]?.code === code;
const checks = [
  ['the page ran without an error', !report.error],
  ['status says the Prompter is available', report.status?.available === true],
  ['the key shows only as present', report.keyStatus === 'present'],
  ['the reply streamed and ended', report.streamed?.last?.type === 'end'],
  ['the text arrived whole', report.streamed?.text === 'The move block moves an object.'],
  ['a key-shaped request was refused', refusedBy('keyShaped', 'refused_by_policy')],
  ['the wrong model was refused', refusedBy('wrongModel', 'refused_by_allowlist')],
  ['an unpinned system prompt was refused', refusedBy('wrongSystem', 'refused_by_allowlist')],
  ['a picture was refused', refusedBy('picture', 'refused_by_allowlist')],
  ['a plugin no capability grants is refused', /not allowed/i.test(report.ungrantedPlugin)],
  [
    'the bundled speech model arrived whole',
    report.speechModel?.bytes === bundled.bytes && report.speechModel?.sha256 === bundled.sha256,
  ],
  ['a path instead of a model name is refused', report.speechByPath === 'internal'],
  ['the page is cross-origin isolated, for whisper', report.crossOriginIsolated === true],
  ['a film went through the pupil folders whole, as raw bytes', report.classes?.whole === true],
  [
    'a pupil folder lists only what was written',
    JSON.stringify(report.classes?.listed) === '["v-1.storystage"]',
  ],
  ['a path out of the pupil folders is refused', report.classes?.escape === 'internal'],
  ['a file that isn’t there reads as not found', report.classes?.missing === 'not_found'],
  [
    'the desktop app has the native file picker, which can write a film as it’s made',
    report.pickerKind === 'native-films',
  ],
  ['the shipped Backstage is served to the page', report.backstage?.manifest === 200],
  [
    "speak line's engine is served from the app, as WebAssembly",
    report.speechFiles?.status === 200 &&
      report.speechFiles.type === 'application/wasm' &&
      report.speechFiles.bytes > 1_000_000,
  ],
  [
    "a speech file this build didn't pin isn't served",
    report.speechFiles?.unpinnedServed === false,
  ],
  [
    'whisper.js is served from the app, for Talk to type',
    report.whisper?.status === 200 &&
      /javascript/.test(report.whisper.type ?? '') &&
      report.whisper.bytes === pinnedWhisper.bytes,
  ],
  ['nothing outside the Backstage is served', report.backstage?.outside === 404],
  [
    'only the request that reached the network counts, against the device',
    report.usage?.entries?.length === 1 &&
      report.usage.entries[0].pupil === null &&
      report.usage.entries[0].used === 1,
  ],
  ['the page can’t open the file dialog itself', /not allowed/i.test(report.dialogPlugin)],
  ['only one request reached the network', requests.length === 1],
  ['the fake server received the stored key', requests.every((line) => line.keyMatched)],
];
let failed = 0;
for (const [name, passed] of checks) {
  console.log(`${passed ? 'PASS' : 'FAIL'}  ${name}`);
  if (!passed) failed += 1;
}
console.log(`Heap snapshot: ${(snapshot.length / 1e6).toFixed(1)} MB.`);
process.exit(failed ? 1 : 0);
