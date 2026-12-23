import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

/**
 * The AAC encoder's worker (11.5, decision 0094), as the browser version serves it, at
 * `/aac-encoder/`, and the same file at `/replaced/`, as someone's own build in its place
 * would be. `/aac-hits` says how many times each was fetched, so the test can tell which ran.
 */
function aacWorker(): Plugin {
  const bundles = dirname(createRequire(import.meta.url).resolve('@mediabunny/aac-encoder'));
  const worker = readFileSync(join(bundles, 'mediabunny-aac-encoder.worker.js'));
  const hits: Record<string, number> = { 'aac-encoder': 0, replaced: 0 };
  return {
    name: 'harness-aac-worker',
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? '').split('?')[0];
        if (url === '/aac-hits') {
          res.setHeader('Content-Type', 'application/json');
          return res.end(JSON.stringify(hits));
        }
        const at = /^\/(aac-encoder|replaced)\/mediabunny-aac-encoder\.worker\.js$/.exec(url ?? '');
        if (!at) return next();
        hits[at[1]!]!++;
        res.setHeader('Content-Type', 'text/javascript');
        res.end(worker);
      });
    },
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
