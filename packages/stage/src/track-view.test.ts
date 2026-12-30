import { describe, expect, it } from 'vitest';
import { length, sub, v } from './math.ts';
import type { Viewing } from './handles.ts';
import { newTrack, trackCurve } from './track.ts';
import { drawnTrack, linePath, trackHandles } from './track-view.ts';

const view: Viewing = {
  pose: { position: v(0, 3, -10), rotation: { x: 0, y: 0, z: 0, w: 1 } },
  lens: 0.1,
  width: 640,
  height: 360,
};

describe("a track's line", () => {
  it('is never more than 3 cm from the curve, with no more places than it needs', () => {
    for (const shape of ['straight', 'circle', 'oval', 'eight'] as const)
      for (const rails of [true, false]) {
        const curve = trackCurve(newTrack(shape, v(0, 0, 0), { rails }));
        const path = linePath(curve);
        expect(path.length).toBeLessThan(300);
        for (let i = 1; i < path.length; i++) {
          const middle = v(
            (path[i - 1]!.x + path[i]!.x) / 2,
            (path[i - 1]!.y + path[i]!.y) / 2,
            (path[i - 1]!.z + path[i]!.z) / 2,
          );
          expect(curve.nearest(middle).away).toBeLessThan(0.03);
        }
        const ends = length(sub(path[0]!, path.at(-1)!));
        expect(ends).toBeLessThan(shape === 'straight' ? Infinity : 1e-3);
      }
  });

  it('is worked out once for a track that has not changed', () => {
    const track = newTrack('oval', v(0, 0, 0), { rails: true });
    expect(drawnTrack(track)).toBe(drawnTrack(track));
    expect(drawnTrack(track).adds).toHaveLength(6);
    expect(drawnTrack({ ...track, looped: false }).adds).toHaveLength(5);
  });
});

describe("the chosen track's handles", () => {
  const line = (apart: number) => ({
    looped: false,
    points: [-1, 0, 1].map((i) => ({ position: v(i * apart, 0, 0) })),
  });
  const kinds = (apart: number) => trackHandles(line(apart), view).map((h) => h.kind);

  it('leave out a plus that would crowd a point', () => {
    expect(kinds(4)).toEqual(['point', 'point', 'point', 'add', 'add']);
    expect(kinds(0.5)).toEqual(['point', 'point', 'point']);
  });

  it('are only those in front of the camera', () => {
    const across = { looped: false, points: [-20, 0].map((z) => ({ position: v(0, 0, z) })) };
    const seen = trackHandles(across, view).filter((h) => h.kind === 'point');
    expect(seen.map((h) => h.index)).toEqual([1]);
  });
});
