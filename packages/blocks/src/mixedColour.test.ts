import { applyEdits, nodeId, type Program, type Statement } from '@storystage/ast';
import { sampleProgram } from '@storystage/ast/testing';
import * as Blockly from 'blockly/core';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { defineBlocks } from './definitions.ts';
import { editsFor } from './gestures.ts';
import { fromBlocks, toBlocks, type WorkspaceState } from './mapping.ts';

// A film from Alice can hold a colour with no name, written as words (spec 02, section 3a). A colour
// slot takes no words, so Blocks couldn't open the method.

beforeAll(() => defineBlocks());

const COLOUR = nodeId('mixcol');
const mainOf = (p: Program) => p.types[0]!.methods.find((m) => m.name === 'myFirstMethod')!;

function withColour(name: string, detail?: string): Program {
  const p = sampleProgram();
  const colour = { id: COLOUR, kind: 'text', value: '#006edb' } as const;
  const node: Statement = {
    id: nodeId('mixsky'),
    kind: 'call',
    target: { id: nodeId('mixths'), kind: 'this' },
    callee: { kind: 'story', name },
    args: detail
      ? { text: { id: nodeId('mixtxt'), kind: 'text', value: '#006edb' } }
      : { color: colour },
    details: detail ? { [detail]: colour } : {},
  };
  return applyEdits(p, [
    { kind: 'insert', parent: mainOf(p).id, slot: 'body', index: 0, label: '', node },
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
  return ws.getBlockById(COLOUR)!.getField('VALUE') as Blockly.FieldDropdown;
}
const read = () => fromBlocks(Blockly.serialization.workspaces.save(ws!) as WorkspaceState);

describe('a mixed colour in Blocks', () => {
  it('is a colour block that says so, and reading the blocks back changes nothing', () => {
    for (const p of [
      withColour('setAtmosphereColor'),
      withColour('setFromBelowLightColor'),
      withColour('say', 'bubbleFillColor'),
    ]) {
      const field = loaded(p);
      expect(field.getText()).toBe('mixed blue (#006EDB)');
      expect(read().body).toEqual(mainOf(p).body);
      expect(editsFor(p, read(), {}).kind).toBe('none');
      ws!.dispose();
      ws = null;
    }
  });

  it('is one in a method that gives back a colour too', () => {
    const p = sampleProgram();
    const asks = {
      id: nodeId('mixask'),
      kind: 'method',
      name: 'skyColour',
      params: [],
      returns: { kind: 'story', name: 'Color' },
      body: [
        {
          id: nodeId('mixret'),
          kind: 'return',
          value: { id: COLOUR, kind: 'text', value: '#006edb' },
        },
      ],
    } as const satisfies Program['types'][number]['methods'][number];
    const scene = p.types[0]!;
    const q = {
      ...p,
      types: [{ ...scene, methods: [...scene.methods, asks] }, ...p.types.slice(1)],
    };
    ws = new Blockly.Workspace();
    Blockly.serialization.workspaces.load(toBlocks(q, asks), ws);
    expect(ws.getBlockById(COLOUR)!.getField('VALUE')!.getText()).toBe('mixed blue (#006EDB)');
    expect(read().body).toEqual(asks.body);
    expect(editsFor(q, read(), {}).kind).toBe('none');
  });

  it('can be changed to a named colour, and then isn’t offered any more', () => {
    const p = withColour('setAtmosphereColor');
    const field = loaded(p);
    const all = () => field.getOptions(false).map((o) => (o as [string, string])[1]);
    expect(all()).toContain('#006edb');
    field.setValue('green');
    expect(field.getText()).toBe('green');
    expect(all()).not.toContain('#006edb');
    const result = editsFor(p, read(), {});
    expect(result).toMatchObject({
      kind: 'edits',
      edits: [
        {
          kind: 'setArgument',
          param: 'color',
          value: { kind: 'enum', type: 'Color', value: 'green' },
        },
      ],
    });
    if (result.kind !== 'edits') return;
    const after = mainOf(applyEdits(p, result.edits)).body[0];
    expect(after).toMatchObject({ args: { color: { kind: 'enum', value: 'green' } } });
  });
});
