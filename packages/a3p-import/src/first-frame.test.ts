import type { PackedModel } from '@storystage/production';
import { describe, expect, it } from 'vitest';
import { sketchesOf } from './first-frame.ts';

// Spec 19, section 8: what an imported world's storyboard starts with.

/** So many models, each with a front drawing this wide and tall. */
function models(count: number, width = 100, height = 100) {
  const files = new Map<string, Uint8Array>();
  const packed = Array.from({ length: count }, (_, i) => {
    const folder = `m${i}`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"></svg>`;
    files.set(`models/${folder}/sketches/front.svg`, new TextEncoder().encode(svg));
    const item = {
      id: `class/Prop/m${i}`,
      sketches: [
        { facing: 'side', file: 'sketches/side.svg' },
        { facing: 'front', pose: 'walk', file: 'sketches/front-walk.svg' },
        { facing: 'front', file: 'sketches/front.svg' },
      ],
    };
    return { folder, item } as unknown as PackedModel;
  });
  return { packed, files };
}
/** Where each drawing's edges are, as shares of the frame. */
const boxes = (placed: ReturnType<typeof sketchesOf>, aspect: number) =>
  placed.map(({ x, y, scale }) => {
    const h = 0.3 * scale;
    const w = (h * aspect * 9) / 16;
    return { left: x - w / 2, right: x + w / 2, top: y - h / 2, bottom: y + h / 2 };
  });

describe('sketchesOf', () => {
  it('has nothing for a world with no models of its own', () => {
    expect(sketchesOf([], new Map())).toEqual([]);
  });

  it('draws one model big, standing, in the middle', () => {
    const { packed, files } = models(1);
    expect(sketchesOf(packed, files)).toEqual([
      {
        id: 'k1',
        item: 'class/Prop/m0',
        facing: 'front',
        pose: null,
        x: 0.5,
        y: 0.5,
        scale: 2.6667,
        flipped: false,
        layer: 0,
      },
    ]);
  });

  it.each([
    ['square', 100, 100],
    ['tall', 40, 320],
    ['long', 320, 20],
  ])('keeps %s ones on the frame and off each other, however many', (_, width, height) => {
    for (let count = 1; count <= 30; count++) {
      const { packed, files } = models(count, width, height);
      const at = boxes(sketchesOf(packed, files), width / height);
      expect(at).toHaveLength(count);
      for (const [i, a] of at.entries()) {
        expect(Math.min(a.left, a.top)).toBeGreaterThanOrEqual(0);
        expect(Math.max(a.right, a.bottom)).toBeLessThanOrEqual(1);
        for (const b of at.slice(i + 1))
          expect(
            a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top,
          ).toBe(true);
      }
    }
  });

  it('stops at the most a frame holds', () => {
    const { packed, files } = models(31);
    expect(sketchesOf(packed, files)).toHaveLength(30);
  });

  it('leaves out a model whose drawing isn’t in the film', () => {
    const { packed, files } = models(2);
    files.delete('models/m0/sketches/front.svg');
    expect(sketchesOf(packed, files).map((s) => s.item)).toEqual(['class/Prop/m1']);
  });
});
