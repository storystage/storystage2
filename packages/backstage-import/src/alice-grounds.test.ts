import { describe, expect, it } from 'vitest';
import { ALICE_CLEAR_GROUNDS, ALICE_GROUNDS } from '@storystage/backstage';
import { GROUND_TYPES } from '@storystage/stage';
// The stage keeps this one to itself.
import { resolveBackdrop } from '../../stage/src/backdrops.ts';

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

  it('says how solid each you can see into is, as the stage has it', () => {
    const solid = Object.entries(ALICE_GROUNDS).flatMap(([name, ground]) => {
      const opacity = resolveBackdrop({ ground }).ground?.opacity ?? 1;
      return opacity < 1 ? [[name, opacity]] : [];
    });
    expect(Object.fromEntries(solid)).toEqual(ALICE_CLEAR_GROUNDS);
  });
});
