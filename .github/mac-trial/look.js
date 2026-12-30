// A trial only: tells the window what went wrong in the page.
(() => {
  if (window.top !== window) return;
  const out = [];
  const say = (x) => out.push(String(x).slice(0, 600));
  const post = window.webkit?.messageHandlers?.out;
  let n = 0;
  setInterval(() => {
    const next = out.shift();
    if (next === undefined) return;
    if (post) post.postMessage(next);
    else document.title = `LOOK ${n++} ${next}`;
  }, 120);
  for (const kind of ['error', 'warn', 'info', 'log']) {
    const own = console[kind].bind(console);
    console[kind] = (...a) => { say(`${kind}: ${a.map((x) => (x instanceof Error ? `${x} ${x.stack}` : String(x))).join(' ')}`); own(...a); };
  }
  addEventListener('error', (e) => say(`page error: ${e.message ?? ''} ${e.filename ?? ''}:${e.lineno ?? ''} ${e.target?.src ?? e.target?.href ?? ''} ${e.error?.stack ?? ''}`), true);
  addEventListener('unhandledrejection', (e) => say(`rejected: ${e.reason} ${e.reason?.stack ?? ''}`));
  addEventListener('securitypolicyviolation', (e) => say(`policy: ${e.violatedDirective} ${e.blockedURI} ${e.sourceFile}:${e.lineNumber}`));
  const look = (when) => say(`${when}: ${location.href} ${document.readyState}, isolated ${crossOriginIsolated}, tauri ${'__TAURI_INTERNALS__' in window}, root has ${document.getElementById('root')?.childElementCount}, says "${(document.body?.innerText ?? '').replace(/\s+/g, ' ').slice(0, 300)}"`);
  say('look.js is in');
  addEventListener('DOMContentLoaded', () => look('ready'));
  setTimeout(() => look('after 5 s'), 5000);
  // Then uses the studio as somebody would.
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const names = { button: 'button,[role=button]', tab: '[role=tab]', row: '[role=row]', menuitem: '[role=menuitem]', textbox: 'input,textarea,[role=textbox]', heading: 'h1,h2,h3,[role=heading]' };
  const nameOf = (e) => {
    const by = e.getAttribute('aria-labelledby');
    const label = e.getAttribute('aria-label') ?? (by ? by.split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join(' ') : e.labels?.[0]?.textContent ?? e.textContent);
    return label.replace(/\s+/g, ' ').trim();
  };
  const find = (role, name, root = document) => [...root.querySelectorAll(names[role])].filter((e) => e.getClientRects().length).find((e) => (typeof name === 'string' ? nameOf(e) === name : name.test(nameOf(e))));
  const get = async (role, name, seconds = 20, root) => {
    for (let i = 0; i < seconds * 5; i++) { const e = find(role, name, root ? root() ?? document.createElement('i') : document); if (e && !e.disabled) return e; await wait(200); }
    throw new Error(`no ${role} ${name}; the page says "${document.body.innerText.replace(/\s+/g, ' ').slice(0, 500)}"`);
  };
  const press = async (role, name, seconds, root) => (await get(role, name, seconds, root)).click();
  const type = (e, text) => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value').set.call(e, text); e.dispatchEvent(new Event('input', { bubbles: true })); };
  const step = async (name, f) => { const t = performance.now(); try { const r = await f(); say(`ok ${name}${r === undefined ? '' : `: ${r}`} (${Math.round(performance.now() - t)} ms)`); } catch (e) { say(`FAILED ${name}: ${e.message}`); } };
  const dialog = () => document.querySelector('[role=dialog]');
  const text = (e) => (e?.innerText ?? '').replace(/\s+/g, ' ');
  const home = async () => { await wait(4000); const f = find('row', /^(New film|.*Untitled film)/); return text(document.querySelector('[role=grid][aria-label="My films"]')) || 'no list of films'; };
  const first = async () => {
    await step('the storyboard', () => press('tab', /Storyboard/i));
    await step('type a logline', async () => { const e = await get('textbox', /Logline/); e.focus(); type(e, 'Typed on a Mac'); });
    await wait(12000);
    await step('type again', async () => { const e = await get('textbox', /Logline/); e.focus(); type(e, 'Typed last'); });
    say('QUIT NOW');
    if (window.FREEZE) { await wait(1500); for (;;); }
  };
  const exporting = async () => {
    await step('new film', async () => { await press('button', /^Film: /); await press('menuitem', 'New film'); await press('row', /Splashdown/, 20, dialog); await get('button', /^Film: Splashdown/, 40); });
    await step('the screening room', async () => { await press('tab', /Screening room/i); await get('button', 'Play', 90); });
    await step('export', async () => { await press('button', 'Export film', 30); await wait(3000); await press('button', 'Export film', 20, dialog); await get('button', 'Stop export', 30); await wait(1500); return text(dialog()).slice(0, 300); });
    say('QUIT NOW');
  };
  const second = async () => {
    await step('films after quitting', home);
    await step('open the film that was left', async () => { const r = [...document.querySelectorAll('[role=row]')][1]; r?.click(); await press('tab', /Storyboard/i); return `logline "${(await get('textbox', /Logline/)).value}"`; });
    await step('settings', async () => { await press('button', 'Settings'); await wait(3000); const all = text(document.body); return ['Updates', 'Talk to type', 'Version', 'Claude key'].map((w) => { const i = all.indexOf(w); return `[${w}] ${i < 0 ? 'not there' : all.slice(Math.max(0, i - 20), i + 330)}`; }).join(' | '); });
    await step('back', () => press('button', /^Back to /));
    await step('new film', async () => { await press('button', /^Film: /); await press('menuitem', 'New film'); await press('row', /Splashdown/, 20, dialog); await get('button', /^Film: Splashdown/, 40); });
    await step('the production stage', async () => { await press('tab', /Production stage/i); for (let i = 0; i < 300 && !document.querySelector('.pr-workspace[data-ready]'); i++) await wait(200); await wait(6000); return `ready ${!!document.querySelector('.pr-workspace[data-ready]')}, ${[...document.querySelectorAll('canvas')].map((c) => `${c.width}x${c.height}`)}`; });
    say('LOOK stage'); await wait(6000);
    await step('Backstage', async () => { document.querySelector('nav[aria-label=Backstage]') && (await press('button', 'Cast', 10, () => document.querySelector('nav[aria-label=Backstage]'))); await wait(4000); return `${[...document.querySelectorAll('button')].filter((b) => /^Add .+ to the scene$/.test(nameOf(b))).length} to add, ${[...document.images].filter((i) => i.naturalWidth).length} of ${document.images.length} pictures`; });
    say('LOOK backstage'); await wait(6000);
    await step('the screening room', async () => { await press('tab', /Screening room/i); await press('button', 'Play', 90); await wait(12000); });
    say('LOOK film'); await wait(6000);
    await step('export', async () => { await press('button', 'Export film', 30); await wait(5000); say(`the export window: ${text(dialog())}`); await press('button', 'Export film', 20, dialog); say('EXPORTING'); for (let i = 0; i < 960; i++) { await wait(1000); if (i % 30 === 0) say(`export at ${i} s: ${text(dialog()).slice(0, 300)}`); if (i > 4 && !find('button', 'Stop export')) break; } return text(dialog()).slice(0, 400); });
    say('LOOK exported'); await wait(6000);
    say('DONE');
  };
  addEventListener('load', () => { const again = localStorage.getItem('look'); localStorage.setItem('look', 'yes'); void wait(3000).then(window.EXPORT ? exporting : again ? second : first); });
})();
