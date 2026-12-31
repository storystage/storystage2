import {
  applyEdits,
  type Expression,
  type NodeId,
  type Program,
  type Statement,
} from '@storystage/ast';
import { describe, expect, it } from 'vitest';
import { checkProgram } from '../catalog/program-check.ts';
import { newAssign, newControl, newSetItem } from './build.ts';
import {
  answerAt,
  cascadeFor,
  emptySlots,
  noteAt,
  scopeAt,
  variableValue,
  wantedAt,
  type Choice,
} from './cascade.ts';
import { canDrop, type ValuePlace } from './drop.ts';
import { listsToSetAt } from './names.ts';
import {
  addSceneList,
  blankItems,
  itemCountFits,
  restartSceneList,
  sceneListsOf,
  startingItems,
} from './scene-lists.ts';
import {
  isSceneVariable,
  removeSceneVariable,
  renameSceneVariable,
  restartSceneVariable,
  sceneVariableNameProblem,
  sceneVariablesOf,
} from './scene-variables.ts';
import { call, field, ID, mint, scene, text } from './testing.ts';
import { describer } from './words.ts';

const NUMBER = { kind: 'story', name: 'Number' } as const;
const WHOLE = { kind: 'story', name: 'WholeNumber' } as const;
const TEXT = { kind: 'story', name: 'Text' } as const;
const BIPED = { kind: 'story', name: 'Biped' } as const;
const whole = (value: number): Expression => ({ id: mint(), kind: 'wholeNumber', value });

const END = { kind: 'statement', parent: ID.main, slot: 'body' } as const;
const endOf = (p: Program) => ({
  ...END,
  index: p.types[0]!.methods.find((m) => m.id === ID.main)!.body.length,
});

/** The scene with `squares`, nine whole numbers, and `clues`, two pieces of text. */
function withLists(body: Statement[] = []) {
  let program = scene(body);
  const squares = addSceneList(program, ID.scene, 'squares', WHOLE, blankItems(WHOLE, 9, mint))!;
  program = applyEdits(program, squares.edits);
  const clues = addSceneList(program, ID.scene, 'clues', TEXT, blankItems(TEXT, 2, mint))!;
  program = applyEdits(program, clues.edits);
  return { program, squares: squares.id, clues: clues.id };
}

const fieldOf = (p: Program, id: NodeId) => p.types[0]!.fields.find((f) => f.id === id)!;
const words = (choices: readonly Choice[]) => choices.map((c) => c.words);
const menu = (p: Program, place: ValuePlace) => cascadeFor(p, place, mint);

/** `node` put at the end of the method, checked as the editors do. */
function dropped(p: Program, node: Statement): Program {
  const drop = canDrop(p, endOf(p), node);
  if (!drop.ok) throw new Error(drop.reason);
  expect(checkProgram(drop.program)).toEqual([]);
  return drop.program;
}
const refusal = (p: Program, node: Statement) => {
  const drop = canDrop(p, endOf(p), node);
  return drop.ok ? null : drop.reason;
};

describe('a list that a scene remembers (27.9; spec 22, section 2.2)', () => {
  it('is made as one step, as many items as asked for, and the program is right', () => {
    const { program, squares } = withLists();
    expect(sceneListsOf(program, ID.scene).map((f) => f.name)).toEqual(['squares', 'clues']);
    expect(fieldOf(program, squares)).toMatchObject({
      type: { kind: 'array', of: WHOLE },
      initial: { kind: 'arrayOf', of: WHOLE },
    });
    expect(startingItems(fieldOf(program, squares))).toHaveLength(9);
    expect(checkProgram(program)).toEqual([]);
  });

  it('is no scene variable to the rest of the code (S7)', () => {
    const { program, squares } = withLists();
    expect(isSceneVariable(fieldOf(program, squares))).toBe(false);
    expect(sceneVariablesOf(program, ID.scene).map((f) => f.name)).toEqual(['score']);
  });

  it('has 1 to 100 items, of one of the four kinds, and a name nothing else has', () => {
    const p = scene();
    const add = (name: string, of: Parameters<typeof addSceneList>[3], items: Expression[]) =>
      addSceneList(p, ID.scene, name, of, items);
    expect(add('a', WHOLE, blankItems(WHOLE, 100, mint))).not.toBeNull();
    expect(add('a', WHOLE, blankItems(WHOLE, 101, mint))).toBeNull();
    expect(add('a', WHOLE, [])).toBeNull();
    expect(add('a', WHOLE, [text('x')])).toBeNull();
    expect(add('a', BIPED, [field(ID.cat)])).toBeNull();
    expect(add('cat', WHOLE, [whole(0)])).toBeNull();
    // A whole number is a number, as for one scene variable.
    expect(add('a', NUMBER, [whole(1)])).not.toBeNull();
    const { program } = withLists();
    expect(sceneVariableNameProblem(program, ID.scene, 'Squares')).toBe('taken');
  });

  it('starts as something else, how many included, in one step', () => {
    const { program, squares } = withLists();
    const edits = restartSceneList(program, squares, [whole(1), whole(2)])!;
    expect(edits).toHaveLength(1);
    const after = applyEdits(program, edits);
    expect(startingItems(fieldOf(after, squares))).toMatchObject([{ value: 1 }, { value: 2 }]);
    expect(restartSceneList(program, squares, [])).toBeNull();
    expect(restartSceneList(program, squares, [text('x')])).toBeNull();
    expect(restartSceneList(program, ID.score, [whole(1)])).toBeNull();
    expect(restartSceneVariable(program, squares, whole(1))).toBeNull();
  });

  it('keeps an imported list’s length past 100, or takes a smaller one', () => {
    expect(itemCountFits(120, 120)).toBe(true);
    expect(itemCountFits(110, 120)).toBe(true);
    expect(itemCountFits(121, 120)).toBe(false);
    expect(itemCountFits(100)).toBe(true);
    expect(itemCountFits(101)).toBe(false);
    expect(itemCountFits(0, 0)).toBe(false);
    expect(itemCountFits(1.5)).toBe(false);
  });

  it('is renamed and removed as a scene variable is, and kept while the code uses it', () => {
    const { program, squares } = withLists();
    const renamed = applyEdits(program, renameSceneVariable(program, squares, 'board')!);
    expect(fieldOf(renamed, squares).name).toBe('board');
    expect(removeSceneVariable(program, squares)).toHaveProperty('edits');
    const used = dropped(program, {
      ...newAssign(ID.score, mint, { field: true }),
      value: { id: mint(), kind: 'arrayLength', array: field(squares) },
    } as Statement);
    expect(removeSceneVariable(used, squares)).toHaveProperty('usedBy');
  });

  it('of objects, or with a start that’s worked out, is listed but can’t be started again', () => {
    const p = applyEdits(scene(), [
      {
        kind: 'declare',
        label: '',
        parent: ID.scene,
        index: 5,
        node: {
          id: mint(),
          kind: 'field',
          name: 'pets',
          type: { kind: 'array', of: BIPED },
          initial: { id: mint(), kind: 'arrayOf', of: BIPED, items: [field(ID.cat)] },
        },
      },
    ]);
    const [pets] = sceneListsOf(p, ID.scene);
    expect(pets!.name).toBe('pets');
    expect(startingItems(pets!)).toBeNull();
    expect(restartSceneList(p, pets!.id, [field(ID.cat)])).toBeNull();
    // Its items are offered where such an object can go.
    const turn = call(field(ID.cat), 'turnToFace', { target: { id: mint(), kind: 'none' } });
    const at = { kind: 'value', node: turn.id, slot: 'args', param: 'target' } as const;
    const offered = menu(
      applyEdits(p, [{ ...END, kind: 'insert', index: 0, node: turn, label: '' }]),
      at,
    );
    expect(words(offered)).toContain('an item of pets');
  });
});

describe('a list in the menus', () => {
  const score = (value: Expression): Statement =>
    ({ ...newAssign(ID.score, mint, { field: true }), value }) as Statement;
  const empty = (): Expression => ({ id: mint(), kind: 'none' });

  it('offers an item, and how many, where a value of that kind goes', () => {
    const { program } = withLists();
    const set = score(empty());
    const p = dropped(program, set);
    const offered = words(menu(p, { kind: 'value', node: set.id, slot: 'value' }));
    expect(offered).toContain('an item of squares');
    expect(offered).toContain('how many in squares');
    expect(offered).toContain('how many in clues');
    expect(offered).not.toContain('an item of clues');
    // The whole list isn't a number.
    expect(offered).not.toContain('squares');
    const say = call(field(ID.cat), 'say', { text: empty() });
    const said = words(
      menu(dropped(program, say), { kind: 'value', node: say.id, slot: 'args', param: 'text' }),
    );
    expect(said).toContain('an item of clues');
    expect(said).not.toContain('an item of squares');
  });

  it('asks which item from 0, says so, and takes nothing below it', () => {
    const { program, squares } = withLists();
    const item: Expression = {
      id: mint(),
      kind: 'arrayItem',
      array: field(squares),
      index: empty(),
    };
    expect(emptySlots(item)).toEqual([{ kind: 'value', node: item.id, slot: 'index' }]);
    const p = dropped(program, score(item));
    const which = emptySlots(item)[0]!;
    const numbers = menu(p, which).filter((c) => c.value?.kind === 'wholeNumber');
    // Nine squares: item 0 to item 8.
    expect(words(numbers)).toEqual(['0', '1', '2', '3', '4', '5', '6', '7', '8']);
    expect(numbers.find((c) => c.suggested)?.words).toBe('0');
    expect(words(menu(p, which))).toContain('score');
    expect(noteAt(p, which)).toBe('A list counts from 0, so its first item is item 0.');
    expect(noteAt(p, { kind: 'value', node: ID.move, slot: 'args', param: 'amount' })).toBeNull();
    expect(answerAt(p, which, 'wholeNumber', '40', mint)).toMatchObject({ ok: true });
    expect(answerAt(p, which, 'wholeNumber', '-1', mint)).toMatchObject({ ok: false });
    expect(answerAt(p, which, 'wholeNumber', '1.5', mint)).toMatchObject({ ok: false });
  });

  it('can be another list of the same kind, or any list to count', () => {
    const { program, squares } = withLists();
    const item: Expression = {
      id: mint(),
      kind: 'arrayItem',
      array: field(squares),
      index: whole(0),
    };
    const p = dropped(program, score(item));
    const other = words(menu(p, { kind: 'value', node: item.id, slot: 'array' }));
    expect(other).toContain('squares');
    expect(other).not.toContain('clues');
    const count: Expression = { id: mint(), kind: 'arrayLength', array: field(squares) };
    const q = dropped(program, score(count));
    expect(words(menu(q, { kind: 'value', node: count.id, slot: 'array' }))).toEqual([
      'squares',
      'clues',
    ]);
  });

  it('offers any list’s items where any value goes, as in "="', () => {
    const { program } = withLists();
    const test: Expression = {
      id: mint(),
      kind: 'compare',
      op: 'equal',
      left: empty(),
      right: empty(),
    };
    const p = dropped(program, { ...newControl('if', mint), condition: test } as Statement);
    const offered = words(menu(p, { kind: 'value', node: test.id, slot: 'left' }));
    expect(offered).toContain('an item of squares');
    expect(offered).toContain('an item of clues');
    expect(new Set(offered).size).toBe(offered.length);
  });

  it('sets one item: which, then what to', () => {
    const { program, squares } = withLists();
    const lists = listsToSetAt(program, endOf(program));
    expect(lists.map((v) => v.name)).toEqual(['squares', 'clues']);
    const set = newSetItem(squares, mint, lists[0]);
    if (set.kind !== 'assign' || set.target.kind !== 'arrayItem') throw new Error('not one item');
    expect(emptySlots(set)).toEqual([
      { kind: 'value', node: set.target.id, slot: 'index' },
      { kind: 'value', node: set.id, slot: 'value' },
    ]);
    const p = dropped(program, set);
    expect(wantedAt(p, { kind: 'value', node: set.id, slot: 'value' })).toEqual(WHOLE);
    expect(wantedAt(p, { kind: 'value', node: set.target.id, slot: 'array' })).toEqual({
      kind: 'array',
      of: WHOLE,
    });
    const done = {
      ...set,
      target: { ...set.target, index: whole(4) },
      value: whole(1),
    } as Statement;
    expect(describer(program).inside(done, ID.scene)).toBe('set item 4 of squares to 1');
    expect(refusal(program, { ...done, value: text('x') } as Statement)).not.toBeNull();
  });

  it('sets the whole list to another, or to a new one with something in it', () => {
    const { program, squares } = withLists();
    const set = newAssign(squares, mint, { field: true });
    const p = dropped(program, set);
    const offered = menu(p, { kind: 'value', node: set.id, slot: 'value' });
    expect(words(offered)).toEqual(['squares', 'A new list']);
    expect(emptySlots(offered[1]!.value!)).toHaveLength(2);
  });
});

describe('a loop through a list', () => {
  const loopOver = (list: NodeId, body: Statement[] = []): Statement =>
    ({ ...newControl('forEach', mint), items: field(list), body }) as Statement;
  const loopIn = (p: Program, id: NodeId) =>
    p.types[0]!.methods.find((m) => m.id === ID.main)!.body.find((s) => s.id === id);

  it('offers every list, and its item becomes what the list holds', () => {
    const { program, squares, clues } = withLists();
    const asked = newControl('forEach', mint);
    const waiting = dropped(program, asked);
    const offered = menu(waiting, { kind: 'value', node: asked.id, slot: 'items' });
    expect(words(offered)).toEqual(['squares', 'clues', 'A new, empty list']);
    const loop = loopOver(squares);
    const p = dropped(program, loop);
    expect(loopIn(p, loop.id)).toMatchObject({ item: { type: WHOLE } });
    // Inside, the item is a whole number.
    const drop = canDrop(
      p,
      { kind: 'statement', parent: loop.id, slot: 'body', index: 0 },
      score(p),
    );
    expect(drop.ok).toBe(true);
    // Given another list, as one step that undoes as one.
    const change = canDrop(p, { kind: 'value', node: loop.id, slot: 'items' }, field(clues));
    if (!change.ok) throw new Error(change.reason);
    expect(change.edits.map((e) => e.kind)).toEqual(['retype', 'setArgument']);
    expect(new Set(change.edits.map((e) => e.label)).size).toBe(1);
    expect(loopIn(change.program, loop.id)).toMatchObject({ item: { type: TEXT } });
    expect(checkProgram(change.program)).toEqual([]);
  });

  /** "set score to item", with the loop's own item. */
  function score(p: Program): Statement {
    const loop = p.types[0]!.methods[0]!.body.at(-1)!;
    if (loop.kind !== 'forEach') throw new Error('no loop');
    return {
      ...newAssign(ID.score, mint, { field: true }),
      value: variableValue({ id: loop.item.id }, mint),
    } as Statement;
  }

  it('keeps to lists that fit once its item is used, and refuses one that would break it', () => {
    const { program, squares, clues } = withLists();
    const loop = loopOver(squares);
    const p = dropped(program, loop);
    const used = canDrop(
      p,
      { kind: 'statement', parent: loop.id, slot: 'body', index: 0 },
      score(p),
    );
    if (!used.ok) throw new Error(used.reason);
    const at = { kind: 'value', node: loop.id, slot: 'items' } as const;
    expect(words(menu(used.program, at))).toEqual(['squares', 'A new, empty list']);
    expect(canDrop(used.program, at, field(clues)).ok).toBe(false);
  });

  it('sees the list from inside, whatever block it’s in', () => {
    const { program, squares } = withLists([call(field(ID.cat), 'say', { text: text('x') })]);
    expect(scopeAt(program, ID.move).filter((v) => v.id === squares)).toEqual([
      {
        id: squares,
        name: 'squares',
        type: { kind: 'array', of: WHOLE },
        assignable: true,
        field: true,
      },
    ]);
  });
});
