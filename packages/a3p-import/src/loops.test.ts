import {
  SCHEMA_VERSION,
  applyEdits,
  nodeId,
  validateProgram,
  type Expression,
  type FieldDecl,
  type MethodDecl,
  type NodeId,
  type Program,
  type Statement,
  type TypeRef,
} from '@storystage/ast';
import { Interpreter, Scheduler, type RuntimeFault, type StoryLibrary } from '@storystage/runtime';
import { ENTRIES, micros } from '@storystage/story-api';
import { checkProgram } from '@storystage/story-api/program-check';
import { describe, expect, it } from 'vitest';
import { AT_ONCE, endlessLoops, loopGaps } from './loops.ts';
import { loopsToMend, SHORT_WAIT, shortWait } from './short-wait.ts';

// Spec 19, 5.5: the report's loops are the ones the runtime itself stops the film at.

let counter = 0;
const id = (): NodeId => nodeId(`n${(counter++).toString(36).padStart(5, '0')}`);
const NUMBER: TypeRef = { kind: 'story', name: 'Number' };
const BOOLEAN: TypeRef = { kind: 'story', name: 'Boolean' };
const num = (value: number): Expression => ({ id: id(), kind: 'number', value });
const bool = (value: boolean): Expression => ({ id: id(), kind: 'boolean', value });
const self = (): Expression => ({ id: id(), kind: 'this' });
const read = (v: { id: NodeId }): Expression => ({ id: id(), kind: 'variableRef', variable: v.id });
const CAT: FieldDecl = {
  id: nodeId('catfld'),
  kind: 'field',
  name: 'cat',
  type: { kind: 'story', name: 'Quadruped' },
  initial: null,
};
const cat = (): Expression => ({ id: id(), kind: 'fieldRef', target: self(), field: CAT.id });

const say = (seconds?: number): Statement => ({
  id: id(),
  kind: 'call',
  target: cat(),
  callee: { kind: 'story', name: 'say' },
  args: { text: { id: id(), kind: 'text', value: 'Hello' } },
  details: seconds === undefined ? {} : { duration: num(seconds) },
});
/** A question to the stage: `isAbove` and `isBelow` stand for any two. */
const asks = (name: string): Expression => ({
  id: id(),
  kind: 'functionCall',
  target: cat(),
  callee: { kind: 'story', name },
  args: {},
  details: {},
});
const above = () => asks('isAbove');
const below = () => asks('isBelow');
const not = (value: Expression): Expression => ({ id: id(), kind: 'not', value });
const less = (left: Expression, right: Expression): Expression => ({
  id: id(),
  kind: 'compare',
  op: 'less',
  left,
  right,
});
const loop = (condition: Expression, ...body: Statement[]): Statement => ({
  id: id(),
  kind: 'while',
  condition,
  body,
});
const when = (
  condition: Expression,
  then: Statement[],
  otherwise: Statement[] = [],
): Statement => ({ id: id(), kind: 'if', condition, then, else: otherwise });
const variable = (name: string, value: Expression, type = NUMBER) =>
  ({ id: id(), kind: 'local', name, type, value }) as const;
const give = (v: { id: NodeId }, value: Expression): Statement => ({
  id: id(),
  kind: 'assign',
  target: read(v),
  value,
});
const oneMore = (v: { id: NodeId }) =>
  give(v, { id: id(), kind: 'arithmetic', op: 'add', left: read(v), right: num(1) });
const leave = (): Statement => ({ id: id(), kind: 'return', value: null });
const method = (name: string, ...body: Statement[]): MethodDecl => ({
  id: id(),
  kind: 'method',
  name,
  params: [],
  returns: null,
  body,
});
const start = (m: MethodDecl): Statement => ({
  id: id(),
  kind: 'call',
  target: self(),
  callee: { kind: 'user', method: m.id },
  args: {},
  details: {},
});

const program = (body: readonly Statement[], methods: readonly MethodDecl[] = []): Program => ({
  schemaVersion: SCHEMA_VERSION,
  types: [
    {
      id: nodeId('scenet'),
      kind: 'type',
      name: 'Scene1',
      extends: { kind: 'story', name: 'Scene' },
      fields: [CAT],
      methods: [{ ...method('script', ...body), id: nodeId('script') }, ...methods],
      listeners: [],
    },
  ],
});

/** The code the film stops with, if it does, when the stage gives these answers. */
function plays(made: Program, answers: Readonly<Record<string, boolean>>) {
  let fault: RuntimeFault | null = null;
  const scheduler = new Scheduler({ onFault: (f) => (fault = f) });
  // `yield*` of nothing: the stage answers at once.
  const answer = (name: string) =>
    function* () {
      yield* [];
      return answers[name] ?? false;
    };
  const library: StoryLibrary = {
    *say(call): ReturnType<StoryLibrary[string]> {
      const seconds = (call.details['duration'] as number | undefined) ?? 1;
      if (seconds > 0) yield { kind: 'sleep', duration: micros(seconds) };
      return null;
    },
    *delay(call): ReturnType<StoryLibrary[string]> {
      yield { kind: 'sleep', duration: micros(call.args['duration'] as number) };
      return null;
    },
    isAbove: answer('isAbove'),
    isBelow: answer('isBelow'),
  };
  const interpreter = new Interpreter(made, {
    scheduler,
    library,
    emit: () => {},
    disabled: [],
    seed: 1,
  });
  scheduler.spawn(interpreter.runMethod(nodeId('script')));
  scheduler.runUntil(micros(20));
  return (fault as RuntimeFault | null)?.code ?? null;
}

/** How many loops the report names, and whether the runtime stops the film for some answers. */
function look(body: Statement[], methods: MethodDecl[] = []) {
  const made = program(body, methods);
  expect(validateProgram(made)).toEqual([]);
  const named = endlessLoops(made);
  // Whatever the loop is, a short wait in it is enough (9.8).
  const waiting = named.reduce(
    (p, { loop: l }) => applyEdits(p, [shortWait(p, l.id, 'Add a short wait')!]),
    made,
  );
  expect(validateProgram(waiting)).toEqual([]);
  expect(endlessLoops(waiting)).toEqual([]);
  if (named.length > 0) expect(stopsFor(waiting)).toBe(false);
  return { named: named.length, stops: stopsFor(made) };
}
const stopsFor = (made: Program) =>
  [false, true].some((isAbove) =>
    [false, true].some((isBelow) => plays(made, { isAbove, isBelow }) === 'infinite_loop'),
  );

describe('a loop that would stop the film', () => {
  const NAMED = { named: 1, stops: true };
  const count = () => variable('n', num(0));
  const done = () => variable('done', bool(false), BOOLEAN);

  it('has nothing in it, or nothing that takes time', () => {
    expect(look([loop(bool(true))])).toEqual(NAMED);
    expect(look([loop(bool(true), say(0))])).toEqual(NAMED);
    expect(look([loop(bool(true), { ...say(), enabled: false })])).toEqual(NAMED);
    expect(look([loop(bool(true), { id: id(), kind: 'comment', text: 'Wait' })])).toEqual(NAMED);
    expect(look([loop(above())])).toEqual(NAMED);
  });

  it('takes time only when a test says so, as in an Alice world that watches for a touch', () => {
    expect(look([loop(bool(true), when(above(), [say()]))])).toEqual(NAMED);
    expect(look([loop(bool(true), when(above(), [say()]), when(below(), [say()]))])).toEqual(NAMED);
    expect(look([loop(bool(true), loop(above(), say()))])).toEqual(NAMED);
    const d = done();
    expect(look([d, loop(not(read(d)), when(above(), [say(), give(d, bool(true))]))])).toEqual(
      NAMED,
    );
    const near = variable('near', above(), BOOLEAN);
    expect(look([loop(bool(true), near, when(read(near), [say()]))])).toEqual(NAMED);
  });

  it('starts a block of the learner’s that takes no time, or can be over before it does', () => {
    const quick = method('quick', say(0));
    expect(look([loop(bool(true), start(quick))], [quick])).toEqual(NAMED);
    const early = method('early', when(above(), [leave()]), say());
    expect(look([loop(bool(true), start(early))], [early])).toEqual(NAMED);
  });

  it('is said in plain words, with where it is and what to do', () => {
    const [always, whileAbove] = [loop(bool(true)), loop(above())];
    expect(loopGaps(program([always, whileAbove]))).toEqual([
      {
        kind: 'block',
        what: 'a while loop',
        where: 'Scene1.script',
        why: 'It can go round without taking any time. Alice allows that, but StoryStage stops the film there. Put a short wait inside it.',
        loop: always.id,
      },
      {
        kind: 'block',
        what: 'a while loop',
        where: 'Scene1.script',
        why: 'Once it starts, it can go round without taking any time. Alice allows that, but StoryStage stops the film there. Put a short wait inside it.',
        loop: whileAbove.id,
      },
    ]);
  });

  it('isn’t one that takes time, or ends', () => {
    const FINE = { named: 0, stops: false };
    expect(look([loop(bool(true), say())])).toEqual(FINE);
    expect(look([loop(bool(false))])).toEqual(FINE);
    expect(look([loop(bool(true), when(above(), [say()], [say(0.1)]))])).toEqual(FINE);
    expect(look([loop(bool(true), when(above(), [say()], [leave()]))])).toEqual(FINE);
    // Between them, these two always take time.
    expect(look([loop(bool(true), when(above(), [say()]), when(not(above()), [say()]))])).toEqual(
      FINE,
    );
    const n = count();
    expect(look([n, loop(less(read(n), num(5)), oneMore(n))])).toEqual(FINE);
    const m = count();
    expect(look([m, loop(bool(true), oneMore(m), when(less(num(5), read(m)), [leave()]))])).toEqual(
      FINE,
    );
    // Nothing changes this one, so it's always the way that takes time.
    const on = variable('on', bool(true), BOOLEAN);
    expect(look([on, loop(bool(true), when(read(on), [say()]))])).toEqual(FINE);
    const slow = method('slow', say());
    expect(look([loop(bool(true), start(slow))], [slow])).toEqual(FINE);
    const late = method('late', when(above(), [say(), leave()]), say());
    expect(look([loop(bool(true), start(late))], [late])).toEqual(FINE);
  });

  it('isn’t one that’s switched off', () => {
    expect(look([{ ...loop(bool(true)), enabled: false }])).toEqual({ named: 0, stops: false });
  });

  it('isn’t one that waits for the viewer’s answer, or may get another by chance', () => {
    const ask = (name: string) => less(asks(name), num(3));
    expect(endlessLoops(program([loop(ask('getIntegerFromUser'))]))).toEqual([]);
    expect(endlessLoops(program([loop(ask('getRandomWholeNumber'))]))).toEqual([]);
    const dice: Expression = {
      ...{ id: id(), kind: 'randomNumber', gives: 'WholeNumber' },
      ...{ from: num(1), to: num(6) },
    };
    expect(endlessLoops(program([loop(less(dice, num(3)))]))).toEqual([]);
  });
});

describe('a short wait (9.8)', () => {
  const LABEL = 'Add a short wait';

  it('goes last in the loop, for the scene to do, and nothing else changes', () => {
    const greet = when(above(), [say()]);
    const watch = loop(bool(true), greet);
    const made = program([say(), watch]);
    const edit = shortWait(made, watch.id, LABEL)!;
    expect(edit).toMatchObject({ kind: 'insert', label: LABEL, parent: watch.id, index: 1 });
    const after = applyEdits(made, [edit]);
    expect(checkProgram(after)).toEqual(checkProgram(made));
    const [first, second] = after.types[0]!.methods[0]!.body;
    expect(first).toEqual(made.types[0]!.methods[0]!.body[0]);
    expect(second).toMatchObject({
      id: watch.id,
      body: [
        greet,
        {
          kind: 'call',
          target: { kind: 'this' },
          callee: { kind: 'story', name: 'delay' },
          args: { duration: { kind: 'number', value: SHORT_WAIT } },
        },
      ],
    });
  });

  it('is for that loop only, and only while it would stop the film', () => {
    const [one, two] = [loop(bool(true)), loop(bool(true))];
    const made = program([one, two]);
    expect([...loopsToMend(made)]).toEqual([one.id, two.id]);
    const after = applyEdits(made, [shortWait(made, one.id, LABEL)!]);
    expect([...loopsToMend(after)]).toEqual([two.id]);
    expect(endlessLoops(after).map((f) => f.loop.id)).toEqual([two.id]);
    // Pressed again, or the learner has put something in it or taken it out.
    expect(shortWait(after, one.id, LABEL)).toBeNull();
    const fine = loop(bool(true), say());
    expect(shortWait(program([fine]), fine.id, LABEL)).toBeNull();
    expect(shortWait(program([]), one.id, LABEL)).toBeNull();
  });
});

describe('a big program', () => {
  /** Runs it, and says how long it took in milliseconds. */
  const timed = (made: Program, most?: number) => {
    const before = performance.now();
    const found = endlessLoops(made, most).length;
    return { found, took: performance.now() - before };
  };
  /** Each block of the learner's starts the next one twice, and the last has `end` in it. */
  const chain = (levels: number, end: Statement[]) => {
    const methods = [method('last', ...end)];
    for (let n = 1; n < levels; n++)
      methods.unshift(method(`step${n}`, start(methods[0]!), start(methods[0]!)));
    return methods;
  };

  it('looks at each of the learner’s blocks once, however they start one another', () => {
    const quick = chain(30, [when(above(), [say()])]);
    const first = timed(program([loop(bool(true), start(quick[0]!))], quick));
    expect(first.found).toBe(1);
    expect(first.took).toBeLessThan(500);
    const slow = chain(30, [say()]);
    expect(timed(program([loop(bool(true), start(slow[0]!))], slow)).found).toBe(0);
  });

  it('leaves blocks that start each other in a circle to Rehearse, at once', () => {
    const ring = Array.from({ length: 30 }, (_, n) => method(`ring${n}`));
    const round = ring.map((m, n) => ({
      ...m,
      body: [
        when(above(), [start(ring[(n + 1) % 30]!)]),
        when(below(), [start(ring[(n + 7) % 30]!)]),
      ],
    }));
    const { found, took } = timed(program([loop(bool(true), start(round[0]!))], round));
    expect(found).toBe(0);
    expect(took).toBeLessThan(500);
  });

  it('can’t overflow on a very long chain, nor work for ever', () => {
    const long = chain(5000, [when(above(), [say()])]);
    const made = program([loop(bool(true)), loop(bool(true), start(long[0]!))], long);
    expect(timed(made).found).toBe(2);
    // At its limit it says what it has found so far, and nothing else.
    expect(timed(made, 100).found).toBe(0);
    const many = Array.from({ length: 400 }, () => loop(bool(true), start(long[0]!)));
    const { found, took } = timed(program(many, long));
    expect(found).toBeLessThan(400);
    expect(took).toBeLessThan(5000);
  });
});

it('knows every block with no “how long” that’s over at once', () => {
  // A new block without a duration fails this until somebody decides which it is.
  const OWN_PACE = [
    'delay playAudio goToScene makeEffect playAnimation walkTo runTo sitOn standUp lieDown fall',
    'touch reachFor pickUp putDown enterFrom exitTo doMove gesture showExpression lookAt',
  ].flatMap((names) => names.split(' '));
  const without = ENTRIES.filter(
    (e) => e.kind === 'procedure' && !(e.details as readonly string[]).includes('duration'),
  ).map((e) => e.name);
  expect(new Set(without)).toEqual(new Set([...AT_ONCE, ...OWN_PACE]));
});
