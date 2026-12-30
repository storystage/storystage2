import { IDENTITY, type Transform } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { movedCloser } from './closer.ts';

// Film 6's Zoom in: the view went on ahead, the way it was looking.

const at = (x: number, y: number, z: number, rotation = IDENTITY.rotation): Transform => ({
  ...IDENTITY,
  position: { x, y, z },
  rotation,
});
/** Half a turn: looking back along -Z. */
const BACK = { x: 0, y: 1, z: 0, w: 0 };

describe('movedCloser', () => {
  it('is a move ahead, whichever way the view looks', () => {
    expect(movedCloser(at(0, 1, -5), at(0, 1, -4))).toBe(true);
    expect(movedCloser(at(0, 1, 5, BACK), at(0, 1, 4, BACK))).toBe(true);
  });

  it('isn’t a move back, a slide, a turn or no move', () => {
    expect(movedCloser(at(0, 1, -4), at(0, 1, -5))).toBe(false);
    expect(movedCloser(at(0, 1, 4, BACK), at(0, 1, 5, BACK))).toBe(false);
    expect(movedCloser(at(0, 1, -5), at(2, 3, -5))).toBe(false);
    expect(movedCloser(at(0, 1, -5), at(0, 1, 5, BACK))).toBe(false);
    expect(movedCloser(at(0, 1, -5), at(0, 1, -5))).toBe(false);
  });
});
