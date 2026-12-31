import { defineConfig } from 'vite';

// `src/cli.ts` copies this folder into each version's `apps/studio/` and builds it there, so the
// page is made of that version's own packages.
export default defineConfig({
  root: import.meta.dirname,
  base: './',
  worker: { format: 'es' },
  publicDir: false,
  build: { target: 'es2022', outDir: 'dist', emptyOutDir: true },
});
