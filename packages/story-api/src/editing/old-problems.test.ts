import { EditSession, serializeProgram, type EditOperation, type NodeId } from '@storystage/ast';
import { describe, expect, it } from 'vitest';
import { checkProgram } from '../catalog/program-check.ts';
import { canDrop, type Candidate, type Place } from './drop.ts';
import { changeFor } from './menu.ts';
import { call, choice, field, ID, mint, num, scene, text } from './testing.ts';

/**
 * A film that already holds problems, as some imported from Alice do, can be changed and put right
 * a block at a time (issue 1394). Both editors make their edits with `canDrop`, and the studio's
 * session has the last word, so the two must agree.
 */
const SAY = mint();
const MOVE = mint();
const start = () =>
  scene([
    // No words, and a distance that's text.
    call(field(ID.cat), 'say', {}, SAY),
    call(
      field(ID.cat),
      'move',
      { direction: choice('MoveDirection', 'forward'), amount: text('far') },
      MOVE,
    ),
  ]);
const open = () => new EditSession<string>(start(), { check: (p) => checkProgram(p) });
const wrong = (s: EditSession<string>) => checkProgram(s.program()).map((p) => p.node);

const at = (index: number): Place => ({
  kind: 'statement',
  parent: ID.main,
  slot: 'body',
  index,
});
const arg = (node: NodeId, param: string): Place => ({ kind: 'value', node, slot: 'args', param });

/** Drops `what`, as both editors do, and gives the reason if it's refused: the same from both. */
function drop(s: EditSession<string>, place: Place, what: Candidate): string | null {
  const made = canDrop(s.program(), place, what);
  if (made.ok) {
    const done = s.apply(made.edits, made.label, 'test');
    return done.ok ? null : `Only the session refused it: ${done.reason}`;
  }
  // The session refuses it too, with the same words, if it's asked.
  const edit = (
    place.kind === 'value'
      ? { ...place, kind: 'setArgument', value: what, label: 'Change' }
      : { ...place, kind: 'insert', node: what, label: 'Add' }
  ) as EditOperation;
  expect(s.apply([edit], 'Change', 'test')).toEqual({ ok: false, reason: made.reason });
  return made.reason;
}
const remove = (s: EditSession<string>, node: NodeId) =>
  s.apply([{ kind: 'remove', node, label: 'Remove' }], 'Remove', 'test');

describe('a film with two old problems', () => {
  it('has them to start with', () => {
    expect(wrong(open())).toEqual([SAY, MOVE]);
  });

  it('takes a note, a new block and a move of a bad one', () => {
    const s = open();
    expect(drop(s, at(0), { id: mint(), kind: 'comment', text: 'Mend these' })).toBeNull();
    expect(drop(s, at(1), call(field(ID.cat), 'say', { text: text('Hi') }))).toBeNull();
    expect(drop(s, at(0), { existing: MOVE })).toBeNull();
    expect(wrong(s)).toHaveLength(2);
  });

  it('can be put right one at a time, in either order', () => {
    const say = (s: EditSession<string>) => drop(s, arg(SAY, 'text'), text('Hello'));
    const move = (s: EditSession<string>) => drop(s, arg(MOVE, 'amount'), num(2));
    for (const [first, then, left] of [
      [say, move, MOVE],
      [move, say, SAY],
    ] as const) {
      const s = open();
      expect(first(s)).toBeNull();
      expect(wrong(s)).toEqual([left]);
      expect(then(s)).toBeNull();
      expect(wrong(s)).toEqual([]);
    }
  });

  it('can lose a bad block, and undo and redo go through every step', () => {
    const s = open();
    const seen = [serializeProgram(s.program())];
    const step = (ok: boolean) => {
      expect(ok).toBe(true);
      seen.push(serializeProgram(s.program()));
    };
    step(drop(s, at(0), { id: mint(), kind: 'comment', text: 'Mend these' }) === null);
    step(remove(s, SAY).ok);
    step(drop(s, arg(MOVE, 'amount'), num(2)) === null);
    expect(wrong(s)).toEqual([]);
    for (let i = seen.length - 2; i >= 0; i--) {
      s.undo();
      expect(serializeProgram(s.program())).toBe(seen[i]);
    }
    for (const now of seen.slice(1)) {
      s.redo();
      expect(serializeProgram(s.program())).toBe(now);
    }
  });

  it('won’t copy a bad block, for its own problem, until it’s put right', () => {
    const s = open();
    const copy = () => changeFor(s.program(), SAY, { kind: 'duplicate' });
    // Its copy would be a problem more.
    expect(copy()).toEqual({
      ok: false,
      reason:
        'This block has a problem, so it can’t be copied yet. Put it right first, then copy it.',
    });
    expect(drop(s, arg(SAY, 'text'), text('Hello'))).toBeNull();
    const made = copy();
    expect(made.ok && s.apply(made.edits, made.label, 'test')).toEqual({ ok: true });
    // The other old problem is still there, and never stopped it.
    expect(wrong(s)).toEqual([MOVE]);
  });

  it('still refuses a problem an edit adds, for what that edit does', () => {
    const s = open();
    const before = serializeProgram(s.program());
    const wrongType = drop(s, arg(ID.move, 'amount'), text('far'));
    // Good code made bad, in a film that has other problems: refused just as in one with none.
    const healthy = new EditSession<string>(scene(), { check: (p) => checkProgram(p) });
    expect(wrongType).not.toBeNull();
    expect(drop(healthy, arg(ID.move, 'amount'), text('far'))).toBe(wrongType);
    // A new block with a problem of its own, and a second wrong value in a block that has one.
    expect(drop(s, at(0), call(field(ID.cat), 'move', { amount: text('far') }))).not.toBeNull();
    expect(drop(s, arg(MOVE, 'direction'), num(3))).not.toBeNull();
    expect(serializeProgram(s.program())).toBe(before);
  });
});
