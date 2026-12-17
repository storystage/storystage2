import { describe, expect, it } from 'vitest';
import { BODY_MOVE_GROUPS, BODY_MOVES, moveClip } from './moves.ts';
import { ENUMS } from './types.ts';

describe('doMove’s moves (17 Dec 2026)', () => {
  it('are every BodyMove, in the order of their groups, each with a clip', () => {
    expect(Object.keys(BODY_MOVES)).toEqual([...ENUMS.BodyMove]);
    const groups = ENUMS.BodyMove.map((m) => BODY_MOVES[m].group);
    expect([...new Set(groups)]).toEqual([...BODY_MOVE_GROUPS]);
    for (const m of ENUMS.BodyMove) expect(BODY_MOVES[m].once ?? BODY_MOVES[m].loop).toBeTruthy();
  });

  it('play the once half, or the loop half kept going', () => {
    expect(moveClip('dig', false)).toEqual({ clip: 'dig', repeat: false });
    expect(moveClip('dig', true)).toEqual({ clip: 'digging', repeat: true });
    expect(moveClip('holdB', false)).toEqual({ clip: 'holdB', repeat: false });
    expect(moveClip('throw', true)).toEqual({ clip: 'throw', repeat: false });
  });
});
