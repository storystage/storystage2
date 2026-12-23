import { describe, expect, it } from 'vitest';
import { Document } from '@gltf-transform/core';
import { glowProblem, isGlowing } from './glow.ts';

describe('items that glow (owner, 22 Dec 2026; decision 0093)', () => {
  it('are those marked, and the globes that light themselves', () => {
    expect(isGlowing({ glows: true })).toBe(true);
    expect(isGlowing({ globe: { glow: true } })).toBe(true);
    expect(isGlowing({ globe: {} })).toBe(false);
    expect(isGlowing({})).toBe(false);
  });

  it('must have a surface that lights itself', () => {
    const doc = new Document();
    const surface = doc.createMaterial('flame').setBaseColorFactor([1, 0.4, 0, 1]);
    expect(glowProblem(doc)).toMatch(/no surface of its model lights itself/);
    surface.setEmissiveFactor([1, 0.4, 0]);
    expect(glowProblem(doc)).toBeNull();
  });
});
