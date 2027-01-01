import { validateProgram, type Call, type FieldRef, type Statement } from '@storystage/ast';
import { jointFromAlice } from '@storystage/backstage';
import { isMarkerField, withMarkerFields, type Scene } from '@storystage/production';
import { Interpreter, Scheduler, type RuntimeFault, type StoryLibrary } from '@storystage/runtime';
import { backstageId, micros } from '@storystage/story-api';
import { checkProgram } from '@storystage/story-api/program-check';
import { describe, expect, it } from 'vitest';
import {
  arg,
  color,
  constant,
  create,
  field,
  invoke,
  javaMethod,
  javaType,
  make,
  method,
  n,
  num,
  on,
  param,
  resource,
  self,
  statement,
  text,
  userType,
  whole,
  world,
} from './alice-testing.ts';
import { buildProgram } from './code.ts';
import type { AliceNode } from './decode.ts';
import { importSetUp } from './world.ts';

// Spec 19, sections 3, 5 and 6, on small decoded worlds in Alice's shapes.

const catType = userType('Cat', javaType('SBiped'));
const cat = field('cat', catType, create(resource('biped', 'Alice')));
const camera = field('camera', javaType('SCamera'));

function build(
  script: AliceNode[],
  more: { methods?: AliceNode[]; fields?: AliceNode[]; found?: boolean } = {},
  options: Parameters<typeof buildProgram>[2] = {},
) {
  const alice = world(
    [camera, cat, ...(more.fields ?? [])],
    [],
    [method('myFirstMethod', script), ...(more.methods ?? [])],
  );
  const findModel = () => (more.found ? backstageId('alice/Biped/alice') : null);
  const built = buildProgram(alice, importSetUp(alice, { findModel }), options);
  const scene = built.program.types[0]!;
  return { built, scene, body: scene.methods.find((m) => m.id === built.sceneMethod)!.body };
}

const valid = (built: ReturnType<typeof buildProgram>) =>
  validateProgram(built.program, { check: (p) => checkProgram(p) });

describe('calls (spec 19, 5.1)', () => {
  it('go through the Story API’s alice lists, with values and details by name', () => {
    const { built, body } = build([
      statement(
        invoke(
          on(cat),
          javaMethod('SMovableTurnable', 'move'),
          [constant('MoveDirection', 'FORWARD'), num(2)],
          [
            ['Move', 'duration', num(0.5)],
            ['Move', 'animationStyle', constant('AnimationStyle', 'BEGIN_AND_END_ABRUPTLY')],
          ],
        ),
      ),
    ]);
    expect(body[0]).toMatchObject({
      kind: 'call',
      target: { kind: 'fieldRef' },
      callee: { kind: 'story', name: 'move' },
      args: { direction: { kind: 'enum', value: 'forward' }, amount: { kind: 'number', value: 2 } },
      details: {
        duration: { kind: 'number', value: 0.5 },
        animationStyle: { kind: 'enum', type: 'AnimationStyle', value: 'beginAndEndAbruptly' },
      },
    });
    expect(built.gaps).toEqual([]);
    expect(valid(built)).toEqual([]);
  });

  it('call the learner’s own methods, with their parameters', () => {
    const height = param('height', javaType('java.lang.Double'));
    const hop = method(
      'hop',
      [
        statement(
          invoke(on(cat), javaMethod('SMovableTurnable', 'move'), [
            constant('MoveDirection', 'UP'),
            n('ParameterAccess', { parameter: height }),
          ]),
        ),
      ],
      { params: [height] },
    );
    const call = invoke(self(), hop, []);
    (call.props as Record<string, unknown>)['requiredArguments'] = [
      n('SimpleArgument', { parameter: height, expression: num(1) }),
    ];
    const { built, scene, body } = build([statement(call)], { methods: [hop] });
    const hopDecl = scene.methods.find((m) => m.name === 'hop')!;
    expect(hopDecl.params.map((p) => p.name)).toEqual(['height']);
    expect(body[0]).toMatchObject({
      kind: 'call',
      callee: { kind: 'user', method: hopDecl.id },
      args: { [hopDecl.params[0]!.id]: { value: 1 } },
    });
    expect(hopDecl.body[0]).toMatchObject({
      args: { amount: { kind: 'variableRef', variable: hopDecl.params[0]!.id } },
    });
    expect(valid(built)).toEqual([]);
  });

  it('leave a note in place of a block StoryStage left out, saying why (0069, 2)', () => {
    const { built, body } = build([
      statement(invoke(on(cat), javaMethod('SMarker', 'setColorId'), [num(1)]), false),
    ]);
    expect(body[0]).toMatchObject({ kind: 'comment', enabled: false });
    expect((body[0] as { text: string }).text).toMatch(
      /^In Alice: cat set color id\. StoryStage leaves this out\. Aids for Alice’s own scene editor/,
    );
    expect(built.gaps).toEqual([
      expect.objectContaining({ kind: 'block', where: 'Scene.myFirstMethod' }),
    ]);
  });

  it('keep a question to the audience, which the film asks its viewer', () => {
    const { built, body } = build([
      statement(
        invoke(on(cat), javaMethod('SModel', 'say'), [
          invoke(on(cat), javaMethod('SThing', 'getStringFromUser'), [text('Who are you?')]),
        ]),
      ),
    ]);
    expect(body[0]).toMatchObject({
      args: { text: { kind: 'functionCall', callee: { name: 'getStringFromUser' } } },
    });
    expect(built.gaps).toEqual([]);
    expect(valid(built)).toEqual([]);
  });

  it('from older Alice, which had say and think on another class, are the same blocks', () => {
    const { built, body } = build([
      statement(invoke(on(cat), javaMethod('SJointedModel', 'say'), [text('Hello')])),
      statement(invoke(on(cat), javaMethod('SJointedModel', 'think'), [text('Hm')])),
    ]);
    expect(body).toMatchObject([
      { kind: 'call', callee: { kind: 'story', name: 'say' } },
      { kind: 'call', callee: { kind: 'story', name: 'think' } },
    ]);
    expect(built.gaps).toEqual([]);
    expect(valid(built)).toEqual([]);
  });

  it('leave a note for a block that changes the ground as the film plays (spec 25)', () => {
    const ground = field('ground', javaType('SGround'));
    const { built, body } = build(
      [statement(invoke(on(ground), javaMethod('SGround', 'setOpacity'), [num(0.5)]))],
      { fields: [ground] },
    );
    expect(body).toMatchObject([
      {
        kind: 'comment',
        text: 'In Alice: ground set opacity. In StoryStage a scene’s ground stays the same all through.',
      },
    ]);
    expect(built.gaps).toMatchObject([
      {
        kind: 'block',
        what: 'ground set opacity',
        why: 'In StoryStage, a scene’s ground stays the same all through. A note takes this block’s place.',
      },
    ]);
  });

  it('leave a note for a block StoryStage doesn’t know', () => {
    const { built, body } = build([
      statement(invoke(on(cat), javaMethod('SBiped', 'doTheFandango'))),
    ]);
    expect((body[0] as { text: string }).text).toBe(
      'In Alice: cat do the fandango. StoryStage doesn’t know this Alice block.',
    );
    expect(built.gaps[0]?.kind).toBe('unknown');
  });
});

describe('an object whose Backstage model faces another way', () => {
  const poster = field(
    'poster',
    userType('Poster', javaType('SProp')),
    create(resource('prop', 'CircusPoster')),
  );
  const thing = (name: string, args: AliceNode[] = [], keyed: Parameters<typeof invoke>[3] = []) =>
    [name, args, keyed] as const;
  const does = (who: AliceNode, [name, args, keyed]: ReturnType<typeof thing>) => {
    const cls = /Width|say/.test(name)
      ? 'SModel'
      : /^(is|turn|orient)/.test(name)
        ? 'STurnable'
        : 'SMovableTurnable';
    return statement(invoke(on(who), javaMethod(cls, name), args, keyed));
  };
  const reported = (script: AliceNode[], turn = 90, events: AliceNode[] = []) => {
    const init = method('initializeEventListeners', events, { level: 'MANAGED' });
    const alice = world([camera, cat, poster], [], [method('myFirstMethod', script), init]);
    const setUp = importSetUp(alice, {
      findModel: (key) =>
        backstageId(key === 'Prop/CircusPoster' ? 'alice/Prop/poster' : 'alice/Biped/alice'),
      modelTurn: (id) => (id === 'alice/Prop/poster' ? turn : 0),
    });
    return buildProgram(alice, setUp).gaps.map((g) => g.what);
  };
  const forward = [constant('MoveDirection', 'FORWARD'), num(1)];
  const LINE = 'poster, in a block that goes by its front or its sides';

  it('is reported when the arrow keys move it', () => {
    const moves = (who: AliceNode) =>
      statement(invoke(self(), javaMethod('SScene', 'addObjectMoverFor'), [on(who)]));
    expect(reported([], 90, [moves(poster)])).toEqual([LINE]);
    expect(reported([], 90, [moves(cat)])).toEqual([]);
  });

  it('is reported once, and only when a block goes by its front', () => {
    const move = does(poster, thing('move', forward));
    expect(reported([move, does(poster, thing('say', [text('Hello')])), move])).toEqual([LINE]);
    expect(reported([does(poster, thing('say', [text('Hello')]))])).toEqual([]);
    expect(reported([does(cat, thing('move', forward))])).toEqual([]);
    expect(reported([move], 0)).toEqual([]);
  });

  it('is reported when the block is on something else, and for its width (S1’s review)', () => {
    const near = [constant('SpatialRelation', 'IN_FRONT_OF'), on(poster)];
    expect(reported([does(cat, thing('place', near))])).toEqual([LINE]);
    expect(reported([does(cat, thing('orientTo', [on(poster)]))])).toEqual([LINE]);
    const seenBy = does(cat, thing('move', forward, [['Move', 'asSeenBy', on(poster)]]));
    expect(reported([seenBy])).toEqual([LINE]);
    const isInFront = invoke(on(cat), javaMethod('STurnable', 'isInFrontOf'), [on(poster)]);
    const test = n('ConditionalStatement', {
      isEnabled: true,
      booleanExpressionBodyPairs: [
        n('BooleanExpressionBodyPair', {
          expression: isInFront,
          body: n('BlockStatement', { statements: [] }),
        }),
      ],
      elseBody: n('BlockStatement', { statements: [] }),
    });
    expect(reported([test])).toEqual([LINE]);
    expect(reported([does(poster, thing('setWidth', [num(2)]))])).toEqual([LINE]);
    // Which way the poster faces makes no difference to these.
    expect(reported([does(cat, thing('turnToFace', [on(poster)]))])).toEqual([]);
    expect(reported([does(cat, thing('moveTo', [on(poster)]))])).toEqual([]);
  });
});

describe('Alice’s place, which also turns the thing (spec 19, section 5.1)', () => {
  const beside = (
    to: AliceNode,
    keyed: Parameters<typeof invoke>[3] = [],
    name = 'place',
    first = [constant('SpatialRelation', 'IN_FRONT_OF')],
  ) => invoke(on(cat), javaMethod('SMovableTurnable', name), [...first, to], keyed);
  const head = (of: AliceNode) =>
    invoke(of, javaMethod('SBiped', 'getJoint'), [constant('BipedResource', 'HEAD')]);
  const named = (s: unknown) => (s as { callee: { name: string } }).callee.name;
  const JOINT = /Alice goes by the joint’s own direction/;

  it('lines it up as it places it, for as long and in the same style', () => {
    const { built, body } = build([
      statement(
        beside(on(camera), [
          ['Place', 'duration', num(2)],
          ['Place', 'alongAxisOffset', num(0.5)],
        ]),
      ),
    ]);
    expect(body).toMatchObject([
      {
        kind: 'doTogether',
        body: [
          {
            callee: { name: 'orientTo' },
            args: { target: { kind: 'fieldRef' } },
            details: { duration: { value: 2 } },
          },
          {
            callee: { name: 'place' },
            details: { duration: { value: 2 }, alongAxisOffset: { value: 0.5 } },
          },
        ],
      },
    ]);
    const [turn, place] = (body[0] as Extract<Statement, { kind: 'doTogether' }>).body as Call[];
    expect(Object.keys(turn!.details)).toEqual(['duration']);
    // The same two things, and no node is in the program twice.
    const field = (c: Call) => [c.target, c.args['target']].map((e) => (e as FieldRef).field);
    expect(field(turn!)).toEqual(field(place!));
    const ids = JSON.stringify(built.program).match(/"id":"[^"]+"/g)!;
    expect(new Set(ids).size).toBe(ids.length);
    expect(built.gaps).toEqual([]);
  });

  it('stays switched off if it was', () => {
    const { body } = build([
      n('ExpressionStatement', { expression: beside(on(camera)), isEnabled: false }),
    ]);
    expect(body).toMatchObject([{ kind: 'doTogether', enabled: false }]);
  });

  it('says to check it beside a joint, and the same for lining up with one', () => {
    const { built, body } = build([statement(beside(head(on(cat))))]);
    expect(body).toMatchObject([{ kind: 'doTogether' }]);
    expect(built.gaps).toMatchObject([{ kind: 'block', what: 'cat place', why: JOINT }]);
    for (const name of ['moveAndOrientTo', 'moveTo']) {
      const { built: other, body: one } = build([statement(beside(head(on(cat)), [], name, []))]);
      expect(named(one[0])).toBe(name);
      expect(other.gaps.length).toBe(name === 'moveTo' ? 0 : 1);
    }
  });

  it('comes across alone, and says so, when what it’s beside is asked for each time', () => {
    const pick = method('pick', [n('ReturnStatement', { expression: on(cat), isEnabled: true })], {
      returns: javaType('SBiped'),
    });
    const { built, body } = build([statement(beside(invoke(self(), pick)))], { methods: [pick] });
    expect(named(body[0])).toBe('place');
    expect(built.gaps).toMatchObject([{ what: 'cat place', why: /add “line up with”/ }]);
  });

  it('says it for a joint in a variable too', () => {
    const held = n('UserLocal', { name: 'h', valueType: javaType('SJoint'), isFinal: false });
    const { built } = build([
      n('LocalDeclarationStatement', { local: held, initializer: head(on(cat)), isEnabled: true }),
      statement(beside(n('LocalAccess', { local: held }))),
    ]);
    expect(built.gaps).toMatchObject([{ why: JOINT }]);
  });
});

describe('statements (spec 19, section 2)', () => {
  const say = (words: string) =>
    statement(invoke(on(cat), javaMethod('SModel', 'say'), [text(words)]));
  const local = n('UserLocal', {
    name: 'n',
    valueType: javaType('java.lang.Integer'),
    isFinal: false,
  });
  const read = n('LocalAccess', { local });

  it('come across: if and else if, loops, locals, assignment, notes and switched off', () => {
    const compare = (op: string, right: number) =>
      n('RelationalInfixExpression', {
        leftOperand: read,
        operator: op,
        rightOperand: whole(right),
      });
    const { built, body } = build([
      n('LocalDeclarationStatement', { local, initializer: whole(1), isEnabled: true }),
      n('ConditionalStatement', {
        booleanExpressionBodyPairs: [
          n('BooleanExpressionBodyPair', {
            expression: compare('EQUALS', 1),
            body: n('BlockStatement', { statements: [say('one')] }),
          }),
          n('BooleanExpressionBodyPair', {
            expression: compare('GREATER', 1),
            body: n('BlockStatement', { statements: [say('more')] }),
          }),
        ],
        elseBody: n('BlockStatement', { statements: [say('less')] }),
        isEnabled: true,
      }),
      n('CountLoop', {
        count: whole(3),
        body: n('BlockStatement', { statements: [say('hop')] }),
        isEnabled: true,
      }),
      n('WhileLoop', {
        conditional: compare('LESS', 5),
        body: n('BlockStatement', {
          statements: [
            statement(
              n('AssignmentExpression', {
                leftHandSide: read,
                operator: 'ASSIGN',
                rightHandSide: n('ArithmeticInfixExpression', {
                  leftOperand: read,
                  operator: 'PLUS',
                  rightOperand: whole(1),
                }),
              }),
            ),
          ],
        }),
        isEnabled: true,
      }),
      n('DoTogether', {
        body: n('BlockStatement', { statements: [say('a'), say('b')] }),
        isEnabled: true,
      }),
      n('Comment', { text: 'Now the cat waits', isEnabled: true }),
      { ...say('hidden'), props: { ...say('hidden').props, isEnabled: false } },
    ]);
    expect(body.map((s) => s.kind)).toEqual([
      'local',
      'if',
      'count',
      'while',
      'doTogether',
      'comment',
      'call',
    ]);
    const branch = body[1] as Extract<Statement, { kind: 'if' }>;
    expect(branch.condition).toMatchObject({ kind: 'compare', op: 'equal' });
    expect(branch.else[0]).toMatchObject({
      kind: 'if',
      condition: { op: 'greater' },
      else: [{ kind: 'call' }],
    });
    expect(body[3]).toMatchObject({
      body: [{ kind: 'assign', value: { kind: 'arithmetic', op: 'add' } }],
    });
    expect(body[6]!.enabled).toBe(false);
    expect(built.gaps).toEqual([]);
    expect(valid(built)).toEqual([]);
  });

  // A learner's quiz was refused as damaged: it kept what used a variable that hadn't come across.
  it('count beside a loop whose number is used, from 0 as Alice does', () => {
    const integer = javaType('java.lang.Integer');
    const index = n('UserLocal', { name: null, valueType: integer });
    const spare = n('UserLocal', { name: null, valueType: integer });
    const loop = (variable: AliceNode, height: AliceNode) =>
      n('CountLoop', {
        variable,
        count: whole(3),
        body: n('BlockStatement', {
          statements: [
            statement(
              invoke(on(cat), javaMethod('SMovableTurnable', 'move'), [
                constant('MoveDirection', 'UP'),
                height,
              ]),
            ),
          ],
        }),
        isEnabled: true,
      });
    const { built, body } = build([
      loop(index, n('LocalAccess', { local: index })),
      loop(spare, num(1)),
    ]);
    expect(built.gaps).toEqual([]);
    expect(body).toMatchObject([
      {
        kind: 'doInOrder',
        body: [
          { kind: 'local', name: 'index', value: { kind: 'wholeNumber', value: 0 } },
          { kind: 'count', body: [{ kind: 'call' }, { kind: 'assign' }] },
        ],
      },
      { kind: 'count', body: [{ kind: 'call' }] },
    ]);
  });

  it('open without a variable that can’t come across, a note where it was used', () => {
    const lost = n('LocalDeclarationStatement', {
      local,
      initializer: invoke(self(), javaMethod('SThing', 'somethingNew'), []),
      isEnabled: true,
    });
    const { built, body } = build([
      lost,
      statement(
        n('AssignmentExpression', {
          leftHandSide: read,
          operator: 'ASSIGN',
          rightHandSide: whole(2),
        }),
      ),
      n('ConditionalStatement', {
        booleanExpressionBodyPairs: [
          n('BooleanExpressionBodyPair', {
            expression: n('RelationalInfixExpression', {
              leftOperand: read,
              operator: 'EQUALS',
              rightOperand: whole(1),
            }),
            body: n('BlockStatement', { statements: [say('one')] }),
          }),
        ],
        elseBody: n('BlockStatement', { statements: [] }),
        isEnabled: true,
      }),
      say('still here'),
    ]);
    // The `if`'s own block is kept, switched off.
    expect(body.map((s) => s.kind)).toEqual(['comment', 'comment', 'comment', 'doInOrder', 'call']);
    expect(valid(built)).toEqual([]);
    expect(built.gaps.map((g) => g.what)).toContain('an if');
  });

  it('keep what was inside an if or a loop that can’t come across, switched off', () => {
    const unknown = () => invoke(self(), javaMethod('SThing', 'somethingNew'), []);
    const block = (...statements: AliceNode[]) => n('BlockStatement', { statements });
    const { built, body } = build([
      n('ConditionalStatement', {
        booleanExpressionBodyPairs: [
          n('BooleanExpressionBodyPair', {
            expression: n('BooleanLiteral', { value: true }),
            body: block(say('one')),
          }),
          n('BooleanExpressionBodyPair', { expression: unknown(), body: block(say('two')) }),
        ],
        elseBody: block(say('three')),
        isEnabled: true,
      }),
      n('CountLoop', { count: unknown(), body: block(say('hop')), isEnabled: true }),
      n('WhileLoop', { conditional: unknown(), body: block(), isEnabled: true }),
      n('WhileLoop', {
        conditional: unknown(),
        body: block(n('CountLoop', { count: unknown(), body: block(say('in')), isEnabled: true })),
        isEnabled: true,
      }),
    ]);
    expect(body).toMatchObject([
      {
        kind: 'comment',
        text: 'In Alice: an if. StoryStage can’t read its test. The 3 blocks inside it come next, switched off.',
      },
      // The test that can be read stays with its blocks.
      { kind: 'if', enabled: false, condition: { value: true }, then: [{ kind: 'call' }] },
      { kind: 'doInOrder', enabled: false, body: [{ kind: 'call' }] },
      {
        kind: 'doInOrder',
        enabled: false,
        body: [{ kind: 'comment', text: 'Otherwise:' }, { kind: 'call' }],
      },
      {
        kind: 'comment',
        text: 'In Alice: a count loop. StoryStage can’t read how many times it goes round. The block inside it comes next, switched off.',
      },
      { kind: 'doInOrder', enabled: false, body: [{ kind: 'call' }] },
      { kind: 'comment', text: 'In Alice: a while loop. StoryStage can’t read its test.' },
      // One inside another: only Alice's own block is counted.
      {
        kind: 'comment',
        text: 'In Alice: a while loop. StoryStage can’t read its test. The block inside it comes next, switched off.',
      },
      {
        kind: 'doInOrder',
        enabled: false,
        body: [{ kind: 'comment' }, { kind: 'doInOrder', body: [{ kind: 'call' }] }],
      },
    ]);
    expect(built.gaps).toContainEqual({
      kind: 'block',
      what: 'an if',
      where: 'Scene.myFirstMethod',
      why: 'StoryStage can’t read its test, so a note takes its place. The 3 blocks inside it come after the note, switched off.',
    });
    expect(valid(built)).toEqual([]);
  });

  // `performCustomSetup` and `myFirstMethod` become one script here.
  it('give a variable a number where the script has one of its name already', () => {
    const declare = () =>
      n('LocalDeclarationStatement', {
        local: n('UserLocal', {
          name: 'n',
          valueType: javaType('java.lang.Integer'),
          isFinal: false,
        }),
        initializer: whole(1),
        isEnabled: true,
      });
    const { built, body } = build([declare()], {
      methods: [method('performCustomSetup', [declare()], { level: 'MANAGED' })],
    });
    expect(body).toMatchObject([
      { kind: 'local', name: 'n' },
      { kind: 'local', name: 'n2' },
    ]);
    expect(built.gaps).toEqual([
      {
        kind: 'block',
        what: 'the variable n',
        where: 'Scene.myFirstMethod',
        why: 'Something else here has the same name, so this one is called n2.',
      },
    ]);
    expect(valid(built)).toEqual([]);
  });
});

describe('values (spec 19, 5.3)', () => {
  const sky = (c: AliceNode) =>
    statement(invoke(self(), javaMethod('SScene', 'setAtmosphereColor'), [c]));

  it('names Alice’s colours, and a mixed one by the nearest, reported', () => {
    const { built, body } = build([
      sky(constant('Color', 'DARK_GRAY')),
      sky(color(1, 0, 0)),
      sky(color(0.5, 0.45, 0.5)),
      sky(color(0.3, 0.6, 0.2)),
    ]);
    expect(
      body.map((s) => (s as unknown as { args: { color: { value: string } } }).args.color.value),
    ).toEqual(['darkGray', 'red', 'gray', 'green']);
    expect(built.gaps).toEqual([
      // In the words learners see in the blocks: en-GB.
      expect.objectContaining({ kind: 'value', why: expect.stringMatching(/nearest, grey,/) }),
      expect.objectContaining({ kind: 'value', why: expect.stringMatching(/nearest, green,/) }),
    ]);
  });

  it('takes the paint off a model Alice paints white, and leaves a stand-in white', () => {
    const paint = (c: AliceNode) =>
      statement(invoke(on(cat), javaMethod('SModel', 'setPaint'), [c]));
    const isWhite = n('RelationalInfixExpression', {
      leftOperand: invoke(on(cat), javaMethod('SModel', 'getPaint')),
      operator: 'EQUALS',
      rightOperand: constant('Color', 'WHITE'),
    });
    const script = [
      paint(constant('Color', 'WHITE')),
      paint(color(1, 1, 1)),
      paint(constant('Color', 'RED')),
      n('ConditionalStatement', {
        isEnabled: true,
        booleanExpressionBodyPairs: [
          n('BooleanExpressionBodyPair', {
            expression: isWhite,
            body: n('BlockStatement', { statements: [] }),
          }),
        ],
        elseBody: n('BlockStatement', { statements: [] }),
      }),
    ];
    const paints = (found: boolean) => {
      const { built, body } = build(script, { found });
      expect(valid(built)).toEqual([]);
      return body.map((s) => {
        const at = s as unknown as Record<'args' | 'condition', Record<string, unknown>>;
        const v = (at.args?.['paint'] ?? at.condition['right']) as { type: string; value: string };
        return `${v.type}.${v.value}`;
      });
    };
    const original = 'ModelPaint.original';
    expect(paints(true)).toEqual([original, original, 'Color.red', original]);
    expect(paints(false)).toEqual(['Color.white', 'Color.white', 'Color.red', 'Color.white']);
  });

  it('keeps white where it is a colour: the sky', () => {
    const { body } = build([sky(constant('Color', 'WHITE'))], { found: true });
    expect(body[0]).toMatchObject({ args: { color: { type: 'Color', value: 'white' } } });
  });

  it('keeps a remainder, and a whole number given where any number goes', () => {
    const made = (name: string, args: AliceNode[]) =>
      n('InstanceCreation', {
        constructor: n(
          'JavaConstructor',
          {},
          { java: { kind: 'constructor', declaringClass: name, parameters: [] } },
        ),
        requiredArguments: args.map((a) => arg(a)),
      });
    const remainder = n('ArithmeticInfixExpression', {
      leftOperand: whole(7),
      operator: 'INTEGER_REMAINDER',
      rightOperand: whole(4),
    });
    const move = (amount: AliceNode) =>
      statement(
        invoke(on(cat), javaMethod('SMovableTurnable', 'move'), [
          constant('MoveDirection', 'FORWARD'),
          amount,
        ]),
      );
    const { built, body } = build([move(remainder), move(made('java.lang.Double', [whole(3)]))]);
    expect(body).toMatchObject([
      { args: { amount: { op: 'remainder', left: { value: 7 }, right: { value: 4 } } } },
      { args: { amount: { value: 3 } } },
    ]);
    expect(built.gaps).toEqual([]);
    expect(valid(built)).toEqual([]);
  });

  describe('a division of whole numbers, which is a whole number in Alice', () => {
    const divide = (leftOperand: AliceNode, rightOperand: AliceNode) =>
      n('ArithmeticInfixExpression', { leftOperand, operator: 'INTEGER_DIVIDE', rightOperand });
    const move = (amount: AliceNode) =>
      statement(
        invoke(on(cat), javaMethod('SMovableTurnable', 'move'), [
          constant('MoveDirection', 'FORWARD'),
          amount,
        ]),
      );
    type Sum = { op?: string; left?: Sum; right?: Sum; value?: number };
    const answer = (sum: Sum): number => {
      if (sum.value !== undefined) return sum.value;
      const [a, b] = [answer(sum.left!), answer(sum.right!)];
      return { subtract: a - b, divide: a / b, remainder: a % b }[sum.op!]!;
    };
    const amount = (built: ReturnType<typeof build>) =>
      (built.body[0] as unknown as { args: { amount: Sum } }).args.amount;

    it('leaves out what’s over', () => {
      for (const [a, b] of [
        [7, 2],
        [8, 2],
        [-7, 2],
        [1, 3],
      ] as const) {
        const made = build([move(divide(whole(a), whole(b)))]);
        expect(answer(amount(made)), `${a} / ${b}`).toBeCloseTo(Math.trunc(a / b), 12);
        expect(made.built.gaps).toEqual([]);
        expect(valid(made.built)).toEqual([]);
      }
      const twice = build([move(divide(divide(whole(29), whole(3)), whole(2)))]);
      expect(answer(amount(twice))).toBe(4);
    });

    it('keeps the fraction, reported, where asking twice could give two answers', () => {
      const random = invoke(
        n('TypeExpression'),
        n(
          'JavaMethod',
          {},
          {
            java: {
              kind: 'method',
              name: 'nextIntegerFrom0ToNExclusive',
              declaringClass: 'org.lgna.common.RandomUtilities',
              parameters: [],
            },
          },
        ),
        [whole(10)],
      );
      const made = build([move(divide(random, whole(2)))]);
      expect(amount(made)).toMatchObject({ op: 'divide', left: { kind: 'randomNumber' } });
      expect(made.built.gaps).toMatchObject([{ what: 'a division of whole numbers' }]);
    });

    it('doesn’t grow without end, however many divide each other', () => {
      let deep = whole(1);
      for (let i = 0; i < 60; i++) deep = divide(deep, whole(2));
      const made = build([move(deep)]);
      expect(JSON.stringify(made.built.program).length).toBeLessThan(100_000);
    });
  });

  it('reports a value StoryStage doesn’t have, and the block keeps its usual one', () => {
    const { built } = build([
      statement(
        invoke(on(cat), javaMethod('SMovableTurnable', 'move'), [
          constant('MoveDirection', 'SIDEWAYS'),
          num(1),
        ]),
      ),
    ]);
    expect(built.gaps.map((g) => g.kind)).toEqual(['value', 'value']);
  });
});

describe('how big round a simple shape is (spec 19, 5.1)', () => {
  const shape = (cls: string) => field('shape', javaType(cls), create(javaType(cls)));
  const ask = (s: AliceNode, cls: string, name: string) => invoke(on(s), javaMethod(cls, name), []);
  const lines = (statements: readonly Statement[]): string[] =>
    statements.flatMap((s) => {
      if (s.kind === 'doTogether') return ['together', ...lines(s.body)];
      if (s.kind !== 'call' || s.callee.kind !== 'story') return [s.kind];
      const [size] = Object.values(s.args);
      const { policy, duration } = s.details;
      const said = [size, duration].map((v) => (v?.kind === 'number' ? v.value : v?.kind));
      return [`${s.callee.name} ${said.join(' ')} ${policy?.kind === 'enum' ? policy.value : ''}`];
    });
  const set = (cls: string, name: string, value: AliceNode, seconds = 0) => {
    const s = shape(cls);
    const { built, body } = build(
      [
        statement(
          invoke(on(s), javaMethod(cls, name), [value], [['SetRadius', 'duration', num(seconds)]]),
        ),
      ],
      { fields: [s] },
    );
    expect(built.gaps).toEqual([]);
    expect(valid(built)).toEqual([]);
    return lines(body);
  };

  it('is set as its width and depth, and its height stays as it was', () => {
    expect(set('SCylinder', 'setRadius', num(0.5), 2)).toEqual([
      'together',
      'setDepth 1 2 preserveNothing',
      'setWidth 1 2 preserveNothing',
    ]);
    expect(set('SCone', 'setBaseRadius', num(3))).toContain('setWidth 6 0 preserveNothing');
    expect(set('SDisc', 'setRadius', num(3))).toHaveLength(3);
    // A ball is the same all round.
    expect(set('SSphere', 'setRadius', num(3))).toEqual(['setWidth 6 0 preserveAspectRatio']);
    expect(set('SCylinder', 'setLength', num(3))).toEqual(['setHeight 3 0 preserveNothing']);
    // The film would stop at a size of nothing.
    expect(set('SSphere', 'setRadius', num(0))).toEqual(['setWidth 0.01 0 preserveAspectRatio']);
  });

  it('is asked as half its width, and can set another’s', () => {
    const ball = shape('SSphere');
    const { built, body } = build(
      [
        statement(
          invoke(on(cat), javaMethod('SMovableTurnable', 'move'), [
            constant('MoveDirection', 'UP'),
            ask(ball, 'SSphere', 'getRadius'),
          ]),
        ),
        statement(
          invoke(on(ball), javaMethod('SSphere', 'setRadius'), [ask(ball, 'SSphere', 'getRadius')]),
        ),
      ],
      { fields: [ball] },
    );
    expect(built.gaps).toEqual([]);
    expect(valid(built)).toEqual([]);
    const half = {
      kind: 'arithmetic',
      op: 'divide',
      left: { kind: 'functionCall', callee: { name: 'getWidth' } },
      right: { value: 2 },
    };
    expect(body).toMatchObject([
      { args: { amount: half } },
      { args: { width: { kind: 'arithmetic', op: 'multiply', left: half } } },
    ]);
  });

  it.each([0, 1])('stays round when it’s set from itself, over %i seconds', (seconds) => {
    const can = shape('SCylinder');
    const smaller = n('ArithmeticInfixExpression', {
      leftOperand: ask(can, 'SCylinder', 'getRadius'),
      operator: 'TIMES',
      rightOperand: num(0.9),
    });
    const { built } = build(
      [
        n('CountLoop', {
          count: whole(3),
          body: n('BlockStatement', {
            statements: [
              statement(
                invoke(
                  on(can),
                  javaMethod('SCylinder', 'setRadius'),
                  [smaller],
                  [['SetRadius', 'duration', num(seconds)]],
                ),
              ),
            ],
          }),
          isEnabled: true,
        }),
      ],
      { fields: [can] },
    );
    expect(built.gaps).toEqual([]);
    // The stage works out what a size becomes as its block starts, and it's that size once it ends.
    const size = { width: 1, depth: 1 };
    const sets = (side: 'width' | 'depth') =>
      function* (call: Parameters<StoryLibrary[string]>[0]): ReturnType<StoryLibrary[string]> {
        const given = call.args[side] as number;
        const duration = call.details['duration'] as number;
        if (duration) yield { kind: 'sleep', duration: micros(duration) };
        size[side] = given;
        return null;
      };
    const library: StoryLibrary = {
      setWidth: sets('width'),
      setDepth: sets('depth'),
      *getWidth(): ReturnType<StoryLibrary[string]> {
        yield* [];
        return size.width;
      },
    };
    let fault: RuntimeFault | null = null;
    const scheduler = new Scheduler({ onFault: (f) => (fault = f) });
    const interpreter = new Interpreter(built.program, {
      scheduler,
      library,
      emit: () => {},
      disabled: [],
      seed: 1,
    });
    scheduler.spawn(interpreter.runMethod(built.sceneMethod));
    scheduler.runUntil(micros(20));
    expect(fault).toBeNull();
    expect(size.width).toBeCloseTo(0.729);
    expect(size.depth).toBeCloseTo(0.729);
  });

  it('is a note for a ring, whose two radii don’t say how high it is', () => {
    const ring = shape('STorus');
    const { built, body } = build(
      [statement(invoke(on(ring), javaMethod('STorus', 'setOuterRadius'), [num(1)]))],
      { fields: [ring] },
    );
    expect(body.map((s) => s.kind)).toEqual(['comment']);
    expect(built.gaps.map((g) => g.kind)).toEqual(['block']);
  });
});

describe('blocks the film would stop at, whatever was chosen there (spec 19, 5.1)', () => {
  const paint = (name: string, value: AliceNode) =>
    statement(invoke(on(cat), javaMethod('SModel', name), [value]));
  const place = (target: AliceNode) =>
    statement(
      invoke(on(cat), javaMethod('SMovableTurnable', 'place'), [
        constant('SpatialRelation', 'BEHIND'),
        target,
      ]),
    );

  it('are notes, and the rest plays on', () => {
    const { built, body } = build([
      paint('setPaint', make('ImageSource')),
      paint('setPaint', n('NullLiteral', {})),
      place(self()),
      statement(invoke(on(cat), javaMethod('SMovableTurnable', 'moveTo'), [self()])),
    ]);
    expect(body.map((s) => (s.kind === 'comment' ? s.text : s.kind))).toEqual([
      'In Alice: cat set paint. No block here can put a picture on something.',
      'In Alice: cat set paint. It had no paint in Alice.',
      'In Alice: cat place. It went by the whole scene, and StoryStage’s block goes by one thing in it.',
      'In Alice: cat move to. It went by the whole scene, and StoryStage’s block goes by one thing in it.',
    ]);
    expect(built.gaps.map((g) => g.kind)).toEqual(['block', 'block', 'block', 'block']);
    expect(built.gaps[0]?.why).toBe(
      'No block here can put a picture on something, so a note takes its place.',
    );
  });

  it('are kept where they work: a colour, another thing, and the scene as what it rides on', () => {
    const { built, body } = build([
      paint('setPaint', color(1, 0, 0)),
      statement(invoke(on(cat), javaMethod('SMovableTurnable', 'moveTo'), [on(camera)])),
      statement(invoke(on(cat), javaMethod('SModel', 'setVehicle'), [self()])),
    ]);
    expect(body.map((s) => s.kind)).toEqual(['call', 'call', 'call']);
    expect(built.gaps).toEqual([]);
  });

  it('are kept in a character’s own procedure, where “this” is the character', () => {
    const follow = method('follow', [
      statement(invoke(self(), javaMethod('STurnable', 'turnToFace'), [self()])),
    ]);
    const robotType = userType('Robot', javaType('SBiped'), { methods: [follow] });
    const robot = field('robot', robotType, create(resource('biped', 'Alice')));
    const { built } = build([], { fields: [robot] });
    const own = built.program.types.flatMap((t) => t.methods).find((m) => m.name === 'follow');
    expect(own?.body).toMatchObject([{ kind: 'call', args: { target: { kind: 'this' } } }]);
  });
});

describe('sizes of 0, which Alice hides things with (spec 19, 5.3)', () => {
  it('become a size too small to see, reported, as the film stops at 0', () => {
    const { built, body } = build([
      statement(invoke(on(cat), javaMethod('SModel', 'setHeight'), [num(0)])),
      statement(invoke(on(cat), javaMethod('SModel', 'resize'), [num(0)])),
      statement(invoke(on(cat), javaMethod('SModel', 'resize'), [num(0.5)])),
      statement(invoke(on(cat), javaMethod('SModel', 'setOpacity'), [num(0)])),
    ]);
    expect(body).toMatchObject([
      { args: { height: { value: 0.01 } } },
      { args: { factor: { value: 0.01 } } },
      { args: { factor: { value: 0.5 } } },
      { args: { opacity: { value: 0 } } },
    ]);
    expect(built.gaps).toMatchObject([
      {
        kind: 'value',
        what: 'cat set height, height',
        why: 'It was 0 in Alice. A size in StoryStage is more than 0, so it’s 0.01, too small to see.',
      },
      { kind: 'value', what: 'cat resize, factor' },
    ]);
    expect(valid(built)).toEqual([]);
  });
});

describe('a block with a value missing', () => {
  const near = n('NullLiteral');

  it('is switched off, so the film goes on past it', () => {
    const { body, built } = build([
      statement(invoke(on(cat), javaMethod('STurnable', 'turnToFace'), [near])),
      statement(invoke(on(cat), javaMethod('SModel', 'say'), [text('Still here')])),
    ]);
    expect(body).toMatchObject([
      { callee: { name: 'turnToFace' }, args: { target: { kind: 'none' } }, enabled: false },
      { callee: { name: 'say' } },
    ]);
    expect(body[1]).not.toHaveProperty('enabled');
    expect(built.gaps).toMatchObject([
      {
        kind: 'value',
        what: 'cat turn to face, target',
        why: 'It was empty in Alice, so choose something there. The block is switched off, so switch it on again after that.',
      },
    ]);
    expect(valid(built)).toEqual([]);
  });

  it('takes what asked for it with it, when it’s a question', () => {
    const far = invoke(on(cat), javaMethod('STurnable', 'getDistanceTo'), [near]);
    const { body, built } = build([
      statement(invoke(on(cat), javaMethod('SModel', 'setHeight'), [far])),
    ]);
    expect(body).toMatchObject([{ args: { height: { kind: 'none' } }, enabled: false }]);
    expect(built.gaps.map((g) => g.what)).toEqual([
      'cat get distance to, other',
      'cat set height, height',
    ]);
    expect(valid(built)).toEqual([]);
  });
});

describe('joints (spec 19, 5.2)', () => {
  it('become getJoint through the joint map, Alice’s generated getters too', () => {
    const elbow = invoke(on(cat), javaMethod('SJointedModel', 'getJoint'), [
      constant('resources.BipedResource', 'LEFT_ELBOW'),
    ]);
    const getter = method('getLeftFlap', [], { level: 'MANAGED', returns: javaType('SJoint') });
    const flap = invoke(on(cat), getter);
    const turn = (joint: AliceNode) =>
      statement(
        invoke(joint, javaMethod('STurnable', 'turn'), [
          constant('TurnDirection', 'LEFT'),
          num(0.25),
        ]),
      );
    const { body } = build([turn(elbow), turn(flap)], { found: true });
    expect(body[0]).toMatchObject({
      callee: { name: 'turn' },
      target: {
        kind: 'functionCall',
        callee: { name: 'getJoint' },
        args: { joint: { value: jointFromAlice('biped', 'LEFT_ELBOW') } },
      },
    });
    expect(body[1]).toMatchObject({ target: { args: { joint: { value: 'leftFlap' } } } });
    // A stand-in has only the joints its class has, and the film would stop at any other.
    expect(build([turn(elbow), turn(flap)]).body).toMatchObject([
      { kind: 'call' },
      {
        kind: 'comment',
        text: 'In Alice: cat’s left flap turn. A stand-in hasn’t got this part.',
      },
    ]);
  });

  // A camera riding on a head, for a first-person view, stopped the whole film (saturation test).
  it('can’t be ridden on, so a thing rides on the whole, and the report says so', () => {
    const head = invoke(on(cat), javaMethod('SJointedModel', 'getJoint'), [
      constant('resources.BipedResource', 'HEAD'),
    ]);
    const { body, built } = build([
      statement(invoke(on(camera), javaMethod('SCamera', 'setVehicle'), [head])),
    ]);
    expect(body).toMatchObject([{ kind: 'call', args: { vehicle: { kind: 'fieldRef' } } }]);
    expect(body[0]).not.toHaveProperty('enabled');
    expect(built.gaps).toMatchObject([
      {
        kind: 'value',
        what: 'camera set vehicle, vehicle',
        why: expect.stringMatching(/^It rode on cat’s head\. /),
      },
    ]);
    expect(valid(built)).toEqual([]);
  });

  it('come from the getters of Alice’s own classes too: getRightShoulder', () => {
    const shoulder = invoke(on(cat), javaMethod('SBiped', 'getRightShoulder'));
    const { body, built } = build([
      statement(
        invoke(shoulder, javaMethod('STurnable', 'turn'), [
          constant('TurnDirection', 'LEFT'),
          num(0.25),
        ]),
      ),
    ]);
    const joint = jointFromAlice('biped', 'RIGHT_SHOULDER');
    expect(joint).toBeTruthy();
    expect(body[0]).toMatchObject({ target: { args: { joint: { value: joint } } } });
    expect(built.gaps).toEqual([]);
  });

  // A Backstage car with no door stopped the whole film in Rehearse, before anybody could drive it.
  it('leave a note where Backstage’s model hasn’t got the part, on it and in its own class', () => {
    const turnElbow = (of: AliceNode) =>
      statement(
        invoke(
          invoke(of, javaMethod('SJointedModel', 'getJoint'), [
            constant('resources.BipedResource', 'LEFT_ELBOW'),
          ]),
          javaMethod('STurnable', 'turn'),
          [constant('TurnDirection', 'LEFT'), num(0.25)],
        ),
      );
    const wave = method('wave', [turnElbow(self())]);
    const robotType = userType('Robot', javaType('SBiped'), { methods: [wave] });
    const robot = field('robot', robotType, create(resource('biped', 'Alice')));
    const alice = world([camera, robot], [], [method('myFirstMethod', [turnElbow(on(robot))])]);
    const made = (joints: string[] | null) => {
      const findModel = () => backstageId('alice/Biped/alice');
      const built = buildProgram(
        alice,
        importSetUp(alice, { findModel, modelJoints: () => joints }),
      );
      expect(valid(built)).toEqual([]);
      return {
        gaps: built.gaps,
        blocks: built.program.types.flatMap((t) => t.methods.flatMap((m) => m.body)),
      };
    };
    const none = made(['head']);
    expect(none.blocks).toMatchObject([
      {
        kind: 'comment',
        text: 'In Alice: robot’s left elbow turn. Backstage’s model hasn’t got this part.',
      },
      { kind: 'comment' },
    ]);
    const why = 'Backstage’s model hasn’t got this part, so a note takes its place.';
    expect(none.gaps).toMatchObject([
      { kind: 'block', what: 'robot’s left elbow turn', why },
      { kind: 'block', what: 'its left elbow turn', why },
    ]);
    // Where the part is what another block goes to, the block stays, for the learner to choose.
    const elbow = invoke(on(robot), javaMethod('SJointedModel', 'getJoint'), [
      constant('resources.BipedResource', 'LEFT_ELBOW'),
    ]);
    const go = statement(invoke(on(camera), javaMethod('SMovableTurnable', 'moveTo'), [elbow]));
    const findModel = () => backstageId('alice/Biped/alice');
    const going = world([camera, robot], [], [method('myFirstMethod', [go])]);
    expect(
      buildProgram(going, importSetUp(going, { findModel, modelJoints: () => [] })).gaps,
    ).toMatchObject([
      {
        kind: 'value',
        what: 'camera move to, target',
        why: 'It was robot’s left elbow. Backstage’s model hasn’t got this part, so choose something else there. The block is switched off, so switch it on again after that.',
      },
      { what: 'its left elbow turn' },
    ]);
    // One that has it keeps the block, and so does one nobody knows the joints of.
    for (const joints of [[jointFromAlice('biped', 'LEFT_ELBOW')], null])
      expect(made(joints)).toMatchObject({
        gaps: [],
        blocks: [{ kind: 'call' }, { kind: 'call' }],
      });
  });

  it('move, as they do in Alice (spec 25, section 2.4)', () => {
    const shoulder = () => invoke(on(cat), javaMethod('SBiped', 'getRightShoulder'));
    const { body, built } = build([
      statement(
        invoke(
          shoulder(),
          javaMethod('SMovableTurnable', 'move'),
          [constant('MoveDirection', 'UP'), num(0.07)],
          [['Duration', 'duration', num(0.5)]],
        ),
      ),
      statement(
        invoke(shoulder(), javaMethod('SMovableTurnable', 'moveToward'), [on(camera), num(0.1)]),
      ),
    ]);
    expect(built.gaps).toEqual([]);
    expect(body).toMatchObject([
      {
        kind: 'call',
        target: { callee: { name: 'getJoint' } },
        callee: { name: 'move' },
        args: { direction: { value: 'up' }, amount: { value: 0.07 } },
        details: { duration: { value: 0.5 } },
      },
      { kind: 'call', callee: { name: 'moveToward' }, args: { amount: { value: 0.1 } } },
    ]);
    expect(valid(built)).toEqual([]);
  });

  it('leave a note where one moves by something else’s directions, or to something', () => {
    const shoulder = () => invoke(on(cat), javaMethod('SBiped', 'getRightShoulder'));
    const { body, built } = build([
      statement(
        invoke(
          shoulder(),
          javaMethod('SMovableTurnable', 'move'),
          [constant('MoveDirection', 'UP'), num(0.25)],
          [['AsSeenBy', 'asSeenBy', on(camera)]],
        ),
      ),
      statement(invoke(shoulder(), javaMethod('SMovableTurnable', 'moveTo'), [on(camera)])),
    ]);
    const why = [
      'In StoryStage a joint moves by its own directions, not by something else’s.',
      'In StoryStage a joint can’t move to something else.',
    ];
    expect(body).toMatchObject([
      { kind: 'comment', text: `In Alice: cat’s right shoulder move. ${why[0]}` },
      { kind: 'comment', text: `In Alice: cat’s right shoulder move to. ${why[1]}` },
    ]);
    expect(built.gaps.map((g) => g.why)).toEqual(why.map((w) => `${w} A note takes its place.`));
    expect(valid(built)).toEqual([]);
  });
});

describe('events (spec 19, section 6)', () => {
  const listen = (alice: string, statements: AliceNode[], event?: AliceNode) =>
    statement(
      invoke(self(), javaMethod('SScene', alice), [
        n('LambdaExpression', {
          value: n('UserLambda', {
            requiredParameters: event ? [event] : [],
            body: n('BlockStatement', { statements }),
          }),
        }),
      ]),
    );

  it('give a timer a time where Alice’s goes off as often as it can, as ours stops the film', () => {
    const timer = (seconds: number | object) => {
      const lambda = n('LambdaExpression', {
        value: n('UserLambda', {
          requiredParameters: [],
          body: n('BlockStatement', { statements: [] }),
        }),
      });
      const add = statement(
        invoke(self(), javaMethod('SScene', 'addTimeListener'), [
          lambda,
          typeof seconds === 'number' ? num(seconds) : (seconds as ReturnType<typeof num>),
        ]),
      );
      const init = method('initializeEventListeners', [add], { level: 'MANAGED' });
      const alice = world([camera, cat], [], [method('myFirstMethod', []), init]);
      const built = buildProgram(alice, importSetUp(alice));
      expect(valid(built)).toEqual([]);
      return { gaps: built.gaps, args: built.program.types[0]!.listeners[0]!.args };
    };
    expect(timer(0)).toMatchObject({
      args: { seconds: { kind: 'number', value: 0.1 } },
      gaps: [{ kind: 'value', what: 'add time listener, seconds' }],
    });
    expect(timer(2)).toMatchObject({ args: { seconds: { value: 2 } }, gaps: [] });
    // Nor can it ask the viewer: nobody can answer before the scene starts (spec 02, section 3).
    const asks = invoke(on(cat), javaMethod('SThing', 'getDoubleFromUser'), [text('How often?')]);
    expect(timer(asks)).toMatchObject({
      args: { seconds: { kind: 'none' } },
      gaps: [{ kind: 'value', what: 'timer, seconds', why: /needs choosing again/ }],
    });
  });

  it('say when a film to watch may end before its events, as Alice goes on', () => {
    const timer = (then: ReturnType<typeof statement>[], more: ReturnType<typeof statement>[]) => {
      const lambda = n('LambdaExpression', {
        value: n('UserLambda', {
          requiredParameters: [],
          body: n('BlockStatement', { statements: then }),
        }),
      });
      const add = statement(
        invoke(self(), javaMethod('SScene', 'addTimeListener'), [lambda, num(2)]),
      );
      const init = method('initializeEventListeners', [add, ...more], { level: 'MANAGED' });
      const alice = world([camera, cat], [], [method('myFirstMethod', []), init]);
      return buildProgram(alice, importSetUp(alice)).gaps;
    };
    const says = statement(invoke(on(cat), javaMethod('STurnable', 'orientToUpright'), []));
    expect(timer([says], [])).toEqual([
      {
        kind: 'event',
        what: 'an event',
        where: 'Scene.initializeEventListeners',
        why: expect.stringMatching(/they may not happen, or may be cut short/),
      },
    ]);
    // One that does nothing is no loss, and nor is any where the viewer keeps the scene going.
    expect(timer([], [])).toEqual([]);
    const click = listen('addMouseClickOnObjectListener', [says]);
    expect(timer([says], [click]).filter((g) => /cut short/.test(g.why))).toEqual([]);
  });

  it('become listeners; one that only starts the script goes, as StoryStage starts it anyway', () => {
    const event = param('event', javaType('org.lgna.story.event.MouseClickOnObjectEvent'));
    const clicked = invoke(
      n('ParameterAccess', { parameter: event }),
      javaMethod('event.MouseClickOnObjectEvent', 'getModelAtMouseLocation'),
    );
    const init = method(
      'initializeEventListeners',
      [
        listen('addSceneActivationListener', [
          statement(invoke(self(), method('myFirstMethod', []))),
        ]),
        listen(
          'addMouseClickOnObjectListener',
          [statement(invoke(clicked, javaMethod('SModel', 'say'), [text('Ouch')]))],
          event,
        ),
      ],
      { level: 'MANAGED' },
    );
    const alice = world([camera, cat], [], [method('myFirstMethod', []), init]);
    // The scene-start listener calls the very `myFirstMethod` the scene holds.
    const sceneType = (alice.props['fields'] as AliceNode[])[0]!.props['valueType'] as AliceNode;
    const script = (sceneType.props['methods'] as AliceNode[]).find(
      (m) => m.props['name'] === 'myFirstMethod',
    )!;
    const first = (init.props['body'] as AliceNode).props['statements'] as AliceNode[];
    const lambda = (
      (first[0]!.props['expression'] as AliceNode).props['requiredArguments'] as AliceNode[]
    )[0]!.props['expression'] as AliceNode;
    (lambda.props as Record<string, unknown>)['value'] = n('UserLambda', {
      requiredParameters: [],
      body: n('BlockStatement', { statements: [statement(invoke(self(), script))] }),
    });
    const built = buildProgram(alice, importSetUp(alice));
    const listeners = built.program.types[0]!.listeners;
    expect(listeners.map((l) => l.event)).toEqual(['clickOnObject']);
    const model = listeners[0]!.params.find((p) => p.name === 'model')!;
    expect(listeners[0]!.body[0]).toMatchObject({
      callee: { name: 'say' },
      target: { kind: 'variableRef', variable: model.id },
    });
  });
});

describe('random numbers (spec 19, 5.3)', () => {
  const pick = (name: string, ...given: AliceNode[]) =>
    invoke(
      n('TypeExpression'),
      n(
        'JavaMethod',
        {},
        { java: { kind: 'method', name, declaringClass: RANDOM, parameters: [] } },
      ),
      given,
    );
  const RANDOM = 'org.lgna.common.RandomUtilities';
  let made = 0;
  /** A variable that starts as `value`. */
  const using = (value: AliceNode, type = 'java.lang.Integer') => {
    const local = n('UserLocal', {
      name: `n${(made += 1)}`,
      valueType: javaType(type),
      isFinal: false,
    });
    return [n('LocalDeclarationStatement', { local, initializer: value, isEnabled: true })];
  };
  const random = (from: unknown, to: unknown, gives = 'WholeNumber') => ({
    ...{ kind: 'randomNumber', gives },
    ...{ from, to },
  });
  const number = (value: number) => ({ kind: 'wholeNumber', value });

  it('have both ends in, whatever Alice’s had', () => {
    const { built, body } = build([
      ...using(pick('nextIntegerFromAToBInclusive', whole(1), whole(6))),
      ...using(pick('nextIntegerFromAToBExclusive', whole(1), whole(6))),
      ...using(pick('nextIntegerFrom0ToNExclusive', whole(6))),
      ...using(pick('nextBoolean'), 'java.lang.Boolean'),
    ]);
    expect(body).toMatchObject([
      { kind: 'local', value: random(number(1), number(6)) },
      { kind: 'local', value: random(number(1), number(5)) },
      { kind: 'local', value: random(number(0), number(5)) },
      {
        kind: 'local',
        value: { kind: 'compare', left: random(number(0), number(1)), right: number(1) },
      },
    ]);
    expect(built.gaps).toEqual([]);
    expect(valid(built)).toEqual([]);
  });

  it('name a sum StoryStage hasn’t got, and the variable that needed it', () => {
    const sqrt = { name: 'sqrt', declaringClass: 'java.lang.Math', parameters: [] };
    const java = n('JavaMethod', {}, { java: { kind: 'method', ...sqrt } });
    const { built } = build(using(invoke(n('TypeExpression'), java, [whole(9)])));
    expect(built.gaps).toMatchObject([
      { what: 'a sum, sqrt', why: 'StoryStage doesn’t have this sum, so a note takes its place.' },
      { what: expect.stringMatching(/^the variable n ?\d+$/) },
    ]);
  });

  it('work in an object’s own procedure, as they’re on no object', () => {
    const own = userType('Seagull', javaType('SFlyer'), {
      methods: [method('hop', using(pick('nextIntegerFromAToBInclusive', whole(1), whole(6))))],
    });
    const alice = world([camera, field('seagull', own)], [], [method('myFirstMethod', [])]);
    const built = buildProgram(alice, importSetUp(alice));
    expect(built.program.types[1]!.methods[0]!.body).toMatchObject([
      { kind: 'local', value: random(number(1), number(6)) },
    ]);
    expect(built.gaps).toEqual([]);
    expect(valid(built)).toEqual([]);
  });

  it('can have decimals', () => {
    const { built, body } = build(
      using(pick('nextDoubleInRange', num(0), num(1)), 'java.lang.Double'),
    );
    const end = (value: number) => ({ kind: 'number', value });
    expect(body).toMatchObject([{ kind: 'local', value: random(end(0), end(1), 'Number') }]);
    expect(built.gaps).toEqual([]);
    expect(valid(built)).toEqual([]);
  });

  it('that StoryStage has nothing like are reported', () => {
    const { built, body } = build(using(pick('nextGaussian'), 'java.lang.Double'));
    expect(body.map((s) => s.kind)).toEqual(['comment']);
    expect(built.gaps[0]).toMatchObject({
      what: 'a random number',
      why: 'StoryStage has no random number like it.',
    });
  });
});

describe('markers in blocks (spec 19, 5.1)', () => {
  const view = field('sideView', javaType('SCameraMarker'));
  const spot = field('spot', javaType('SThingMarker'));
  const standing = [view, spot].map((m) =>
    statement(invoke(on(m), javaMethod('SMarker', 'setVehicle'), [self()])),
  );
  const marked = (script: AliceNode[], methods: AliceNode[] = []) => {
    const alice = world([camera, view, spot, cat], standing, [
      method('myFirstMethod', script),
      ...methods,
    ]);
    const setUp = importSetUp(alice);
    const built = buildProgram(alice, setUp);
    expect(valid(built)).toEqual([]);
    const scene = built.program.types[0]!;
    const id = (name: string) => scene.fields.find((f) => f.name === name)!.id;
    const body = scene.methods.find((m) => m.id === built.sceneMethod)!.body;
    return { built, setUp, scene, id, body, gaps: built.gaps };
  };
  const does = (o: AliceNode, cls: string, name: string, args: AliceNode[] = []) =>
    statement(invoke(on(o), javaMethod(cls, name), args));

  it('makes each marker a field of the scene, after the objects, as the format does', () => {
    const { built, setUp, scene } = marked([]);
    expect(setUp.setup.markers.map((m) => m.id)).toEqual(['sideView', 'spot']);
    expect(scene.fields.map((f) => f.name)).toEqual(['camera', 'cat', 'sideView', 'spot']);
    expect(scene.fields.filter(isMarkerField)).toHaveLength(2);
    // So opening the film finds nothing to add.
    const scenes = [{ method: built.sceneMethod, setup: setUp.setup }] as unknown as Scene[];
    expect(withMarkerFields(built.program, scenes).program).toBe(built.program);
  });

  it('keeps a block that goes to one or faces it, whole', () => {
    const { body, id, gaps } = marked([
      does(camera, 'SMovableTurnable', 'moveAndOrientTo', [on(view)]),
      does(cat, 'SMovableTurnable', 'moveTo', [on(spot)]),
      does(cat, 'STurnable', 'turnToFace', [on(spot)]),
    ]);
    expect(gaps).toEqual([]);
    expect(body).toMatchObject([
      { callee: { name: 'moveAndOrientTo' }, args: { target: { field: id('sideView') } } },
      { callee: { name: 'moveTo' }, args: { target: { field: id('spot') } } },
      { callee: { name: 'turnToFace' }, args: { target: { field: id('spot') } } },
    ]);
  });

  it('leaves a note for a block on one, and the blocks around it stay', () => {
    const { body, gaps } = marked([
      does(cat, 'SMovableTurnable', 'moveTo', [on(spot)]),
      does(spot, 'SMovableTurnable', 'moveTo', [on(cat)]),
      does(cat, 'SModel', 'say', [text('Here')]),
    ]);
    expect(body.map((s) => s.kind)).toEqual(['call', 'comment', 'call']);
    expect(body[1]).toMatchObject({
      text: 'In Alice: spot move to. In StoryStage a marker only marks a place, so it can’t do anything.',
    });
    expect(gaps).toEqual([
      {
        kind: 'block',
        what: 'spot move to',
        where: 'Scene.myFirstMethod',
        why: 'In StoryStage a marker only marks a place, so it can’t do anything. A note takes its place.',
      },
    ]);
  });

  it('empties a value that can’t be one, keeps the block switched off, and says why', () => {
    const { body, gaps } = marked([does(cat, 'SModel', 'setVehicle', [on(spot)])]);
    expect(body).toMatchObject([
      { callee: { name: 'setVehicle' }, args: { vehicle: { kind: 'none' } }, enabled: false },
    ]);
    expect(gaps).toEqual([
      {
        kind: 'value',
        what: 'cat set vehicle, vehicle',
        where: 'Scene.myFirstMethod',
        why: 'It was the marker spot. In StoryStage a marker is only a place to go to or face, so this block can’t use one. Choose an object there instead. The block is switched off, so switch it on again after that.',
      },
    ]);
  });

  /** A learner's procedure that sends the cat to its input, of Alice's class `cls`. */
  const visit = (cls: string) => {
    const place = param('place', javaType(cls));
    const inside = n('ParameterAccess', { parameter: place });
    const go = method(
      'visit',
      [
        does(cat, 'SMovableTurnable', 'moveTo', [inside]),
        statement(invoke(inside, javaMethod('STurnable', 'turnToFace'), [on(cat)])),
      ],
      { params: [place] },
    );
    const call = invoke(self(), go, []);
    (call.props as Record<string, unknown>)['requiredArguments'] = [arg(on(spot), place)];
    return marked([statement(call)], [go]);
  };

  it('gives one to a procedure’s input for markers, which is a marker inside it too', () => {
    const { scene, body, id, gaps } = visit('SThingMarker');
    const made = scene.methods.find((m) => m.name === 'visit')!;
    expect(made.params[0]!.type).toEqual({ kind: 'story', name: 'Marker' });
    expect(body).toMatchObject([{ args: { [made.params[0]!.id]: { field: id('spot') } } }]);
    expect(made.body.map((s) => s.kind)).toEqual(['call', 'comment']);
    expect(gaps.map((g) => g.what)).toEqual(['place turn to face']);
  });

  it('empties an input for any object, as the procedure could do anything with it', () => {
    const { scene, body, gaps } = visit('SMovableTurnable');
    const made = scene.methods.find((m) => m.name === 'visit')!;
    expect(body).toMatchObject([{ args: { [made.params[0]!.id]: { kind: 'none' } } }]);
    expect(made.body.map((s) => s.kind)).toEqual(['call', 'call']);
    expect(gaps).toMatchObject([
      { what: 'this visit, place', why: expect.stringMatching(/^It was the marker spot\./) },
    ]);
  });

  it('goes round a list of markers, and round a list of things without one', () => {
    const round = (cls: string, items: AliceNode[]) => {
      const each = n('UserLocal', { name: 'stop', valueType: javaType(cls) });
      return marked([
        n('ForEachInArrayLoop', {
          item: each,
          array: n('ArrayInstanceCreation', {
            arrayType: javaType(`[Lorg.lgna.story.${cls};`),
            expressions: items,
          }),
          body: n('BlockStatement', {
            statements: [
              does(cat, 'SMovableTurnable', 'moveTo', [n('LocalAccess', { local: each })]),
            ],
          }),
        }),
      ]);
    };
    const markers = round('SMarker', [on(spot), on(view)]);
    expect(markers.gaps).toEqual([]);
    expect(markers.body).toMatchObject([{ kind: 'forEach', body: [{ kind: 'call' }] }]);
    const mixed = round('SThing', [on(cat), on(spot)]);
    expect(mixed.body).toMatchObject([
      { kind: 'forEach', items: { items: [{ field: mixed.id('cat') }] }, body: [{ kind: 'call' }] },
    ]);
    expect(mixed.gaps.map((g) => g.what)).toEqual(['spot, in a list']);
  });

  it('leaves one out of an event’s things, which is for the others', () => {
    const list = (...items: AliceNode[]) =>
      n('ArrayInstanceCreation', {
        arrayType: javaType('[Lorg.lgna.story.SThing;'),
        expressions: items,
      });
    const lambda = n('LambdaExpression', {
      value: n('UserLambda', {
        requiredParameters: [],
        body: n('BlockStatement', { statements: [does(cat, 'SModel', 'say', [text('Oh')])] }),
      }),
    });
    const { scene, gaps } = marked(
      [],
      [
        method(
          'initializeEventListeners',
          [
            statement(
              invoke(self(), javaMethod('SScene', 'addCollisionStartListener'), [
                lambda,
                list(on(cat), on(spot)),
                list(on(camera)),
              ]),
            ),
            statement(invoke(self(), javaMethod('SScene', 'addObjectMoverFor'), [on(spot)])),
          ],
          { level: 'MANAGED' },
        ),
      ],
    );
    expect(scene.listeners[0]!.args['setA']).toMatchObject({ items: [{ kind: 'fieldRef' }] });
    expect(scene.listeners[1]!.args).toMatchObject({ object: { kind: 'none' } });
    expect(gaps.map((g) => g.what)).toEqual(['spot, in a list', 'add object mover for, object']);
    for (const g of gaps) expect(g.why).toMatch(/only a place to go to or face/);
  });
});

describe('comparing words (spec 19, 5.3)', () => {
  const asking = (name: string) => {
    const local = n('UserLocal', {
      name: 'answer',
      valueType: javaType('java.lang.String'),
      isFinal: false,
    });
    const same = invoke(
      n('LocalAccess', { local }),
      n(
        'JavaMethod',
        {},
        {
          java: { kind: 'method', name, declaringClass: 'java.lang.String', parameters: [] },
        },
      ),
      [text('red')],
    );
    return build([
      n('LocalDeclarationStatement', { local, initializer: text('blue'), isEnabled: true }),
      n('WhileLoop', {
        conditional: same,
        body: n('BlockStatement', {
          statements: [
            statement(
              invoke(on(cat), javaMethod('SMovableTurnable', 'move'), [
                constant('MoveDirection', 'FORWARD'),
                num(2),
              ]),
            ),
          ],
        }),
        isEnabled: true,
      }),
    ]);
  };
  const compared = {
    kind: 'while',
    condition: {
      kind: 'compare',
      op: 'equal',
      left: { kind: 'variableRef' },
      right: { value: 'red' },
    },
  };

  it('is “is equal to”', () => {
    const { built, body } = asking('contentEquals');
    expect(body[1]).toMatchObject(compared);
    expect(built.gaps).toEqual([]);
    expect(valid(built)).toEqual([]);
  });

  it('is “=, ignoring capitals” where Alice took capital and small letters as the same', () => {
    const { built, body } = asking('equalsIgnoreCase');
    const { condition } = compared;
    expect(body[1]).toMatchObject({ ...compared, condition: { ...condition, op: 'sameWord' } });
    expect(built.gaps).toEqual([]);
    expect(valid(built)).toEqual([]);
  });
});

describe('which key it was (spec 19, 6)', () => {
  /** `if (event.isKey(KEY)) say "Go"` in a listener of Alice's, and what it becomes. */
  const asking = (adding: string, key: string) => {
    const event = param('event', javaType('org.lgna.story.event.AbstractKeyEvent'));
    const ask = invoke(
      n('ParameterAccess', { parameter: event }),
      javaMethod('event.AbstractKeyEvent', 'isKey'),
      [constant('Key', key)],
    );
    const go = statement(invoke(on(cat), javaMethod('SModel', 'say'), [text('Go')]));
    const lambda = n('LambdaExpression', {
      value: n('UserLambda', {
        requiredParameters: [event],
        body: n('BlockStatement', {
          statements: [
            n('ConditionalStatement', {
              booleanExpressionBodyPairs: [
                n('BooleanExpressionBodyPair', {
                  expression: ask,
                  body: n('BlockStatement', { statements: [go] }),
                }),
              ],
              elseBody: n('BlockStatement', { statements: [] }),
              isEnabled: true,
            }),
          ],
        }),
      }),
    });
    const { built } = build([], {
      methods: [
        method(
          'initializeEventListeners',
          [statement(invoke(self(), javaMethod('SScene', adding), [lambda]))],
          { level: 'MANAGED' },
        ),
      ],
    });
    const listener = built.program.types[0]!.listeners[0]!;
    return { built, listener, said: listener.body[0]! };
  };

  it.each([
    ['addKeyPressListener', 'W', 'key', { kind: 'enum', type: 'Key', value: 'w' }],
    ['addKeyPressListener', 'SPACE', 'key', { kind: 'enum', type: 'Key', value: 'space' }],
    ['addNumberKeyPressListener', 'DIGIT_3', 'number', { kind: 'wholeNumber', value: 3 }],
    [
      'addArrowKeyPressListener',
      'UP',
      'moveDirection',
      { kind: 'enum', type: 'MoveDirection', value: 'forward' },
    ],
  ])('%s, %s: compares what the event gives', (adding, key, gives, right) => {
    const { built, listener, said } = asking(adding, key);
    const given = listener.params.find((p) => p.name === gives)!;
    expect(said).toMatchObject({
      kind: 'if',
      condition: {
        kind: 'compare',
        op: 'equal',
        left: { kind: 'variableRef', variable: given.id },
        right,
      },
      then: [{ kind: 'call', callee: { name: 'say' } }],
    });
    expect(built.gaps).toEqual([]);
    expect(valid(built)).toEqual([]);
  });

  it('leaves a note for a key StoryStage hasn’t got', () => {
    const { built, said } = asking('addKeyPressListener', 'F5');
    expect(said.kind).toBe('comment');
    expect(built.gaps.map((g) => g.what)).toEqual(['key f5', 'an if']);
  });
});

describe('an event’s options (spec 19, 6)', () => {
  const event = (
    name: string,
    required: AliceNode[],
    keyed: [cls: string, detail: string, value: AliceNode][] = [],
    oneByOne: AliceNode[] = [],
  ) => {
    const lambda = n('LambdaExpression', {
      value: n('UserLambda', {
        requiredParameters: [],
        body: n('BlockStatement', {
          statements: [statement(invoke(on(cat), javaMethod('SModel', 'say'), [text('Ouch')]))],
        }),
      }),
    });
    const bare = ['addObjectMoverFor', 'addDefaultModelManipulation'].includes(name);
    const takes = bare ? required : [lambda, ...required];
    const adding = invoke(self(), javaMethod('SScene', name), takes, keyed);
    if (oneByOne.length > 0) {
      const objects = invoke(self(), javaMethod('AddMouseClickOnObjectListener', 'setOfVisuals'));
      (objects.props as Record<string, unknown>)['variableArguments'] = oneByOne.map((o) =>
        n('SimpleArgument', { expression: o }),
      );
      (adding.props as Record<string, unknown>)['keyedArguments'] = [
        n('JavaKeyedArgument', { expression: objects }),
      ];
    }
    const call = statement(adding);
    const init = method('initializeEventListeners', [call], { level: 'MANAGED' });
    const alice = world([camera, cat], [], [method('myFirstMethod', []), init]);
    const built = buildProgram(alice, importSetUp(alice));
    expect(valid(built)).toEqual([]);
    return {
      listeners: built.program.types[0]!.listeners,
      gaps: built.gaps,
      nameOf: (id: string) => built.program.types[0]!.fields.find((f) => f.id === id)?.name,
    };
  };

  it('keeps which objects a click is for, however Alice lists them', () => {
    const list = n('ArrayInstanceCreation', {
      arrayType: javaType('[Lorg.lgna.story.Visual;'),
      expressions: [on(cat)],
    });
    const add = 'addMouseClickOnObjectListener';
    const together = event(add, [], [['AddMouseClickOnObjectListener', 'setOfVisuals', list]]);
    // Java's `Visual...` takes them one by one.
    const oneByOne = event(add, [], [], [on(cat)]);
    for (const { listeners, gaps } of [together, oneByOne]) {
      expect(gaps).toEqual([]);
      expect(listeners[0]!.details['setOfVisuals']).toMatchObject({
        kind: 'arrayOf',
        of: { kind: 'story', name: 'Thing' },
        items: [{ kind: 'fieldRef' }],
      });
    }
  });

  it('names what a click can’t be for, and keeps the rest', () => {
    const listOf = (...expressions: AliceNode[]) =>
      n('ArrayInstanceCreation', { arrayType: javaType('[Lorg.lgna.story.Visual;'), expressions });
    const clickOn = (objects: AliceNode) =>
      event(
        'addMouseClickOnObjectListener',
        [],
        [['AddMouseClickOnObjectListener', 'setOfVisuals', objects]],
      );
    const ghost = on(field('oldGhost', catType, create(resource('biped', 'Alice'))));

    const some = clickOn(listOf(on(cat), ghost));
    expect(some.listeners[0]!.details['setOfVisuals']).toMatchObject({
      items: [{ kind: 'fieldRef' }],
    });
    expect(some.gaps).toMatchObject([
      { kind: 'event', why: expect.stringMatching(/other objects/) },
    ]);
    expect(some.gaps[0]!.what).toMatch(/for a click on old ghost$/);

    // Nothing to keep, or a list that isn't written out: it's for anything, and the report says so.
    for (const { listeners, gaps } of [clickOn(listOf(ghost)), clickOn(ghost)]) {
      expect(listeners[0]!.details).not.toHaveProperty('setOfVisuals');
      expect(gaps).toMatchObject([
        { kind: 'event', why: expect.stringMatching(/click on anything/) },
      ]);
    }

    // Alice takes an empty list as anything too, so nothing is lost.
    const empty = clickOn(listOf());
    expect(empty.listeners[0]!.details).not.toHaveProperty('setOfVisuals');
    expect(empty.gaps).toEqual([]);
  });

  it('keeps how a held key and a second press are taken', () => {
    const { listeners, gaps } = event(
      'addKeyPressListener',
      [],
      [
        ['AddKeyPressListener', 'heldKeyPolicy', constant('HeldKeyPolicy', 'FIRE_ONCE_ON_PRESS')],
        ['AddKeyPressListener', 'multipleEventPolicy', constant('MultipleEventPolicy', 'ENQUEUE')],
      ],
    );
    expect(gaps).toEqual([]);
    expect(listeners[0]!.details).toMatchObject({
      heldKeyPolicy: { value: 'fireOnceOnPress' },
      multipleEventPolicy: { value: 'enqueue' },
    });
  });

  it('keeps an object moved with the arrow keys, which has no blocks of its own', () => {
    const { listeners, gaps } = event('addObjectMoverFor', [on(cat)]);
    expect(gaps).toEqual([]);
    expect(listeners).toMatchObject([
      { event: 'moveWithArrowKeys', args: { object: { kind: 'fieldRef' } }, body: [] },
    ]);
  });

  describe('what the viewer could drag (spec 23)', () => {
    const DRAG = 'addDefaultModelManipulation';
    const LISTED = 'AddDefaultModelManipulation';
    const camera_ = {
      kind: 'event',
      what: 'moving the camera by dragging the background',
      why: 'StoryStage has no event like it, so it was left out.',
    };
    const names = (built: ReturnType<typeof event>) => {
      const [l] = built.listeners;
      const objects = l?.args['objects'];
      return objects?.kind === 'arrayOf'
        ? objects.items.map((x) => x.kind === 'fieldRef' && built.nameOf(x.field))
        : null;
    };

    it('names every object when Alice lists none, but not the camera', () => {
      const built = event(DRAG, []);
      expect(built.listeners).toMatchObject([{ event: 'letViewerMove', details: {}, body: [] }]);
      expect(names(built)).toEqual(['cat']);
      expect(built.gaps).toMatchObject([camera_]);
    });

    it('keeps the objects Alice lists, and names any that can’t be moved', () => {
      const list = (...items: AliceNode[]) => n('ArrayInstanceCreation', { expressions: items });
      const one = event(DRAG, [], [[LISTED, 'setOfVisuals', list(on(cat))]]);
      expect(names(one)).toEqual(['cat']);
      expect(one.gaps).toMatchObject([camera_]);
      const both = event(DRAG, [], [[LISTED, 'setOfVisuals', list(on(cat), on(camera))]]);
      expect(names(both)).toEqual(['cat']);
      expect(both.gaps).toMatchObject([
        {
          what: 'letting the viewer move things: camera',
          why: 'The viewer can’t move this in StoryStage, so it’s left out of the list.',
        },
        camera_,
      ]);
      // With none left, it's to be chosen: moving everything isn't what the world did.
      const none = event(DRAG, [], [[LISTED, 'setOfVisuals', list(on(camera))]]);
      expect(none.listeners).toMatchObject([{ event: 'letViewerMove', args: {} }]);
      expect(none.gaps[0]!.why).toContain('choose what they can move');
    });

    it('leaves other events StoryStage hasn’t got in the report', () => {
      const other = event('addPointOfViewChangeListener', []);
      expect(other.listeners).toEqual([]);
      expect(other.gaps).toMatchObject([{ kind: 'event' }]);
    });
  });
});

describe('classes (spec 19, 3.4–3.5)', () => {
  it('keeps a gallery class the learner wrote in, with only the learner’s members', () => {
    const dance = method('dance', [
      statement(
        invoke(self(), javaMethod('SMovableTurnable', 'move'), [
          constant('MoveDirection', 'UP'),
          num(1),
        ]),
      ),
    ]);
    const own = userType('Cat', javaType('SBiped'), {
      methods: [dance, method('setAliceResource', [], { level: 'MANAGED' })],
    });
    const ownCat = field('cat', own, create(resource('biped', 'Alice')));
    const alice = world([camera, ownCat], [], [method('myFirstMethod', [])]);
    const built = buildProgram(alice, importSetUp(alice));
    const [scene, kept] = built.program.types;
    expect(kept).toMatchObject({
      name: 'Cat',
      extends: { kind: 'story', name: 'Biped' },
      methods: [{ name: 'dance' }],
    });
    expect(scene!.fields.find((f) => f.name === 'cat')!.type).toEqual({
      kind: 'user',
      type: kept!.id,
    });
    expect(valid(built)).toEqual([]);
  });
});

describe('a class that extends one the learner wrote in', () => {
  // As Alice has it: "class Kitten extends Biped", with a procedure in Biped for every person.
  const hop = method('hop', []);
  const biped = userType('Biped', javaType('SBiped'), { methods: [hop] });
  const kittenType = userType('Kitten', biped);
  const kitten = field('kitten', kittenType, create(resource('biped', 'Alice')));
  const list = n('UserArrayType', { leafType: biped, dimensionCount: 1 });

  it('keeps both, and calls the learner’s procedure on it', () => {
    const { built, scene } = build([statement(invoke(on(kitten), hop))], { fields: [kitten] });
    const [, ...classes] = built.program.types;
    const named = (name: string) => classes.find((t) => t.name === name)!;
    expect(classes).toHaveLength(2);
    expect(named('Biped').extends).toEqual({ kind: 'story', name: 'Biped' });
    expect(named('Biped').methods.map((m) => m.name)).toEqual(['hop']);
    expect(named('Kitten')).toMatchObject({
      extends: { kind: 'user', type: named('Biped').id },
      methods: [],
    });
    expect(scene.fields.find((f) => f.name === 'kitten')!.type).toEqual({
      kind: 'user',
      type: named('Kitten').id,
    });
    expect(built.gaps).toEqual([]);
    expect(valid(built)).toEqual([]);
  });

  it('keeps a list of one of the world’s own classes', () => {
    const all = method('all', [], { params: [param('given', list)] });
    const { scene, built } = build([], { fields: [kitten], methods: [all] });
    expect(scene.methods.find((m) => m.name === 'all')!.params[0]!.type).toEqual({
      kind: 'array',
      of: { kind: 'user', type: built.program.types.find((t) => t.name === 'Biped')!.id },
    });
    expect(built.gaps).toEqual([]);
  });
});

describe('a procedure’s inputs (found reviewing #642)', () => {
  /** `show(given)`, taking a `type`, and the script passing it `value`. */
  const passing = (
    type: AliceNode,
    value: AliceNode,
    options?: Parameters<typeof buildProgram>[2],
  ) => {
    const given = param('given', type);
    const show = method('show', [], { params: [given] });
    const call = n('MethodInvocation', {
      expression: self(),
      method: show,
      requiredArguments: [n('SimpleArgument', { expression: value, parameter: given })],
      keyedArguments: [],
    });
    const made = build([statement(call)], { methods: [show] }, options);
    const input = made.scene.methods.find((m) => m.name === 'show')!.params[0]!;
    return { ...made, input };
  };
  const resourceValue = () => n('ResourceExpression', {});

  it('keeps paint as paint, so a colour fits it', () => {
    const { built, input } = passing(javaType('Paint'), constant('Color', 'RED'));
    expect(input.type).toEqual({ kind: 'story', name: 'Paint' });
    expect(built.gaps).toEqual([]);
    expect(valid(built)).toEqual([]);
  });

  it('keeps a sound as a sound, and says when the call’s sound couldn’t come across', () => {
    const { built, body, input } = passing(javaType('AudioSource'), resourceValue());
    expect(input.type).toEqual({ kind: 'story', name: 'Audio' });
    expect(Object.values((body[0] as Statement & { kind: 'call' }).args)).toMatchObject([
      { kind: 'none' },
    ]);
    expect(built.gaps).toMatchObject([
      {
        kind: 'value',
        where: 'Scene.myFirstMethod',
        why: expect.stringContaining('choosing again'),
      },
    ]);
    expect(valid(built)).toEqual([]);
  });

  it('keeps a sound given to an input, and says that its volume belongs to the block (11.13)', () => {
    const bark = n('InstanceCreation', {
      constructor: n(
        'JavaConstructor',
        {},
        {
          java: {
            kind: 'constructor',
            declaringClass: 'org.lgna.story.AudioSource',
            parameters: [],
          },
        },
      ),
      requiredArguments: [arg(n('StringLiteral', { value: 'bark' })), arg(num(0.5))],
    });
    const { built, body } = passing(javaType('AudioSource'), bark, {
      sound: (name) => ({ id: 'sn1', name }),
    });
    expect(Object.values((body[0] as Statement & { kind: 'call' }).args)).toMatchObject([
      { kind: 'text', value: 'sn1' },
    ]);
    expect(built.gaps).toMatchObject([
      {
        what: 'the volume of the sound bark',
        why: expect.stringContaining('the block that plays'),
      },
    ]);
  });

  it('keeps a list of sounds as one', () => {
    const list = n(
      'JavaType',
      {},
      { java: { kind: 'type', name: '[Lorg.lgna.story.AudioSource;' } },
    );
    const show = method('show', [], { params: [param('given', list)] });
    const { scene } = build([], { methods: [show] });
    expect(scene.methods.find((m) => m.name === 'show')!.params[0]!.type).toEqual({
      kind: 'array',
      of: { kind: 'story', name: 'Audio' },
    });
  });

  it('reports an input of a type StoryStage hasn’t got, and the value passed to it', () => {
    const { built, input } = passing(javaType('Position'), resourceValue());
    expect(input.type).toEqual({ kind: 'story', name: 'Thing' });
    expect(built.gaps).toMatchObject([
      { kind: 'value', where: 'Scene.show', what: 'input given, a kind of position' },
      { kind: 'value', where: 'Scene.myFirstMethod' },
    ]);
    expect(valid(built)).toEqual([]);
  });

  it('says nothing of an input that takes any object', () => {
    const { built, input } = passing(javaType('SThing'), on(cat));
    expect(input.type).toEqual({ kind: 'story', name: 'Thing' });
    expect(built.gaps).toEqual([]);
  });
});

describe('3D text (format 1.10.0)', () => {
  // The class is Text, and as a type it's TextModel, as Text is words (spec 02, section 1, rule 3).
  const title = field('title', javaType('STextModel'));

  it('types a 3D text object TextModel, so its own blocks fit it', () => {
    const { built, scene } = build(
      [statement(invoke(on(title), javaMethod('STextModel', 'setValue'), [text('Hello')]))],
      { fields: [title] },
    );
    expect(scene.fields.find((f) => f.name === 'title')!.type).toEqual({
      kind: 'story',
      name: 'TextModel',
    });
    expect(built.gaps).toEqual([]);
    expect(valid(built)).toEqual([]);
  });

  it('types an input of 3D text TextModel, and one of words Text', () => {
    const show = method('show', [], {
      params: [param('sign', javaType('STextModel')), param('words', javaType('java.lang.String'))],
    });
    const { built, scene } = build([], { methods: [show] });
    expect(scene.methods.find((m) => m.name === 'show')!.params.map((p) => p.type)).toEqual([
      { kind: 'story', name: 'TextModel' },
      { kind: 'story', name: 'Text' },
    ]);
    expect(valid(built)).toEqual([]);
  });

  it('has a learner’s class of 3D text extend TextModel', () => {
    // A class is kept when the learner wrote in it (spec 19, 3.4), so this one has a move.
    const own = userType('Sign', javaType('STextModel'), { methods: [method('flash', [])] });
    const sign = field('sign', own);
    const alice = world([camera, sign], [], [method('myFirstMethod', [])]);
    const built = buildProgram(alice, importSetUp(alice));
    const [scene, kept] = built.program.types;
    expect(kept).toMatchObject({ name: 'Sign', extends: { kind: 'story', name: 'TextModel' } });
    expect(scene!.fields.find((f) => f.name === 'sign')!.type).toEqual({
      kind: 'user',
      type: kept!.id,
    });
    expect(valid(built)).toEqual([]);
  });
});
