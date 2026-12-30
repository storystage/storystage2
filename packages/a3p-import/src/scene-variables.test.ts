import { validateProgram, type Statement } from '@storystage/ast';
import { backstageId } from '@storystage/story-api';
import { checkProgram } from '@storystage/story-api/program-check';
import { describe, expect, it } from 'vitest';
import {
  arg,
  constant,
  create,
  field,
  invoke,
  javaMethod,
  javaType,
  method,
  n,
  on,
  resource,
  statement,
  text,
  userType,
  whole,
  world,
} from './alice-testing.ts';
import { buildProgram } from './code.ts';
import type { AliceNode } from './decode.ts';
import { importSetUp } from './world.ts';

// Spec 19, 5.3a: a scene's own variables, and the hidden methods Alice reads and sets them with.

const camera = field('camera', javaType('SCamera'));
const catType = userType('Cat', javaType('SQuadruped'));
const cat = field('cat', catType, create(resource('quadruped', 'AbyssinianCat')));
const dog = field('dog', catType, create(resource('quadruped', 'AbyssinianCat')));
const INTEGER = javaType('java.lang.Integer');
const me = n('ThisExpression');
const score = field('score', INTEGER, whole(3), 'NONE');

/** `this.getScore()`, `this.setScore(4)`, `this.getScores(0)`: Alice's hidden methods. */
const hidden = (type: string, of: AliceNode, args: AliceNode[] = [], target = me) =>
  n('MethodInvocation', {
    expression: target,
    method: n(type, {}, { owner: of }),
    requiredArguments: args.map((a) => arg(a)),
    keyedArguments: [],
  });
const ifSo = (expression: AliceNode, body: AliceNode[]) =>
  n('ConditionalStatement', {
    booleanExpressionBodyPairs: [
      n('BooleanExpressionBodyPair', {
        expression,
        body: n('BlockStatement', { statements: body }),
      }),
    ],
    elseBody: n('BlockStatement', { statements: [] }),
  });
const is = (leftOperand: AliceNode, rightOperand: AliceNode) =>
  n('RelationalInfixExpression', { leftOperand, operator: 'EQUALS', rightOperand });
const hello = statement(invoke(on(cat), javaMethod('SModel', 'say'), [text('Hello')]));

function build(fields: AliceNode[], script: AliceNode[], own: AliceNode[] = []) {
  const methods = [method('myFirstMethod', script), ...own];
  const alice = world([camera, cat, dog, ...fields], [], methods);
  const setUp = importSetUp(alice, { findModel: () => backstageId('alice/Biped/alice') });
  const { program, gaps, sceneMethod } = buildProgram(alice, setUp);
  expect(validateProgram(program, { check: (p) => checkProgram(p) })).toEqual([]);
  const scene = program.types[0]!;
  const body: readonly Statement[] = scene.methods.find((m) => m.id === sceneMethod)!.body;
  return { program, scene, body, gaps: [...setUp.gaps, ...gaps] };
}

describe('a scene’s own variables', () => {
  it('come across with what they start as, whatever they hold', () => {
    const { scene, gaps } = build(
      [
        score,
        field('won', javaType('java.lang.Boolean'), n('BooleanLiteral', { value: false }), 'NONE'),
        field('speed', javaType('java.lang.Double'), n('DoubleLiteral', { value: 0.5 }), 'NONE'),
        field('hint', javaType('java.lang.String'), text('Look up'), 'NONE'),
        field('way', javaType('TurnDirection'), constant('TurnDirection', 'LEFT'), 'NONE'),
      ],
      [],
    );
    expect(scene.fields.slice(-5)).toMatchObject([
      { name: 'score', type: { name: 'WholeNumber' }, initial: { value: 3 } },
      { name: 'won', type: { name: 'Boolean' }, initial: { value: false } },
      { name: 'speed', type: { name: 'Number' }, initial: { value: 0.5 } },
      { name: 'hint', type: { name: 'Text' }, initial: { value: 'Look up' } },
      { name: 'way', type: { name: 'TurnDirection' }, initial: { value: 'left' } },
    ]);
    expect(gaps).toEqual([]);
  });

  it('are read and set, by name and by Alice’s hidden methods', () => {
    const set = n('ExpressionStatement', {
      expression: n('AssignmentExpression', {
        leftHandSide: on(score),
        operator: 'ASSIGN',
        rightHandSide: whole(1),
      }),
    });
    const { scene, body, gaps } = build(
      [score],
      [
        set,
        statement(hidden('Setter', score, [whole(4)])),
        ifSo(is(hidden('Getter', score), whole(4)), [hello]),
      ],
    );
    const ref = { kind: 'fieldRef', field: scene.fields.at(-1)!.id };
    expect(body).toMatchObject([
      { kind: 'assign', target: ref, value: { value: 1 } },
      { kind: 'assign', target: ref, value: { value: 4 } },
      { kind: 'if', condition: { kind: 'compare', left: ref, right: { value: 4 } } },
    ]);
    expect(gaps).toEqual([]);
  });

  it('can be lists: of numbers, whose items are read and set, and of objects, gone through', () => {
    const list = (type: AliceNode, ...expressions: AliceNode[]) =>
      n('ArrayInstanceCreation', { arrayType: type, expressions });
    const NUMBERS = javaType('[Ljava.lang.Integer;');
    const CATS = n('UserArrayType', { leafType: catType, dimensionCount: 1 });
    const board = field('board', NUMBERS, list(NUMBERS, whole(0), whole(0)), 'NONE');
    const cats = field('cats', CATS, list(CATS, on(cat), on(dog)), 'NONE');
    const item = n('UserLocal', { name: 'each', valueType: catType });
    const { scene, body, gaps } = build(
      [board, cats],
      [
        statement(hidden('ArrayItemSetter', board, [whole(1), whole(5)])),
        ifSo(is(hidden('ArrayItemGetter', board, [whole(1)]), whole(5)), [hello]),
        n('ForEachInArrayLoop', {
          array: on(cats),
          item,
          body: n('BlockStatement', { statements: [hello] }),
        }),
      ],
    );
    const [numbers, animals] = scene.fields.slice(-2);
    expect(numbers).toMatchObject({ type: { kind: 'array' }, initial: { kind: 'arrayOf' } });
    const second = {
      kind: 'arrayItem',
      array: { kind: 'fieldRef', field: numbers!.id },
      index: { value: 1 },
    };
    expect(body).toMatchObject([
      { kind: 'assign', target: second, value: { value: 5 } },
      { kind: 'if', condition: { left: second } },
      {
        kind: 'forEach',
        items: { kind: 'fieldRef', field: animals!.id },
        body: [{ kind: 'call' }],
      },
    ]);
    expect(gaps).toEqual([]);
  });

  it('keep a function of the maker’s own called getScore as theirs', () => {
    const answer = n('ReturnStatement', { expression: whole(7), isEnabled: true });
    const getScore = method('getScore', [answer], { returns: INTEGER });
    const { scene, body, gaps } = build(
      [score],
      [ifSo(is(invoke(me, getScore), hidden('Getter', score)), [hello])],
      [getScore],
    );
    const theirs = scene.methods.find((m) => m.name === 'getScore')!;
    expect(theirs.body).toMatchObject([{ kind: 'return', value: { value: 7 } }]);
    expect(body).toMatchObject([
      {
        kind: 'if',
        condition: {
          left: { kind: 'functionCall', callee: { kind: 'user', method: theirs.id } },
          right: { kind: 'fieldRef', field: scene.fields.at(-1)!.id },
        },
      },
    ]);
    expect(gaps).toEqual([]);
  });

  it('are left out, reported, when what they start as can’t come across', () => {
    const odd = field('odd', INTEGER, n('SomethingNew'), 'NONE');
    const { scene, body, gaps } = build([odd], [ifSo(is(on(odd), whole(1)), [hello])]);
    expect(scene.fields.map((f) => f.name)).not.toContain('odd');
    expect(body[0]).toMatchObject({ kind: 'comment' });
    expect(gaps).toMatchObject([
      { kind: 'value', what: 'the variable odd', why: expect.stringContaining('starts as') },
      { kind: 'block', what: 'an if' },
    ]);
  });
});

it('a class’s variable can be read and set from the scene', () => {
  const lives = field('lives', INTEGER, whole(3), 'NONE');
  const heroType = userType('Hero', javaType('SBiped'), { fields: [lives] });
  const hero = field('hero', heroType, create(resource('biped', 'Alice')));
  const { program, body, gaps } = build(
    [hero],
    [
      statement(hidden('Setter', lives, [whole(2)], on(hero))),
      ifSo(is(hidden('Getter', lives, [], on(hero)), whole(2)), [hello]),
    ],
  );
  const made = program.types.find((t) => t.name === 'Hero')!.fields[0]!;
  const ref = { kind: 'fieldRef', field: made.id, target: { kind: 'fieldRef' } };
  expect(body).toMatchObject([
    { kind: 'assign', target: ref, value: { value: 2 } },
    { kind: 'if', condition: { left: ref } },
  ]);
  expect(gaps).toEqual([]);
});
