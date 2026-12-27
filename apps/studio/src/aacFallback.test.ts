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

  const app = { __TAURI_INTERNALS__: {} };
  const MAC =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)';

  it('turns it on in the Mac app, for macOS 15 (0106), at the app’s own address', () => {
    const enable = vi.fn();
    const device = { userAgent: MAC, maxTouchPoints: 0 };
    // As the app opens it, with no slash after the host.
    expect(startAacFallback({ window: app, device, base: 'tauri://localhost', enable })).toBe(true);
    expect(String(enable.mock.calls[0]![0])).toBe(
      'tauri://localhost/aac-encoder/mediabunny-aac-encoder.worker.js',
    );
  });

  it.each([
    ['the iPad, which calls itself a Macintosh', MAC, 5],
    ['Windows', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Edg/143.0', 0],
    ['Android', 'Mozilla/5.0 (Linux; Android 16; Pixel Tablet) AppleWebKit/537.36', 5],
  ])('leaves it off in the other apps, which encode AAC themselves: %s', (_, userAgent, touch) => {
    const enable = vi.fn();
    const device = { userAgent, maxTouchPoints: touch };
    expect(startAacFallback({ window: app, device, enable })).toBe(false);
    expect(enable).not.toHaveBeenCalled();
  });
});
