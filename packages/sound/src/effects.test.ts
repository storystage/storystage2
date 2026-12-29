import { describe, expect, it } from 'vitest';
import { effectGain, levelAt } from './effects.ts';

// A `playAudio` block's loudness (workplan 11.13), from its command's points in microseconds.

const s = 1_000_000;

describe('effectGain', () => {
  it('is full without the block’s own, and goes quiet over its last 10 ms', () => {
    expect(effectGain(3, 5)).toEqual([
      [3, 1],
      [4.99, 1],
      [5, 0],
    ]);
    expect(effectGain(3, 3.005)).toEqual([[3, 1]]);
  });

  it('puts the block’s volume and fades on the film’s clock', () => {
    const level = [
      [0, 0],
      [1 * s, 0.5],
      [3 * s, 0.5],
      [4 * s, 0],
    ] as const;
    expect(effectGain(10, 14, level)).toEqual([
      [10, 0],
      [11, 0.5],
      [13, 0.5],
      [14, 0],
    ]);
    // Cut by its scene's end half-way down its fade: no jump there.
    const cut = effectGain(10, 13.5, level);
    expect(cut.slice(0, 3)).toEqual([
      [10, 0],
      [11, 0.5],
      [13, 0.5],
    ]);
    expect(cut[3]![0]).toBeCloseTo(13.49, 6);
    expect(cut[3]![1]).toBeCloseTo(0.255, 6);
    expect(cut[4]).toEqual([13.5, 0]);
    // Cut on the way up.
    expect(effectGain(10, 10.5, level).at(-1)).toEqual([10.5, 0]);
    expect(levelAt(effectGain(10, 10.5, level), 10.4)).toBeCloseTo(0.2, 6);
  });

  it('holds a steady volume, and stays silent at none', () => {
    expect(effectGain(0, 2, [[0, 0.3]])).toEqual([
      [0, 0.3],
      [1.99, 0.3],
      [2, 0],
    ]);
    expect(effectGain(0, 2, [[0, 0]]).every(([, v]) => v === 0)).toBe(true);
  });
});
