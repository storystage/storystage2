import { nodeId, validateProgram, type Program } from '@storystage/ast';
import { openProduction, saveProduction } from '@storystage/production';
import { Interpreter, Scheduler, type RuntimeFault, type StoryLibrary } from '@storystage/runtime';
import { micros } from '@storystage/story-api';
import { checkProgram } from '@storystage/story-api/program-check';
import { expect, it } from 'vitest';
import {
  create,
  field,
  invoke,
  javaMethod,
  javaType,
  method,
  n,
  num,
  on,
  resource,
  self,
  statement,
  text,
  userType,
  whole,
  world,
} from './alice-testing.ts';
import type { AliceNode } from './decode.ts';
import { importDecodedWorld } from './import.ts';

// One world that needs most of what spec 19's section 3.2 and sections 5.3b to 5.5 do (S1's ask).

const camera = field('camera', javaType('SCamera'));
const ball = field('ball', javaType('SSphere'), create(javaType('SSphere')));
const catType = userType('Cat', javaType('SBiped'));
const cat = field('cat', catType, create(resource('biped', 'Alice')));
const block = (...statements: AliceNode[]) => n('BlockStatement', { statements });
const say = (words: string) =>
  statement(invoke(on(cat), javaMethod('SModel', 'say'), [text(words)]));
const score = n('UserLocal', {
  name: 'score',
  valueType: javaType('java.lang.Integer'),
  isFinal: false,
});
const read = n('LocalAccess', { local: score });
const when = (expression: AliceNode, ...then: AliceNode[]) =>
  n('ConditionalStatement', {
    booleanExpressionBodyPairs: [
      n('BooleanExpressionBodyPair', { expression, body: block(...then) }),
    ],
    elseBody: block(),
    isEnabled: true,
  });
const test = (operator: string, value: number) =>
  n('RelationalInfixExpression', { leftOperand: read, operator, rightOperand: whole(value) });
/** The ball touching the cat's head: a part of something. */
const touches = invoke(on(ball), javaMethod('SThing', 'isCollidingWith'), [
  invoke(on(cat), javaMethod('SBiped', 'getHead')),
]);
const listen = (name: string, args: AliceNode[], ...blocks: AliceNode[]) =>
  statement(
    invoke(self(), javaMethod('SScene', name), [
      n('LambdaExpression', {
        value: n('UserLambda', { requiredParameters: [], body: block(...blocks) }),
      }),
      ...args,
    ]),
  );

const game = method('game', [
  // The score is made in one block and used after it.
  n('DoInOrder', {
    body: block(
      n('LocalDeclarationStatement', { local: score, initializer: whole(0), isEnabled: true }),
    ),
    isEnabled: true,
  }),
  // Going round takes no time, and the ball touches the cat only once some has gone by.
  n('WhileLoop', {
    conditional: test('LESS', 1),
    body: block(
      when(
        touches,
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
      ),
    ),
    isEnabled: true,
  }),
  when(test('EQUALS', 1), say('Caught')),
]);
const starts = (...blocks: AliceNode[]) => listen('addSceneActivationListener', [], ...blocks);
const alice = (...more: AliceNode[]) =>
  world(
    [camera, cat, ball],
    [],
    [
      method('myFirstMethod', []),
      game,
      method('initializeEventListeners', [
        starts(statement(invoke(self(), game)), say('The end')),
        ...more,
      ]),
    ],
  );

/** What's said as the scene's script plays, and whether anything stopped it. */
function played(program: Program, script: string) {
  let fault: RuntimeFault | null = null;
  const said: unknown[] = [];
  const scheduler = new Scheduler({ onFault: (f) => (fault = f) });
  let waits = 0;
  const library: StoryLibrary = {
    *say(call): ReturnType<StoryLibrary[string]> {
      said.push(call.args['text']);
      yield { kind: 'sleep', duration: micros(1) };
      return null;
    },
    *delay(call): ReturnType<StoryLibrary[string]> {
      waits++;
      yield { kind: 'sleep', duration: micros(call.args['duration'] as number) };
      return null;
    },
    *isCollidingWith(): ReturnType<StoryLibrary[string]> {
      yield* [];
      return waits >= 5;
    },
  };
  const interpreter = new Interpreter(program, {
    scheduler,
    library,
    emit: () => {},
    disabled: [],
    seed: 1,
  });
  scheduler.spawn(interpreter.runMethod(nodeId(script)));
  scheduler.runUntil(micros(20));
  return { said, fault: (fault as RuntimeFault | null)?.code ?? null };
}

it('brings in a world that needs several mends at once, and it saves, opens and plays', () => {
  const { production, report } = importDecodedWorld(alice());
  expect(report.waits).toHaveLength(1);
  const opened = openProduction(saveProduction(production));
  if (opened.status !== 'ok') throw new Error('It didn’t open again.');
  const { program, scenes } = opened.production;
  expect(program).toEqual(production.program);
  expect(validateProgram(program, { check: (p) => checkProgram(p) })).toEqual([]);
  // The start is what Alice's event does: the game, then the last words.
  expect(played(program, scenes[0]!.method as string)).toEqual({
    said: ['Caught', 'The end'],
    fault: null,
  });
});

it('says once that events may be cut short, whichever they are', () => {
  const ends = (...more: AliceNode[]) =>
    importDecodedWorld(alice(...more)).report.gaps.filter((g) => /cut short/.test(g.why));
  const timer = listen('addTimeListener', [num(2)], say('Tick'));
  expect(ends()).toEqual([]);
  expect(ends(starts(say('Also')))).toMatchObject([
    { what: 'a second event for when the scene starts' },
  ]);
  expect(ends(timer)).toMatchObject([{ what: 'an event' }]);
  expect(ends(starts(say('Also')), timer)).toMatchObject([{ what: '2 events' }]);
});
