import { describe, expect, it } from 'vitest';
import { newCall, newControl } from './build.ts';
import type { Expression } from '@storystage/ast';
import { canDrop, placeAfter, placeBefore, questionPlaces, valuePlacesIn } from './drop.ts';
import { call, choice, field, ID, mint, none, num, scene, text } from './testing.ts';
import { word } from './words.ts';

const program = scene();
const end = { kind: 'statement', parent: ID.main, slot: 'body', index: 2 } as const;
const amount = { kind: 'value', node: ID.move, slot: 'args', param: 'amount' } as const;

describe('a statement’s places (decision 0077)', () => {
  it('are just before it and just after it, in its own list', () => {
    expect(placeBefore(program, ID.say)).toEqual({
      kind: 'statement',
      parent: ID.main,
      slot: 'body',
      index: 0,
    });
    expect(placeAfter(program, ID.say)).toMatchObject({ parent: ID.main, index: 1 });
    // Inside a container, the container's list.
    expect(placeBefore(program, ID.move)).toMatchObject({
      parent: ID.together,
      slot: 'body',
      index: 0,
    });
    // After the last is the end, where a new block goes.
    expect(placeAfter(program, ID.together)).toEqual(end);
  });

  it('are null for what isn’t a statement, or isn’t there', () => {
    expect(placeBefore(program, ID.amount)).toBeNull();
    expect(placeAfter(program, ID.main)).toBeNull();
    expect(placeBefore(program, ID.cat)).toBeNull();
    expect(placeBefore(program, 'gone00' as typeof ID.say)).toBeNull();
  });
});

describe('statement places', () => {
  it('take a new block, as one insert with its label', () => {
    const result = canDrop(program, end, call(field(ID.cat), 'say', { text: text('Bye') }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.edits).toHaveLength(1);
    expect(result.edits[0]).toMatchObject({ kind: 'insert', parent: ID.main, index: 2 });
    expect(result.label).toBe('Make cat say Bye');
    expect(result.program.types[0]!.methods[0]!.body).toHaveLength(3);
  });

  it('take a new block from the palette, with its values still empty', () => {
    const block = newCall(program, field(ID.cat), { kind: 'story', name: 'move' }, false, mint);
    expect(canDrop(program, end, block).ok).toBe(true);
  });

  it('take a control tile', () => {
    expect(canDrop(program, end, newControl('count', mint))).toMatchObject({
      ok: true,
      label: 'Add count up to ???',
    });
  });

  it('refuse a value', () => {
    expect(canDrop(program, end, num(2))).toEqual({
      ok: false,
      reason: 'Only a block that does something can go here.',
    });
  });

  it('refuse a block the object doesn’t have', () => {
    const result = canDrop(
      program,
      end,
      call(field(ID.chair), 'walkTo', { target: field(ID.cat) }),
    );
    expect(result.ok).toBe(false);
  });

  it('move a statement already there, into another list', () => {
    const into = { kind: 'statement', parent: ID.together, slot: 'body', index: 0 } as const;
    const result = canDrop(program, into, { existing: ID.say });
    expect(result).toMatchObject({ ok: true, label: 'Move cat say Hello into do together' });
    if (result.ok) expect(result.edits[0]).toMatchObject({ kind: 'move', node: ID.say });
  });

  // A place counts the list as it's drawn, with the statement still in it; the AST's `move`
  // counts after it has left. `canDrop` turns one into the other (S5's review of #167).
  const order = (p: typeof program) => p.types[0]!.methods[0]!.body.map((s) => s.id);

  it('move a statement down its own list, to a place counted as the list is drawn', () => {
    // [say, together]: the end of the list is place 2, below together.
    const result = canDrop(program, end, { existing: ID.say });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.edits[0]).toMatchObject({ kind: 'move', node: ID.say, index: 1 });
    expect(order(result.program)).toEqual([ID.together, ID.say]);
  });

  it('move a statement up its own list, where the counts agree', () => {
    const top = { kind: 'statement', parent: ID.main, slot: 'body', index: 0 } as const;
    const result = canDrop(program, top, { existing: ID.together });
    expect(result.ok).toBe(true);
    if (result.ok) expect(order(result.program)).toEqual([ID.together, ID.say]);
  });

  it('leave a statement where it is, above or below itself', () => {
    for (const index of [0, 1]) {
      const here = { kind: 'statement', parent: ID.main, slot: 'body', index } as const;
      const result = canDrop(program, here, { existing: ID.say });
      expect(result.ok).toBe(true);
      if (result.ok) expect(order(result.program)).toEqual([ID.say, ID.together]);
    }
  });

  it('refuse to put a block inside itself, with S2’s words', () => {
    const into = { kind: 'statement', parent: ID.together, slot: 'body', index: 0 } as const;
    expect(canDrop(program, into, { existing: ID.together })).toEqual({
      ok: false,
      reason: 'A block can’t go inside itself.',
    });
  });
});

describe('value places', () => {
  it('take a value that fits', () => {
    expect(canDrop(program, amount, num(2))).toMatchObject({
      ok: true,
      label: 'Change 1 to 2 in cat move',
    });
  });

  it('refuse a value that doesn’t fit, in plain words', () => {
    const result = canDrop(program, amount, text('far'));
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.reason).toContain('amount');
  });

  it('refuse a block that does something', () => {
    expect(canDrop(program, amount, call(field(ID.cat), 'say'))).toMatchObject({ ok: false });
  });

  it('refuse to move a statement into a value', () => {
    expect(canDrop(program, amount, { existing: ID.say })).toMatchObject({ ok: false });
  });
});

describe('where a question goes (the owner’s choice of 30 Nov)', () => {
  const distance = (): Expression => ({
    id: mint(),
    kind: 'functionCall',
    target: field(ID.cat),
    callee: { kind: 'story', name: 'getDistanceTo' },
    args: { other: field(ID.chair) },
    details: {},
  });

  it('is any value in the code, in reading order, a value inside a value too', () => {
    const inside = scene([call(field(ID.cat), 'move', { amount: distance() })]);
    const places = valuePlacesIn(inside, ID.main).map(
      (p) =>
        `${p.node === ID.say ? 'say' : p.node === ID.move ? 'move' : 'other'} ${p.slot} ${p.param ?? ''}`,
    );
    expect(places.slice(0, 5)).toEqual([
      'say target ',
      'say args text',
      'move target ',
      'move args direction',
      'move args amount',
    ]);
    // The distance's own target and its "other", inside the new move's amount.
    expect(places.slice(5)).toEqual([
      'other target ',
      'other args amount',
      'other target ',
      'other args other',
    ]);
    expect(valuePlacesIn(inside, ID.say)).toEqual([]);
  });

  it('marks only the values a question fits', () => {
    expect(questionPlaces(program, ID.main, distance())).toEqual([amount]);
  });

  it('has words for a question dropped where it can’t go', () => {
    expect(word('drop.questionHere')).toMatch(/^A question goes into a value/);
    expect(word('drop.questionNowhere')).toMatch(/^A question goes into a value/);
  });
});

// A film from Alice can move a joint (spec 25, section 2.4), and no other film can.
describe('a joint, dropped on what does a block', () => {
  const joint = (target: Expression = field(ID.cat)): Expression => ({
    id: mint(),
    kind: 'functionCall',
    target,
    callee: { kind: 'story', name: 'getJoint' },
    args: { joint: choice('JointId', 'head') },
    details: {},
  });
  const args = (name: string): Record<string, Expression> =>
    name === 'move'
      ? { direction: choice('MoveDirection', 'left'), amount: num(1) }
      : { target: field(ID.chair), amount: num(1) };
  const onto = (name: string, on: Expression, value: Expression) => {
    const block = call(on, name, name === 'turnToFace' ? { target: field(ID.chair) } : args(name));
    return canDrop(scene([block]), { kind: 'value', node: block.id, slot: 'target' }, value);
  };
  const refused = { ok: false, reason: word('check.wrongHere') };

  it.each(['move', 'moveToward', 'moveAwayFrom'])('%s takes one only if it has one', (name) => {
    expect(onto(name, field(ID.cat), joint())).toEqual(refused);
    expect(onto(name, none(), joint())).toEqual(refused);
    expect(onto(name, joint(), joint())).toMatchObject({ ok: true });
    expect(onto(name, joint(), field(ID.cat))).toEqual(refused);
    expect(onto(name, field(ID.cat), field(ID.chair))).toMatchObject({ ok: true });
  });

  it('a new one from the palette is refused, and its place isn’t marked', () => {
    expect(onto('move', field(ID.cat), joint(none()))).toEqual(refused);
    expect(questionPlaces(program, ID.main, joint())).not.toContainEqual({
      kind: 'value',
      node: ID.move,
      slot: 'target',
    });
  });

  it('still goes in a block that any film can have on a joint', () => {
    expect(onto('turnToFace', field(ID.cat), joint())).toMatchObject({ ok: true });
    expect(onto('turnToFace', joint(), field(ID.cat))).toMatchObject({ ok: true });
  });
});

describe('what’s wrong elsewhere', () => {
  it('never stops a drop that is fine in itself', () => {
    const broken = scene([], [call(field(ID.chair), 'walkTo', { target: field(ID.cat) })]);
    expect(canDrop(broken, end, call(field(ID.cat), 'say', { text: text('Hi') })).ok).toBe(true);
  });

  it('never stops a value that fits, in a statement that was wrong already', () => {
    // The problems an edit could make are looked for only in the statement it changes, and the
    // problems it had already only there too (3h): "far" was wrong before the direction changed.
    const far = mint();
    const broken = scene([
      call(
        field(ID.cat),
        'move',
        { direction: choice('MoveDirection', 'forward'), amount: text('far') },
        far,
      ),
    ]);
    const direction = { kind: 'value', node: far, slot: 'args', param: 'direction' } as const;
    expect(canDrop(broken, direction, choice('MoveDirection', 'backward')).ok).toBe(true);
  });

  it('never stops a value that fits, with a problem elsewhere', () => {
    const broken = scene([], [call(field(ID.chair), 'walkTo', { target: field(ID.cat) })]);
    expect(canDrop(broken, amount, num(3)).ok).toBe(true);
  });
});
