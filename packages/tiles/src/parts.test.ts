import { nodeId, type Program, type Statement } from '@storystage/ast';
import { describer } from '@storystage/story-api/editing';
import { describe, expect, it } from 'vitest';
import { fixture, IDS } from './fixture.ts';
import { partsOf } from './parts.ts';

/** The fixture with a speak line made from script line `l7` at the start of myFirstMethod. */
function withSpeakLine(): { program: Program; speak: Statement } {
  const program = fixture();
  const speak: Statement = {
    id: nodeId('speakl'),
    kind: 'call',
    target: {
      id: nodeId('speakt'),
      kind: 'fieldRef',
      target: { id: nodeId('speaks'), kind: 'this' },
      field: IDS.cat,
    },
    callee: { kind: 'story', name: 'speakLine' },
    args: { text: { id: nodeId('speakw'), kind: 'text', value: 'Here is the key.' } },
    details: { line: { id: nodeId('speakn'), kind: 'text', value: 'l7' } },
  };
  const main = program.types[0]!.methods[0]!;
  const types = [
    { ...program.types[0]!, methods: [{ ...main, body: [speak, ...main.body] }] },
    ...program.types.slice(1),
  ];
  return { program: { ...program, types }, speak };
}

describe('a speak line made from the script (spec 06, 4.1)', () => {
  it('says it’s from the script, with no pill to change its line', () => {
    const { program, speak } = withSpeakLine();
    const parts = partsOf(speak, describer(program));
    expect(parts.map((p) => p.text)).toEqual([
      'cat',
      'speak line',
      'Here is the key.',
      'from the script',
    ]);
    expect(parts.filter((p) => p.kind === 'value').map((p) => p.text)).toEqual([
      'Here is the key.',
    ]);
    expect(parts.some((p) => p.text === 'l7')).toBe(false);
  });
});

describe('a call to the scene’s script (spec 14, 3a)', () => {
  it('reads “run “When the scene starts” again” after its target, as every call has one', () => {
    const program = fixture();
    const again: Statement = {
      id: nodeId('againc'),
      kind: 'call',
      target: { id: nodeId('againt'), kind: 'this' },
      callee: { kind: 'user', method: IDS.main },
      args: {},
      details: {},
    };
    const describe_ = describer(program);
    const parts = partsOf(again, describe_);
    expect(parts.map((p) => p.text)).toEqual(['the scene', 'run “When the scene starts” again']);
    expect(describe_(again)).toBe('the scene run “When the scene starts” again');
  });
});

describe('a joint (S5’s ask, 29 Nov 2026)', () => {
  it('reads as a possessive, with no space before it: “cat’s head turn left”', () => {
    const program = fixture();
    const joint = {
      id: nodeId('jntget'),
      kind: 'functionCall',
      target: {
        id: nodeId('jnttgt'),
        kind: 'fieldRef',
        target: { id: nodeId('jntslf'), kind: 'this' },
        field: IDS.cat,
      },
      callee: { kind: 'story', name: 'getJoint' },
      args: { joint: { id: nodeId('jntid1'), kind: 'enum', type: 'JointId', value: 'head' } },
      details: {},
    } as const;
    const turn: Statement = {
      id: nodeId('jntrn1'),
      kind: 'call',
      target: joint,
      callee: { kind: 'story', name: 'turn' },
      args: {
        direction: { id: nodeId('jntdir'), kind: 'enum', type: 'TurnDirection', value: 'left' },
        amount: { id: nodeId('jntamt'), kind: 'number', value: 0.25 },
      },
      details: {},
    };
    const main = program.types[0]!.methods[0]!;
    const types = [
      { ...program.types[0]!, methods: [{ ...main, body: [turn, ...main.body] }] },
      ...program.types.slice(1),
    ];
    const withTurn = { ...program, types };
    const parts = partsOf(turn, describer(withTurn));
    // With its menu, to go back to the whole cat (24 Dec 2026).
    expect(parts[0]).toMatchObject({ kind: 'value', subject: true, text: 'cat’s head' });
    expect(describer(withTurn)(turn)).toBe('cat’s head turn left 0.25');

    // As a value: "cat point at" a pill of "cat’s", then the joint's own pill.
    const point: Statement = {
      ...turn,
      callee: { kind: 'story', name: 'pointAt' },
      target: joint.target,
      args: { target: joint },
    };
    const withPoint = {
      ...program,
      types: [
        { ...program.types[0]!, methods: [{ ...main, body: [point, ...main.body] }] },
        ...program.types.slice(1),
      ],
    };
    const pill = partsOf(point, describer(withPoint)).find((x) => x.kind === 'value');
    const inner = (pill as { inner?: readonly { kind: string; text: string }[] } | undefined)
      ?.inner;
    expect(inner?.map((x) => x.text)).toEqual(['cat’s', 'head']);
    expect(describer(withPoint)(point)).toBe('cat point at cat’s head');
  });
});
