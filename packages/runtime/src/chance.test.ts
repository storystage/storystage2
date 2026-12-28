/** Chance on no object (spec 22, section 7.3; spec 18, section 3.3): what each random block gives. */
import {
  nodeId,
  type Expression,
  type ListenerDecl,
  type NodeId,
  type Program,
  type Statement,
} from '@storystage/ast';
import { IDENTITY, STORY_LIBRARY, micros, objectId, type StageEvent } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import type { ChanceSeed } from './chance.ts';
import { RUNTIME_PROTOCOL, inMemoryPorts, type FromRuntime, type ToRuntime } from './messages.ts';
import { serve } from './serve.ts';

let counter = 0;
const id = (): NodeId => nodeId(`c${(counter++).toString(36).padStart(5, '0')}`);
const CAT = nodeId('catfld');
const FOX = nodeId('foxfld');
const LUCK = nodeId('luckfl');
const MAIN = nodeId('mainmt');
const HELPER = nodeId('helper');

const self = (): Expression => ({ id: id(), kind: 'this' });
const the = (field: NodeId): Expression => ({ id: id(), kind: 'fieldRef', target: self(), field });
const text = (value: string): Expression => ({ id: id(), kind: 'text', value });
const num = (value: number): Expression => ({ id: id(), kind: 'number', value });
const random = (from: number, to: number, gives: 'WholeNumber' | 'Number' = 'WholeNumber') =>
  ({ id: id(), kind: 'randomNumber', gives, from: num(from), to: num(to) }) as const;
const item = (...values: string[]): Expression => ({
  id: id(),
  kind: 'randomItem',
  list: {
    id: id(),
    kind: 'arrayOf',
    of: { kind: 'story', name: 'Text' },
    items: values.map(text),
  },
});
/** "a: 5", a second long. */
const say = (name: string, value: Expression, who = CAT): Statement => ({
  id: id(),
  kind: 'call',
  target: the(who),
  callee: { kind: 'story', name: 'say' },
  args: { text: { id: id(), kind: 'join', left: text(`${name}: `), right: value } },
  details: {},
});
const count = (times: number, ...body: Statement[]): Statement => ({
  id: id(),
  kind: 'count',
  times: { id: id(), kind: 'wholeNumber', value: times },
  body,
});
const together = (...body: Statement[]): Statement => ({ id: id(), kind: 'doTogether', body });
const inOrder = (...body: Statement[]): Statement => ({ id: id(), kind: 'doInOrder', body });
const help = (): Statement => ({
  id: id(),
  kind: 'call',
  target: self(),
  callee: { kind: 'user', method: HELPER },
  args: {},
  details: {},
});
const clicked = (...body: Statement[]): ListenerDecl => ({
  id: id(),
  kind: 'listener',
  event: 'clickOnObject',
  args: {},
  details: {
    multipleEventPolicy: {
      id: id(),
      kind: 'enum',
      type: 'MultipleEventPolicy',
      value: 'combine',
    },
  },
  params: [],
  body,
});

const program = (
  body: readonly Statement[],
  { listeners = [] as ListenerDecl[], helper = [] as Statement[], luck = random(1, 1e6) } = {},
): Program => ({
  schemaVersion: '1.1.0',
  types: [
    {
      id: nodeId('scenet'),
      kind: 'type',
      name: 'Scene1',
      extends: { kind: 'story', name: 'Scene' },
      fields: [
        ...[CAT, FOX].map((field) => ({
          id: field,
          kind: 'field' as const,
          name: field === CAT ? 'cat' : 'fox',
          type: { kind: 'story', name: 'Quadruped' } as const,
          initial: null,
        })),
        {
          id: LUCK,
          kind: 'field',
          name: 'luck',
          type: { kind: 'story', name: 'WholeNumber' },
          initial: luck,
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

type Events = Readonly<Record<number, readonly StageEvent[]>>;

/** Everything said, by its name, in order; or the error it stopped at. */
async function run(
  p: Program,
  { chance = { seed: 1, visit: 1 } as ChanceSeed, events = {} as Events, seconds = 8 } = {},
) {
  const { main, worker } = inMemoryPorts();
  const heard: FromRuntime[] = [];
  main.listen((m) => heard.push(m));
  serve(worker, STORY_LIBRARY, { now: () => 0, every: () => () => undefined });
  const send = async (m: ToRuntime) => {
    main.post(m);
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };
  const model = (name: string) => ({
    id: objectId(name),
    name,
    model: `storystage/${name}`,
    transform: IDENTITY,
    scale: { x: 1, y: 1, z: 1 },
  });
  await send({
    type: 'load',
    protocol: RUNTIME_PROTOCOL,
    program: p,
    scene: { objects: [model('cat'), model('fox')] } as never,
    entry: MAIN,
    seed: 1,
    disabled: [],
    scenes: ['s1'],
    chance,
  });
  await send({ type: 'start', mode: { kind: 'fixed' } });
  for (let t = 0; t <= seconds; t += 0.5) {
    await send({ type: 'advance', until: micros(t) });
    for (const event of events[t] ?? []) await send({ type: 'event', event });
  }
  const said: Record<string, string[]> = {};
  for (const m of heard)
    if (m.type === 'commands')
      for (const c of m.commands)
        if (c.kind === 'say') {
          const [name, value] = c.text.split(': ') as [string, string];
          (said[name] ??= []).push(value);
        }
  const error = heard.find((m) => m.type === 'error');
  return { said, error: error?.type === 'error' ? error.error : null };
}

const BIG = 1_000_000;
const big = () => random(1, BIG);

describe('what each gives', () => {
  it('a whole number, with both ends, either way round', async () => {
    const a = random(1, 3);
    const p = program([count(200, say('up', a), { ...say('down', random(3, 1)) })]);
    const { said } = await run(p, { seconds: 400 });
    for (const all of [said.up!, said.down!]) {
      expect(all).toHaveLength(200);
      expect([...new Set(all)].sort()).toEqual(['1', '2', '3']);
      // About a third each.
      for (const n of ['1', '2', '3'])
        expect(all.filter((v) => v === n).length).toBeGreaterThan(40);
    }
  });

  it('a number with decimals, between the two', async () => {
    const { said } = await run(program([count(20, say('n', random(-1, 1, 'Number')))]), {
      seconds: 20,
    });
    const all = said.n!.map(Number);
    expect(all.every((n) => n >= -1 && n <= 1)).toBe(true);
    expect(all.some((n) => !Number.isInteger(n))).toBe(true);
    expect(new Set(all).size).toBe(20);
  });

  it('one thing from a list', async () => {
    const { said } = await run(program([count(40, say('n', item('a', 'b', 'c')))]), {
      seconds: 40,
    });
    expect([...new Set(said.n)].sort()).toEqual(['a', 'b', 'c']);
  });

  it('stops at an empty list, and at ends that aren’t whole', async () => {
    for (const value of [item(), random(0.5, 2), random(-1e308, 1e308, 'Number')]) {
      const { error } = await run(program([say('n', value)]));
      expect(error).toMatchObject({ code: 'bad_value', node: value.id });
    }
  });
});

describe('each block’s own line of numbers', () => {
  it('is the same every run, and other for another seed or another visit', async () => {
    const p = program([count(3, say('n', big()))]);
    const n = async (seed: number, visit: number) =>
      (await run(p, { chance: { seed, visit } })).said.n!;
    const first = await n(1, 1);
    expect(new Set(first).size).toBe(3);
    expect(await n(1, 1)).toEqual(first);
    expect(await n(2, 1)).not.toEqual(first);
    expect(await n(1, 2)).not.toEqual(first);
  });

  it('isn’t changed by another random block, which has its own', async () => {
    const mine = say('mine', big());
    const alone = await run(program([count(3, mine)]));
    const both = await run(program([count(3, say('copy', big()), mine)]));
    expect(both.said.mine).toEqual(alone.said.mine);
    expect(both.said.copy).not.toEqual(alone.said.mine);
  });

  it('carries on through a “do together” in a loop, and differs in each of its places', async () => {
    const p = program([count(3, together(help(), help()))], {
      helper: [say('n', big())],
    });
    const { said } = await run(p);
    expect(said.n).toHaveLength(6);
    expect(new Set(said.n).size).toBe(6);
  });

  it('isn’t changed by which strand comes first', async () => {
    const wait = say('wait', text(''), FOX);
    const a = inOrder(say('a', big()), say('a', big()));
    const b = inOrder(say('b', big()));
    const both = together(a, b);
    const { said } = await run(program([both]));
    const later = await run(program([{ ...both, body: [inOrder(wait, a), b] } as Statement]));
    // The same place in the same block, though everything in it starts later.
    expect(later.said.a).toEqual(said.a);
    expect(later.said.b).toEqual(said.b);
  });

  it('goes by who an event is for and how often, not by when', async () => {
    const p = program([say('main', big()), say('main', big())], {
      listeners: [clicked(say('hit', big()))],
    });
    const click = (object: string): StageEvent => ({
      kind: 'click',
      object: objectId(object),
      x: 0,
      y: 0,
      at: 0,
    });
    const catFirst = await run(p, { events: { 0.5: [click('cat')], 1.5: [click('fox')] } });
    const foxFirst = await run(p, { events: { 1: [click('fox'), click('cat')] } });
    expect(catFirst.said.hit).toHaveLength(2);
    expect(foxFirst.said.hit).toEqual([...catFirst.said.hit!].reverse());
    expect(foxFirst.said.main).toEqual(catFirst.said.main);
    const twice = await run(p, { events: { 0.5: [click('cat')], 3: [click('cat')] } });
    expect(twice.said.hit![0]).toBe(catFirst.said.hit![0]);
    expect(twice.said.hit![1]).not.toBe(twice.said.hit![0]);
  });

  it('gives a variable the same start value, whichever strand reads it first', async () => {
    const luck = big();
    const a = say('a', the(LUCK));
    const b = say('b', the(LUCK));
    const one = await run(program([a, b], { luck }));
    const other = await run(program([together(b, a)], { luck }));
    expect(one.said.a).toEqual(one.said.b);
    expect(other.said).toEqual(one.said);
  });

  it('leaves the scene’s own block of before with the line it shares', async () => {
    const old = (): Expression => ({
      id: id(),
      kind: 'functionCall',
      target: self(),
      callee: { kind: 'story', name: 'getRandomWholeNumber' },
      args: { a: num(1), b: num(BIG) },
      details: {},
    });
    const block = say('old', old());
    const alone = await run(program([count(3, block)]));
    const beside = await run(program([count(3, say('new', big()), block)]), {
      chance: { seed: 5, visit: 3 },
    });
    expect(beside.said.old).toEqual(alone.said.old);
  });
});
