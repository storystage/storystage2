import {
  applyEdits,
  nodeId,
  type Expression,
  type NodeId,
  type Program,
  type Statement,
} from '@storystage/ast';
import { sampleProgram } from '@storystage/ast/testing';
import * as Blockly from 'blockly/core';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { defineBlocks } from './definitions.ts';
import { editsFor } from './gestures.ts';
import { fromBlocks, toBlocks, type WorkspaceState } from './mapping.ts';
import { soundsFor } from './sounds.ts';

// A block on a joint (spec 02 section 5; S7's ask, 29 Nov 2026): "cat's head turn left", a turn
// whose target is `getJoint` on an object, with the joint chosen from the object's own joints.

beforeAll(() => defineBlocks());

const TURN = nodeId('jturn1');
const HEAD = nodeId('jhead1');

/** The sample with the cat turning its `joint` left a quarter, first in its script. */
function turningJoint(joint: string): Program {
  const p = sampleProgram();
  const main = p.types[0]!.methods.find((m) => m.name === 'myFirstMethod')!;
  const cat = p.types[0]!.fields.find((f) => f.name === 'cat')!;
  const turn: Statement = {
    id: TURN,
    kind: 'call',
    target: {
      id: nodeId('jget01'),
      kind: 'functionCall',
      target: {
        id: nodeId('jcat01'),
        kind: 'fieldRef',
        target: { id: nodeId('jthis1'), kind: 'this' },
        field: cat.id,
      },
      callee: { kind: 'story', name: 'getJoint' },
      args: { joint: { id: HEAD, kind: 'enum', type: 'JointId', value: joint } as Expression },
      details: {},
    } as Expression,
    callee: { kind: 'story', name: 'turn' },
    args: {
      direction: { id: nodeId('jdir01'), kind: 'enum', type: 'TurnDirection', value: 'left' },
      amount: { id: nodeId('jamt01'), kind: 'number', value: 0.25 },
    } as Record<string, Expression>,
    details: {},
  };
  return applyEdits(p, [
    { kind: 'insert', parent: main.id, slot: 'body', index: 0, label: '', node: turn },
  ]);
}

const mainOf = (p: Program) => p.types[0]!.methods.find((m) => m.name === 'myFirstMethod')!;
const catOf = (p: Program) => p.types[0]!.fields.find((f) => f.name === 'cat')!.id;

/** The studio's words: the cat's joints are its head and its tail. */
function studio(p: Program) {
  const cat = catOf(p);
  const WORDS: Record<string, string> = { head: 'head', tailBase: 'tail' };
  return {
    jointsOf: (field: NodeId) =>
      field === cat
        ? [
            { id: 'head', words: 'head' },
            { id: 'tailBase', words: 'tail' },
          ]
        : [],
    jointWord: (joint: string) =>
      WORDS[joint] ?? joint.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase(),
  };
}

let ws: Blockly.Workspace | null = null;
afterEach(() => {
  ws?.dispose();
  ws = null;
});

function loaded(p: Program, words?: ReturnType<typeof studio>): Blockly.Workspace {
  ws = new Blockly.Workspace();
  if (words) soundsFor(ws, words);
  Blockly.serialization.workspaces.load(toBlocks(p, mainOf(p)), ws);
  return ws;
}

const jointField = (space: Blockly.Workspace) =>
  space.getBlockById(HEAD)!.getField('VALUE') as Blockly.FieldDropdown;

describe('a block on a joint in Blocks', () => {
  it('draws a turn on a joint and reads it back unchanged, with or without the studio', () => {
    const p = turningJoint('head');
    for (const words of [undefined, studio(p)]) {
      const space = loaded(p, words);
      expect(jointField(space).getText()).toBe('head');
      const saved = Blockly.serialization.workspaces.save(space) as WorkspaceState;
      expect(fromBlocks(saved).body).toEqual(mainOf(p).body);
      space.dispose();
      ws = null;
    }
  });

  it('offers the object’s own joints by their words', () => {
    const p = turningJoint('head');
    expect(jointField(loaded(p, studio(p))).getOptions(false)).toEqual([
      ['head', 'head'],
      ['tail', 'tailBase'],
    ]);
  });

  it('keeps a joint the model hasn’t got, shown as written', () => {
    const p = turningJoint('leftWing');
    const space = loaded(p, studio(p));
    expect(jointField(space).getText()).toBe('left wing');
    const saved = Blockly.serialization.workspaces.save(space) as WorkspaceState;
    expect(fromBlocks(saved).body).toEqual(mainOf(p).body);
  });

  it('changes the joint as one step, named by the joint’s words', () => {
    const p = turningJoint('head');
    const words = studio(p);
    const space = loaded(p, words);
    jointField(space).setValue('tailBase');
    const after = fromBlocks(Blockly.serialization.workspaces.save(space) as WorkspaceState);
    const result = editsFor(p, after, words);
    expect(result.kind).toBe('edits');
    if (result.kind !== 'edits') return;
    expect(result.edits).toHaveLength(1);
    expect(result.label).toContain('tail');
    expect(result.label).not.toContain('tailBase');
  });
});
