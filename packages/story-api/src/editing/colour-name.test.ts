import {
  applyEdits,
  indexProgram,
  nodeId,
  type Expression,
  type Program,
  type Statement,
} from '@storystage/ast';
import { sampleProgram } from '@storystage/ast/testing';
import { COLOR_BYTES } from '../procedures/colours.ts';
import { describe, expect, it } from 'vitest';
import { cascadeFor } from './cascade.ts';
import { colourNamed } from './colour-name.ts';
import { describer, mixedColourWords } from './words.ts';

describe('the name nearest to a colour Alice mixed (spec 19, 5.3)', () => {
  it('gives each of the Story API’s colours its own name', () => {
    for (const [name, rgb] of Object.entries(COLOR_BYTES)) expect(colourNamed(rgb)).toBe(name);
  });

  it.each([
    ['a leaf green', [77, 153, 51], 'green'],
    ['a dark green', [0, 100, 0], 'green'],
    ['olive', [128, 128, 0], 'green'],
    ['a pale green', [144, 238, 144], 'green'],
    ['teal', [0, 128, 128], 'cyan'],
    ['sky blue', [135, 206, 235], 'lightBlue'],
    ['a pale sky blue', [173, 216, 230], 'lightBlue'],
    ['a clear sky blue', [97, 161, 255], 'lightBlue'],
    ['a strong blue', [30, 90, 255], 'blue'],
    ['navy', [25, 25, 112], 'darkBlue'],
    ['violet', [148, 0, 211], 'purple'],
    ['hot pink', [255, 105, 180], 'pink'],
    ['saddle brown', [139, 69, 19], 'brown'],
    ['tan', [210, 180, 140], 'brown'],
    ['a strong orange', [255, 127, 0], 'orange'],
    ['tomato red', [255, 99, 71], 'red'],
    ['a strong dark red', [190, 0, 0], 'red'],
    ['brick red', [178, 34, 34], 'red'],
    ['a very dark red', [90, 10, 10], 'brown'],
    ['a dull dark red', [150, 60, 55], 'brown'],
    ['khaki', [240, 230, 140], 'yellow'],
    ['beige', [245, 245, 220], 'white'],
    ['slate grey', [112, 128, 144], 'gray'],
    ['nearly black', [10, 12, 8], 'black'],
  ] as const)('keeps %s in its family', (_, rgb, name) => {
    expect(colourNamed(rgb)).toBe(name);
  });
});

describe('a colour with no name, in words (spec 02, section 3a)', () => {
  const COLOUR = nodeId('mixcol');
  const withSky = (name: string, args: (value: Expression) => Record<string, Expression>) => {
    const value: Expression = { id: COLOUR, kind: 'text', value: '#006edb' };
    const program = sampleProgram();
    const scene = program.types[0]!;
    const main = scene.methods.find((m) => m.name === 'myFirstMethod')!;
    const node: Statement = {
      id: nodeId('mixsky'),
      kind: 'call',
      target: { id: nodeId('mixths'), kind: 'this' },
      callee: { kind: 'story', name },
      args: args(value),
      details: {},
    };
    return applyEdits(program, [
      { kind: 'insert', parent: main.id, slot: 'body', index: 0, label: '', node },
    ]);
  };
  const wordsIn = (program: Program) => describer(program)(indexProgram(program).get(COLOUR)!.node);

  it('is its nearest name and its code, where a colour goes', () => {
    const program = withSky('setAtmosphereColor', (color) => ({ color }));
    expect(wordsIn(program)).toBe('mixed blue (#006EDB)');
    expect(mixedColourWords('#4D9933')).toBe('mixed green');
    const at = { kind: 'value', node: nodeId('mixsky'), slot: 'args', param: 'color' } as const;
    const offered = cascadeFor(program, at, () => nodeId('mixnew')).map((c) => c.words);
    expect(offered).toContain('dark blue');
    expect(offered.join()).not.toContain('mixed');
  });

  it('is as it was written where words go', () => {
    const message = withSky('getStringFromUser', (value) => ({ message: value }));
    expect(wordsIn(message)).toBe('#006edb');
  });
});
