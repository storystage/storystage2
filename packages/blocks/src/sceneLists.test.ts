/**
 * A list that a scene remembers, in Blocks (27.9; spec 22, section 2.2; spec 14, 2.7.1): one of its
 * items set by a block, and a loop given it by hand.
 */
import {
  applyEdits,
  idMinter,
  type Expression,
  type NodeId,
  type Program,
  type Statement,
} from '@storystage/ast';
import { sampleProgram } from '@storystage/ast/testing';
import {
  addSceneList,
  blankItems,
  canDrop,
  listInReach,
  newControl,
  newSetItem,
  variableValue,
} from '@storystage/story-api/editing';
import { checkProgram } from '@storystage/story-api/program-check';
import * as Blockly from 'blockly/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { defineBlocks } from './definitions.ts';
import { dropFromPalette, type Ask } from './drops.ts';
import { editsFor } from './gestures.ts';
import { fromBlocks, toBlocks, type FromBlocks, type WorkspaceState } from './mapping.ts';
import { nodeType } from './shapes.ts';
import { toolboxFor } from './toolbox.ts';

beforeAll(() => defineBlocks());

const WHOLE = { kind: 'story', name: 'WholeNumber' } as const;
const TEXT = { kind: 'story', name: 'Text' } as const;
type Loop = Extract<Statement, { kind: 'forEach' }>;

/** The sample's first method, emptied, in a scene that remembers `squares` and `clues`. */
function withLists() {
  const sample = sampleProgram();
  const scene = sample.types[0]!;
  const main = scene.methods.find((m) => m.name === 'myFirstMethod')!;
  let program: Program = {
    ...sample,
    types: sample.types.map((t) =>
      t === scene
        ? { ...t, methods: t.methods.map((m) => (m === main ? { ...m, body: [] } : m)) }
        : t,
    ),
  };
  const add = (name: string, of: typeof WHOLE | typeof TEXT, count: number) => {
    const made = addSceneList(
      program,
      scene.id,
      name,
      of,
      blankItems(of, count, idMinter(program)),
    )!;
    program = applyEdits(program, made.edits);
    return made.id;
  };
  const squares = add('squares', WHOLE, 9);
  const clues = add('clues', TEXT, 2);
  return { program, main: main.id, squares, clues };
}

const bodyOf = (p: Program, main: NodeId) =>
  p.types.flatMap((t) => t.methods).find((m) => m.id === main)!.body;
const readOf = (owner: NodeId, body: readonly Statement[]): FromBlocks => ({
  owner,
  body,
  args: {},
  details: {},
});

/** The method with a loop through `clues` in it, and `inside` in the loop. */
function withLoop(inside: (item: NodeId, mint: () => NodeId) => readonly Statement[] = () => []) {
  const lists = withLists();
  const mint = idMinter(lists.program);
  const loop = newControl('forEach', mint) as Loop;
  const node = {
    ...loop,
    items: variableValue({ id: lists.clues, field: true }, mint),
    item: { ...loop.item, type: TEXT },
    body: inside(loop.item.id, mint),
  };
  const place = { kind: 'statement', parent: lists.main, slot: 'body', index: 0 } as const;
  const drop = canDrop(lists.program, place, node);
  if (!drop.ok) throw new Error(drop.reason);
  return { ...lists, program: drop.program, loop: bodyOf(drop.program, lists.main)[0] as Loop };
}

describe('"set item … of … to …"', () => {
  it('is in the palette after "set", only while there is a list to set', () => {
    const { program, main, squares } = withLists();
    const scene = program.types[0]!;
    const self: Expression = { id: 'palette1' as NodeId, kind: 'this' };
    const control = (p: Program, owner: NodeId) =>
      toolboxFor(p, self, scene.id, 'actions', [], listInReach(p, owner)).contents.flatMap((c) =>
        c.kind === 'block' && c.data?.startsWith('control:') ? [c] : [],
      );
    const drawn = control(program, main);
    const keys = drawn.map((c) => c.data);
    expect(keys.slice(-3)).toEqual(['control:assign', 'control:setItem', 'control:comment']);
    const own = drawn.find((c) => c.data === 'control:setItem')!;
    expect(own.type).toBe(nodeType('assign'));
    expect(JSON.stringify(own)).toContain(nodeType('arrayItem'));
    // Nothing to set an item of: no block for it.
    const bare = {
      ...program,
      types: [
        { ...scene, fields: scene.fields.filter((f) => f.type.kind !== 'array') },
        ...program.types.slice(1),
      ],
    };
    expect(scene.fields.some((f) => f.id === squares)).toBe(true);
    expect(control(bare, main).map((c) => c.data)).not.toContain('control:setItem');
  });

  it('asks which item and then what to, and is one step', async () => {
    const { program, main, squares } = withLists();
    const asked: string[] = [];
    const answers: Expression[] = [
      { id: 'answer1' as NodeId, kind: 'wholeNumber', value: 0 },
      { id: 'answer2' as NodeId, kind: 'wholeNumber', value: 7 },
    ];
    const ask: Ask = ({ label }) => {
      asked.push(label);
      return Promise.resolve(answers.shift()!);
    };
    const fresh = {
      place: { kind: 'statement', parent: main, slot: 'body', index: 0 },
      node: newSetItem(squares, idMinter(program), { field: true }),
    } as const;
    const outcome = await dropFromPalette(program, fresh, ask);
    expect(asked).toEqual(['which item', 'value']);
    if (outcome.kind !== 'edits') throw new Error(JSON.stringify(outcome));
    expect(outcome.edits.map((e) => e.kind)).toEqual(['insert']);
    const after = applyEdits(program, outcome.edits);
    expect(bodyOf(after, main)[0]).toMatchObject({
      kind: 'assign',
      target: {
        kind: 'arrayItem',
        array: { kind: 'fieldRef', field: squares },
        index: { kind: 'wholeNumber', value: 0 },
      },
      value: { kind: 'wholeNumber', value: 7 },
    });
    expect(checkProgram(after)).toEqual(checkProgram(program));
    // Drawn as a block, and read back the same.
    const method = after.types.flatMap((t) => t.methods).find((m) => m.id === main)!;
    const ws = new Blockly.Workspace();
    Blockly.serialization.workspaces.load(toBlocks(after, method), ws);
    const read = fromBlocks(Blockly.serialization.workspaces.save(ws) as WorkspaceState);
    ws.dispose();
    expect(editsFor(after, read)).toEqual({ kind: 'none' });
  });
});

describe('a list dragged by hand into a loop', () => {
  it('gives the loop’s item the list’s own kind, in the same step', () => {
    const { program, main, squares, loop } = withLoop();
    const items = variableValue({ id: squares, field: true }, idMinter(program));
    const result = editsFor(program, readOf(main, [{ ...loop, items }]));
    if (result.kind !== 'edits') throw new Error(result.kind);
    expect(result.edits.map((e) => e.kind)).toEqual(['retype', 'setArgument']);
    // Named for the list, as the same change is in Tiles.
    expect(result.label).toBe(result.edits[1]!.label);
    expect(result.label).toContain('squares');
    const after = applyEdits(program, result.edits);
    expect((bodyOf(after, main)[0] as Loop).item).toMatchObject({ id: loop.item.id, type: WHOLE });
    expect(checkProgram(after)).toEqual(checkProgram(program));
  });

  it('leaves the item alone while a block inside uses it, for the check to refuse', () => {
    const { program, main, squares, loop } = withLoop((item, mint) => [
      {
        id: mint(),
        kind: 'local',
        name: 'clue',
        type: TEXT,
        value: { id: mint(), kind: 'variableRef', variable: item },
      } as Statement,
    ]);
    const items = variableValue({ id: squares, field: true }, idMinter(program));
    const result = editsFor(program, readOf(main, [{ ...loop, items }]));
    expect(result.kind === 'edits' && result.edits.map((e) => e.kind)).toEqual(['setArgument']);
  });

  it('changes nothing else when the new list holds the same kind', () => {
    const { program, main, clues, loop } = withLoop();
    const items = variableValue({ id: clues, field: true }, idMinter(program));
    const result = editsFor(program, readOf(main, [{ ...loop, items }]));
    expect(result.kind === 'edits' && result.edits.map((e) => e.kind)).toEqual(['setArgument']);
  });
});
