import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Vitest's globals are off, so Testing Library can't clean up by itself.
afterEach(cleanup);

// The test page lays nothing out, so every size is 0 and Backstage's list, which draws only the
// cards near the ones on screen, would draw none. It alone is given a size. (Some
// tests have no page at all.)
if (typeof HTMLElement !== 'undefined')
  for (const [side, size] of [
    ['clientWidth', 380],
    ['clientHeight', 700],
  ] as const) {
    let from: object | null = HTMLElement.prototype;
    while (from && !Object.hasOwn(from, side)) from = Object.getPrototypeOf(from) as object | null;
    const real = from && Object.getOwnPropertyDescriptor(from, side);
    Object.defineProperty(HTMLElement.prototype, side, {
      configurable: true,
      get(this: HTMLElement): number {
        if (this.classList.contains('pr-backstage-items')) return size;
        return (real?.get?.call(this) as number | undefined) ?? 0;
      },
    });
  }
