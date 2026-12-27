import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  build: { target: 'es2022', outDir: fileURLToPath(new URL('../../../page', import.meta.url)), emptyOutDir: true },
});
