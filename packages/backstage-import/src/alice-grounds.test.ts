import { describe, expect, it } from 'vitest';
import { ALICE_GROUNDS } from '@storystage/backstage';
import { GROUND_TYPES } from '@storystage/stage';

describe('ALICE_GROUNDS (S6, spec 19)', () => {
  it('names only grounds the stage has built in', () => {
    for (const [name, id] of Object.entries(ALICE_GROUNDS))
      expect(GROUND_TYPES, `${name} → ${id}`).toContain(id);
  });

  it('covers all 30 of Alice’s grounds, each by its own name', () => {
    expect(Object.keys(ALICE_GROUNDS)).toHaveLength(30);
    for (const [name, id] of Object.entries(ALICE_GROUNDS)) {
      const ours = id.replace('storystage/Ground/', '').replace(/[A-Z]/g, (c) => `_${c}`);
      // Alice spells it "savana".
      expect(ours.toUpperCase().replace('SAVANNA', 'SAVANA')).toBe(name);
    }
  });
});
