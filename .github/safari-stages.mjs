import { writeFileSync } from 'node:fs';
const out = process.argv[2];
const PAGE = 'https://storystage.github.io/storystage2/stage/device.html';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function wd(method, path, body) {
  const r = await fetch(`http://localhost:4455${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const { value } = await r.json();
  if (!r.ok) throw new Error(`${method} ${path}: ${JSON.stringify(value).slice(0, 400)}`);
  return value;
}
/** A fresh Safari window for each, so neither run meets what the other left. */
async function inSafari(work) {
  const { sessionId, capabilities } = await wd('POST', '/session', {
    capabilities: { alwaysMatch: { browserName: 'safari' } },
  });
  const at = `/session/${sessionId}`;
  const js = (script) => wd('POST', `${at}/execute/sync`, { script, args: [] });
  try {
    await wd('POST', `${at}/timeouts`, { script: 60000, pageLoad: 120000 });
    await wd('POST', `${at}/window/rect`, { x: 0, y: 0, width: 1200, height: 800 }).catch(() => 0);
    await wd('POST', `${at}/url`, { url: PAGE });
    return await work({ at, js, capabilities });
  } finally {
    await wd('DELETE', at).catch(() => 0);
  }
}
const shot = async (at, name) =>
  writeFileSync(`${out}/${name}.png`, Buffer.from(await wd('GET', `${at}/screenshot`), 'base64'));

const probe = await inSafari(async ({ at, js, capabilities }) => {
  const found = await wd('POST', `${at}/execute/async`, {
    script: `const done = arguments[arguments.length - 1];
      (async () => {
        const gl = document.createElement('canvas').getContext('webgl2');
        const info = gl && gl.getExtension('WEBGL_debug_renderer_info');
        const a = navigator.gpu ? await navigator.gpu.requestAdapter() : null;
        let device = false, error = null;
        try { if (a) { const d = await a.requestDevice(); device = true; d.destroy(); } } catch (e) { error = String(e); }
        return { gpu: !!navigator.gpu, adapter: !!a, device, error,
          adapterInfo: a && a.info ? [a.info.vendor, a.info.architecture, a.info.device, a.info.description].join(' / ') : null,
          webgl2: !!gl, renderer: gl && gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
          visible: document.visibilityState, agent: navigator.userAgent };
      })().then(done, (e) => done({ failed: String(e) }));`,
    args: [],
  });
  return { version: capabilities.browserVersion, platform: capabilities.platformName, ...found };
});
console.log('PROBE', JSON.stringify(probe, null, 1));
writeFileSync(`${out}/probe.json`, JSON.stringify(probe, null, 1));

const runs = [];
if (probe.device) runs.push('again');
else console.log('No WebGPU device here, so button 1 would say nothing: left out.');
if (probe.webgl2) runs.push('againWebgl');
else console.log('No WebGL 2 here, so button 2 is left out too.');

for (const id of runs) {
  await inSafari(async ({ at, js }) => {
    await sleep(75000); // as long as the page was open when two Macs went to half speed
    await js(`document.getElementById('${id}').click()`);
    const from = Date.now();
    let last = '';
    let pictured = 0;
    for (;;) {
      await sleep(1100);
      const status = await js(`return document.getElementById('status').textContent`);
      if (status !== last) console.log(`${id} ${Math.round((Date.now() - from) / 1000)} s: ${status}`);
      last = status;
      const canvas = await js(`const c = document.querySelector('canvas'); if (!c) return null; c.scrollIntoView(); const r = c.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join()`);
      if (canvas && pictured < 8) {
        pictured++;
        console.log(`picture ${pictured}, canvas at ${canvas}`);
        await shot(at, `${id}-${pictured}`).catch((e) => console.log(String(e)));
      }
      if (!/^\d+ of/.test(status) || Date.now() - from > 20 * 60000) break;
    }
    const results = await js(`return document.getElementById('results').textContent`);
    writeFileSync(`${out}/${id}.json`, results);
    console.log(`RESULTS ${id} (${last})\n${results}`);
  }).catch((e) => console.log(`${id} ended badly: ${e}`));
}
