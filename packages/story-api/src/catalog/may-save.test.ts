/**
 * Spec 22, section 3.1. The programs that get a typed number into a saved one are S2's, who ran
 * them, S1's, and S8's; the games that must still be saved are the spec's.
 */
import {
  nodeId,
  validateProgram,
  type Expression,
  type FieldDecl,
  type ListenerDecl,
  type LoopItem,
  type MethodDecl,
  type NodeId,
  type ParameterDecl,
  type Program,
  type Statement,
  type TypeDecl,
  type TypeRef,
} from '@storystage/ast';
import { describe, expect, it } from 'vitest';
import { EVENTS } from './events.ts';
import { whatMayBeSaved, WORDS_ORDER, type MaySave } from './may-save.ts';

let next = 0;
const id = () => nodeId(`n${(next++).toString(36).padStart(5, '0')}`);
const story = (name: string): TypeRef => ({ kind: 'story', name });
const NUMBER = story('Number');
const BOOLEAN = story('Boolean');
const TEXT = story('Text');

const num = (value: number): Expression => ({ id: id(), kind: 'number', value });
const text = (value: string): Expression => ({ id: id(), kind: 'text', value });
const bool = (value: boolean): Expression => ({ id: id(), kind: 'boolean', value });
const self = (): Expression => ({ id: id(), kind: 'this' });
const list = (...items: Expression[]): Expression => ({
  id: id(),
  kind: 'arrayOf',
  of: NUMBER,
  items,
});
const numbers = (n: number) => list(...Array.from({ length: n }, (_, i) => num(i + 1)));

type Variable = Extract<Statement, { kind: 'local' }> | LoopItem | ParameterDecl;
const ref = (v: Variable): Expression => ({ id: id(), kind: 'variableRef', variable: v.id });
const film = (v: FieldDecl): Expression => ({ id: id(), kind: 'filmRef', field: v.id });
const field = (v: FieldDecl): Expression => ({
  id: id(),
  kind: 'fieldRef',
  target: self(),
  field: v.id,
});
const local = (name: string, value: Expression, type: TypeRef = NUMBER) =>
  ({ id: id(), kind: 'local', name, type, value }) as const;
const item = (name: string): LoopItem => ({ id: id(), kind: 'loopItem', name, type: NUMBER });
const variable = (name: string, type: TypeRef, initial: Expression | null): FieldDecl => ({
  id: id(),
  kind: 'field',
  name,
  type,
  initial,
});

const sum = (left: Expression, right: Expression, op: 'add' | 'subtract' | 'multiply' = 'add') =>
  ({ id: id(), kind: 'arithmetic', op, left, right }) as const satisfies Expression;
const compare = (
  op: 'equal' | 'notEqual' | 'less',
  left: Expression,
  right: Expression,
): Expression => ({ id: id(), kind: 'compare', op, left, right });
const equal = (l: Expression, r: Expression) => compare('equal', l, r);
const less = (l: Expression, r: Expression) => compare('less', l, r);
const not = (value: Expression): Expression => ({ id: id(), kind: 'not', value });
const join = (left: Expression, right: Expression): Expression => ({
  id: id(),
  kind: 'join',
  left,
  right,
});
const random = (from: Expression, to: Expression): Expression => ({
  id: id(),
  kind: 'randomNumber',
  gives: 'WholeNumber',
  from,
  to,
});
const place = (array: Expression, index: Expression): Expression => ({
  id: id(),
  kind: 'arrayItem',
  array,
  index,
});

const CAT = variable('cat', story('Biped'), null);
const SIGN = variable('sign', story('TextModel'), null);

const fn = (
  name: string,
  args: Readonly<Record<string, Expression>> = {},
  on = CAT,
): Expression => ({
  id: id(),
  kind: 'functionCall',
  target: field(on),
  callee: { kind: 'story', name },
  args,
  details: {},
});
const act = (
  name: string,
  args: Readonly<Record<string, Expression>> = {},
  details: Readonly<Record<string, Expression>> = {},
  on: FieldDecl | null = CAT,
): Statement => ({
  id: id(),
  kind: 'call',
  target: on ? field(on) : self(),
  callee: { kind: 'story', name },
  args,
  details,
});
const ask = (message: Expression = text('How old are you?')) =>
  fn('getIntegerFromUser', { message });
const askWord = () => fn('getStringFromUser', { message: text('What’s your name?') });
const say = (words: Expression) => act('say', { text: words });
const forward = () =>
  act('move', {
    direction: { id: id(), kind: 'enum', type: 'MoveDirection', value: 'forward' },
    amount: num(1),
  });
const goTo = (scene: string) => act('goToScene', { scene: text(scene) }, {}, null);

const set = (target: Expression, value: Expression): Statement => ({
  id: id(),
  kind: 'assign',
  target,
  value,
});
const when = (condition: Expression, then: Statement[], other: Statement[] = []): Statement => ({
  id: id(),
  kind: 'if',
  condition,
  then,
  else: other,
});
const count = (times: Expression, ...body: Statement[]): Statement => ({
  id: id(),
  kind: 'count',
  times,
  body,
});
const loop = (condition: Expression, ...body: Statement[]): Statement => ({
  id: id(),
  kind: 'while',
  condition,
  body,
});
const each = (over: LoopItem, items: Expression, ...body: Statement[]): Statement => ({
  id: id(),
  kind: 'forEach',
  item: over,
  items,
  body,
});
const together = (...body: Statement[]): Statement => ({ id: id(), kind: 'doTogether', body });
const inOrder = (...body: Statement[]): Statement => ({ id: id(), kind: 'doInOrder', body });
const giveBack = (value: Expression | null = null): Statement => ({
  id: id(),
  kind: 'return',
  value,
});

const param = (name: string, type: TypeRef = NUMBER): ParameterDecl => ({
  id: id(),
  kind: 'parameter',
  name,
  type,
  default: null,
});
const method = (
  name: string,
  body: readonly Statement[],
  params: readonly ParameterDecl[] = [],
  returns: TypeRef | null = null,
): MethodDecl => ({ id: id(), kind: 'method', name, returns, params, body });
const run = (m: { id: NodeId }, args: Readonly<Record<string, Expression>> = {}): Statement => ({
  id: id(),
  kind: 'call',
  target: self(),
  callee: { kind: 'user', method: m.id },
  args,
  details: {},
});
const answerOf = (m: MethodDecl): Expression => ({
  id: id(),
  kind: 'functionCall',
  target: self(),
  callee: { kind: 'user', method: m.id },
  args: {},
  details: {},
});
const listener = (
  event: string,
  body: readonly Statement[],
  params: readonly ParameterDecl[] = [],
): ListenerDecl => ({ id: id(), kind: 'listener', event, args: {}, details: {}, params, body });
const click = (...body: Statement[]) => listener('clickOnScreen', body);

/** The film's own variables: a score, the time (nothing to do with any answer), and two more. */
const SCORE = variable('score', NUMBER, num(0));
const COINS = variable('coins', NUMBER, num(3));
const KEY = variable('hasKey', BOOLEAN, bool(false));
const WHO = variable('who', TEXT, text('nobody'));
/** What somebody typed, kept for the whole film. */
const GUESS = variable('guess', NUMBER, num(0));

const S = () => film(SCORE);
const point = () => set(S(), sum(S(), num(1)));

interface More {
  readonly methods?: readonly MethodDecl[];
  readonly listeners?: readonly ListenerDecl[];
}
const scene = (name: string, body: readonly Statement[], more: More = {}): TypeDecl => ({
  id: id(),
  kind: 'type',
  name,
  extends: story('Scene'),
  fields: name === 'Scene1' ? [CAT, SIGN] : [],
  methods: [method('myFirstMethod', body), ...(more.methods ?? [])],
  listeners: more.listeners ?? [],
});

function judge(...types: TypeDecl[]): ReadonlyMap<NodeId, MaySave> {
  const program: Program = {
    schemaVersion: '1.1.0',
    types,
    variables: [SCORE, COINS, KEY, WHO, GUESS],
  };
  expect(validateProgram(program)).toEqual([]);
  return whatMayBeSaved(
    program,
    types.map((t, i) => ({ scene: `s${i + 1}`, type: t.id, method: t.methods[0]!.id })),
  );
}

const inOne = (body: readonly Statement[], more: More = {}) => judge(scene('Scene1', body, more));
const saves = (verdicts: ReadonlyMap<NodeId, MaySave>, v: FieldDecl) => verdicts.get(v.id)!.saved;
const why = (verdicts: ReadonlyMap<NodeId, MaySave>, v: FieldDecl) => {
  const verdict = verdicts.get(v.id)!;
  return verdict.saved ? 'saved' : verdict.why;
};

const everySecond = (...body: Statement[]): ListenerDecl => ({
  ...listener('timer', body),
  args: { seconds: num(1) },
});
const distance = () => fn('getDistanceTo', { target: field(SIGN) });
/** Asks for a number, then says "." for every number up to it. */
function search(...then: Statement[]): Statement[] {
  const a = local('a', ask());
  const n = item('n');
  const body = [when(less(ref(n), ref(a)), [say(text('.'))]), ...then];
  return [a, each(n, numbers(60), ...body)];
}

const oneMore = (v: FieldDecl) => set(film(v), sum(film(v), num(1)));
/** A scene that asks for a number, then runs `body`, with two events on one click. */
const clicks = (first: Statement[], second: Statement[], body: Statement[] = []) =>
  judge(
    scene('Scene1', [set(film(GUESS), ask()), ...body], {
      listeners: [click(...first), click(...second)],
    }),
    scene('Scene2', []),
  );

describe('a typed number never reaches a saved one', () => {
  const routes: Record<string, () => ReadonlyMap<NodeId, MaySave>> = {
    // S2's first ten.
    'an if in a fixed count': () => {
      const a = local('a', ask());
      return inOne([a, count(num(120), when(less(S(), ref(a)), [point()]))]);
    },
    'a return before the change': () => {
      const a = local('a', ask());
      const m = method('m', [a, count(num(120), when(equal(S(), ref(a)), [giveBack()]), point())]);
      return inOne([run(m)], { methods: [m] });
    },
    'a yes or no carries the test': () => {
      const a = local('a', ask());
      const t = local('t', less(S(), ref(a)), BOOLEAN);
      return inOne([a, t, loop(ref(t), point(), set(ref(t), less(S(), ref(a))))]);
    },
    'a method that calls itself': () => {
      const p = param('n');
      const m = { id: id() };
      const again = run(m, { [p.id]: sum(ref(p), num(1), 'subtract') });
      const whole = { ...method('m', [when(less(num(0), ref(p)), [point(), again])], [p]), ...m };
      return inOne([run(m, { [p.id]: ask() })], { methods: [whole] });
    },
    'asked again, and tested against the score': () => {
      const a = local('a', ask());
      return inOne([a, loop(less(S(), ref(a)), point(), set(ref(a), ask()))]);
    },
    'asked again only in an if': () => {
      const b = local('b', ask());
      return inOne([
        b,
        loop(
          less(num(0), ref(b)),
          point(),
          set(ref(b), sum(ref(b), num(1), 'subtract')),
          when(less(S(), num(0)), [set(ref(b), ask())]),
        ),
      ]);
    },
    'a place in a list': () => {
      const l = local('l', numbers(60), { kind: 'array', of: NUMBER });
      const i = local('i', num(0));
      return inOne([
        l,
        i,
        set(place(ref(l), ask()), num(1)),
        count(
          num(60),
          when(equal(place(ref(l), ref(i)), num(1)), [set(S(), ref(i))]),
          set(ref(i), sum(ref(i), num(1))),
        ),
      ]);
    },
    'two names for one list': () => {
      const l = local('l', list(num(0)), { kind: 'array', of: NUMBER });
      const m = local('m', ref(l), { kind: 'array', of: NUMBER });
      return inOne([l, m, set(place(ref(m), num(0)), ask()), set(S(), place(ref(l), num(0)))]);
    },
    'how long a block takes': () => {
      const d = local('d', bool(false), BOOLEAN);
      return inOne([
        d,
        together(
          inOrder(act('say', { text: text('x') }, { duration: ask() }), set(ref(d), bool(true))),
          loop(not(ref(d)), say(text('t')), point()),
        ),
      ]);
    },
    'the number it’s tested against, changed till it matches': () => {
      const a = local('a', ask());
      const l = local('secret', num(0));
      return inOne([
        a,
        l,
        loop(compare('notEqual', ref(l), ref(a)), set(ref(l), sum(ref(l), num(1)))),
        set(S(), ref(l)),
      ]);
    },
    // S2's next three.
    'a score copied, and only the copy tested': () => {
      const a = local('a', ask());
      const b = local('b', num(0));
      const f = local('found', bool(false), BOOLEAN);
      const n = item('n');
      return inOne([
        a,
        b,
        f,
        each(
          n,
          numbers(60),
          when(equal(ref(f), bool(false)), [
            set(S(), ref(n)),
            set(ref(b), S()),
            when(equal(ref(b), ref(a)), [set(ref(f), bool(true))]),
          ]),
        ),
      ]);
    },
    'a list that looks fixed, changed by its other name': () => {
      const a = local('a', ask());
      const l = local('l', list(num(0)), { kind: 'array', of: NUMBER });
      const m = local('m', ref(l), { kind: 'array', of: NUMBER });
      return inOne([
        a,
        l,
        m,
        count(
          num(120),
          when(less(place(ref(l), num(0)), ref(a)), [point(), set(place(ref(m), num(0)), S())]),
        ),
      ]);
    },
    'two short lists, one in the other': () => {
      const a = local('a', ask());
      const t = item('t');
      const o = item('o');
      return inOne([
        a,
        each(
          t,
          numbers(10),
          each(o, numbers(10), when(less(sum(ref(t), ref(o)), ref(a)), [point()])),
        ),
      ]);
    },
    // The last four, S1's among them.
    'a search that counts until it finds it': () => {
      const a = local('a', ask());
      const f = local('found', bool(false), BOOLEAN);
      const n = item('n');
      return inOne([
        a,
        f,
        each(
          n,
          numbers(60),
          when(equal(ref(n), ref(a)), [set(ref(f), bool(true))]),
          when(not(ref(f)), [point()]),
        ),
      ]);
    },
    'a search beside a count': () => {
      const a = local('a', ask());
      const f = local('found', bool(false), BOOLEAN);
      const n = item('n');
      return inOne([
        a,
        f,
        together(
          each(
            n,
            numbers(60),
            when(equal(ref(n), ref(a)), [set(ref(f), bool(true))]),
            say(text('.')),
          ),
          loop(not(ref(f)), point(), say(text('.'))),
        ),
      ]);
    },
    'a hundred random tries': () => {
      const a = local('a', ask());
      return inOne([a, count(num(100), when(less(random(num(1), num(100)), ref(a)), [point()]))]);
    },
    'how far somebody walked': () => {
      const a = local('a', ask());
      const f = local('found', bool(false), BOOLEAN);
      const n = item('n');
      return inOne([
        a,
        f,
        each(
          n,
          numbers(60),
          when(equal(ref(n), ref(a)), [set(ref(f), bool(true))]),
          when(not(ref(f)), [forward()]),
        ),
        set(S(), fn('getDistanceTo', { target: field(SIGN) })),
      ]);
    },
    // S8's two: chance and a list, each steered by the score.
    'a random number with the score for an end': () => {
      const a = local('a', ask());
      return inOne([a, count(num(120), when(less(random(S(), S()), ref(a)), [point()]))]);
    },
    'an item of a fixed list, at the score’s place': () => {
      const a = local('a', ask());
      return inOne([a, count(num(60), when(less(place(numbers(60), S()), ref(a)), [point()]))]);
    },
    // The eighteenth: words that another block can read back.
    'the words of 3D text': () =>
      inOne([
        act('setValue', { text: askWord() }, {}, SIGN),
        count(num(120), when(not(equal(fn('getValue', {}, SIGN), join(S(), text('')))), [point()])),
      ]),
    // S6's.
    'the item that matched': () => {
      const a = local('a', ask());
      const n = item('n');
      return inOne([a, each(n, numbers(60), when(equal(ref(n), ref(a)), [set(S(), ref(n))]))]);
    },
    'what a cat walks into': () => {
      const a = local('a', ask());
      const n = item('n');
      const walk = each(n, numbers(60), when(less(ref(n), ref(a)), [forward()]));
      return inOne([a, walk], { listeners: [listener('collisionStart', [point()])] });
    },
    'a sum': () => inOne([set(S(), sum(ask(), num(1)))]),
    'a count of that many times': () => inOne([count(ask(), point())]),
    'an input of the maker’s own method': () => {
      const p = param('n');
      const m = method('m', [set(S(), ref(p))], [p]);
      return inOne([run(m, { [p.id]: ask() })], { methods: [m] });
    },
    'an answer of the maker’s own method': () => {
      const m = method('m', [giveBack(ask())], [], NUMBER);
      return inOne([set(S(), answerOf(m))], { methods: [m] });
    },
    // S2's: the search takes as long as the number is big, whatever is set or done after it.
    'a flag set after a search that speaks, counted beside it': () => {
      const [a, looks] = search() as [Statement, Statement];
      const done = local('done', bool(false), BOOLEAN);
      const counts = loop(not(ref(done)), point(), say(text('.')));
      return inOne([a, done, together(inOrder(looks, set(ref(done), bool(true))), counts)]);
    },
    'a timer that counts until a search is over': () =>
      judge(
        scene('Scene1', [...search(), goTo('s2')], { listeners: [everySecond(point())] }),
        scene('Scene2', []),
      ),
    'a click that starts a count beside a search': () =>
      inOne(search(), { listeners: [click(loop(bool(true), point(), say(text('.'))))] }),
    'how far something moved while a search spoke': () =>
      inOne([together(inOrder(...search()), forward()), set(S(), distance())]),
    // S8's: progress is saved as the scene changes, so a search that changes it is an exact clock.
    'a search that ends the scene, beside a count': () => {
      const a = local('a', ask());
      const n = item('n');
      return inOne([
        a,
        together(
          each(n, numbers(60), when(equal(ref(n), ref(a)), [goTo('s1')]), say(text('.'))),
          loop(bool(true), point(), say(text('.'))),
        ),
      ]);
    },
    'a timer that looks for it at random, and a count in a method': () => {
      const m = method('m', [loop(bool(true), point(), say(text('.')))]);
      const find = when(equal(random(num(1), num(60)), film(GUESS)), [goTo('s2')]);
      const one = scene('Scene1', [set(film(GUESS), ask()), run(m)], { methods: [m] });
      return judge({ ...one, listeners: [everySecond(find)] }, scene('Scene2', []));
    },
    // S2's: a click may leave the scene for the number, but not count its way to it.
    'two events on one click, one of which counts up to the number': () => {
      const leave = when(equal(film(COINS), film(GUESS)), [goTo('s2')]);
      return clicks([point()], [oneMore(COINS), leave]);
    },
    'the same, with a flag that a count waits for': () => {
      const found = when(equal(film(COINS), film(GUESS)), [set(film(KEY), bool(true))]);
      const counts = loop(not(film(KEY)), point(), say(text('.')));
      return clicks([oneMore(COINS), found], [], [counts]);
    },
    'the same, with the scene’s script leaving': () =>
      clicks(
        [point()],
        [oneMore(COINS)],
        [loop(not(equal(film(COINS), film(GUESS))), say(text('.'))), goTo('s2')],
      ),
    'a key tested against each digit': () => {
      const k = param('key', story('Key'));
      const n = item('n');
      const same = equal(join(ref(k), text('')), join(ref(n), text('')));
      const search = each(n, numbers(9), when(same, [set(S(), ref(n))]));
      return inOne([], { listeners: [listener('keyPress', [search], [k])] });
    },
    'digits put together from the number keys': () => {
      const n = param('number', story('WholeNumber'));
      const code = set(S(), sum(sum(S(), num(10), 'multiply'), ref(n)));
      return inOne([], { listeners: [listener('numberKeyPress', [code], [n])] });
    },
  };

  it.each(Object.keys(routes))('%s', (name) => {
    const verdicts = routes[name]!();
    expect(saves(verdicts, SCORE)).toBe(false);
    const verdict = verdicts.get(SCORE.id)!;
    // The maker can always be shown the block.
    expect(!verdict.saved && verdict.blocks.length).toBeGreaterThan(0);
  });

  it('isn’t saved from the variable that keeps it, but the others are', () => {
    const verdicts = inOne([
      set(film(GUESS), ask()),
      when(equal(film(GUESS), num(7)), [point(), set(film(KEY), bool(true))]),
      say(join(text('You said '), film(GUESS))),
    ]);
    expect(why(verdicts, GUESS)).toBe('typed');
    expect([SCORE, COINS, KEY, WHO].map((v) => why(verdicts, v))).toEqual(
      Array.from({ length: 4 }, () => 'saved'),
    );
  });

  it('stops every number, and yes or no, but not words', () => {
    const verdicts = inOne([count(ask(), say(text('Coin!')))]);
    expect([SCORE, COINS, KEY, WHO].map((v) => why(verdicts, v))).toEqual([
      'usedElsewhere',
      'usedElsewhere',
      'usedElsewhere',
      'saved',
    ]);
  });
});

describe('the games that are still saved', () => {
  it('a quiz of sums with random numbers', () => {
    const a = local('a', random(num(1), num(9)));
    const b = local('b', random(num(1), num(9)));
    const asked = local(
      'answer',
      ask(join(join(text('What’s '), ref(a)), join(text(' + '), ref(b)))),
    );
    const right = when(equal(ref(asked), sum(ref(a), ref(b))), [point(), say(text('Yes!'))]);
    expect(saves(inOne([count(num(10), a, b, asked, right)]), SCORE)).toBe(true);
    expect(saves(inOne([], { listeners: [click(a, b, asked, right)] }), SCORE)).toBe(true);
  });

  it('times tables from a fixed list, but not from a number that counts itself up', () => {
    const n = item('n');
    const asked = local('answer', ask(join(ref(n), text(' times 7?'))));
    const right = when(equal(ref(asked), sum(ref(n), num(7), 'multiply')), [point()]);
    expect(saves(inOne([each(n, numbers(12), asked, right)]), SCORE)).toBe(true);

    const i = local('i', num(1));
    const own = local('answer', ask());
    const verdicts = inOne([
      i,
      count(
        num(12),
        own,
        when(equal(ref(own), sum(ref(i), num(7), 'multiply')), [point()]),
        set(ref(i), sum(ref(i), num(1))),
      ),
    ]);
    expect(why(verdicts, SCORE)).toBe('usedElsewhere');
  });

  it('the number of tries in a guessing game', () => {
    const secret = local('secret', random(num(1), num(20)));
    const guess = local('guess', ask());
    const body = [
      secret,
      guess,
      loop(compare('notEqual', ref(guess), ref(secret)), point(), set(ref(guess), ask())),
    ];
    expect(saves(inOne(body), SCORE)).toBe(true);
  });

  it('naming a planet, if the score goes up after the search', () => {
    const asked = local('answer', askWord(), TEXT);
    const f = local('found', bool(false), BOOLEAN);
    const p: LoopItem = { ...item('planet'), type: TEXT };
    const planets = { ...list(text('Mars'), text('Venus')), of: TEXT } as Expression;
    const search = (...more: Statement[]) =>
      each(p, planets, when(equal(ref(p), ref(asked)), [set(ref(f), bool(true)), ...more]));
    const after = count(num(3), asked, f, search(), when(ref(f), [point()]));
    expect(saves(inOne([after]), SCORE)).toBe(true);
    expect(saves(inOne([count(num(3), asked, f, search(point()))]), SCORE)).toBe(false);
  });

  it('wins at dice, if the player picks before each roll', () => {
    const pick = local('pick', ask());
    const roll = local('roll', random(num(1), num(6)));
    const win = when(equal(ref(pick), ref(roll)), [point()]);
    expect(saves(inOne([count(num(5), pick, roll, win)]), SCORE)).toBe(true);
    expect(saves(inOne([pick, count(num(5), roll, win)]), SCORE)).toBe(false);
  });

  it('a point after a search that speaks, if nothing can count beside it', () => {
    const after = () => [...search(), point()];
    expect(saves(inOne(after()), SCORE)).toBe(true);
    expect(saves(inOne(after(), { listeners: [click(point())] }), SCORE)).toBe(false);
  });

  it('a bonus in every round for a hard level, if the level is picked from a list', () => {
    const choices = { ...list(text('easy'), text('hard')), of: TEXT } as Expression;
    const picked = fn('getChoiceFromUser', { message: text('How hard?'), choices });
    const bonus = (level: Expression, type: TypeRef, hard: Expression) => {
      const l = local('level', level, type);
      return saves(inOne([l, count(num(5), point(), when(equal(ref(l), hard), [point()]))]), SCORE);
    };
    expect(bonus(picked, TEXT, text('hard'))).toBe(true);
    expect(bonus(ask(text('How hard, 1 to 3?')), NUMBER, num(3))).toBe(false);
  });

  it('doors opened with a code, if each click asks for it', () => {
    const code = local('code', ask());
    const opens = when(equal(ref(code), num(1234)), [point()]);
    expect(saves(inOne([], { listeners: [click(code, opens)] }), SCORE)).toBe(true);
    const once = when(equal(film(GUESS), num(1234)), [point()]);
    const asked = inOne([set(film(GUESS), ask())], { listeners: [click(once)] });
    expect(saves(asked, SCORE)).toBe(false);
  });

  it('coins counted in a scene that a number opens the way out of', () => {
    // The viewer decides when to click, so nothing is timed by the number.
    const door = click(when(equal(film(GUESS), num(1234)), [goTo('s2')]));
    const coin = click(point());
    const one = scene('Scene1', [set(film(GUESS), ask())], { listeners: [door, coin] });
    expect(saves(judge(one, scene('Scene2', [])), SCORE)).toBe(true);
  });

  it('coins counted with a joystick’s button, as the viewer presses it (27.4)', () => {
    const button = (name: string, ...body: Statement[]): ListenerDecl => ({
      ...listener('buttonPress', body),
      args: { button: { id: id(), kind: 'enum', type: 'JoystickButton', value: name } },
      details: { buttonWords: text('Jump') },
    });
    const steer = { ...listener('steerWithJoystick', []), args: { object: self() } };
    const door = when(equal(film(GUESS), num(1234)), [goTo('s2')]);
    const verdict = (coin: ListenerDecl) => {
      const listeners = [steer, button('button1', door), coin];
      const one = scene('Scene1', [set(film(GUESS), ask())], { listeners });
      return saves(judge(one, scene('Scene2', [])), SCORE);
    };
    expect(verdict(button('button2', point()))).toBe(true);
    // The button isn't a way round the rule: a number typed at the start still can't steer the score.
    expect(verdict(button('button2', when(equal(film(GUESS), num(7)), [point()])))).toBe(false);
  });

  it('coins counted beside a door that asks for its code as it’s clicked', () => {
    const code = local('code', ask());
    const door = click(code, when(equal(ref(code), num(1234)), [goTo('s2')]));
    const one = scene('Scene1', [], { listeners: [door, click(point())] });
    expect(saves(judge(one, scene('Scene2', [])), SCORE)).toBe(true);
  });

  it('points for pressing a key, as each press is a new one', () => {
    const k = param('key', story('Key'));
    const e: Expression = { id: id(), kind: 'enum', type: 'Key', value: 'E' };
    const press = listener('keyPress', [when(equal(ref(k), e), [point()])], [k]);
    expect(saves(inOne([], { listeners: [press] }), SCORE)).toBe(true);
  });

  it('a film that asks nothing, whatever it counts', () => {
    const verdicts = inOne([forward(), set(S(), fn('getDistanceTo', { target: field(SIGN) }))], {
      listeners: [listener('collisionStart', [point()]), click(point())],
    });
    expect([SCORE, COINS, KEY, WHO].every((v) => saves(verdicts, v))).toBe(true);
  });

  it('yes or no, and a choice from a list, aren’t typed', () => {
    const verdicts = inOne([
      set(film(KEY), fn('getBooleanFromUser', { message: text('Take the key?') })),
      count(num(9), when(film(KEY), [point()])),
    ]);
    expect([SCORE, KEY].map((v) => why(verdicts, v))).toEqual(['saved', 'saved']);
  });
});

describe('a question that isn’t asked again', () => {
  const guessed = (...first: Statement[]) => {
    const guess = local('guess', ask());
    const seven = when(equal(ref(guess), num(7)), [point()]);
    return inOne([guess, count(num(9), ...first, set(ref(guess), ask()), seven)]);
  };

  it('counts when something could stop it being asked', () => {
    expect(saves(guessed(), SCORE)).toBe(true);
    expect(saves(guessed(when(film(KEY), [giveBack()])), SCORE)).toBe(false);
    expect(saves(guessed(when(film(KEY), [goTo('s1')])), SCORE)).toBe(false);
  });

  it('counts when it’s asked in an if, or in another strand that could be stopped', () => {
    const guess = local('guess', ask());
    const seven = () => when(equal(ref(guess), num(7)), [point()]);
    const asking = () => set(ref(guess), ask());
    const judged = (...body: Statement[]) => saves(inOne([guess, count(num(9), ...body)]), SCORE);
    expect(judged(together(asking(), forward()), seven())).toBe(true);
    expect(judged(when(film(KEY), [asking()]), seven())).toBe(false);
    expect(judged(together(asking(), when(film(KEY), [goTo('s1')])), seven())).toBe(false);
  });

  it('counts when an older answer is put back', () => {
    const old = local('old', ask());
    const guess = local('guess', ask());
    const verdicts = inOne([
      old,
      guess,
      count(
        num(9),
        set(ref(guess), ask()),
        when(film(KEY), [set(ref(guess), ref(old))]),
        when(equal(ref(guess), num(7)), [point()]),
      ),
    ]);
    expect(saves(verdicts, SCORE)).toBe(false);
  });

  it('is found through a method that asks', () => {
    const guess = local('guess', ask());
    const hidden = variable('hidden', NUMBER, num(0));
    const m = method('askThem', [set(field(hidden), ask())]);
    const one = scene('Scene1', [
      guess,
      count(num(9), run(m), when(equal(field(hidden), num(7)), [point()])),
    ]);
    const verdicts = judge({
      ...one,
      fields: [...one.fields, hidden],
      methods: [...one.methods, m],
    });
    expect(saves(verdicts, SCORE)).toBe(true);
  });
});

describe('scenes that come back', () => {
  const asks = () => set(film(GUESS), ask());
  const wins = () => when(equal(film(GUESS), num(7)), [point()]);

  it('is fine if the question is asked first, each time the scene plays', () => {
    const quiz = scene('Scene1', [asks(), wins(), when(less(S(), num(3)), [goTo('s1')])]);
    expect(saves(judge(quiz), SCORE)).toBe(true);
    // The same answer, tested before the question comes round.
    const late = scene('Scene1', [wins(), asks(), goTo('s1')]);
    expect(saves(judge(late), SCORE)).toBe(false);
    // Side by side, either could be first.
    const beside = scene('Scene1', [together(asks(), wins()), goTo('s1')]);
    expect(saves(judge(beside), SCORE)).toBe(false);
  });

  it('goes by the script that plays, not by its name', () => {
    // A film made elsewhere, with a second method called what a script is. Both check the answer in
    // the same place, and only the second asks for it first.
    const check = method('check', [wins(), when(less(S(), num(3)), [goTo('s1')])]);
    const script = method('start', [run(check)]);
    const other = method('myFirstMethod', [asks(), run(check)]);
    const type = { ...scene('Scene1', []), methods: [script, other, check] };
    expect(saves(judge(type), SCORE)).toBe(false);
    expect(saves(judge({ ...type, methods: [other, script, check] }), SCORE)).toBe(true);

    const program: Program = { schemaVersion: '1.1.0', types: [type], variables: [SCORE] };
    const lost = [{ scene: 's1', type: type.id, method: id() }];
    expect(whatMayBeSaved(program, lost).get(SCORE.id)).toMatchObject({ why: 'unknown' });
  });

  it('isn’t, if a way round misses the question', () => {
    const one = () => scene('Scene1', [asks()]);
    const three = (to: string) => scene('Scene3', [wins(), goTo(to)]);
    const two = () => scene('Scene2', []);
    expect(saves(judge(one(), two(), three('s1')), SCORE)).toBe(true);
    expect(saves(judge(one(), two(), three('s2')), SCORE)).toBe(false);
    // A scene that might end before it asks.
    const skips = scene('Scene1', [asks()], { listeners: [click(goTo('s2'))] });
    expect(saves(judge(skips, two(), three('s1')), SCORE)).toBe(false);
  });

  it('is fine if the answer belongs to the scene, or nothing comes back', () => {
    const guess = local('guess', ask());
    const seven = when(equal(ref(guess), num(7)), [point()]);
    expect(saves(judge(scene('Scene1', [guess, seven, goTo('s1')])), SCORE)).toBe(true);
    expect(saves(judge(scene('Scene1', [asks()]), scene('Scene2', [wins()])), SCORE)).toBe(true);
  });
});

describe('words', () => {
  const choose = (...choices: Expression[]) =>
    fn('getChoiceFromUser', {
      message: text('Which hat?'),
      choices: { ...list(...choices), of: TEXT } as Expression,
    });

  it('are saved as a place among those written in the blocks', () => {
    const verdicts = inOne([
      set(film(WHO), choose(text('red'), text('blue'))),
      when(film(KEY), [set(film(WHO), text('green'))]),
    ]);
    expect(verdicts.get(WHO.id)).toEqual({
      saved: true,
      words: ['red', 'blue', '', 'green', 'nobody'],
    });
    // Has the order above changed? Then a saved place means another word: raise this by 1.
    expect(WORDS_ORDER).toBe(1);
  });

  it('aren’t, if any of them could be something else', () => {
    const name = local('name', text('Sam'), TEXT);
    const notWritten = [
      join(text('a'), text('b')),
      ref(name),
      fn('getValue', {}, SIGN),
      choose(text('red'), ref(name)),
    ];
    for (const value of notWritten) {
      const setting = set(film(WHO), value);
      expect(inOne([name, setting]).get(WHO.id)).toEqual({
        saved: false,
        why: 'notWritten',
        blocks: [setting.id],
      });
    }
    expect(why(inOne([set(film(WHO), askWord())]), WHO)).toBe('typed');
  });
});

describe('what the check doesn’t know', () => {
  it('stops everything', () => {
    const verdicts = inOne([act('writeInTheSky', { text: text('Hello') })]);
    expect([SCORE, KEY, WHO].map((v) => why(verdicts, v))).toEqual([
      'unknown',
      'unknown',
      'unknown',
    ]);
    const newer = { id: id(), kind: 'readMind' } as unknown as Statement;
    const program: Program = {
      schemaVersion: '1.1.0',
      types: [scene('Scene1', [newer])],
      variables: [SCORE],
    };
    expect(whatMayBeSaved(program, []).get(SCORE.id)).toMatchObject({ why: 'unknown' });
  });

  it('says so here when an event gives something new, which could be typed', () => {
    const gives = EVENTS.flatMap((e) => e.gives.map((g) => `${e.name} ${g.name}`)).filter(
      (g) => !/ (a|b|x|y|model|object|target)$/.test(g),
    );
    expect(gives).toEqual([
      'keyPress key',
      'arrowKeyPress moveDirection',
      'arrowKeyPress turnDirection',
      'numberKeyPress number',
      'timer seconds',
    ]);
  });
});
