import { applyEdits, nodeId, type Program, type Statement } from '@storystage/ast';
import { sampleProgram } from '@storystage/ast/testing';
import * as Blockly from 'blockly/core';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { defineBlocks } from './definitions.ts';
import { editsFor } from './gestures.ts';
import { fromBlocks, toBlocks, type WorkspaceState } from './mapping.ts';

// A film can hold a choice StoryStage hasn't got (issue 1394). Blockly shows its first choice for a
// value it doesn't list, so the next edit would have written that to the film.

beforeAll(() => defineBlocks());

const DIRECTION = nodeId('ucdir1');
const mainOf = (p: Program) => p.types[0]!.methods.find((m) => m.name === 'myFirstMethod')!;

function moving(direction: string): Program {
  const p = sampleProgram();
  const move: Statement = {
    id: nodeId('ucmov1'),
    kind: 'call',
    target: { id: nodeId('ucths1'), kind: 'this' },
    callee: { kind: 'story', name: 'move' },
    args: {
      direction: { id: DIRECTION, kind: 'enum', type: 'MoveDirection', value: direction },
      amount: { id: nodeId('ucamt1'), kind: 'number', value: 1 },
    },
    details: {},
  };
  return applyEdits(p, [
    { kind: 'insert', parent: mainOf(p).id, slot: 'body', index: 0, label: '', node: move },
  ]);
}

let ws: Blockly.Workspace | null = null;
afterEach(() => {
  ws?.dispose();
  ws = null;
});
function loaded(p: Program) {
  ws = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(toBlocks(p, mainOf(p)), ws);
  return ws.getBlockById(DIRECTION)!.getField('VALUE') as Blockly.FieldDropdown;
}
const read = () => fromBlocks(Blockly.serialization.workspaces.save(ws!) as WorkspaceState);
const values = (f: Blockly.FieldDropdown) => f.getOptions(false).map((o) => o[1]);

describe('a choice StoryStage hasn’t got', () => {
  it('is shown as it’s written, and reading the blocks back changes nothing', () => {
    const p = moving('sideWays');
    const field = loaded(p);
    expect(field.getText()).toBe('side ways');
    expect(values(field)).toContain('sideWays');
    expect(read().body).toEqual(mainOf(p).body);
    expect(editsFor(p, read(), {}).kind).toBe('none');
  });

  it('can be put right, and then isn’t offered any more', () => {
    const p = moving('sideWays');
    const field = loaded(p);
    field.setValue('backward');
    expect(field.getText()).toBe('backward');
    expect(values(field)).not.toContain('sideWays');
    const result = editsFor(p, read(), {});
    expect(result).toMatchObject({ kind: 'edits', edits: [{ kind: 'setArgument' }] });
  });

  it('leaves the list alone for a choice it has', () => {
    const field = loaded(moving('left'));
    expect(field.getText()).toBe('left');
    expect(new Set(values(field)).size).toBe(values(field).length);
  });
});
