import type { Expression, NodeId } from '@storystage/ast';
import { describe, expect, it } from 'vitest';
import { NEW_LIST, listItems, listStartOf, rowsOf, type ListStart } from './listStart.ts';

// How a list starts, as its dialog has it (workplan 27.9; spec 22, section 2.2).

const minted = () => {
  let n = 0;
  return () => `mint${n++}ab` as NodeId;
};
const whole = (...values: number[]): Expression[] =>
  values.map((value, i) => ({ id: `item${i}ab` as NodeId, kind: 'wholeNumber', value }));
const list = (more: Partial<ListStart> = {}): ListStart => ({ ...NEW_LIST, each: '0', ...more });
const values = (l: ListStart) => {
  const made = listItems(l, 'WholeNumber', minted());
  return 'items' in made ? made.items.map((x) => (x as { value: unknown }).value) : made;
};

describe('how a list starts', () => {
  it('is as many as asked for, each the same but for those changed by hand', () => {
    expect(values(list({ count: '4', changed: { 1: '7' } }))).toEqual([0, 7, 0, 0]);
  });

  it('gives every item an id of its own', () => {
    const made = listItems(list({ count: '100' }), 'WholeNumber', minted());
    expect('items' in made && new Set(made.items.map((x) => x.id)).size).toBe(100);
  });

  it('keeps what was typed in a row while how many changes', () => {
    const nine = list({ count: '9', changed: { 8: '5' } });
    expect(rowsOf({ ...nine, count: '1' })).toEqual(['0']);
    expect(rowsOf({ ...nine, count: '' })).toEqual([]);
    expect(rowsOf({ ...nine, count: '12' })[8]).toBe('5');
  });

  it('opens with the commonest value, or the first of those, and the rest as changed by hand', () => {
    expect(listStartOf(whole(0, 1, 1, 2))).toEqual({
      count: '4',
      each: '1',
      changed: { 0: '0', 3: '2' },
      now: 4,
    });
    expect(listStartOf(whole(2, 1, 1, 2)).each).toBe('2');
  });

  it('says why it won’t do: how many, what each starts as, and a row', () => {
    const only = 'Use a whole number from 1 to 100.';
    for (const count of ['', '0', '-3', '2.5', 'nine'])
      expect(values(list({ count })), count).toMatchObject({ count: only });
    expect(values(list({ count: '101' }))).toMatchObject({
      count: 'A list can have 100 items at most.',
    });
    expect(values(list({ each: 'x', changed: { 1: '4', 2: '1.5', 7: 'y' } }))).toEqual({
      count: null,
      each: 'Use a whole number, such as 0 or 3.',
      // Row 0 is only what each starts as, and there's no row 7.
      changed: { 2: 'Use a whole number, such as 0 or 3.' },
    });
  });

  it('lets a longer list from an import stay as long as it is, or be shorter', () => {
    const long = listStartOf(whole(...Array.from({ length: 150 }, () => 0)));
    expect((values(long) as unknown[]).length).toBe(150);
    expect((values({ ...long, count: '120' }) as unknown[]).length).toBe(120);
    expect(values({ ...long, count: '151' })).toMatchObject({
      count: 'A list can have 150 items at most.',
    });
  });

  it('gives back a very small number as it was', () => {
    const tiny: Expression = { id: 'tinyab' as NodeId, kind: 'number', value: 1e-7 };
    const made = listItems(listStartOf([tiny]), 'Number', minted());
    expect('items' in made && made.items).toMatchObject([{ kind: 'number', value: 1e-7 }]);
  });
});
