import { describe, expect, it, vi } from 'vitest';
import { AAC_WORKER_PATH, startAacFallback } from './aacFallback.ts';

describe('startAacFallback (11.5, decision 0094)', () => {
  it('turns the fallback on in the browser version, with the worker beside the app', () => {
    const enable = vi.fn();
    expect(startAacFallback({ window: {}, base: 'https://app.storystage.org/', enable })).toBe(
      true,
    );
    expect(String(enable.mock.calls[0]![0])).toBe(
      'https://app.storystage.org/aac-encoder/mediabunny-aac-encoder.worker.js',
    );
    expect(AAC_WORKER_PATH.startsWith('aac-encoder/')).toBe(true);
  });

  it('leaves it off in the apps, which encode AAC themselves', () => {
    const enable = vi.fn();
    expect(startAacFallback({ window: { __TAURI_INTERNALS__: {} }, enable })).toBe(false);
    expect(enable).not.toHaveBeenCalled();
  });
});
