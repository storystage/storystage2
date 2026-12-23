import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// Talk to type on a device: S7's real whisper path for the reference devices (spec 06 section
// 1.8; S8's spike 1.3 run on the Chromebook, 23 Dec 2026). Not shipped. Built by
// `.github/workflows/spike-pages.yml` into the spike pages site, which puts whisper.js beside it
// and serves the model and clips from spike 1.3's folder. On GitHub Pages, coi-serviceworker gives
// it cross-origin isolation, which whisper's threads need; `vite preview` gives it with headers.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  publicDir: fileURLToPath(new URL('./public', import.meta.url)),
  base: './',
  preview: { port: 4191, strictPort: true, headers: isolation },
  build: {
    target: 'es2022',
    minify: false,
    sourcemap: true,
    // The microphone's worklet as its own file, as the app serves it, not inlined as data.
    assetsInlineLimit: 0,
    outDir: fileURLToPath(new URL('../../dist-device', import.meta.url)),
    emptyOutDir: true,
  },
});
