/**
 * Where the app serves Kokoro's files and ONNX Runtime's (S1's #371; S8 bundles them), and
 * Kokoro's sample rate (`KOKORO_SAMPLE_RATE`), known before the speech package loads.
 */
export const KOKORO_PLACES = {
  assets: `${import.meta.env.BASE_URL}speech/kokoro/`,
  wasm: `${import.meta.env.BASE_URL}speech/ort/`,
};

export const KOKORO_RATE = 24_000;
