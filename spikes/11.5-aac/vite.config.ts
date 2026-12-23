import { defineConfig } from 'vite';

export default defineConfig({
  server: { port: 5190, strictPort: true },
  // Not 4190: browsers block it (the Fetch standard's bad ports), so WebKit never loads the page.
  preview: { port: 4185, strictPort: true },
  build: { target: 'es2022' },
});
