import { describe, expect, it } from 'vitest';
import { AI_PENCIL } from './index.ts';

describe('the pencil beside "AI"', () => {
  it('stays inside its view box, so neither editor cuts it off', () => {
    const [left, top, width, height] = AI_PENCIL.viewBox.split(' ').map(Number);
    const points = [...AI_PENCIL.path.matchAll(/[ML](\S+) ([\d.]+)/g)];
    expect(points).toHaveLength(13);
    for (const [, x, y] of points) {
      expect(Number(x)).toBeGreaterThanOrEqual(left!);
      expect(Number(x)).toBeLessThanOrEqual(left! + width!);
      expect(Number(y)).toBeGreaterThanOrEqual(top!);
      expect(Number(y)).toBeLessThanOrEqual(top! + height!);
    }
  });

  it('is closed shapes only, as it is filled in one colour', () => {
    expect(AI_PENCIL.path).toMatch(/^(M[\d.]+ [\d.]+(L[\d.]+ [\d.]+)+Z)+$/);
  });
});
