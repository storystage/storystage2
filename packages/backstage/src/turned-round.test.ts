import { describe, expect, it } from 'vitest';
import { isTurnedRound, TURN_NODE } from './turned-round.ts';

describe('a model that was turned round to face the front', () => {
  it('is an older VRM avatar, or a file with our own turn in it', () => {
    expect(isTurnedRound({ nodes: [], extensions: { VRM: { specVersion: '0.0' } } })).toBe(true);
    expect(isTurnedRound({ nodes: [{ name: 'hips' }, { name: TURN_NODE }] })).toBe(true);
  });

  it('is nothing else, whatever the file holds', () => {
    for (const json of [
      { nodes: [{ name: 'hips' }], extensions: { VRMC_vrm: { specVersion: '1.0' } } },
      { nodes: [null, {}, { name: 3 }], extensions: null },
      { nodes: 'none' },
      {},
      null,
      'text',
    ])
      expect(isTurnedRound(json)).toBe(false);
  });
});
