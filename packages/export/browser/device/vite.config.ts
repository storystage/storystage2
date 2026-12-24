import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
// The browser version's own plugin, so the page has the very files app.storystage.org serves at
// `aac-encoder/`: the worker, its licences and SOURCE.txt.
import { shippedAacEncoder } from '../../../../apps/studio/build/aac-encoder.ts';

// Film export on a device (WP11.5): the owner's Chromebook run before the browser version's next
// upload. Not shipped. Built by `.github/workflows/spike-pages.yml` into the spike pages site, at
// `film-export/`, with coi-serviceworker beside it for cross-origin isolation, as the browser
// version has; `vite preview` gives it with headers.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

/**
 * The headers on every file, the encoder's too, as app.storystage.org's htaccess sends them: an
 * isolated page's worker is blocked without them, and preview's own headers come after plugins.
 */
const isolated = (): Plugin => ({
  name: 'film-export-isolation',
  configurePreviewServer(server) {
    server.middlewares.use((_req, res, next) => {
      for (const [name, value] of Object.entries(isolation)) res.setHeader(name, value);
      next();
    });
  },
});

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  plugins: [isolated(), shippedAacEncoder()],
  preview: { port: 4193, strictPort: true },
  build: {
    target: 'es2022',
    outDir: fileURLToPath(new URL('../../dist-device', import.meta.url)),
    emptyOutDir: true,
  },
});
