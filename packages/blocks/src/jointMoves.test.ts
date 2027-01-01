import {
  applyEdits,
  nodeId,
  type Expression,
  type Program,
  type Statement,
  type TypeRef,
} from '@storystage/ast';
import { sampleProgram } from '@storystage/ast/testing';
import { detailsToAdd } from '@storystage/story-api/editing';
import * as Blockly from 'blockly/core';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { targetCheck } from './checks.ts';
import { defineBlocks } from './definitions.ts';
import { editsFor } from './gestures.ts';
import { fromBlocks, toBlocks, type WorkspaceState } from './mapping.ts';
import { TARGET, argInput } from './shapes.ts';

// A film from Alice can move a joint (spec 25, section 2.4). A learner can change that block, but
// can't put a joint in any other `move`, in that film or in one of their own.

beforeAll(() => defineBlocks());

const MOVES = ['move', 'moveToward', 'moveAwayFrom'] as const;
const mainOf = (p: Program) => p.types[0]!.methods.find((m) => m.name === 'myFirstMethod')!;
const field = (p: Program, name: string) => p.types[0]!.fields.find((f) => f.name === name)!.id;

const object = (p: Program, id: string): Expression => ({
  id: nodeId(`${id}a`),
  kind: 'fieldRef',
  target: { id: nodeId(`${id}b`), kind: 'this' },
  field: field(p, 'cat'),
});
const joint = (p: Program, id: string, name: string): Expression => ({
  id: nodeId(id),
  kind: 'functionCall',
  target: object(p, id),
  callee: { kind: 'story', name: 'getJoint' },
  args: { joint: { id: nodeId(`${id}c`), kind: 'enum', type: 'JointId', value: name } },
  details: {},
});
const vehicle = (p: Program, id: string): Expression => ({
  id: nodeId(id),
  kind: 'functionCall',
  target: object(p, id),
  callee: { kind: 'story', name: 'getVehicle' },
  args: {},
  details: {},
});
function moving(p: Program, id: string, name: string, target: Expression): Statement {
  const amount: Expression = { id: nodeId(`${id}n`), kind: 'number', value: 0.1 };
  return {
    id: nodeId(id),
    kind: 'call',
    target,
    callee: { kind: 'story', name },
    args:
      name === 'move'
        ? {
            direction: { id: nodeId(`${id}d`), kind: 'enum', type: 'MoveDirection', value: 'left' },
            amount,
          }
        : { target: object(p, `${id}t`), ...(name === 'turnToFace' ? {} : { amount }) },
    details: {},
  };
}
function withBlocks(p: Program, nodes: readonly Statement[]): Program {
  const parent = mainOf(p).id;
  return applyEdits(
    p,
    nodes.map((node, index) => ({ kind: 'insert', parent, slot: 'body', index, label: '', node })),
  );
}

let ws: Blockly.Workspace | null = null;
afterEach(() => {
  ws?.dispose();
  ws = null;
});
function loaded(p: Program): Blockly.Workspace {
  ws = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(toBlocks(p, mainOf(p)), ws);
  return ws;
}
/** Whether a learner could drop the value `value` in the first place of the block `block`. */
function takes(block: string, value: string): boolean {
  const place = ws!.getBlockById(block)!.getInput(TARGET)!.connection!;
  const given = ws!.getBlockById(value)!.outputConnection!;
  return ws!.connectionChecker.canConnect(place, given, false);
}

describe.each(MOVES)('%s, in a film that has it on a joint', (name) => {
  const film = () => {
    const p = sampleProgram();
    return withBlocks(p, [
      moving(p, 'jmjoin', name, joint(p, 'jmhead', 'head')),
      moving(p, 'jmcatm', name, object(p, 'jmwhol')),
      moving(p, 'jmothr', 'turnToFace', joint(p, 'jmtail', 'tailBase')),
      {
        ...moving(p, 'jmridr', 'turnToFace', object(p, 'jmrida')),
        args: { target: vehicle(p, 'jmride') },
      } as Statement,
      { ...moving(p, 'jmnone', name, { id: nodeId('jmempt'), kind: 'none' }) },
    ]);
  };

  it('opens, and reading the blocks back changes nothing', () => {
    const p = film();
    const read = fromBlocks(Blockly.serialization.workspaces.save(loaded(p)) as WorkspaceState);
    expect(read.body).toEqual(mainOf(p).body);
    expect(editsFor(p, read, {}).kind).toBe('none');
  });

  // What a whole object's block fits isn't known to Blockly: `canDrop` refuses it (drop.test.ts).
  it('takes another joint there, and not a question that gives an object', () => {
    loaded(film());
    expect(takes('jmjoin', 'jmtail')).toBe(true);
    expect(takes('jmjoin', 'jmride')).toBe(false);
  });

  it('takes no joint in any other block of its kind, full or empty', () => {
    loaded(film());
    expect(takes('jmcatm', 'jmtail')).toBe(false);
    expect(takes('jmcatm', 'jmwhola')).toBe(true);
    expect(takes('jmnone', 'jmtail')).toBe(false);
    expect(takes('jmnone', 'jmwhola')).toBe(true);
  });

  it('can be given how long and its style, and not “as seen by”', () => {
    const p = film();
    const offered = (id: string) => detailsToAdd(p, nodeId(id)).map((d) => d.name);
    expect(offered('jmjoin')).toEqual(['duration', 'animationStyle']);
  });
});

describe('a film with no joint that moves', () => {
  it.each(MOVES)('takes no joint in %s', (name) => {
    const p = sampleProgram();
    loaded(
      withBlocks(p, [
        moving(p, 'jmcatm', name, object(p, 'jmwhol')),
        moving(p, 'jmothr', 'turnToFace', joint(p, 'jmtail', 'tailBase')),
      ]),
    );
    expect(takes('jmcatm', 'jmtail')).toBe(false);
    expect(takes('jmcatm', 'jmwhola')).toBe(true);
  });

  it('has a place for a joint in the blocks that had one before', () => {
    for (const name of ['turn', 'roll', 'turnToFace', 'makeEffect'])
      expect(targetCheck(name), name).toContain('Joint');
    for (const name of MOVES) expect(targetCheck(name), name).not.toContain('Joint');
  });
});

it('opens a block on a joint that a variable holds', () => {
  const p = sampleProgram();
  const hip: Statement = {
    id: nodeId('jmloca'),
    kind: 'local',
    name: 'hip',
    type: { kind: 'story', name: 'Joint' } as TypeRef,
    value: joint(p, 'jmhead', 'head'),
  };
  const film = withBlocks(p, [
    hip,
    moving(p, 'jmjoin', 'move', { id: nodeId('jmvari'), kind: 'variableRef', variable: hip.id }),
  ]);
  const block = loaded(film).getBlockById('jmjoin')!;
  expect(block.getInputTargetBlock(TARGET)!.id).toBe('jmvari');
  expect(block.getInputTargetBlock(argInput('amount'))!.getFieldValue('NUM')).toBe(0.1);
});
