import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { shippedAacEncoder } from './build/aac-encoder.ts';
import { shippedBackstage } from './build/backstage.ts';
import { shippedSpeech } from './build/speech.ts';

// Tauri expects a fixed port and no clearing of its console output.
// The shipped Backstage is served at backstage/ for the browser version (build/backstage.ts),
// speak line's engine at speech/ (build/speech.ts), and the AAC encoder at aac-encoder/
// (build/aac-encoder.ts). glTF Transform's `ndarray` and `ndarray-ops` are swapped for ours,
// which the app's security policy allows (build/ndarray.ts).
export default defineConfig({
  plugins: [react(), shippedBackstage(), shippedSpeech(), shippedAacEncoder()],
  resolve: {
    alias: ['ndarray', 'ndarray-ops'].map((name) => ({
      find: new RegExp(`^${name}$`),
      replacement: resolve(import.meta.dirname, `build/${name}.ts`),
    })),
  },
  clearScreen: false,
  server: { port: 5173, strictPort: true },
  build: { target: 'es2022' },
});
