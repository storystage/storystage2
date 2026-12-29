/** Questions to the viewer (spec 18, section 3.2; spec 22, section 7): what the worker does. */
import {
  nodeId,
  type Expression,
  type ListenerDecl,
  type NodeId,
  type Program,
  type Statement,
} from '@storystage/ast';
import { IDENTITY, STORY_LIBRARY, micros } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import {
  RUNTIME_PROTOCOL,
  inMemoryPorts,
  type FromRuntime,
  type RunMode,
  type ToRuntime,
} from './messages.ts';
import { emptyAnswer, fitsQuestion, type Answer, type Question } from './questions.ts';
import { serve, type Timers } from './serve.ts';

let counter = 0;
const id = (): NodeId => nodeId(`q${(counter++).toString(36).padStart(5, '0')}`);
const CAT = nodeId('catfld');
const MAIN = nodeId('mainmt');
const SCORE = nodeId('scorev');

const self = (): Expression => ({ id: id(), kind: 'this' });
const cat = (): Expression => ({ id: id(), kind: 'fieldRef', target: self(), field: CAT });
const text = (value: string): Expression => ({ id: id(), kind: 'text', value });
const num = (value: number): Expression => ({ id: id(), kind: 'number', value });
const texts = (...values: string[]): Expression => ({
  id: id(),
  kind: 'arrayOf',
  of: { kind: 'story', name: 'Text' },
  items: values.map(text),
});
const join = (left: Expression, right: Expression): Expression => ({
  id: id(),
  kind: 'join',
  left,
  right,
});
const ask = (name: string, message = 'Well?', choices?: Expression): Expression => ({
  id: id(),
  kind: 'functionCall',
  target: cat(),
  callee: { kind: 'story', name },
  args: { message: text(message), ...(choices ? { choices } : {}) },
  details: {},
});
const askWords = (message?: string) => ask('getStringFromUser', message);
const say = (words: Expression | string, seconds = 1): Statement => ({
  id: id(),
  kind: 'call',
  target: cat(),
  callee: { kind: 'story', name: 'say' },
  args: { text: typeof words === 'string' ? text(words) : words },
  details: { duration: num(seconds) },
});
/** Says what the viewer answered. */
const sayAnswer = (question: Expression) => say(join(text('> '), question));
const together = (...body: Statement[]): Statement => ({ id: id(), kind: 'doTogether', body });
const loopUntil = (question: Expression, right: string, ...body: Statement[]): Statement => ({
  id: id(),
  kind: 'while',
  condition: { id: id(), kind: 'compare', op: 'notEqual', left: question, right: text(right) },
  body,
});
const count = (times: number, ...body: Statement[]): Statement => ({
  id: id(),
  kind: 'count',
  times: { id: id(), kind: 'wholeNumber', value: times },
  body,
});
const timer = (seconds: number, ...body: Statement[]): ListenerDecl => ({
  id: id(),
  kind: 'listener',
  event: 'timer',
  args: { seconds: num(seconds) },
  details: {},
  params: [],
  body,
});

const program = (
  body: readonly Statement[],
  listeners: readonly ListenerDecl[] = [],
  helper: readonly Statement[] = [],
): Program => ({
  schemaVersion: '1.1.0',
  variables: [
    {
      id: SCORE,
      kind: 'field',
      name: 'score',
      type: { kind: 'story', name: 'WholeNumber' },
      initial: { id: nodeId('scorei'), kind: 'wholeNumber', value: 0 },
    },
  ],
  types: [
    {
      id: nodeId('scenet'),
      kind: 'type',
      name: 'Scene1',
      extends: { kind: 'story', name: 'Scene' },
      fields: [
        {
          id: CAT,
          kind: 'field',
          name: 'cat',
          type: { kind: 'story', name: 'Quadruped' },
          initial: null,
        },
      ],
      methods: [
        { id: MAIN, kind: 'method', name: 'myFirstMethod', returns: null, params: [], body },
        { id: HELPER, kind: 'method', name: 'helper', returns: null, params: [], body: helper },
      ],
      listeners,
    },
  ],
});
const HELPER = nodeId('helper');
const help = (): Statement => ({
  id: id(),
  kind: 'call',
  target: self(),
  callee: { kind: 'user', method: HELPER },
  args: {},
  details: {},
});

/** A worker with a program loaded and started. `there`: somebody can answer. */
async function worker(
  p: Program,
  { there = true, mode = { kind: 'fixed' } as RunMode, before = [] as ToRuntime[] } = {},
) {
  const { main, worker: port } = inMemoryPorts();
  const heard: FromRuntime[] = [];
  main.listen((m) => heard.push(m));
  let now = 0;
  let tick: () => void = () => undefined;
  const timers: Timers = {
    now: () => now,
    every: (f) => {
      tick = f;
      return () => (tick = () => undefined);
    },
  };
  serve(port, STORY_LIBRARY, timers);
  const send = async (...messages: ToRuntime[]) => {
    for (const m of messages) main.post(m);
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };
  const load: ToRuntime = {
    type: 'load',
    protocol: RUNTIME_PROTOCOL,
    program: p,
    scene: {
      objects: [
        {
          id: 'cat' as never,
          name: 'cat',
          model: 'storystage/Cat/tabby',
          transform: IDENTITY,
          scale: { x: 1, y: 1, z: 1 },
        } as never,
      ],
    } as never,
    entry: MAIN,
    seed: 1,
    disabled: [],
    scenes: ['s1'],
  };
  if (there) await send({ type: 'viewer', there: true });
  await send(...before, load, { type: 'start', mode });
  const of = <T extends FromRuntime['type']>(type: T) =>
    heard.filter((m): m is FromRuntime & { type: T } => m.type === type);
  return {
    heard,
    send,
    of,
    load,
    to: (seconds: number) => send({ type: 'advance', until: micros(seconds) }),
    reply: (value: unknown, which = of('question').at(-1)!.id) =>
      send({ type: 'reply', id: which, value: value as Answer }),
    clock: async (ms: number) => {
      now = ms;
      tick();
      await send();
    },
    /** What's been said, each with the second it starts at. */
    said: () =>
      of('commands').flatMap((m) =>
        m.commands.flatMap((c) => (c.kind === 'say' ? [`${c.start / 1e6}:${c.text}`] : [])),
      ),
    questions: () => of('question').map((m) => `${m.at / 1e6}:${m.question.message}`),
    errors: () => of('error').map((m) => m.error.code),
  };
}

describe('a question to the viewer', () => {
  it('stops the program, and scene time, until it’s answered', async () => {
    const w = await worker(
      program([say('Hello.'), sayAnswer(askWords('Your name?')), say('Bye.')]),
    );
    await w.to(0.5);
    expect(w.questions()).toEqual([]);
    await w.to(3);
    expect(w.of('question')).toMatchObject([
      { question: { kind: 'words', message: 'Your name?', choices: [] }, at: micros(1) },
    ]);
    // Everything before it has been sent, and it says so by the moment before.
    expect(w.said()).toEqual(['0:Hello.']);
    expect(w.of('commands').at(-1)!.until).toBe(micros(1) - 1);
    // Asked to go on, it doesn't.
    await w.to(5);
    expect(w.said()).toEqual(['0:Hello.']);
    await w.reply('Ada');
    await w.to(5);
    expect(w.said()).toEqual(['0:Hello.', '1:> Ada', '2:Bye.']);
    expect(w.of('finished')).toMatchObject([{ done: micros(3) }]);
  });

  it('holds everything else in the scene too: other strands and timers', async () => {
    const other = [say('one'), say('two'), say('three')];
    const p = program(
      [together(sayAnswer(askWords()), { id: id(), kind: 'doInOrder', body: other })],
      [timer(1.5, say('tick', 0.1))],
    );
    const w = await worker(p);
    await w.to(10);
    // The question comes first at that moment, so nothing else has started.
    expect(w.said()).toEqual([]);
    await w.reply('go');
    await w.to(2.9);
    expect(w.said().sort()).toEqual(['0:> go', '0:one', '1.5:tick', '1:two', '2:three']);
  });

  it('sends film variables set before it first', async () => {
    const set: Statement = {
      id: id(),
      kind: 'assign',
      target: { id: id(), kind: 'filmRef', field: SCORE },
      value: { id: id(), kind: 'wholeNumber', value: 5 },
    };
    const w = await worker(program([set, sayAnswer(askWords())]));
    await w.to(1);
    const types = w.heard.map((m) => m.type);
    expect(types).toContain('variables');
    expect(types.indexOf('variables')).toBeLessThan(types.indexOf('question'));
  });

  it.each<[string, Question['kind'], unknown, string]>([
    ['getBooleanFromUser', 'yesOrNo', true, 'true'],
    ['getStringFromUser', 'words', '', ''],
    ['getDoubleFromUser', 'number', 2.5, '2.5'],
    ['getIntegerFromUser', 'wholeNumber', -3, '-3'],
  ])('%s asks for %s', async (name, kind, value, words) => {
    const w = await worker(program([sayAnswer(ask(name))]));
    await w.to(1);
    expect(w.of('question')[0]!.question.kind).toBe(kind);
    await w.reply(value);
    await w.to(1);
    expect(w.said()).toEqual([`0:> ${words}`]);
  });

  it('gives a choice’s own words, and shows a repeated one once', async () => {
    const doors = texts('the left door', 'the right door', 'the left door');
    const w = await worker(program([sayAnswer(ask('getChoiceFromUser', 'Which?', doors))]));
    await w.to(1);
    expect(w.of('question')[0]!.question).toEqual({
      kind: 'choice',
      message: 'Which?',
      choices: ['the left door', 'the right door'],
    });
    await w.reply('the right door');
    await w.to(1);
    expect(w.said()).toEqual(['0:> the right door']);
  });

  it.each([
    ['no choices', [], 'bad_choices'],
    ['an empty choice', ['left', ' '], 'bad_choices'],
    ['an empty choice alone', [''], 'bad_choices'],
    ['seven choices', [...'abcdefg'], 'many_choices'],
    ['too long a choice', ['left', 'x'.repeat(41)], 'long_choice'],
  ])('stops the film for a list with %s, whoever is there', async (_, words, code) => {
    const choices = texts(...words);
    for (const there of [true, false]) {
      const w = await worker(program([sayAnswer(ask('getChoiceFromUser', 'Which?', choices))]), {
        there,
      });
      await w.to(1);
      expect(w.errors()).toEqual([code]);
      expect(w.of('question')).toEqual([]);
    }
  });

  it('shows a choice that reads the same as an earlier one once, and one choice alone', async () => {
    for (const [words, shown] of [
      [
        ['Left', 'Right', 'left', 'Right'],
        ['Left', 'Right'],
      ],
      [['Go', 'go'], ['Go']],
      [[...'abcdefA'], [...'abcdef']],
    ] as const) {
      const w = await worker(
        program([sayAnswer(ask('getChoiceFromUser', 'Which?', texts(...words)))]),
      );
      await w.to(1);
      expect(w.of('question')[0]!.question.choices).toEqual(shown);
    }
  });

  it('ignores an answer that doesn’t fit, or to another question', async () => {
    const w = await worker(program([sayAnswer(ask('getIntegerFromUser'))]));
    await w.to(1);
    const { id: asked } = w.of('question')[0]!;
    for (const value of [1.5, Infinity, '3', true, null]) await w.reply(value);
    await w.reply(3, asked + 1);
    await w.to(1);
    expect(w.said()).toEqual([]);
    expect(w.errors()).toEqual([]);
    await w.reply(3);
    // The same answer again is nobody's.
    await w.reply(4, asked);
    await w.to(1);
    expect(w.said()).toEqual(['0:> 3']);
  });

  it('asks two at one moment one after the other', async () => {
    const w = await worker(
      program([together(sayAnswer(askWords('First?')), sayAnswer(askWords('Second?')))]),
    );
    await w.to(2);
    expect(w.questions()).toEqual(['0:First?']);
    await w.reply('a');
    await w.to(2);
    expect(w.questions()).toEqual(['0:First?', '0:Second?']);
    expect(w.of('question')[0]!.id).not.toBe(w.of('question')[1]!.id);
    await w.reply('b');
    await w.to(2);
    expect(w.said()).toEqual(['0:> a', '0:> b']);
  });

  it('asks again as often as a loop does, with no time passing', async () => {
    const w = await worker(
      program([loopUntil(askWords('Capital of France?'), 'Paris'), say('Yes!')]),
    );
    await w.to(1);
    for (const guess of ['Rome', 'Lyon', '']) {
      await w.reply(guess);
      await w.to(1);
    }
    expect(w.of('question')).toHaveLength(4);
    await w.reply('Paris');
    await w.to(1);
    expect(w.said()).toEqual(['0:Yes!']);
  });

  it('lets a stop or a new scene through, and drops the question', async () => {
    const p = program([sayAnswer(askWords())]);
    const w = await worker(p);
    await w.to(1);
    await w.send({ type: 'stop' });
    expect(w.of('stopped')).toHaveLength(1);
    await w.reply('too late');
    await w.send(w.load, { type: 'start', mode: { kind: 'fixed' } });
    await w.to(1);
    expect(w.of('question')).toHaveLength(2);
    await w.reply('in time');
    await w.to(1);
    expect(w.said()).toEqual(['0:> in time']);
    expect(w.errors()).toEqual([]);
  });

  it('holds live scene time as well, however long the answer takes', async () => {
    const w = await worker(program([say('Hello.'), sayAnswer(askWords()), say('Bye.')]), {
      mode: { kind: 'live', t0: 0, lookahead: micros(0.1), speed: 1 },
    });
    await w.clock(950);
    expect(w.of('question')).toHaveLength(1);
    await w.clock(20_000);
    await w.reply('Ada');
    await w.clock(20_016);
    expect(w.said()).toEqual(['0:Hello.', '1:> Ada']);
    await w.clock(20_850);
    expect(w.said()).toHaveLength(2);
    await w.clock(20_950);
    expect(w.said()).toEqual(['0:Hello.', '1:> Ada', '2:Bye.']);
  });
});

describe('a question when nobody can answer', () => {
  const alone = { there: false };

  it('gets its empty answer at once', async () => {
    const all = [
      'getBooleanFromUser',
      'getStringFromUser',
      'getDoubleFromUser',
      'getIntegerFromUser',
    ].map((name) => sayAnswer(ask(name)));
    const choice = sayAnswer(ask('getChoiceFromUser', 'Which?', texts('left', 'right')));
    const w = await worker(program([...all, choice]), alone);
    await w.to(5);
    expect(w.of('question')).toEqual([]);
    expect(w.said()).toEqual(['0:> false', '1:> ', '2:> 0', '3:> 0', '4:> ']);
  });

  it('is asked once by a “while” loop, then waits there for good, and the scene is done', async () => {
    const quiz = loopUntil(askWords(), 'Paris', say('Try again.'));
    const w = await worker(program([quiz, say('Never said.')]), alone);
    await w.to(20);
    expect(w.said()).toEqual(['0:Try again.']);
    expect(w.of('finished')).toMatchObject([{ done: micros(1) }]);
    expect(w.errors()).toEqual([]);
  });

  it('waits so in a method the loop calls, and in what a loop starts together', async () => {
    const forEver = (...body: Statement[]): Statement => ({
      id: id(),
      kind: 'while',
      condition: { id: id(), kind: 'boolean', value: true },
      body,
    });
    const helper = [sayAnswer(askWords())];
    for (const p of [
      program([forEver(help())], [], helper),
      program([forEver(together(sayAnswer(askWords()), say('and')))]),
      program([forEver(count(1, forEver(...helper)))]),
    ]) {
      const w = await worker(p, alone);
      await w.to(20);
      expect(w.said().filter((s) => s.includes('>'))).toEqual(['0:> ']);
      expect(w.of('finished')).toHaveLength(1);
      expect(w.errors()).toEqual([]);
    }
  });

  it('goes on in a “count” loop, and when a loop is started afresh', async () => {
    const w = await worker(program([count(3, sayAnswer(askWords()))]), alone);
    await w.to(5);
    expect(w.said()).toHaveLength(3);
    // The inner loop asks once each time the outer one starts it.
    const inner = (): Statement => loopUntil(askWords(), '');
    const again = await worker(program([count(3, inner(), say('round'))]), alone);
    await again.to(5);
    expect(again.said()).toEqual(['0:round', '1:round', '2:round']);
  });

  it('finishes the scene’s own method only once all it started has ended or waits so', async () => {
    const quiz = loopUntil(askWords(), 'Paris', say('Again.'));
    const w = await worker(program([together(quiz, count(4, say('walk')))]), alone);
    await w.to(3.5);
    expect(w.of('finished')).toEqual([]);
    await w.to(6);
    expect(w.of('finished')).toMatchObject([{ done: micros(4) }]);
  });

  it('isn’t finished while something else will still go on', async () => {
    const asks = together(sayAnswer(askWords()), say('and'));
    const w = await worker(program([asks, say('last')]), alone);
    await w.to(1.5);
    expect(w.of('finished')).toEqual([]);
    await w.to(3);
    expect(w.of('finished')).toMatchObject([{ done: micros(2) }]);
  });

  it('is asked from a block on, for Rehearse to here', async () => {
    const here = sayAnswer(askWords('Second?'));
    const p = program([sayAnswer(askWords('First?')), here, sayAnswer(askWords('Third?'))]);
    const w = await worker(p, {
      there: false,
      before: [{ type: 'viewer', there: false, from: here.id }],
    });
    await w.to(5);
    expect(w.questions()).toEqual(['1:Second?']);
    await w.reply('b');
    await w.to(5);
    expect(w.questions()).toEqual(['1:Second?', '2:Third?']);
  });
});

describe('answers', () => {
  const question = (kind: Question['kind'], choices: string[] = []): Question => ({
    kind,
    message: '',
    choices,
  });

  it('fit their question', () => {
    expect(fitsQuestion(question('yesOrNo'), false)).toBe(true);
    expect(fitsQuestion(question('yesOrNo'), 0)).toBe(false);
    expect(fitsQuestion(question('number'), -0.5)).toBe(true);
    expect(fitsQuestion(question('number'), NaN)).toBe(false);
    expect(fitsQuestion(question('wholeNumber'), 2 ** 53)).toBe(false);
    expect(fitsQuestion(question('choice', ['a']), 'a')).toBe(true);
    expect(fitsQuestion(question('choice', ['a']), 'A')).toBe(false);
  });

  it('are no, nothing or 0 when empty', () => {
    const kinds = ['yesOrNo', 'words', 'number', 'wholeNumber', 'choice'] as const;
    expect(kinds.map(emptyAnswer)).toEqual([false, '', 0, 0, '']);
  });
});
