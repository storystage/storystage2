import type { NodeId } from '@storystage/ast';
import { micros } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { RuntimeFault } from './scheduler.ts';
import { RUNTIME_LIBRARY, type StoryContext } from './story.ts';
import type { Value } from './values.ts';

/** Runs `getRandomWholeNumber` once, with the run's random number standing at `r`. */
function draw(a: Value, b: Value, r: number): Value {
  const context: StoryContext = { now: micros(0), emit: () => {}, random: () => r };
  const steps = RUNTIME_LIBRARY.getRandomWholeNumber!(
    {
      node: 'n1' as NodeId,
      target: { kind: 'object', id: 'scene', type: null },
      name: 'getRandomWholeNumber',
      args: { a, b },
      details: {},
    },
    context,
  );
  const step = steps.next();
  expect(step.done).toBe(true);
  return step.value as Value;
}

describe('random whole number from {a} to {b} (the owner’s choice of 2 Dec 2026)', () => {
  it('gives each whole number from one to the other, both included', () => {
    expect([0, 0.49, 0.5, 0.99].map((r) => draw(1, 2, r))).toEqual([1, 1, 2, 2]);
    expect([0, 0.2, 0.5, 0.999].map((r) => draw(1, 5, r))).toEqual([1, 2, 3, 5]);
    expect(draw(3, 3, 0.7)).toBe(3);
  });

  it('works either way round, and below zero', () => {
    expect([0, 0.999].map((r) => draw(5, 1, r))).toEqual([1, 5]);
    expect([0, 0.999].map((r) => draw(-2, 2, r))).toEqual([-2, 2]);
  });

  it('is a bad value when an end isn’t a whole number', () => {
    for (const [a, b] of [
      [1.5, 3],
      [1, 'two'],
      [null, 2],
    ] as const)
      expect(() => draw(a, b, 0)).toThrow(RuntimeFault);
  });
});
