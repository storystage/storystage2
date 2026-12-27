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
  setTimeout(() => { for (const r of performance.getEntriesByType('resource').slice(0, 60)) if (r.duration > 1000 || r.transferSize === 0 && r.decodedBodySize === 0) say(`${r.name} ${Math.round(r.duration)} ms`); look('after 20 s'); say('DONE'); }, 20000);
})();
