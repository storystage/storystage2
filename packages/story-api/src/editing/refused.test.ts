import { EditRefused, nodeId, type Statement } from '@storystage/ast';
import { describe, expect, it } from 'vitest';
import { changeFor } from './menu.ts';
import { copyProblem, refusedWords } from './refused.ts';
import { call, choice, field, ID, mint, num, scene, text } from './testing.ts';

// What a learner sees when a change to the code isn't made (7.20; words by D).

const HERE =
  'This block has a problem, so it can’t be copied yet. Put it right first, then copy it.';
const INSIDE =
  'This block can’t be copied yet, because a block inside it has a problem. Put that one right first, then copy this one.';

describe('refusedWords', () => {
  it('says the change wasn’t made, then why', () => {
    expect(refusedWords('That can’t go here.')).toBe(
      'That change wasn’t made. That can’t go here.',
    );
  });

  it('says a reason that needs nothing before it alone', () => {
    const general = new EditRefused('would_break').reason;
    expect(refusedWords(general)).toBe(
      'That change would stop your program working, so it wasn’t made.',
    );
    for (const alone of [HERE, INSIDE, 'It’s already at the top.', 'It’s already at the bottom.'])
      expect(refusedWords(alone)).toBe(alone);
  });
});

describe('copyProblem', () => {
  const SAY = mint();
  const MOVE = mint();
  const TOGETHER = mint();
  const good = () =>
    call(
      field(ID.cat),
      'move',
      { direction: choice('MoveDirection', 'forward'), amount: num(1) },
      MOVE,
    );
  /** A do together with a move in it, and a say with no words if it's `bad`. */
  const together = (bad: boolean): Statement => ({
    id: TOGETHER,
    kind: 'doTogether',
    body: [good(), ...(bad ? [call(field(ID.cat), 'say', {}, SAY)] : [])],
  });

  it('is nothing for a good block, whatever else the film holds', () => {
    const p = scene([together(true)]);
    expect(copyProblem(p, MOVE)).toBeNull();
    expect(copyProblem(scene([together(false)]), TOGETHER)).toBeNull();
    expect(copyProblem(p, nodeId('gone01'))).toBeNull();
  });

  it('says whether the problem is the block’s own or inside it', () => {
    const p = scene([together(true)]);
    expect(copyProblem(p, SAY)).toBe(HERE);
    expect(copyProblem(p, TOGETHER)).toBe(INSIDE);
    // A wrong value is the block's own problem: it's the block that's put right.
    const far = call(
      field(ID.cat),
      'move',
      { direction: choice('MoveDirection', 'forward'), amount: text('far') },
      MOVE,
    );
    expect(copyProblem(scene([far]), MOVE)).toBe(HERE);
  });

  it('is why Duplicate copies nothing', () => {
    const p = scene([together(true)]);
    expect(changeFor(p, TOGETHER, { kind: 'duplicate' })).toEqual({ ok: false, reason: INSIDE });
    expect(changeFor(p, SAY, { kind: 'duplicate' })).toEqual({ ok: false, reason: HERE });
    expect(changeFor(p, MOVE, { kind: 'duplicate' })).toMatchObject({ ok: true });
  });
});
