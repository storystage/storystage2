import { applyEdits, nodeId, type Expression, type Program } from '@storystage/ast';
import { sampleProgram } from '@storystage/ast/testing';
import * as Blockly from 'blockly/core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { defineBlocks } from './definitions.ts';
import { toBlocks } from './mapping.ts';
import { picturedChoice, picturesFor } from './pictures.ts';

// A move's, a way's or a gesture's ▾ opens the shared menu, with its pictures (14-editors 2.3
// item 7; #1187). Every other choice keeps Blockly's own drop-down.

beforeAll(() => defineBlocks());

const MOVE = nodeId('pcmove');
const WAY = nodeId('pcwayy');
const TURN = nodeId('pcturn');
/** The sample's cat, with ids made from one letter. */
const cat = (letter: string): Expression => ({
  id: nodeId(`pcref${letter}`),
  kind: 'fieldRef',
  target: { id: nodeId(`pcthi${letter}`), kind: 'this' },
  field: sampleProgram().types[0]!.fields[1]!.id,
});

/** The sample with a move, a walk with a way, a turn and a paint at the top of its first method. */
function program(paint = ['Color', 'red']): Program {
  const p = sampleProgram();
  const parent = p.types[0]!.methods[0]!.id;
  const call = (id: string, name: string, args: object, details: object) => ({
    id: nodeId(id),
    kind: 'call' as const,
    target: cat(id[2]!),
    callee: { kind: 'story' as const, name },
    args,
    details,
  });
  const value = (id: string, type: string, v: string) => ({
    id: nodeId(id),
    kind: 'enum' as const,
    type,
    value: v,
  });
  const nodes = [
    call('pcdoit', 'doMove', { move: value('pcmove', 'BodyMove', 'chop') }, {}),
    call('pcwalk', 'walkTo', { target: cat('z') }, { way: value('pcwayy', 'Way', 'usual') }),
    call(
      'pcspin',
      'turn',
      {
        direction: value('pcturn', 'TurnDirection', 'left'),
        amount: { id: nodeId('pcmuch'), kind: 'number', value: 1 },
      },
      {},
    ),
    call('pcrcol', 'setPaint', { paint: value('pcpval', paint[0]!, paint[1]!) }, {}),
  ];
  return applyEdits(
    p,
    nodes.map((node, index) => ({
      kind: 'insert' as const,
      parent,
      slot: 'body' as const,
      index,
      node: node as never,
      label: '',
    })),
  );
}

const pictureOf = (type: string, value: string) =>
  type === 'BodyMove' || type === 'Way'
    ? { moving: `${type}.${value}.webp`, still: `${type}.${value}.still.webp` }
    : null;

let ws: Blockly.Workspace | null = null;
afterEach(() => {
  ws?.dispose();
  ws = null;
});

describe('a choice with pictures', () => {
  it('asks the shared menu for its place, with the value it holds', () => {
    expect(picturedChoice(program(), MOVE, pictureOf)).toEqual({
      place: { kind: 'value', node: 'pcdoit', slot: 'args', param: 'move' },
      current: 'chop',
    });
    expect(picturedChoice(program(), WAY, pictureOf)?.place).toEqual({
      kind: 'value',
      node: 'pcwalk',
      slot: 'details',
      param: 'way',
    });
  });

  it('asks nothing when none of its choices has a picture', () => {
    expect(picturedChoice(program(), TURN, pictureOf)).toBeNull();
    expect(picturedChoice(program(), MOVE, () => null)).toBeNull();
    expect(picturedChoice(program(), MOVE, undefined)).toBeNull();
  });

  it('asks for a paint without pictures too, as its choices are of two types', () => {
    const PAINT = nodeId('pcpval');
    for (const [type, value, current] of [
      ['Color', 'red', 'red'],
      ['ModelPaint', 'original', 'original colours'],
    ] as const) {
      expect(picturedChoice(program([type, value]), PAINT, undefined)).toEqual({
        place: { kind: 'value', node: 'pcrcol', slot: 'args', param: 'paint' },
        current,
      });
    }
  });

  it('asks for a paint Alice mixed too, and for no other words', () => {
    const PAINT = nodeId('pcpval');
    const painted = (value: string) =>
      applyEdits(program(), [
        {
          kind: 'setArgument',
          node: nodeId('pcrcol'),
          slot: 'args',
          param: 'paint',
          value: { id: PAINT, kind: 'text', value },
          label: '',
        },
      ]);
    expect(picturedChoice(painted('#006edb'), PAINT, undefined)).toEqual({
      place: { kind: 'value', node: 'pcrcol', slot: 'args', param: 'paint' },
      current: 'mixed blue (#006EDB)',
    });
    expect(picturedChoice(painted('blueish'), PAINT, undefined)).toBeNull();
  });

  it('asks for any colour, as Blockly’s own list can’t ask for a code', () => {
    const SKY = nodeId('pcskyy');
    const withSky = (value: Expression) =>
      applyEdits(program(), [
        {
          kind: 'insert',
          parent: program().types[0]!.methods[0]!.id,
          slot: 'body',
          index: 0,
          label: '',
          node: {
            id: nodeId('pcsets'),
            kind: 'call',
            target: { id: nodeId('pcowns'), kind: 'this' },
            callee: { kind: 'story', name: 'setAtmosphereColor' },
            args: { color: value },
            details: {},
          },
        },
      ]);
    const place = { kind: 'value', node: 'pcsets', slot: 'args', param: 'color' };
    expect(
      picturedChoice(
        withSky({ id: SKY, kind: 'enum', type: 'Color', value: 'red' }),
        SKY,
        undefined,
      ),
    ).toEqual({ place, current: 'red' });
    expect(
      picturedChoice(withSky({ id: SKY, kind: 'text', value: '#006edb' }), SKY, undefined),
    ).toEqual({ place, current: 'mixed blue (#006EDB)' });
  });

  it('opens Blockly’s own drop-down only when the shared menu isn’t opened', () => {
    const p = program();
    ws = new Blockly.Workspace();
    Blockly.serialization.workspaces.load(toBlocks(p, p.types[0]!.methods[0]!), ws);
    const blocklys = vi
      .spyOn(Blockly.FieldDropdown.prototype as unknown as { showEditor_(): void }, 'showEditor_')
      .mockImplementation(() => {});
    const opened: string[] = [];
    picturesFor(ws, (block) => {
      if (!picturedChoice(p, block.id as never, pictureOf)) return false;
      opened.push(block.id);
      return true;
    });
    const press = (id: string) =>
      (ws!.getBlockById(id)!.getField('VALUE') as unknown as { showEditor_(): void }).showEditor_();
    press(MOVE);
    press(WAY);
    expect(opened).toEqual([MOVE, WAY]);
    expect(blocklys).not.toHaveBeenCalled();
    press(TURN);
    expect(opened).toEqual([MOVE, WAY]);
    expect(blocklys).toHaveBeenCalledTimes(1);
    blocklys.mockRestore();
  });
});
