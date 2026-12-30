import {
  nodeId,
  validateProgram,
  type Expression,
  type MethodDecl,
  type NodeId,
  type Program,
  type Statement,
  type TypeRef,
  SCHEMA_VERSION,
} from '@storystage/ast';
import { checkProgram } from '@storystage/story-api/program-check';
import { describe, expect, it } from 'vitest';
import { javaType, method, n, statement, whole, world } from './alice-testing.ts';
import { buildProgram } from './code.ts';
import { sharedListGaps } from './shared-lists.ts';
import { importSetUp } from './world.ts';

// Spec 19, 5.6: which lists two of an Alice world's variables shared, where an item is changed.

let counter = 0;
const id = (): NodeId => nodeId(`n${(counter++).toString(36).padStart(5, '0')}`);
const WHOLE: TypeRef = { kind: 'story', name: 'WholeNumber' };
const LIST: TypeRef = { kind: 'array', of: WHOLE };
const num = (value: number): Expression => ({ id: id(), kind: 'wholeNumber', value });
const list = (...items: number[]): Expression => ({
  id: id(),
  kind: 'arrayOf',
  of: WHOLE,
  items: items.map(num),
});
const read = (v: { id: NodeId }): Expression => ({ id: id(), kind: 'variableRef', variable: v.id });
const variable = (name: string, value: Expression, type: TypeRef = LIST) =>
  ({ id: id(), kind: 'local', name, type, value }) as const;
const setItem = (array: Expression, index = 0): Statement => ({
  id: id(),
  kind: 'assign',
  target: { id: id(), kind: 'arrayItem', array, index: num(index) },
  value: num(5),
});
const setAll = (v: { id: NodeId }, value: Expression): Statement => ({
  id: id(),
  kind: 'assign',
  target: { id: id(), kind: 'variableRef', variable: v.id },
  value,
});
const input = (name: string) =>
  ({ id: id(), kind: 'parameter', name, type: LIST, default: null }) as const;

function named(body: Statement[], more: MethodDecl[] = []): string[] {
  const program: Program = {
    schemaVersion: SCHEMA_VERSION,
    types: [
      {
        id: id(),
        kind: 'type',
        name: 'Scene1',
        extends: { kind: 'story', name: 'Scene' },
        fields: [],
        methods: [
          { id: id(), kind: 'method', name: 'script', returns: null, params: [], body },
          ...more,
        ],
        listeners: [],
      },
    ],
  };
  expect(validateProgram(program, { check: (p) => checkProgram(p) })).toEqual([]);
  return sharedListGaps(program).map((g) => `${g.what}, ${g.where}`);
}

describe('lists that an Alice world shares (spec 19, 5.6)', () => {
  it('names one copied from another, whichever of the two is changed', () => {
    const scores = variable('scores', list(1, 2));
    const copy = variable('copy', read(scores));
    expect(named([scores, copy, setItem(read(scores))])).toEqual([
      'the list scores, Scene1.script',
    ]);
    const [again, other] = [variable('again', list(1)), variable('other', list(2))];
    expect(named([again, other, setAll(other, read(again)), setItem(read(other))])).toEqual([
      'the list other, Scene1.script',
    ]);
  });

  it('names an input that’s changed, where the block is started with a variable', () => {
    const board = input('board');
    const mark: MethodDecl = {
      id: id(),
      kind: 'method',
      name: 'mark',
      returns: null,
      params: [board],
      body: [setItem(read(board)), setItem(read(board), 1)],
    };
    const start = (value: Expression): Statement => ({
      id: id(),
      kind: 'call',
      target: { id: id(), kind: 'this' },
      callee: { kind: 'user', method: mark.id },
      args: { [board.id]: value },
      details: {},
    });
    const squares = variable('squares', list(0, 0));
    // Once for each list, however many of its items are changed.
    expect(named([squares, start(read(squares))], [mark])).toEqual(['the list board, Scene1.mark']);
    // A list written there and then is nobody else's.
    expect(named([start(list(0, 0))], [mark])).toEqual([]);
  });

  it('names one that a function gives back', () => {
    const kept = variable('kept', list(1, 2));
    const give: MethodDecl = {
      id: id(),
      kind: 'method',
      name: 'give',
      returns: LIST,
      params: [],
      body: [kept, { id: id(), kind: 'return', value: read(kept) }],
    };
    const got = variable('got', {
      id: id(),
      kind: 'functionCall',
      target: { id: id(), kind: 'this' },
      callee: { kind: 'user', method: give.id },
      args: {},
      details: {},
    });
    expect(named([got, setItem(read(got))], [give])).toEqual(['the list got, Scene1.script']);
  });

  it('says nothing of a list nobody changes, one nobody shares, or blocks switched off', () => {
    const scores = variable('scores', list(1, 2));
    const copy = variable('copy', read(scores));
    expect(named([scores, copy])).toEqual([]);
    const alone = variable('alone', list(1, 2));
    const first = variable(
      'first',
      { id: id(), kind: 'arrayItem', array: read(alone), index: num(0) },
      WHOLE,
    );
    expect(named([alone, first, setItem(read(alone))])).toEqual([]);
    const [one, two] = [variable('one', list(1)), variable('two', list(2))];
    expect(
      named([one, two, { ...setAll(two, read(one)), enabled: false }, setItem(read(one))]),
    ).toEqual([]);
  });

  it('is in the report of a world that does it', () => {
    const type = javaType('[Ljava.lang.Integer;');
    const [a, b] = ['scores', 'copy'].map((name) =>
      n('UserLocal', { name, valueType: type, isFinal: false }),
    );
    const declare = (l: typeof a, initializer: ReturnType<typeof n>) =>
      n('LocalDeclarationStatement', { local: l!, initializer, isEnabled: true });
    const alice = world(
      [],
      [],
      [
        method('myFirstMethod', [
          declare(a, n('ArrayInstanceCreation', { arrayType: type, expressions: [whole(1)] })),
          declare(b, n('LocalAccess', { local: a! })),
          statement(
            n('AssignmentExpression', {
              leftHandSide: n('ArrayAccess', {
                array: n('LocalAccess', { local: b! }),
                index: whole(0),
              }),
              operator: 'ASSIGN',
              rightHandSide: whole(5),
            }),
          ),
        ]),
      ],
    );
    const { gaps } = buildProgram(alice, importSetUp(alice, { findModel: () => null }));
    expect(gaps).toEqual([
      {
        kind: 'value',
        what: 'the list copy',
        where: expect.stringMatching(/^\w+\.\w+$/),
        why: 'In Alice, something else shares this list, so when an item changes, it changes for both. In StoryStage each has a list of its own, so it changes in only one, and the film will play differently here.',
      },
    ]);
  });
});
