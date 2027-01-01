import {
  nodeId,
  validateProgram,
  type Expression,
  type ListenerDecl,
  type MethodDecl,
  type NodeId,
  type Program,
  type Statement,
  type TypeDecl,
  type TypeRef,
} from '@storystage/ast';
import { filmIds, filmProgram, ids, sampleProgram } from '@storystage/ast/testing';
import { describe, expect, it } from 'vitest';
import { catalogText, findEntry } from './catalog.ts';
import { checkProgram } from './program-check.ts';

let next = 0;
const id = () => nodeId(`n${(next++).toString(36).padStart(5, '0')}`);

const story = (name: string): TypeRef => ({ kind: 'story', name });
const list = (of: TypeRef): TypeRef => ({ kind: 'array', of });

const num = (value: number): Expression => ({ id: id(), kind: 'number', value });
const whole = (value: number): Expression => ({ id: id(), kind: 'wholeNumber', value });
const text = (value: string): Expression => ({ id: id(), kind: 'text', value });
const bool = (value: boolean): Expression => ({ id: id(), kind: 'boolean', value });
const none = (): Expression => ({ id: id(), kind: 'none' });
const self = (): Expression => ({ id: id(), kind: 'this' });
const choice = (type: string, value: string): Expression => ({
  id: id(),
  kind: 'enum',
  type,
  value,
});

const CAT = nodeId('catfld');
const PROP = nodeId('propfd');
const SCORE = nodeId('scorfd');
const HOP = nodeId('hopmth');
const HEIGHT = nodeId('hopprm');
const PET = nodeId('pettyp');
const SCENE = nodeId('scenet');
const PET_FIELD = nodeId('petfld');

const field = (fieldId: typeof CAT): Expression => ({
  id: id(),
  kind: 'fieldRef',
  target: self(),
  field: fieldId,
});
const cat = () => field(CAT);

const call = (
  target: Expression,
  name: string,
  args: Readonly<Record<string, Expression>> = {},
  details: Readonly<Record<string, Expression>> = {},
): Statement => ({
  id: id(),
  kind: 'call',
  target,
  callee: { kind: 'story', name },
  args,
  details,
});

const fn = (
  target: Expression,
  name: string,
  args: Readonly<Record<string, Expression>> = {},
): Expression => ({
  id: id(),
  kind: 'functionCall',
  target,
  callee: { kind: 'story', name },
  args,
  details: {},
});

const move = () => ({ direction: choice('MoveDirection', 'forward'), amount: num(1) });

const method = (name: string, body: readonly Statement[], returns: TypeRef | null = null) =>
  ({ id: id(), kind: 'method', name, returns, params: [], body }) satisfies MethodDecl;

/** A valid scene with a cat, a prop, a whole-number score, a `Pet` class and `body` to run. */
function programWith(
  body: readonly Statement[],
  more: { methods?: readonly MethodDecl[]; listeners?: readonly ListenerDecl[] } = {},
): Program {
  const pet: TypeDecl = {
    id: PET,
    kind: 'type',
    name: 'Pet',
    extends: story('Quadruped'),
    fields: [],
    methods: [
      {
        id: HOP,
        kind: 'method',
        name: 'hop',
        returns: null,
        params: [
          { id: HEIGHT, kind: 'parameter', name: 'height', type: story('Number'), default: null },
        ],
        body: [],
      },
    ],
    listeners: [],
  };
  const scene: TypeDecl = {
    id: SCENE,
    kind: 'type',
    name: 'Scene1',
    extends: story('Scene'),
    fields: [
      { id: CAT, kind: 'field', name: 'cat', type: story('Biped'), initial: null },
      { id: PROP, kind: 'field', name: 'chair', type: story('Prop'), initial: null },
      { id: SCORE, kind: 'field', name: 'score', type: story('WholeNumber'), initial: whole(0) },
      {
        id: PET_FIELD,
        kind: 'field',
        name: 'rex',
        type: { kind: 'user', type: PET },
        initial: null,
      },
    ],
    methods: [method('myFirstMethod', body), ...(more.methods ?? [])],
    listeners: more.listeners ?? [],
  };
  return { schemaVersion: '1.0.0', types: [scene, pet] };
}

/** The reasons refused, having first passed S2's own rules. */
function refuse(program: Program): readonly string[] {
  expect(validateProgram(program)).toEqual([]);
  return checkProgram(program).map((p) => p.reason ?? '');
}

const check = (body: readonly Statement[]) => refuse(programWith(body));

describe('a good program', () => {
  it('passes, and passes through validateProgram too', () => {
    const program = programWith([
      call(cat(), 'move', move(), { duration: whole(2) }),
      call(self(), 'delay', { duration: num(1) }),
      call(cat(), 'moveTo', { target: field(PROP) }),
      call(cat(), 'say', { text: text('Hello') }),
      call(field(PET_FIELD), 'say', { text: text('Woof') }),
    ]);
    expect(checkProgram(program)).toEqual([]);
    expect(validateProgram(program, { check: checkProgram })).toEqual([]);
  });

  it('never refuses what S2 sample means to be valid', () => {
    // Its `eachTogether` loops over a non-list and `double` returns text. Neither is meant to be
    // a type check; both are in the lane log for S2, and this still holds once they're fixed.
    const known: readonly (string | null)[] = [ids.each, ids.answer];
    const problems = checkProgram(sampleProgram());
    expect(problems.filter((p) => !known.includes(p.node))).toEqual([]);
  });

  it('allows an empty slot, because an unfinished block isn’t wrong', () => {
    expect(check([call(cat(), 'moveTo', { target: none() })])).toEqual([]);
  });
});

describe('blocks', () => {
  it('refuses a block the class doesn’t have', () => {
    const [problem] = checkProgram(programWith([call(field(PROP), 'walkTo', { target: cat() })]));
    expect(problem).toMatchObject({ code: 'outside', name: 'walkTo' });
    expect(problem?.reason).toContain('Choose one from the list');
  });

  it('points at the block that’s wrong', () => {
    const bad = call(field(PROP), 'walkTo', { target: cat() });
    expect(checkProgram(programWith([bad]))[0]?.node).toBe(bad.id);
  });

  it('refuses a block on something that isn’t an object', () => {
    expect(check([call(field(SCORE), 'move', move())])).toHaveLength(1);
  });

  it('lets a learner’s class use the blocks of the class it extends', () => {
    expect(
      check([
        call(field(PET_FIELD), 'turn', {
          direction: choice('TurnDirection', 'left'),
          amount: num(1),
        }),
      ]),
    ).toEqual([]);
    expect(check([call(field(PET_FIELD), 'sitOn', { target: cat() })])).toHaveLength(1);
  });

  it('lets an animal walk, but only the way it usually does (25 Dec 2026)', () => {
    const walk = call(field(PET_FIELD), 'walkTo', { target: cat() });
    expect(check([walk])).toEqual([]);
    const sneak = { ...walk, details: { way: choice('Way', 'sneaking') } };
    expect(check([sneak])).toHaveLength(1);
  });

  it('takes a joint’s turns, and the three moves a film from Alice can have', () => {
    const elbow = fn(cat(), 'getJoint', { joint: choice('JointId', 'leftLowerArm') });
    const turn = { direction: choice('TurnDirection', 'left'), amount: num(0.25) };
    expect(check([call(elbow, 'turn', turn)])).toEqual([]);
    const again = () => fn(cat(), 'getJoint', { joint: choice('JointId', 'leftLowerArm') });
    expect(check([call(again(), 'move', move())])).toEqual([]);
    const toward = { target: cat(), amount: num(0.1) };
    expect(check([call(again(), 'moveToward', toward)])).toEqual([]);
    expect(check([call(again(), 'moveTo', { target: cat() })])).toHaveLength(1);
    // No `asSeenBy`, which an object's move has.
    const seen = { ...call(again(), 'move', move()), details: { asSeenBy: cat() } };
    expect(check([seen])).toHaveLength(1);
  });

  it('takes a light’s duration, as a film from Alice can have, and no other detail', () => {
    for (const name of ['setFromAboveLightColor', 'setFromBelowLightColor']) {
      const light = call(self(), name, { color: choice('Color', 'blue') });
      const timed = (details: Record<string, Expression>) =>
        check([{ ...light, details } as Statement]);
      expect(timed({ duration: num(0) }), name).toEqual([]);
      expect(timed({ duration: text('soon') }), name).toHaveLength(1);
      expect(timed({ volume: num(1) }), name).toHaveLength(1);
      // Nothing offers it, Claude's catalogue included.
      expect(findEntry('Scene', name)).toMatchObject({
        details: [],
        importedDetails: ['duration'],
      });
      expect(catalogText()).toContain(`proc ${name}(color: Color)\n`);
    }
  });

  it('takes a colour with no name where a colour goes, and no other words (spec 02, 3a)', () => {
    const sky = (value: Expression) =>
      check([call(self(), 'setAtmosphereColor', { color: value })]);
    expect(sky(text('#006edb'))).toEqual([]);
    for (const words of ['#06d', '006edb', 'blue', '#006edbff', ''])
      expect(sky(text(words)), words).toHaveLength(1);
    const say = { text: text('Hi') };
    const bubble = (value: Expression) =>
      check([{ ...call(cat(), 'say', say), details: { bubbleFillColor: value } } as Statement]);
    expect(bubble(text('#FFEEAA'))).toEqual([]);
    expect(bubble(text('pale'))).toHaveLength(1);
    // In a variable for a colour too, and it's still words where words go.
    const local = (type: string, value: Expression) =>
      check([{ id: id(), kind: 'local', name: 'x', type: story(type), value } as Statement]);
    expect(local('Color', text('#006edb'))).toEqual([]);
    expect(local('Text', text('#006edb'))).toEqual([]);
    expect(local('Number', text('#006edb'))).toHaveLength(1);
  });

  it('refuses a function standing on its own, and a procedure used as a value', () => {
    expect(check([call(cat(), 'getWidth')])).toHaveLength(1);
    const value: Expression = fn(cat(), 'say', { text: text('Hi') });
    const local: Statement = {
      id: id(),
      kind: 'local',
      name: 'x',
      type: story('Number'),
      value,
    };
    expect(check([local])).toHaveLength(1);
  });
});

describe('values', () => {
  it('asks for a value a block needs', () => {
    const [problem] = checkProgram(programWith([call(cat(), 'move', { amount: num(1) })]));
    expect(problem).toMatchObject({ name: 'direction' });
    expect(problem?.reason).toContain('direction');
  });

  it('refuses a value of the wrong type, in plain words', () => {
    const [problem] = checkProgram(
      programWith([call(cat(), 'move', { ...move(), amount: text('far') })]),
    );
    expect(problem).toMatchObject({ name: 'amount' });
    expect(problem?.reason).toContain('amount');
  });

  it('refuses a detail the block doesn’t have', () => {
    const details = { pathStyle: choice('PathStyle', 'smooth') };
    expect(check([call(cat(), 'move', move(), details)])).toHaveLength(1);
  });

  it('refuses a detail of the wrong type', () => {
    expect(check([call(cat(), 'move', move(), { duration: text('long') })])).toHaveLength(1);
  });

  it('reads the type of what’s given: functions, fields and sums', () => {
    const width = fn(cat(), 'getWidth');
    const sum: Expression = { id: id(), kind: 'arithmetic', op: 'add', left: width, right: num(1) };
    expect(check([call(cat(), 'move', { ...move(), amount: sum })])).toEqual([]);
    const isNear = fn(cat(), 'isCollidingWith', { other: field(PROP) });
    expect(check([call(cat(), 'move', { ...move(), amount: isNear })])).toHaveLength(1);
  });

  it('tells words apart from 3D text', () => {
    const words = fn(cat(), 'isFacing', { other: text('the dog') });
    const local: Statement = {
      id: id(),
      kind: 'local',
      name: 'x',
      type: story('Boolean'),
      value: words,
    };
    expect(check([local])).toHaveLength(1);
  });

  it('treats a whole number as a number, but not the reverse', () => {
    const local = (value: Expression): Statement => ({
      id: id(),
      kind: 'local',
      name: 'x',
      type: story('WholeNumber'),
      value,
    });
    expect(check([local(whole(1))])).toEqual([]);
    expect(check([local(num(1.5))])).toHaveLength(1);
  });
});

describe('choices', () => {
  it('refuses a value that isn’t one of the choices', () => {
    const args = { ...move(), direction: choice('MoveDirection', 'sideways') };
    expect(check([call(cat(), 'move', args)])).toHaveLength(1);
  });

  it('refuses a kind of choice that doesn’t exist', () => {
    const args = { ...move(), direction: choice('Direction', 'forward') };
    expect(check([call(cat(), 'move', args)]).length).toBeGreaterThan(0);
  });

  it('takes a colour as paint', () => {
    expect(check([call(cat(), 'setPaint', { paint: choice('Color', 'red') })])).toEqual([]);
    expect(check([call(cat(), 'setPaint', { paint: text('#112233') })])).toEqual([]);
    expect(check([call(cat(), 'setPaint', { paint: num(1) })])).toHaveLength(1);
  });

  it('asks the manifest about joints, when it’s given', () => {
    const body = () => [
      call(fn(cat(), 'getJoint', { joint: choice('JointId', 'tail') }), 'turn', {
        direction: choice('TurnDirection', 'left'),
        amount: num(1),
      }),
    ];
    const asked: string[] = [];
    const jointExists = (at: string, joint: string) => {
      asked.push(`${at} ${joint}`);
      return false;
    };
    expect(checkProgram(programWith(body()), { jointExists })).toHaveLength(1);
    expect(asked).toEqual([`${CAT} tail`]);
    expect(checkProgram(programWith(body()), { jointExists: () => true })).toEqual([]);
    expect(checkProgram(programWith(body()))).toEqual([]);
  });

  it('asks the production about scenes, when it’s given', () => {
    const body = () => [
      call(self(), 'goToScene', { scene: text('Beach') }),
      call(self(), 'crossfade', { scene: text('Night') }),
    ];
    const sceneExists = (scene: string) => scene === 'Night';
    const problems = checkProgram(programWith(body()), { sceneExists });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({
      name: 'scene',
      reason: 'There’s no scene called Beach. Choose another one.',
    });
    expect(checkProgram(programWith(body()))).toEqual([]);
  });
});

describe('types', () => {
  const withField = (type: TypeRef): Program => {
    const program = programWith([]);
    const [scene, pet] = program.types as [TypeDecl, TypeDecl];
    const extra = { id: id(), kind: 'field', name: 'extra', type, initial: null } as const;
    return { ...program, types: [{ ...scene, fields: [...scene.fields, extra] }, pet] };
  };

  it.each(['Number', 'Text', 'TextModel', 'Biped', 'Thing', 'Color', 'Joint', 'Audio'])(
    'knows %s',
    (name) => {
      expect(refuse(withField(story(name)))).toEqual([]);
    },
  );

  it('refuses a type that doesn’t exist, even in a list', () => {
    expect(refuse(withField(story('Dinosaur')))).toHaveLength(1);
    expect(refuse(withField(list(story('Dinosaur'))))).toHaveLength(1);
  });

  it('builds a learner’s class only on a concrete class', () => {
    const extending = (name: string): Program => {
      const program = programWith([]);
      const [scene, pet] = program.types as [TypeDecl, TypeDecl];
      return { ...program, types: [scene, { ...pet, extends: story(name) }] };
    };
    expect(refuse(extending('Biped'))).toEqual([]);
    expect(refuse(extending('TextModel'))).toEqual([]);
    expect(refuse(extending('Model'))).toHaveLength(1);
    expect(refuse(extending('Joint'))).toHaveLength(1);
    expect(refuse(extending('Number'))).toHaveLength(1);
  });
});

describe('statements', () => {
  it('wants a true or false for a condition', () => {
    const branch = (condition: Expression): Statement => ({
      id: id(),
      kind: 'if',
      condition,
      then: [],
      else: [],
    });
    expect(check([branch(bool(true))])).toEqual([]);
    expect(check([branch(num(1))])).toHaveLength(1);
    expect(check([{ id: id(), kind: 'while', condition: text('yes'), body: [] }])).toHaveLength(1);
  });

  it('wants a whole number of times', () => {
    expect(check([{ id: id(), kind: 'count', times: whole(3), body: [] }])).toEqual([]);
    expect(check([{ id: id(), kind: 'count', times: text('3'), body: [] }])).toHaveLength(1);
  });

  it('wants a list to loop over, of the right things', () => {
    const items = (of: TypeRef, ...members: Expression[]): Expression => ({
      id: id(),
      kind: 'arrayOf',
      of,
      items: members,
    });
    const loop = (itemsExpr: Expression, type: TypeRef): Statement => ({
      id: id(),
      kind: 'forEach',
      item: { id: id(), kind: 'loopItem', name: 'each', type },
      items: itemsExpr,
      body: [],
    });
    expect(check([loop(items(story('Biped'), cat()), story('Biped'))])).toEqual([]);
    expect(check([loop(items(story('Biped'), cat()), story('Thing'))])).toEqual([]);
    expect(check([loop(cat(), story('Biped'))])).toHaveLength(1);
    expect(check([loop(items(story('Text')), story('Biped'))])).toHaveLength(1);
  });

  it('wants every member of a list to fit it', () => {
    const local: Statement = {
      id: id(),
      kind: 'local',
      name: 'x',
      type: list(story('Biped')),
      value: { id: id(), kind: 'arrayOf', of: story('Biped'), items: [text('cat')] },
    };
    expect(check([local])).toHaveLength(1);
  });

  it('checks what’s assigned and what starts a local', () => {
    const assign = (value: Expression): Statement => ({
      id: id(),
      kind: 'assign',
      target: field(SCORE),
      value,
    });
    expect(check([assign(whole(1))])).toEqual([]);
    expect(check([assign(text('one'))])).toHaveLength(1);
  });

  it('checks what a function returns', () => {
    const returns = (value: Expression) =>
      method('double', [{ id: id(), kind: 'return', value }], story('Number'));
    expect(refuse(programWith([], { methods: [returns(num(2))] }))).toEqual([]);
    expect(refuse(programWith([], { methods: [returns(text('two'))] }))).toHaveLength(1);
  });

  it('checks both sides of sums and logic, and allows joining anything', () => {
    const local = (type: string, value: Expression): Statement => ({
      id: id(),
      kind: 'local',
      name: 'x',
      type: story(type),
      value,
    });
    const sum: Expression = {
      id: id(),
      kind: 'arithmetic',
      op: 'add',
      left: text('1'),
      right: num(1),
    };
    expect(check([local('Number', sum)])).toHaveLength(1);
    const both: Expression = {
      id: id(),
      kind: 'logic',
      op: 'and',
      left: num(1),
      right: bool(true),
    };
    expect(check([local('Boolean', both)])).toHaveLength(1);
    const notting: Expression = { id: id(), kind: 'not', value: num(1) };
    expect(check([local('Boolean', notting)])).toHaveLength(1);
    const joined: Expression = { id: id(), kind: 'join', left: text('a'), right: num(1) };
    expect(check([local('Text', joined)])).toEqual([]);
    // "=, ignoring capitals" is for words, on both sides (spec 22, 7.2).
    const same = (left: Expression, right: Expression): Statement =>
      local('Boolean', { ...{ id: id(), kind: 'compare', op: 'sameWord' }, left, right });
    expect(check([same(text('Yes'), text('yes'))])).toEqual([]);
    expect(check([same(num(1), text('yes'))])).toHaveLength(1);
    expect(check([same(text('yes'), bool(true))])).toHaveLength(1);
  });

  it('gives chance the type of what it chooses from (spec 22, 7.3)', () => {
    const number = (gives: 'WholeNumber' | 'Number', from: Expression, to: Expression) =>
      ({ id: id(), kind: 'randomNumber', gives, from, to }) as const;
    const item = (list: Expression) => ({ id: id(), kind: 'randomItem', list }) as const;
    const words = (...items: Expression[]): Expression => ({
      ...{ id: id(), kind: 'arrayOf' },
      of: story('Text'),
      items,
    });
    const local = (type: string, value: Expression): Statement => ({
      ...{ id: id(), kind: 'local', name: 'x' },
      ...{ type: story(type), value },
    });
    const dice = () => number('WholeNumber', whole(1), whole(6));
    expect(check([local('WholeNumber', dice())])).toEqual([]);
    expect(check([local('Number', dice())])).toEqual([]);
    expect(check([local('Number', number('Number', num(0.5), whole(2)))])).toEqual([]);
    // One with decimals isn't whole, and nor can a whole one's ends have any.
    expect(check([local('WholeNumber', number('Number', whole(1), whole(6)))])).toHaveLength(1);
    expect(check([local('Number', number('WholeNumber', num(0.5), whole(6)))])).toHaveLength(1);
    expect(check([local('Text', item(words(text('Boo!'), text('Hello'))))])).toEqual([]);
    expect(check([local('Number', item(words(text('Boo!'))))])).toHaveLength(1);
    expect(check([local('Text', item(text('Boo!')))])).toEqual([
      'That doesn’t fit here. Choose something else.',
    ]);
    expect(check([local('Text', item(words()))])).toEqual([
      'This list is empty, so there’s nothing to choose from. Add something to it.',
    ]);
  });

  it('refuses a question’s choices that nobody could choose between (spec 22, 7.1)', () => {
    const ask = (choices: Expression): Statement => ({
      ...{ id: id(), kind: 'local', name: 'x', type: story('Text') },
      value: {
        ...{ id: id(), kind: 'functionCall', target: cat(), details: {} },
        callee: { kind: 'story', name: 'getChoiceFromUser' },
        args: { message: text('Which door?'), choices },
      },
    });
    const list = (...items: Expression[]): Expression => ({
      ...{ id: id(), kind: 'arrayOf', of: story('Text') },
      items,
    });
    expect(check([ask(list(text('The left door'), text('The right door')))])).toEqual([]);
    // One being put in, with none of its choices written yet.
    expect(check([ask({ id: id(), kind: 'none' })])).toEqual([]);
    expect(check([ask(list({ id: id(), kind: 'none' }, { id: id(), kind: 'none' }))])).toEqual([]);
    expect(check([ask(list(text('The left door')))])).toEqual([
      'A question needs at least two choices. Add another one first.',
    ]);
    expect(check([ask(list(text('Left'), text('left')))])).toEqual([
      'Two of the choices read the same. Capitals don’t count. Change one of them.',
    ]);
    expect(check([ask(text('Left'))])).toHaveLength(1);
  });

  it('gives a whole number from whole sums, but a number from dividing', () => {
    const sum = (op: 'add' | 'divide'): Statement => ({
      id: id(),
      kind: 'local',
      name: 'x',
      type: story('WholeNumber'),
      value: { id: id(), kind: 'arithmetic', op, left: whole(1), right: whole(2) },
    });
    expect(check([sum('add')])).toEqual([]);
    expect(check([sum('divide')])).toHaveLength(1);
  });

  it('checks a switched-off statement too', () => {
    const off: Statement = { ...call(field(PROP), 'walkTo', { target: cat() }), enabled: false };
    expect(check([off])).toHaveLength(1);
  });
});

describe('a learner’s own procedures', () => {
  const callHop = (target: Expression, height: Expression): Statement => ({
    id: id(),
    kind: 'call',
    target,
    callee: { kind: 'user', method: HOP },
    args: { [HEIGHT]: height },
    details: {},
  });

  it('checks the values given', () => {
    expect(check([callHop(field(PET_FIELD), num(1))])).toEqual([]);
    expect(check([callHop(field(PET_FIELD), text('high'))])).toHaveLength(1);
  });

  it('refuses one on an object that hasn’t got it', () => {
    expect(check([callHop(cat(), num(1))])).toHaveLength(1);
  });
});

describe('events', () => {
  const listener = (over: Partial<ListenerDecl>): ListenerDecl => ({
    id: id(),
    kind: 'listener',
    event: 'sceneStart',
    args: {},
    details: {},
    params: [],
    body: [],
    ...over,
  });
  const withListener = (over: Partial<ListenerDecl>) =>
    programWith([], { listeners: [listener(over)] });
  const objects = (): Expression => ({
    id: id(),
    kind: 'arrayOf',
    of: story('Thing'),
    items: [cat()],
  });

  it('accepts every event with what it needs', () => {
    expect(refuse(withListener({}))).toEqual([]);
    expect(refuse(withListener({ event: 'timer', args: { seconds: num(1) } }))).toEqual([]);
    expect(
      refuse(
        withListener({
          event: 'proximityEnter',
          args: { setA: objects(), setB: objects(), distance: num(2) },
        }),
      ),
    ).toEqual([]);
  });

  it('refuses an event that doesn’t exist, or one left out of the first release', () => {
    expect(refuse(withListener({ event: 'whenPigsFly' }))).toHaveLength(1);
    expect(refuse(withListener({ event: 'occlusionStart' }))).toHaveLength(1);
  });

  it('asks for what an event needs, and checks its type', () => {
    expect(refuse(withListener({ event: 'timer' }))).toHaveLength(1);
    expect(refuse(withListener({ event: 'timer', args: { seconds: text('1') } }))).toHaveLength(1);
  });

  it('checks details', () => {
    const details = { multipleEventPolicy: choice('MultipleEventPolicy', 'enqueue') };
    expect(refuse(withListener({ event: 'clickOnScreen', details }))).toEqual([]);
    expect(refuse(withListener({ details }))).toHaveLength(1);
  });

  it('refuses a question to the viewer in an event’s own values, and takes one inside it', () => {
    const asks = (): Expression => ({
      id: id(),
      kind: 'functionCall',
      target: cat(),
      callee: { kind: 'story', name: 'getDoubleFromUser' },
      args: { message: text('How often?') },
      details: {},
    });
    const sum: Expression = {
      id: id(),
      kind: 'arithmetic',
      op: 'add',
      left: num(1),
      right: asks(),
    };
    for (const seconds of [asks(), sum]) {
      const found = checkProgram(withListener({ event: 'timer', args: { seconds } }));
      expect(found).toMatchObject([
        { key: 'questionInEvent', reason: expect.stringMatching(/Ask it inside the event/) },
      ]);
    }
    const body = [
      call(cat(), 'move', { direction: choice('MoveDirection', 'up'), amount: asks() }),
    ];
    expect(refuse(withListener({ event: 'timer', args: { seconds: num(1) }, body }))).toEqual([]);
  });

  it('gives a handler only what the event gives, and allows a narrower type', () => {
    const param = (name: string, type: TypeRef) =>
      ({ id: id(), kind: 'parameter', name, type, default: null }) as const;
    const click = { event: 'clickOnObject' };
    expect(refuse(withListener({ ...click, params: [param('model', story('Model'))] }))).toEqual(
      [],
    );
    expect(refuse(withListener({ ...click, params: [param('model', story('Biped'))] }))).toEqual(
      [],
    );
    expect(
      refuse(withListener({ ...click, params: [param('model', story('Number'))] })),
    ).toHaveLength(1);
    expect(refuse(withListener({ ...click, params: [param('pet', story('Model'))] }))).toHaveLength(
      1,
    );
  });
});

describe('plain words', () => {
  it('gives every problem a reason, the code for an edit refused from outside', () => {
    const problems = checkProgram(
      programWith([call(field(PROP), 'walkTo', { target: cat() }), call(cat(), 'move', {})]),
    );
    expect(problems.length).toBeGreaterThan(1);
    for (const p of problems) {
      expect(p.code).toBe('outside');
      expect(p.reason).toBeTruthy();
      expect(p.reason).not.toMatch(/\{\w+\}/);
    }
  });
});

describe('checking only some methods (canDrop, spec 14 3h)', () => {
  it('finds the problems in the methods named, and none elsewhere', () => {
    const bad = () => call(field(PROP), 'walkTo', { target: cat() });
    const other = method('other', [bad()]);
    const program = programWith([bad()], { methods: [other] });
    const main = program.types[0]!.methods[0]!.id;
    expect(checkProgram(program)).toHaveLength(2);
    expect(checkProgram(program, {}, new Set([main]))).toHaveLength(1);
    expect(checkProgram(program, {}, new Set([other.id]))[0]?.node).toBe(other.body[0]!.id);
    expect(checkProgram(program, {}, new Set())).toEqual([]);
  });

  it('checks just a statement named, and what’s inside it', () => {
    const bad = () => call(field(PROP), 'walkTo', { target: cat() });
    const first = bad();
    const program = programWith([first, call(cat(), 'move', move()), bad()]);
    expect(checkProgram(program)).toHaveLength(2);
    expect(checkProgram(program, {}, new Set([first.id])).map((p) => p.node)).toEqual([first.id]);
    expect(checkProgram(program, {}, new Set([program.types[0]!.methods[0]!.body[1]!.id]))).toEqual(
      [],
    );
  });

  it('checks a return named against the function it’s in', () => {
    const wrong = { id: id(), kind: 'return', value: text('no') } as Statement;
    const answer = method('answer', [wrong], story('Number'));
    const program = programWith([], { methods: [answer] });
    expect(checkProgram(program, {}, new Set([wrong.id]))).toHaveLength(1);
  });

  it('checks a function’s returns only when it’s named', () => {
    const wrong = { id: id(), kind: 'return', value: text('no') } as Statement;
    const answer = method('answer', [wrong], story('Number'));
    const program = programWith([], { methods: [answer] });
    expect(checkProgram(program, {}, new Set([answer.id]))).toHaveLength(1);
    expect(checkProgram(program, {}, new Set([program.types[0]!.methods[0]!.id]))).toEqual([]);
  });
});

describe('the film’s own variables (spec 22, section 2)', () => {
  const setTo = (field: NodeId, value: Expression): Program => {
    const p = filmProgram();
    const node: Statement = {
      id: nodeId('setfil'),
      kind: 'assign',
      target: { id: nodeId('setflt'), kind: 'filmRef', field },
      value,
    };
    return {
      ...p,
      types: p.types.map((t) => ({
        ...t,
        methods: t.methods.map((m) => (m.id === ids.main ? { ...m, body: [node] } : m)),
      })),
    };
  };
  const words: Expression = { id: nodeId('wordsx'), kind: 'text', value: 'a' };

  it('are used as their type says', () => {
    expect(checkProgram(filmProgram())).toHaveLength(checkProgram(sampleProgram()).length);
    // The sample's own two problems aren't in what's compared.
    const check = (p: Program) => checkProgram(p).filter((x) => x.node !== ids.answer);
    expect(check(setTo(filmIds.name, words))).toEqual([]);
    expect(check(setTo(filmIds.coins, words))).toMatchObject([{ node: 'setfil' }]);
    // A film variable's value has its type too.
    const coins: Expression = { id: nodeId('coinsr'), kind: 'filmRef', field: filmIds.coins };
    expect(check(setTo(filmIds.found, coins))).toMatchObject([{ node: 'setfil' }]);
  });
});
