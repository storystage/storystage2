import {
  nodeId,
  validateProgram,
  type Expression,
  type FieldDecl,
  type MethodDecl,
  type NodeId,
  type ParameterDecl,
  type Program,
  type Statement,
  type TypeDecl,
  type TypeRef,
} from '@storystage/ast';
import { micros, objectId, type StageCommand } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { Interpreter, LIMITS } from './interpreter.ts';
import type { NoItem } from './messages.ts';
import { Scheduler, type RuntimeFault } from './scheduler.ts';
import type { StoryLibrary } from './story.ts';
import { objectName } from './values.ts';

// ---- A tiny way to write programs ------------------------------------------------------------

let counter = 0;
const id = (): NodeId => nodeId(`n${(counter++).toString(36).padStart(5, '0')}`);
const NUMBER: TypeRef = { kind: 'story', name: 'Number' };
const TEXT: TypeRef = { kind: 'story', name: 'Text' };

const num = (value: number): Expression => ({ id: id(), kind: 'number', value });
const whole = (value: number): Expression => ({ id: id(), kind: 'wholeNumber', value });
const text = (value: string): Expression => ({ id: id(), kind: 'text', value });
const bool = (value: boolean): Expression => ({ id: id(), kind: 'boolean', value });
const none = (): Expression => ({ id: id(), kind: 'none' });
const self = (): Expression => ({ id: id(), kind: 'this' });
const ref = (variable: { id: NodeId }): Expression => ({
  id: id(),
  kind: 'variableRef',
  variable: variable.id,
});
const field = (f: { id: NodeId }, target: Expression = self()): Expression => ({
  id: id(),
  kind: 'fieldRef',
  target,
  field: f.id,
});
const arith = (
  op: 'add' | 'subtract' | 'multiply' | 'divide' | 'remainder',
  l: Expression,
  r: Expression,
): Expression => ({
  id: id(),
  kind: 'arithmetic',
  op,
  left: l,
  right: r,
});
const less = (l: Expression, r: Expression): Expression => ({
  id: id(),
  kind: 'compare',
  op: 'less',
  left: l,
  right: r,
});
const equal = (l: Expression, r: Expression): Expression => ({
  id: id(),
  kind: 'compare',
  op: 'equal',
  left: l,
  right: r,
});
const list = (...items: Expression[]): Expression => ({
  id: id(),
  kind: 'arrayOf',
  of: NUMBER,
  items,
});

const CAT: FieldDecl = {
  id: nodeId('catfld'),
  kind: 'field',
  name: 'cat',
  type: { kind: 'story', name: 'Quadruped' },
  initial: null,
};
const DOG: FieldDecl = { ...CAT, id: nodeId('dogfld'), name: 'dog' };
const SCORE: FieldDecl = {
  id: nodeId('scorfd'),
  kind: 'field',
  name: 'score',
  type: NUMBER,
  initial: num(10),
};

/** `object.say(value)`, one second by default. */
const say = (object: FieldDecl, value: Expression, seconds?: number): Statement => ({
  id: id(),
  kind: 'call',
  target: field(object),
  callee: { kind: 'story', name: 'say' },
  args: { text: value },
  details: seconds === undefined ? {} : { duration: num(seconds) },
});
const local = (name: string, value: Expression, type: TypeRef = NUMBER) =>
  ({ id: id(), kind: 'local', name, type, value }) as const;
const assign = (target: Expression, value: Expression): Statement => ({
  id: id(),
  kind: 'assign',
  target,
  value,
});
const loopItem = (name: string) => ({ id: id(), kind: 'loopItem', name, type: NUMBER }) as const;
const together = (...body: Statement[]): Statement => ({ id: id(), kind: 'doTogether', body });
const inOrder = (...body: Statement[]): Statement => ({ id: id(), kind: 'doInOrder', body });

const MAIN = nodeId('mainmt');

function program(body: readonly Statement[], methods: readonly MethodDecl[] = []): Program {
  const scene: TypeDecl = {
    id: nodeId('scenet'),
    kind: 'type',
    name: 'Scene1',
    extends: { kind: 'story', name: 'Scene' },
    fields: [CAT, DOG, SCORE],
    methods: [
      { id: MAIN, kind: 'method', name: 'myFirstMethod', returns: null, params: [], body },
      ...methods,
    ],
    listeners: [],
  };
  return { schemaVersion: '1.0.0', types: [scene] };
}

const method = (
  name: string,
  params: readonly ParameterDecl[],
  body: readonly Statement[],
  returns: TypeRef | null = null,
): MethodDecl => ({ id: id(), kind: 'method', name, returns, params, body });
const param = (name: string, fallback: Expression | null = null): ParameterDecl => ({
  id: id(),
  kind: 'parameter',
  name,
  type: NUMBER,
  default: fallback,
});
const callUser = (m: MethodDecl, args: Readonly<Record<string, Expression>> = {}): Statement => ({
  id: id(),
  kind: 'call',
  target: self(),
  callee: { kind: 'user', method: m.id },
  args,
  details: {},
});
const callValue = (m: MethodDecl, args: Readonly<Record<string, Expression>> = {}): Expression => ({
  id: id(),
  kind: 'functionCall',
  target: self(),
  callee: { kind: 'user', method: m.id },
  args,
  details: {},
});

// ---- Running them ----------------------------------------------------------------------------

/** A stand-in for WP4.3: `say` emits a command and takes its duration. */
const library: StoryLibrary = {
  *say(call, context) {
    const seconds = (call.details.duration as number | undefined) ?? 1;
    const duration = micros(seconds);
    context.emit({
      kind: 'say',
      object: objectId(objectName(call.target)),
      duration,
      style: 'beginAndEndGently',
      text: String(call.args.text),
      bubble: 'say',
    });
    yield { kind: 'sleep', duration };
    return null;
  },
  *getDistanceTo(call, context) {
    const answer = yield {
      kind: 'ask',
      query: {
        kind: 'distance',
        from: objectId(objectName(call.target)),
        to: objectId('dog'),
        at: context.now,
      },
    };
    return answer as number;
  },
};

interface Result {
  /** `time:object says text`. */
  readonly said: readonly string[];
  readonly commands: readonly StageCommand[];
  readonly fault: RuntimeFault | null;
  /** The list items blocks wanted that aren't there. */
  readonly noItems: readonly NoItem[];
}

function run(
  p: Program,
  options: { disabled?: readonly NodeId[]; until?: number; seed?: number } = {},
): Result {
  expect(validateProgram(p)).toEqual([]);
  const commands: StageCommand[] = [];
  let fault: RuntimeFault | null = null;
  const noItems: NoItem[] = [];
  const scheduler = new Scheduler({ onFault: (f) => (fault = f) });
  const interpreter = new Interpreter(p, {
    scheduler,
    library,
    emit: (c) => commands.push(c),
    disabled: options.disabled ?? [],
    seed: options.seed ?? 1,
    onNoItem: (note) => noItems.push(note),
  });
  scheduler.spawn(interpreter.runMethod(MAIN));
  for (let i = 0; i < 100; i++) {
    const result = scheduler.runUntil(options.until ?? micros(1000));
    if (result.kind !== 'asking') break;
    scheduler.answer(2.5);
  }
  const said = commands.flatMap((c) =>
    c.kind === 'say' ? [`${c.start / 1_000_000}:${c.object} ${c.text}`] : [],
  );
  return { said, commands, fault, noItems };
}

const lines = (body: readonly Statement[], methods: readonly MethodDecl[] = []) =>
  run(program(body, methods)).said;

const faultOf = (body: readonly Statement[], methods: readonly MethodDecl[] = []) =>
  run(program(body, methods)).fault?.code;

// ---- Semantics -------------------------------------------------------------------------------

describe('do in order and do together', () => {
  it('runs statements one after the other, each taking its time', () => {
    expect(lines([say(CAT, text('a')), say(DOG, text('b'), 2), say(CAT, text('c'))])).toEqual([
      '0:cat a',
      '1:dog b',
      '3:cat c',
    ]);
  });

  it('do together starts everything at once and ends with the longest', () => {
    expect(
      lines([together(say(CAT, text('a'), 1), say(DOG, text('b'), 3)), say(CAT, text('next'))]),
    ).toEqual(['0:cat a', '0:dog b', '3:cat next']);
  });

  it('nests', () => {
    expect(
      lines([
        together(inOrder(say(CAT, text('a')), say(CAT, text('b'))), say(DOG, text('c'), 0.5)),
        say(CAT, text('d')),
      ]),
    ).toEqual(['0:cat a', '0:dog c', '1:cat b', '2:cat d']);
  });

  it('an empty do together takes no time', () => {
    expect(lines([together(), say(CAT, text('a'))])).toEqual(['0:cat a']);
  });
});

describe('loops', () => {
  it('count repeats its body', () => {
    expect(
      lines([{ id: id(), kind: 'count', times: whole(3), body: [say(CAT, text('a'))] }]),
    ).toEqual(['0:cat a', '1:cat a', '2:cat a']);
  });

  it('count of zero runs nothing', () => {
    expect(
      lines([{ id: id(), kind: 'count', times: whole(0), body: [say(CAT, text('a'))] }]),
    ).toEqual([]);
  });

  it('refuses a count that is not a whole number at or above zero', () => {
    for (const times of [num(1.5), num(-1), text('a')])
      expect(faultOf([{ id: id(), kind: 'count', times, body: [] }])).toBe('bad_value');
  });

  it('while re-reads its condition each time', () => {
    const n = local('n', num(0));
    expect(
      lines([
        n,
        {
          id: id(),
          kind: 'while',
          condition: less(ref(n), num(2)),
          body: [say(CAT, ref(n)), assign(ref(n), arith('add', ref(n), num(1)))],
        },
      ]),
    ).toEqual(['0:cat 0', '1:cat 1']);
  });

  it('for each runs in order, one item at a time', () => {
    const item = loopItem('x');
    expect(
      lines([
        {
          id: id(),
          kind: 'forEach',
          item,
          items: list(num(5), num(6)),
          body: [say(CAT, ref(item))],
        },
      ]),
    ).toEqual(['0:cat 5', '1:cat 6']);
  });

  it('each in together runs every item at once', () => {
    const item = loopItem('x');
    expect(
      lines([
        {
          id: id(),
          kind: 'eachTogether',
          item,
          items: list(num(5), num(6)),
          body: [say(CAT, ref(item))],
        },
        say(DOG, text('after')),
      ]),
    ).toEqual(['0:cat 5', '0:cat 6', '1:dog after']);
  });

  it('refuses a list that is not a list', () => {
    const item = loopItem('x');
    expect(faultOf([{ id: id(), kind: 'forEach', item, items: num(1), body: [] }])).toBe(
      'bad_value',
    );
  });
});

describe('if', () => {
  const branch = (condition: Expression): Statement => ({
    id: id(),
    kind: 'if',
    condition,
    then: [say(CAT, text('yes'))],
    else: [say(CAT, text('no'))],
  });

  it('takes one branch', () => {
    expect(lines([branch(bool(true))])).toEqual(['0:cat yes']);
    expect(lines([branch(bool(false))])).toEqual(['0:cat no']);
  });

  it('wants a true or false', () => {
    expect(faultOf([branch(num(1))])).toBe('bad_value');
  });

  it('short-circuits and and or, as Alice does', () => {
    const boom = arith('divide', num(1), num(0));
    const andFalse: Expression = {
      id: id(),
      kind: 'logic',
      op: 'and',
      left: bool(false),
      right: equal(boom, num(1)),
    };
    const orTrue: Expression = {
      id: id(),
      kind: 'logic',
      op: 'or',
      left: bool(true),
      right: equal(boom, num(1)),
    };
    expect(lines([branch(andFalse)])).toEqual(['0:cat no']);
    expect(lines([branch(orTrue)])).toEqual(['0:cat yes']);
  });
});

describe('values', () => {
  const show = (e: Expression) => lines([say(CAT, e)])[0]!.slice('0:cat '.length);

  it('does arithmetic', () => {
    expect(show(arith('add', num(2), num(3)))).toBe('5');
    expect(show(arith('subtract', num(2), num(3)))).toBe('-1');
    expect(show(arith('multiply', num(2), num(3)))).toBe('6');
    expect(show(arith('divide', num(3), num(2)))).toBe('1.5');
    expect(show(arith('remainder', num(7), num(3)))).toBe('1');
  });

  it('refuses dividing by zero, and arithmetic on anything but numbers', () => {
    expect(faultOf([say(CAT, arith('divide', num(1), num(0)))])).toBe('bad_value');
    expect(faultOf([say(CAT, arith('remainder', num(1), num(0)))])).toBe('bad_value');
    expect(faultOf([say(CAT, arith('add', text('a'), num(0)))])).toBe('bad_value');
  });

  it('refuses a number too big to be a number', () => {
    expect(faultOf([say(CAT, arith('multiply', num(1e308), num(10)))])).toBe('bad_value');
  });

  it('compares numbers, and anything for equality', () => {
    expect(show(less(num(1), num(2)))).toBe('true');
    expect(show(equal(text('a'), text('a')))).toBe('true');
    expect(show(equal(field(CAT), field(CAT)))).toBe('true');
    expect(show(equal(field(CAT), field(DOG)))).toBe('false');
    expect(show(equal(none(), none()))).toBe('true');
    const a: Expression = { id: id(), kind: 'enum', type: 'MoveDirection', value: 'forward' };
    const b: Expression = { id: id(), kind: 'enum', type: 'MoveDirection', value: 'forward' };
    expect(show(equal(a, b))).toBe('true');
    expect(faultOf([say(CAT, less(text('a'), num(2)))])).toBe('bad_value');
  });

  it('compares words ignoring capitals, and only words (spec 22, 7.2)', () => {
    const same = (left: Expression, right: Expression): Expression => ({
      ...{ id: id(), kind: 'compare', op: 'sameWord', left, right },
    });
    expect(show(same(text(' YES'), text('yes')))).toBe('true');
    expect(show(same(text('yes'), text('no')))).toBe('false');
    expect(show(equal(text('YES'), text('yes')))).toBe('false');
    expect(faultOf([say(CAT, same(text('1'), num(1)))])).toBe('bad_value');
    expect(faultOf([say(CAT, same(none(), text('yes')))])).toBe('bad_value');
  });

  it('joins text and shows values as words', () => {
    const join = (l: Expression, r: Expression): Expression => ({
      id: id(),
      kind: 'join',
      left: l,
      right: r,
    });
    expect(show(join(text('a'), num(1)))).toBe('a1');
    expect(show(join(field(CAT), bool(true)))).toBe('cattrue');
  });

  it('stops text growing without end', () => {
    const t = local('t', text('x'.repeat(1000)), TEXT);
    const grow: Statement = {
      id: id(),
      kind: 'count',
      times: whole(40),
      body: [assign(ref(t), { id: id(), kind: 'join', left: ref(t), right: ref(t) })],
    };
    expect(faultOf([t, grow])).toBe('bad_value');
  });

  it('calculates a not', () => {
    expect(show({ id: id(), kind: 'not', value: bool(false) })).toBe('true');
    expect(faultOf([say(CAT, { id: id(), kind: 'not', value: num(1) })])).toBe('bad_value');
  });
});

/** Spec 22, section 2.2. */
describe('lists', () => {
  const LIST: TypeRef = { kind: 'array', of: NUMBER };
  const item = (array: Expression, index: Expression | number) => ({
    id: id(),
    kind: 'arrayItem' as const,
    array,
    index: typeof index === 'number' ? num(index) : index,
  });
  const length = (array: Expression): Expression => ({ id: id(), kind: 'arrayLength', array });
  const listOf = (name: string, ...values: number[]) => local(name, list(...values.map(num)), LIST);
  const after = (body: readonly Statement[], methods: readonly MethodDecl[] = []) => {
    const { said, fault, noItems } = run(program(body, methods));
    return { said: said.map((l) => l.slice(l.indexOf(' ') + 1)), fault: fault?.code, noItems };
  };

  it('reads and sets an item, counting from 0, and counts them', () => {
    const l = listOf('l', 1, 2);
    expect(
      after([l, assign(item(ref(l), 1), num(9)), say(CAT, ref(l)), say(CAT, length(ref(l)))]),
    ).toEqual({ said: ['1,9', '2'], fault: undefined, noItems: [] });
  });

  it('gives each variable a list of its own', () => {
    const a = listOf('a', 1, 2);
    const b = local('b', ref(a), LIST);
    expect(
      after([
        a,
        b,
        assign(item(ref(b), 0), num(7)),
        say(CAT, ref(a)),
        say(CAT, ref(b)),
        assign(ref(a), ref(b)),
        assign(item(ref(b), 1), num(8)),
        say(CAT, ref(a)),
      ]).said,
    ).toEqual(['1,2', '7,2', '7,2']);
  });

  it('gives a method a list of its own, and what it gives back another', () => {
    const p: ParameterDecl = { ...param('squares'), type: LIST };
    const change = method('change', [p], [assign(item(ref(p), 0), num(5)), say(CAT, ref(p))]);
    const q: ParameterDecl = { ...param('squares'), type: LIST };
    const give = method(
      'give',
      [q],
      [assign(item(ref(q), 0), num(5)), { id: id(), kind: 'return', value: ref(q) }],
      LIST,
    );
    const l = listOf('l', 1, 2);
    const n = local('n', callValue(give, { [q.id]: ref(l) }), LIST);
    expect(
      after(
        [l, callUser(change, { [p.id]: ref(l) }), n, say(CAT, ref(l)), say(CAT, ref(n))],
        [change, give],
      ).said,
    ).toEqual(['5,2', '1,2', '5,2']);
  });

  it('goes through a list as it was when the loop began', () => {
    const l = listOf('l', 1, 2, 3);
    const each = loopItem('n');
    const loop = (kind: 'forEach' | 'eachTogether'): Statement => ({
      id: id(),
      kind,
      item: each,
      items: ref(l),
      body: [assign(item(ref(l), 2), num(9)), say(CAT, ref(each))],
    });
    expect(after([l, loop('forEach')]).said).toEqual(['1', '2', '3']);
    expect(after([l, loop('eachTogether')]).said).toEqual(['1', '2', '3']);
  });

  it('keeps both of two items set at once', () => {
    const l = listOf('l', 0, 0);
    // Each place is worked out by a function that takes time, so the two overlap.
    const slow = (name: string, place: number, seconds: number) =>
      method(
        name,
        [],
        [say(DOG, text('hm'), seconds), { id: id(), kind: 'return', value: num(place) }],
        NUMBER,
      );
    const [first, second] = [slow('first', 0, 2), slow('second', 1, 1)];
    expect(
      after(
        [
          l,
          together(
            assign(item(ref(l), callValue(first)), num(1)),
            assign(item(ref(l), callValue(second)), num(2)),
          ),
          say(CAT, ref(l)),
        ],
        [first, second],
      ).said.at(-1),
    ).toBe('1,2');
  });

  it('changes a list inside a list', () => {
    const GRID: TypeRef = { kind: 'array', of: LIST };
    const row = (...values: number[]) => list(...values.map(num));
    const grid = local(
      'g',
      { id: id(), kind: 'arrayOf', of: LIST, items: [row(1, 2), row(3, 4)] },
      GRID,
    );
    const was = local('w', ref(grid), GRID);
    expect(
      after([
        grid,
        was,
        assign(item(item(ref(grid), 1), 0), num(9)),
        say(CAT, ref(grid)),
        say(CAT, ref(was)),
      ]).said,
    ).toEqual(['1,2,9,4', '1,2,3,4']);
  });

  it('finds two lists equal by their items, in order', () => {
    const l = listOf('l', 1, 2);
    const same = (...values: number[]) => say(CAT, equal(ref(l), list(...values.map(num))));
    expect(after([l, same(1, 2), same(2, 1), same(1), same(1, 2, 3)]).said).toEqual([
      'true',
      'false',
      'false',
      'false',
    ]);
  });

  describe("an item that isn't there", () => {
    it.each([9, -1, 0.5])('reads 0 for item %s of nine, and goes on', (place) => {
      const l = listOf('l', 1, 2, 3, 4, 5, 6, 7, 8, 9);
      const read = item(ref(l), place);
      expect(after([l, say(CAT, read), say(CAT, text('on'))])).toEqual({
        said: ['0', 'on'],
        fault: undefined,
        noItems: [{ node: read.id, place, length: 9, did: 'gave0', at: 0 }],
      });
    });

    it('reads no words from text, and false from true or false', () => {
      const read = (of: string, ...items: Expression[]) =>
        item({ id: id(), kind: 'arrayOf', of: { kind: 'story', name: of }, items }, 5);
      const { said, noItems } = after([
        say(CAT, { id: id(), kind: 'join', left: text('>'), right: read('Text', text('a')) }),
        say(CAT, read('Boolean', bool(true))),
      ]);
      expect(said).toEqual(['>', 'false']);
      expect(noItems.map((n) => n.did)).toEqual(['gaveNoWords', 'gaveFalse']);
    });

    it('sets nothing, whatever the list holds', () => {
      const l = listOf('l', 1, 2);
      const set = assign(item(ref(l), 2), num(9));
      const none = listOf('e');
      const setNone = assign(item(ref(none), 0), num(9));
      const CATS: TypeRef = { kind: 'array', of: CAT.type };
      const cats = local(
        'c',
        { id: id(), kind: 'arrayOf', of: CAT.type, items: [field(CAT)] },
        CATS,
      );
      const setCat = assign(item(ref(cats), 1), field(CAT));
      expect(after([l, none, cats, set, setNone, setCat, say(CAT, ref(l))])).toEqual({
        said: ['1,2'],
        fault: undefined,
        noItems: [
          { node: set.id, place: 2, length: 2, did: 'nothing', at: 0 },
          { node: setNone.id, place: 0, length: 0, did: 'nothing', at: 0 },
          { node: setCat.id, place: 1, length: 1, did: 'nothing', at: 0 },
        ],
      });
    });

    it('is said once for each block', () => {
      const l = listOf('l', 1);
      const read = item(ref(l), 1);
      const again: Statement = { id: id(), kind: 'count', times: whole(3), body: [say(CAT, read)] };
      expect(after([l, again]).noItems).toHaveLength(1);
    });

    it('is said before a search that runs off the end is stopped', () => {
      const l = listOf('l', 0, 0);
      const n = local('n', num(0));
      const read = item(ref(l), ref(n));
      const search: Statement = {
        id: id(),
        kind: 'while',
        condition: equal(read, num(0)),
        body: [assign(ref(n), arith('add', ref(n), num(1)))],
      };
      expect(after([l, n, search])).toMatchObject({
        fault: 'infinite_loop',
        noItems: [{ node: read.id, place: 2 }],
      });
    });

    it('stops the film where there is nothing to give: an empty list, or one of objects', () => {
      const empty = item(list(), 9);
      expect(after([say(CAT, empty)])).toEqual({
        said: [],
        fault: 'bad_value',
        noItems: [{ node: empty.id, place: 9, length: 0, did: 'stopped', at: 0 }],
      });
      const cats = item({ id: id(), kind: 'arrayOf', of: CAT.type, items: [field(CAT)] }, 1);
      expect(after([say(CAT, cats)])).toMatchObject({
        fault: 'bad_value',
        noItems: [{ node: cats.id, did: 'stopped' }],
      });
    });

    it('says why the film stopped, even at a block that went on without an item before', () => {
      const p: ParameterDecl = { ...param('squares'), type: LIST };
      const read = item(ref(p), 1);
      const show = method('show', [p], [say(CAT, read)]);
      const { fault, noItems } = after(
        [callUser(show, { [p.id]: list(num(1)) }), callUser(show, { [p.id]: list() })],
        [show],
      );
      expect(fault).toBe('bad_value');
      expect(noItems.map((n) => n.did)).toEqual(['gave0', 'stopped']);
    });

    it("isn't said once a question has had its empty answer, as nobody can answer", () => {
      const l = listOf('l', 1);
      const ask: Expression = {
        id: id(),
        kind: 'functionCall',
        target: field(CAT),
        callee: { kind: 'story', name: 'getIntegerFromUser' },
        args: { message: text('Which?') },
        details: {},
      };
      const before = item(ref(l), 4);
      const place = arith('subtract', ask, num(1));
      expect(after([l, say(CAT, before), say(CAT, item(ref(l), place))])).toMatchObject({
        said: ['0', '0'],
        noItems: [{ node: before.id }],
      });
    });
  });

  it("stops at a place that isn't a number, and at what isn't a list", () => {
    const l = listOf('l', 1);
    expect(after([l, say(CAT, item(ref(l), text('one')))]).fault).toBe('bad_value');
    expect(after([l, assign(item(ref(l), text('one')), num(1))]).fault).toBe('bad_value');
    expect(after([say(CAT, item(num(1), 0))]).fault).toBe('bad_value');
  });

  it('changes a list held in a field', () => {
    expect(
      after([
        assign(field(SCORE), list(num(1), num(2))),
        assign(item(field(SCORE), 0), num(6)),
        say(CAT, field(SCORE)),
      ]).said,
    ).toEqual(['6,2']);
  });
});

describe('fields', () => {
  it('start at their value, and keep what is assigned', () => {
    expect(
      lines([
        say(CAT, field(SCORE)),
        assign(field(SCORE), arith('add', field(SCORE), num(1))),
        say(CAT, field(SCORE)),
      ]),
    ).toEqual(['0:cat 10', '1:cat 11']);
  });

  it('a scene object can be changed for another', () => {
    expect(lines([assign(field(CAT), field(DOG)), say(CAT, text('a'))])).toEqual(['0:dog a']);
  });
});

describe('procedures and functions', () => {
  it('calls a procedure, with its parameters in its own scope', () => {
    const p = param('n');
    const hop = method('hop', [p], [say(CAT, ref(p))]);
    expect(lines([callUser(hop, { [p.id]: num(7) }), say(DOG, text('after'))], [hop])).toEqual([
      '0:cat 7',
      '1:dog after',
    ]);
  });

  it("calls a class's method on a field of that class, with its arguments (decision 0074)", () => {
    // "Teach the penguin a new move": the field's type is the learner's class for its model.
    const n = param('n');
    const hop = method(
      'hop',
      [n],
      [
        {
          id: id(),
          kind: 'call',
          target: self(),
          callee: { kind: 'story', name: 'say' },
          args: { text: ref(n) },
          details: {},
        },
      ],
    );
    const penguin: TypeDecl = {
      id: nodeId('pengtp'),
      kind: 'type',
      name: 'Penguin',
      extends: { kind: 'story', name: 'Quadruped' },
      fields: [],
      methods: [hop],
      listeners: [],
    };
    const pip: FieldDecl = {
      id: nodeId('pipfld'),
      kind: 'field',
      name: 'pip',
      type: { kind: 'user', type: penguin.id },
      initial: null,
    };
    const base = program([
      {
        id: id(),
        kind: 'call',
        target: field(pip),
        callee: { kind: 'user', method: hop.id },
        args: { [n.id]: num(7) },
        details: {},
      },
      say(DOG, text('after')),
    ]);
    const [scene] = base.types;
    const p: Program = {
      ...base,
      types: [{ ...scene!, fields: [...scene!.fields, pip] }, penguin],
    };
    expect(run(p).said).toEqual(['0:pip 7', '1:dog after']);
  });

  it('uses a default for a parameter left out', () => {
    const p = param('n', num(4));
    const hop = method('hop', [p], [say(CAT, ref(p))]);
    expect(lines([callUser(hop)], [hop])).toEqual(['0:cat 4']);
  });

  it('returns a value from a function, part way through', () => {
    const m = method(
      'three',
      [],
      [{ id: id(), kind: 'return', value: num(3) }, say(CAT, text('never'))],
      NUMBER,
    );
    expect(lines([say(CAT, callValue(m))], [m])).toEqual(['0:cat 3']);
  });

  it('returns from inside a loop', () => {
    const m = method(
      'first',
      [],
      [
        {
          id: id(),
          kind: 'count',
          times: whole(5),
          body: [{ id: id(), kind: 'return', value: num(1) }],
        },
      ],
      NUMBER,
    );
    expect(lines([say(CAT, callValue(m))], [m])).toEqual(['0:cat 1']);
  });

  it('returns from inside a for each, whose item has a frame of its own', () => {
    const item = loopItem('x');
    const m = method(
      'first',
      [],
      [
        {
          id: id(),
          kind: 'forEach',
          item,
          items: list(num(8), num(9)),
          body: [{ id: id(), kind: 'return', value: ref(item) }],
        },
      ],
      NUMBER,
    );
    expect(lines([say(CAT, callValue(m))], [m])).toEqual(['0:cat 8']);
  });

  it('a function ending without a return is a fault', () => {
    const m = method('nothing', [], [], NUMBER);
    expect(faultOf([say(CAT, callValue(m))], [m])).toBe('bad_value');
  });

  it('a procedure can return early', () => {
    const m = method(
      'early',
      [],
      [{ id: id(), kind: 'return', value: null }, say(CAT, text('never'))],
    );
    expect(lines([callUser(m), say(DOG, text('after'))], [m])).toEqual(['0:dog after']);
  });

  it('recurses, with a frame for each call', () => {
    const n = param('n');
    const fact: MethodDecl = {
      ...method('fact', [n], [], NUMBER),
      id: nodeId('factmd'),
    };
    const body: Statement[] = [
      {
        id: id(),
        kind: 'if',
        condition: less(ref(n), num(2)),
        then: [{ id: id(), kind: 'return', value: num(1) }],
        else: [
          {
            id: id(),
            kind: 'return',
            value: arith(
              'multiply',
              ref(n),
              callValue(fact, { [n.id]: arith('subtract', ref(n), num(1)) }),
            ),
          },
        ],
      },
    ];
    const full = { ...fact, body };
    expect(lines([say(CAT, callValue(full, { [n.id]: num(5) }))], [full])).toEqual(['0:cat 120']);
  });

  it('a call in a do together has its own frame, and shares the time', () => {
    const p = param('n');
    const hop = method('hop', [p], [say(CAT, ref(p))]);
    expect(
      lines(
        [together(callUser(hop, { [p.id]: num(1) }), callUser(hop, { [p.id]: num(2) }))],
        [hop],
      ),
    ).toEqual(['0:cat 1', '0:cat 2']);
  });

  it('this is the object the method was called on', () => {
    const m = method(
      'whoAmI',
      [],
      [
        {
          id: id(),
          kind: 'call',
          target: self(),
          callee: { kind: 'story', name: 'say' },
          args: { text: text('me') },
          details: {},
        },
      ],
    );
    const onDog: Statement = {
      id: id(),
      kind: 'call',
      target: field(DOG),
      callee: { kind: 'user', method: m.id },
      args: {},
      details: {},
    };
    expect(lines([onDog], [m])).toEqual(['0:dog me']);
  });
});

describe('Story API calls', () => {
  it('asks the stage, waits for the answer, and carries on', () => {
    const distance: Expression = {
      id: id(),
      kind: 'functionCall',
      target: field(CAT),
      callee: { kind: 'story', name: 'getDistanceTo' },
      args: {},
      details: {},
    };
    expect(lines([say(CAT, distance)])).toEqual(['0:cat 2.5']);
  });

  it('delay waits, from the runtime itself', () => {
    const wait: Statement = {
      id: id(),
      kind: 'call',
      target: self(),
      callee: { kind: 'story', name: 'delay' },
      args: { duration: num(2) },
      details: {},
    };
    expect(lines([wait, say(CAT, text('a'))])).toEqual(['2:cat a']);
  });

  it('calling anything on nothing is a fault at that block', () => {
    const call: Statement = {
      id: id(),
      kind: 'call',
      target: none(),
      callee: { kind: 'story', name: 'say' },
      args: { text: text('a') },
      details: {},
    };
    const result = run(program([call]));
    expect(result.fault?.code).toBe('bad_value');
    expect(result.fault?.node).toBe(call.id);
  });

  it('a block nothing implements yet is a fault, not a crash', () => {
    const call: Statement = {
      id: id(),
      kind: 'call',
      target: field(CAT),
      callee: { kind: 'story', name: 'walkTo' },
      args: {},
      details: {},
    };
    expect(faultOf([call])).toBe('not_built');
  });

  it('gives commands rising sequence numbers and the time they start', () => {
    const { commands } = run(program([say(CAT, text('a')), say(DOG, text('b'))]));
    expect(commands.map((c) => [c.seq, c.start])).toEqual([
      [0, 0],
      [1, 1_000_000],
    ]);
  });
});

describe('switched-off blocks', () => {
  it('skips one the learner switched off in the program', () => {
    const off = { ...say(CAT, text('off')), enabled: false } as Statement;
    expect(lines([off, say(CAT, text('on'))])).toEqual(['0:cat on']);
  });

  it('skips one disabled for this rehearsal', () => {
    const off = say(CAT, text('off'));
    const { said } = run(program([off, say(CAT, text('on'))]), { disabled: [off.id] });
    expect(said).toEqual(['0:cat on']);
  });

  it('skips a whole block, inside and out of do together', () => {
    const off = { ...inOrder(say(CAT, text('a'))), enabled: false } as Statement;
    expect(lines([together(off, say(DOG, text('b')))])).toEqual(['0:dog b']);
  });
});

describe('safety', () => {
  it('stops a loop that never ends and never takes any time, naming it', () => {
    const loop: Statement = { id: id(), kind: 'while', condition: bool(true), body: [] };
    const { fault } = run(program([loop]));
    expect(fault?.code).toBe('infinite_loop');
    expect(fault?.node).toBe(loop.id);
  });

  it('lets a loop run for ever if it takes time', () => {
    const loop: Statement = {
      id: id(),
      kind: 'while',
      condition: bool(true),
      body: [say(CAT, text('a'))],
    };
    const result = run(program([loop]), { until: micros(5) });
    expect(result.fault).toBeNull();
    expect(result.said).toHaveLength(6);
  });

  it('stops a very long loop that takes no time', () => {
    const loop: Statement = {
      id: id(),
      kind: 'count',
      times: whole(LIMITS.loopSpins + 1),
      body: [],
    };
    expect(faultOf([loop])).toBe('infinite_loop');
  });

  it('stops runaway recursion, naming the block', () => {
    const m: MethodDecl = { ...method('again', [], []), id: nodeId('againm') };
    const full: MethodDecl = { ...m, body: [callUser(m)] };
    const result = run(program([callUser(full)], [full]));
    expect(result.fault?.code).toBe('recursion_limit');
    expect(result.fault?.node).not.toBeNull();
  });

  it('allows recursion within the limit', () => {
    const n = param('n');
    const m: MethodDecl = { ...method('down', [n], []), id: nodeId('downmd') };
    const full: MethodDecl = {
      ...m,
      body: [
        {
          id: id(),
          kind: 'if',
          condition: less(num(0), ref(n)),
          then: [callUser(m, { [n.id]: arith('subtract', ref(n), num(1)) })],
          else: [],
        },
      ],
    };
    expect(
      faultOf([callUser(full, { [n.id]: num(LIMITS.callDepth - 2) })], [full]),
    ).toBeUndefined();
  });

  it('stops too much work at one moment, across every strand', () => {
    const spin = (): Statement => ({
      id: id(),
      kind: 'count',
      times: whole(LIMITS.loopSpins - 1),
      body: [],
    });
    const many = Array.from(
      { length: Math.ceil(LIMITS.workAtOneTime / LIMITS.loopSpins) + 2 },
      spin,
    );
    expect(faultOf([together(...many)])).toBe('time_slice');
  });

  it('counts work afresh once time has passed', () => {
    const body = Array.from({ length: 4 }, () => ({
      id: id(),
      kind: 'count',
      times: whole(LIMITS.loopSpins - 1),
      body: [],
    })) as Statement[];
    const steps = body.flatMap((s) => [s, say(CAT, text('a'))]);
    expect(faultOf(steps)).toBeUndefined();
  });
});

describe('determinism', () => {
  it('gives the same commands every time', () => {
    const p = program([
      together(say(CAT, text('a')), inOrder(say(DOG, text('b'), 0.5), say(DOG, text('c'), 0.25))),
      { id: id(), kind: 'count', times: whole(3), body: [say(CAT, text('d'), 0.125)] },
    ]);
    expect(run(p).commands).toEqual(run(p).commands);
  });

  it('repeats random numbers from one seed, and differs with another', () => {
    const numbers = (seed: number) => {
      const seen: number[] = [];
      const lib: StoryLibrary = {
        *pick(_call, context) {
          seen.push(context.random());
          yield { kind: 'sleep', duration: 0 };
          return null;
        },
      };
      const call: Statement = {
        id: id(),
        kind: 'call',
        target: self(),
        callee: { kind: 'story', name: 'pick' },
        args: {},
        details: {},
      };
      const p = program([{ id: id(), kind: 'count', times: whole(5), body: [call] }]);
      const scheduler = new Scheduler();
      const i = new Interpreter(p, {
        scheduler,
        library: lib,
        emit: () => undefined,
        disabled: [],
        seed,
      });
      scheduler.spawn(i.runMethod(MAIN));
      scheduler.runUntil(0);
      return seen;
    };
    expect(numbers(1)).toEqual(numbers(1));
    expect(numbers(1)).not.toEqual(numbers(2));
    for (const n of numbers(3)) {
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(1);
    }
  });
});

describe('highlighting', () => {
  it('shows the blocks running, in every strand', () => {
    const a = say(CAT, text('a'), 2);
    const b = say(DOG, text('b'), 1);
    const c = say(DOG, text('c'), 2);
    const p = program([together(a, inOrder(b, c))]);
    const scheduler = new Scheduler();
    const i = new Interpreter(p, {
      scheduler,
      library,
      emit: () => undefined,
      disabled: [],
      seed: 1,
    });
    scheduler.spawn(i.runMethod(MAIN));
    scheduler.runUntil(0);
    expect(scheduler.running().sort()).toEqual([a.id, b.id].sort());
    scheduler.runUntil(micros(1));
    expect(scheduler.running().sort()).toEqual([a.id, c.id].sort());
    scheduler.runUntil(micros(5));
    expect(scheduler.running()).toEqual([]);
  });
});
