import { afterEach, describe, expect, it } from 'vitest';
import { clearOfCard } from './clear.ts';

// Show me where's control, clear of the step card at the bottom right of a 1000 x 700 window.

afterEach(() => {
  document.body.replaceChildren();
});

/** A page that scrolls below y = 100, with a control in it, and the card. */
function page(control: { x: number; y: number }, scrolls = true) {
  document.body.innerHTML = '<main><button>New</button></main><section class="ln-card"></section>';
  const main = document.querySelector('main')!;
  const button = document.querySelector('button')!;
  let top = 0;
  Object.defineProperties(main, {
    scrollHeight: { value: scrolls ? 2000 : 600 },
    clientHeight: { value: 600 },
    scrollTop: { get: () => top, set: (v: number) => (top = Math.max(0, v)) },
  });
  main.getBoundingClientRect = () => new DOMRect(0, 100, 1000, 600);
  button.getBoundingClientRect = () => new DOMRect(control.x, control.y - top, 100, 40);
  document.querySelector('.ln-card')!.getBoundingClientRect = () => new DOMRect(620, 400, 360, 280);
  return { button, scrolled: () => top };
}

describe('clearOfCard', () => {
  it('scrolls a control under the card to just above it', () => {
    const { button, scrolled } = page({ x: 850, y: 640 });
    clearOfCard(button);
    expect(button.getBoundingClientRect().bottom).toBe(384);
    expect(scrolled()).toBe(296);
  });

  it('leaves one that’s beside or above the card, or that nothing can scroll', () => {
    for (const [at, scrolls] of [
      [{ x: 100, y: 640 }, true],
      [{ x: 850, y: 200 }, true],
      [{ x: 850, y: 640 }, false],
    ] as const) {
      const { button, scrolled } = page(at, scrolls);
      clearOfCard(button);
      expect(scrolled()).toBe(0);
    }
  });

  it('does nothing with no card', () => {
    const { button, scrolled } = page({ x: 850, y: 640 });
    document.querySelector('.ln-card')!.remove();
    clearOfCard(button);
    expect(scrolled()).toBe(0);
  });
});
