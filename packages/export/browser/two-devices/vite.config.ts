import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// The same film on two devices (WP26.7). Not shipped. Built by `.github/workflows/spike-pages.yml`
// into the spike pages site, at `two-devices/`, with the film's models beside it
// (`fetch-models.ts`).
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  // Two runs are only compared when one version of the page made both.
  define: { PAGE_COMMIT: JSON.stringify(process.env['GITHUB_SHA']?.slice(0, 7) ?? 'local') },
  worker: { format: 'es' },
  preview: { port: 4194, strictPort: true },
  build: {
    target: 'es2022',
    outDir: fileURLToPath(new URL('../../dist-two-devices', import.meta.url)),
    emptyOutDir: true,
  },
});
