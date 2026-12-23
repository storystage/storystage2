import { readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

/**
 * The AAC encoder's worker (11.5, decision 0094), at `/aac-encoder/`, as the browser version
 * serves it. `POST /aac-replace?on` puts someone's own build in its place, at the same address:
 * the worker with one line added, which tells this server it ran (`/aac-replaced-ran`);
 * `?off` puts the original back. `/aac-hits` says how many times the worker was fetched and the
 * replaced one ran, so the test can tell which encoded the film.
 */
function aacWorker(): Plugin {
  const bundles = dirname(createRequire(import.meta.url).resolve('@mediabunny/aac-encoder'));
  const original = readFileSync(join(bundles, 'mediabunny-aac-encoder.worker.js'));
  const replaced = Buffer.concat([
    Buffer.from("fetch('/aac-replaced-ran', { method: 'POST' }).catch(() => {});\n"),
    original,
  ]);
  let replacing = false;
  const hits = { served: 0, replacedRan: 0 };
  const serve = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = (req.url ?? '').split('?')[0];
    if (url === '/aac-hits') {
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify(hits));
    }
    if (url === '/aac-replace' && req.method === 'POST') {
      replacing = (req.url ?? '').endsWith('?on');
      return res.end();
    }
    if (url === '/aac-replaced-ran' && req.method === 'POST') {
      hits.replacedRan++;
      return res.end();
    }
    if (url !== '/aac-encoder/mediabunny-aac-encoder.worker.js') return next();
    hits.served++;
    res.setHeader('Content-Type', 'text/javascript');
    res.setHeader('Cache-Control', 'no-store');
    res.end(replacing ? replaced : original);
  };
  return {
    name: 'harness-aac-worker',
    configureServer: (server) => void server.middlewares.use(serve),
    configurePreviewServer: (server) => void server.middlewares.use(serve),
  };
}

// The export harness for the end-to-end test; not shipped.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [aacWorker()],
  preview: { port: 4180, strictPort: true },
  build: {
    target: 'es2022',
    outDir: fileURLToPath(new URL('../../dist-harness', import.meta.url)),
    emptyOutDir: true,
  },
});
