import type { BackstageId } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { exampleProduction } from './example.ts';
import { plannedSketches, sketchesInRows } from './starting-frame.ts';
import type { Frame, PlacedSketch, Production } from './types.ts';

const made = exampleProduction();
const world: Production = { ...made, manifest: { ...made.manifest, origin: 'alice' } };
const frameOf = (sketches: readonly PlacedSketch[]): Frame => ({ ...made.frames[0]!, sketches });
/** Tall, square, long and very long ones, by turns. */
const rows = (count: number) =>
  sketchesInRows(
    Array.from({ length: count }, (_, i) => ({
      id: `alice/Prop/m${i}` as BackstageId,
      aspect: [0.4, 1, 2.7, 9][i % 4]!,
    })),
  );
const planned = (sketches: readonly PlacedSketch[], p = world) =>
  plannedSketches(p, frameOf(sketches)).map((s) => s.id);

describe('plannedSketches', () => {
  it('has none of the sketches an import put there, however many', () => {
    for (let count = 0; count <= 30; count++) expect(planned(rows(count))).toEqual([]);
  });

  it('has every sketch of any other film, wherever it is', () => {
    expect(planned(rows(3), made)).toEqual(['k1', 'k2', 'k3']);
  });

  it('has the one the learner changes, and still none of the rest', () => {
    const changes: Partial<PlacedSketch>[] = [
      { x: 0.31 },
      { y: 0.31 },
      { facing: 'side' },
      { pose: 'walk' },
      { flipped: true },
    ];
    for (const change of changes) {
      const sketches = rows(12).map((s) => (s.id === 'k5' ? { ...s, ...change } : s));
      expect(planned(sketches)).toEqual(['k5']);
    }
  });

  it('has one made bigger or smaller, by any number of the Storyboard’s steps', () => {
    for (let count = 1; count <= 30; count++)
      for (const s of rows(count)) {
        let [up, down] = [s.scale, s.scale];
        for (let step = 1; step <= 8; step++) {
          up = Math.round(up * 1.1 * 10000) / 10000;
          down = Math.round((down / 1.1) * 10000) / 10000;
          expect(planned([{ ...s, scale: up }])).toEqual([s.id]);
          expect(planned([{ ...s, scale: down }])).toEqual([s.id]);
        }
      }
  });

  it('has one the learner adds, with the id and the layer of one they took off', () => {
    for (let count = 1; count <= 30; count++) {
      const left = rows(count).slice(1);
      const added = { ...rows(1)[0]!, item: 'alice/Biped/cat' as BackstageId, x: 0.5, y: 0.5 };
      expect(planned([...left, { ...added, scale: 1, layer: 40 }])).toEqual(['k1']);
      expect(planned(left)).toEqual([]);
    }
  });
});
