import {
  nodeId,
  type Args,
  type Expression,
  type FieldDecl,
  type ListenerDecl,
  type NodeId,
  type ParameterDecl,
  type Program,
  type Statement,
} from '@storystage/ast';
import {
  IDENTITY,
  STORY_LIBRARY,
  micros,
  objectId,
  type StageEvent,
  type StageQuery,
  type StageQueryResult,
} from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import {
  RUNTIME_PROTOCOL,
  inMemoryPorts,
  type FromRuntime,
  type RunMode,
  type ToRuntime,
} from './messages.ts';
import { serve, type Timers } from './serve.ts';
import type { StoryLibrary } from './story.ts';
import { objectName, valueText } from './values.ts';

let counter = 0;
const id = (): NodeId => nodeId(`s${(counter++).toString(36).padStart(5, '0')}`);

const field = (name: string): FieldDecl => ({
  id: nodeId(`${name}fld`.padEnd(6, 'x')),
  kind: 'field',
  name,
  type: { kind: 'story', name: 'Quadruped' },
  initial: null,
});
const CAT = field('cat');
const DOG = field('dog');

const self = (): Expression => ({ id: id(), kind: 'this' });
const of = (f: FieldDecl): Expression => ({
  id: id(),
  kind: 'fieldRef',
  target: self(),
  field: f.id,
});
const num = (value: number): Expression => ({ id: id(), kind: 'number', value });
const text = (value: string): Expression => ({ id: id(), kind: 'text', value });
const list = (...items: Expression[]): Expression => ({
  id: id(),
  kind: 'arrayOf',
  of: { kind: 'story', name: 'Thing' },
  items,
});
const ref = (p: { id: NodeId }): Expression => ({ id: id(), kind: 'variableRef', variable: p.id });

const say = (who: Expression, value: Expression, seconds = 1): Statement => ({
  id: id(),
  kind: 'call',
  target: who,
  callee: { kind: 'story', name: 'say' },
  args: { text: value },
  details: { duration: num(seconds) },
});

const param = (name: string): ParameterDecl => ({
  id: id(),
  kind: 'parameter',
  name,
  type: { kind: 'story', name: 'Thing' },
  default: null,
});

function listener(
  event: string,
  body: readonly Statement[],
  options: { args?: Args; details?: Args; params?: readonly ParameterDecl[] } = {},
): ListenerDecl {
  return {
    id: id(),
    kind: 'listener',
    event,
    args: options.args ?? {},
    details: options.details ?? {},
    params: options.params ?? [],
    body,
  };
}

const MAIN = nodeId('mainmt');

const program = (body: readonly Statement[], listeners: readonly ListenerDecl[] = []): Program => ({
  schemaVersion: '1.0.0',
  types: [
    {
      id: nodeId('scenet'),
      kind: 'type',
      name: 'Scene1',
      extends: { kind: 'story', name: 'Scene' },
      fields: [CAT, DOG],
      methods: [
        { id: MAIN, kind: 'method', name: 'myFirstMethod', returns: null, params: [], body },
      ],
      listeners,
    },
  ],
});

const library: StoryLibrary = {
  *say(call, context) {
    const duration = micros(call.details.duration as number);
    context.emit({
      kind: 'say',
      object: objectId(objectName(call.target)),
      duration,
      style: 'beginAndEndGently',
      text: valueText(call.args.text ?? null),
      bubble: 'say',
    });
    yield { kind: 'sleep', duration };
    return null;
  },
  *getDistanceTo(call, context) {
    const answer = (yield {
      kind: 'ask',
      query: {
        kind: 'distance',
        from: objectId(objectName(call.target)),
        to: objectId('dog'),
        at: context.now,
      },
    }) as StageQueryResult;
    return answer.value as number;
  },
  *move(call, context) {
    context.emit({
      kind: 'translate',
      object: objectId(objectName(call.target)),
      duration: 0,
      style: 'beginAndEndAbruptly',
      by: { x: 0, y: 0, z: call.args.amount as number },
      space: 'self',
    });
    yield { kind: 'sleep', duration: 0 };
    return null;
  },
  *turn() {
    yield { kind: 'sleep', duration: 0 };
    return null;
  },
};

/** The worker's side, with fake time, and what it has said. */
function worker(blocks: StoryLibrary = library) {
  const { main, worker: port } = inMemoryPorts();
  const heard: FromRuntime[] = [];
  main.listen((m) => heard.push(m));
  let now = 0;
  let tick: (() => void) | null = null;
  const timers: Timers = {
    now: () => now,
    every: (f) => {
      tick = f;
      return () => (tick = null);
    },
  };
  serve(port, blocks, timers);
  const settle = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };
  return {
    heard,
    send: async (m: ToRuntime) => {
      main.post(m);
      await settle();
    },
    settle,
    /** Moves the shared clock on and lets the worker's timer fire. */
    clock: async (ms: number) => {
      now = ms;
      tick?.();
      await settle();
    },
    ticking: () => tick !== null,
  };
}

/** The production's scenes, as the player hands them to `load`. */
const SCENES = ['s1', 's2'];

const load = (p: Program, disabled: readonly NodeId[] = []): ToRuntime => ({
  type: 'load',
  protocol: RUNTIME_PROTOCOL,
  program: p,
  scene: { backdrop: {}, objects: [], camera: { transform: IDENTITY }, markers: [] },
  entry: MAIN,
  seed: 1,
  disabled,
  scenes: SCENES,
});

const FIXED: RunMode = { kind: 'fixed' };

async function started(p: Program, mode: RunMode = FIXED, disabled: readonly NodeId[] = []) {
  const w = worker();
  await w.settle();
  await w.send(load(p, disabled));
  await w.send({ type: 'start', mode });
  return w;
}

const of_ = <T extends FromRuntime['type']>(heard: readonly FromRuntime[], type: T) =>
  heard.filter((m): m is Extract<FromRuntime, { type: T }> => m.type === type);

const said = (heard: readonly FromRuntime[]) =>
  of_(heard, 'commands').flatMap((m) =>
    m.commands.flatMap((c) =>
      c.kind === 'say' ? [`${c.start / 1_000_000}:${c.object} ${c.text}`] : [],
    ),
  );

const click = (object: string | null, at = 0): ToRuntime => ({
  type: 'event',
  event: { kind: 'click', object: object === null ? null : objectId(object), x: 0.5, y: 0.5, at },
});
const key = (k: string): ToRuntime => ({ type: 'event', event: { kind: 'key', key: k, at: 0 } });

describe('the protocol', () => {
  it('says ready first, then loaded', async () => {
    const w = worker();
    await w.settle();
    expect(w.heard[0]).toEqual({ type: 'ready', protocol: RUNTIME_PROTOCOL });
    await w.send(load(program([])));
    expect(w.heard[1]).toEqual({ type: 'loaded' });
  });

  it('refuses a program that is not valid, or a method that is not there', async () => {
    const w = worker();
    await w.send(load({ schemaVersion: '1.0.0', types: [{ kind: 'nonsense' }] } as never));
    expect(of_(w.heard, 'error')[0]?.error.code).toBe('protocol');
    const x = worker();
    await x.send({ ...load(program([])), entry: nodeId('nosuch') } as ToRuntime);
    expect(of_(x.heard, 'error')[0]?.error.code).toBe('protocol');
  });

  describe('a film from a newer StoryStage, which is only to watch (spec 01, section 7)', () => {
    const newer = (p: Program) => ({ ...p, schemaVersion: '99.0.0' });
    const run = async (p: Program) => {
      const w = await started(p);
      await w.send({ type: 'advance', until: micros(5) });
      return w.heard;
    };
    const wave = { id: id(), kind: 'wave', body: [say(of(CAT), text('Inside'))] } as never;

    it('plays with a field this version does not know', async () => {
      const marked = { ...say(of(CAT), text('Hello')), fromLater: { by: 'someone' } };
      const heard = await run(newer(program([marked])));
      expect(of_(heard, 'error')).toEqual([]);
      expect(said(heard)).toEqual(['0:cat Hello']);
      expect(of_(heard, 'finished')).toHaveLength(1);
    });

    it('still refuses that field in a film of this version, and a newer one that is damaged', async () => {
      const marked = { ...say(of(CAT), text('Hello')), fromLater: { by: 'someone' } };
      const damaged = { ...say(of(CAT), text('Hello')), args: 'none' } as never;
      for (const p of [program([marked]), newer(program([damaged]))]) {
        const w = worker();
        await w.send(load(p));
        expect(of_(w.heard, 'error')[0]?.error.code).toBe('protocol');
      }
    });

    it('stops at a block it does not know, and never passes over it', async () => {
      const heard = await run(
        newer(program([say(of(CAT), text('One')), wave, say(of(CAT), text('Two'))])),
      );
      expect(said(heard)).toEqual(['0:cat One']);
      expect(of_(heard, 'error')[0]?.error).toMatchObject({
        code: 'not_built',
        node: (wave as Statement).id,
        at: micros(1),
      });
    });

    it('passes over a block it does not know that is turned off', async () => {
      const off = { ...(wave as object), id: id(), enabled: false } as never;
      const heard = await run(newer(program([off, say(of(CAT), text('Two'))])));
      expect(of_(heard, 'error')).toEqual([]);
      expect(said(heard)).toEqual(['0:cat Two']);
    });

    it('stops at a value it does not know, even one with no id', async () => {
      const value = { kind: 'weather', of: 'today' } as never;
      const heard = await run(newer(program([say(of(CAT), value)])));
      expect(of_(heard, 'error')[0]?.error).toMatchObject({ code: 'not_built', node: null });
    });

    it.each([
      ['a choice', 'MoveDirection', 'sideways'],
      ['a list of choices', 'Weather', 'fog'],
    ])('stops at %s it does not know, before the stage gets it', async (_, type, value) => {
      const direction = { id: id(), kind: 'enum', type, value } as never;
      const move = {
        ...say(of(CAT), text('')),
        callee: { kind: 'story', name: 'move' },
        args: { direction, amount: num(1) },
      } as Statement;
      const heard = await run(newer(program([move])));
      expect(of_(heard, 'error')[0]?.error).toMatchObject({
        code: 'bad_value',
        node: (direction as Expression).id,
      });
      expect(of_(heard, 'commands').flatMap((m) => m.commands)).toEqual([]);
    });

    it('stops at a place it does not know for a value to go', async () => {
      const target = { id: id(), kind: 'cupboard' };
      const set = { id: id(), kind: 'assign', target, value: num(1) } as never;
      const heard = await run(newer(program([set])));
      expect(of_(heard, 'error')[0]?.error).toMatchObject({ code: 'not_built', node: target.id });
    });

    it('stops at an event it does not know, which would never come', async () => {
      const shaken = listener('deviceShaken', [say(of(CAT), text('Whoa'))]);
      const heard = await run(newer(program([], [shaken])));
      expect(of_(heard, 'error')[0]?.error).toMatchObject({ code: 'not_built', node: shaken.id });
    });
  });

  it("gives the blocks each sound's length from the load (decision 0076)", async () => {
    const seen: (Readonly<Record<string, number>> | undefined)[] = [];
    const blocks: StoryLibrary = {
      ...library,
      *playAudio(_call, context) {
        seen.push(context.sounds);
        yield { kind: 'sleep', duration: 0 };
        return null;
      },
    };
    const play: Statement = {
      id: id(),
      kind: 'call',
      target: of(CAT),
      callee: { kind: 'story', name: 'playAudio' },
      args: { audioSource: text('sn1') },
      details: {},
    };
    for (const sounds of [{ sn1: 1.5, 'kenney/impact/knock': 0.75 }, undefined]) {
      const w = worker(blocks);
      await w.settle();
      await w.send({ ...load(program([play])), ...(sounds ? { sounds } : {}) } as ToRuntime);
      await w.send({ type: 'start', mode: FIXED });
      await w.send({ type: 'advance', until: micros(1) });
    }
    expect(seen).toEqual([{ sn1: 1.5, 'kenney/impact/knock': 0.75 }, undefined]);
  });

  it('refuses sounds that are not a table of names and lengths', async () => {
    for (const sounds of [[1.5], 'sn1', null]) {
      const w = worker();
      await w.send({ ...load(program([])), sounds } as never);
      expect(of_(w.heard, 'error')[0]?.error.code).toBe('protocol');
    }
  });

  it('refuses start before load', async () => {
    const w = worker();
    await w.send({ type: 'start', mode: FIXED });
    expect(of_(w.heard, 'error')[0]?.error.code).toBe('protocol');
  });
});

describe('fixed-step mode', () => {
  it('runs only as far as asked, and always answers with commands', async () => {
    const w = await started(program([say(of(CAT), text('a')), say(of(CAT), text('b'))]));
    await w.send({ type: 'advance', until: 0 });
    expect(said(w.heard)).toEqual(['0:cat a']);
    await w.send({ type: 'advance', until: micros(0.5) });
    const commands = of_(w.heard, 'commands');
    expect(commands.at(-1)).toMatchObject({ commands: [], until: micros(0.5) });
    await w.send({ type: 'advance', until: micros(1) });
    expect(said(w.heard)).toEqual(['0:cat a', '1:cat b']);
  });

  it('says finished when the entry method ends, once', async () => {
    const w = await started(program([say(of(CAT), text('a'))]));
    await w.send({ type: 'advance', until: micros(1) });
    await w.send({ type: 'advance', until: micros(2) });
    expect(of_(w.heard, 'finished')).toEqual([
      { type: 'finished', at: micros(1), done: micros(1) },
    ]);
  });

  it('says exactly when it finished, inside a longer step', async () => {
    const w = await started(program([say(of(CAT), text('a'))]));
    await w.send({ type: 'advance', until: micros(0.9) });
    await w.send({ type: 'advance', until: micros(1.7) });
    expect(of_(w.heard, 'finished')).toEqual([
      { type: 'finished', at: micros(1.7), done: micros(1) },
    ]);
  });

  it('gives the same messages on every run', async () => {
    const p = program([say(of(CAT), text('a')), say(of(DOG), text('b'))]);
    const run = async () => {
      const w = await started(p);
      await w.send({ type: 'advance', until: micros(3) });
      return of_(w.heard, 'commands').map((m) => m.commands);
    };
    expect(await run()).toEqual(await run());
  });
});

describe('asking the stage', () => {
  const distance: Expression = {
    id: nodeId('distan'),
    kind: 'functionCall',
    target: of(CAT),
    callee: { kind: 'story', name: 'getDistanceTo' },
    args: {},
    details: {},
  };

  it('asks, waits, and goes on to the end of the advance', async () => {
    const w = await started(program([say(of(CAT), distance), say(of(CAT), text('b'))]));
    await w.send({ type: 'advance', until: micros(1) });
    const [ask] = of_(w.heard, 'ask');
    expect(ask?.query).toMatchObject({ kind: 'distance', from: 'cat', to: 'dog' });
    expect(said(w.heard)).toEqual([]);
    await w.send({ type: 'answer', id: ask!.id, result: { kind: 'distance', value: 2.5 } });
    expect(said(w.heard)).toEqual(['0:cat 2.5', '1:cat b']);
    expect(of_(w.heard, 'commands').at(-1)?.until).toBe(micros(1));
  });

  describe('after commands made in the same moment (S4, 26 Dec)', () => {
    const aMove = (): Statement => ({
      id: id(),
      kind: 'call',
      target: of(CAT),
      callee: { kind: 'story', name: 'move' },
      args: { amount: num(5) },
      details: {},
    });
    const move = aMove();
    /** What went to the stage, in order: each message's commands ("say, translate"), and "ask". */
    const kinds = (heard: readonly FromRuntime[]): string[] =>
      heard.flatMap((m) => {
        if (m.type === 'commands') return [m.commands.map((c) => c.kind).join(', ')];
        return m.type === 'ask' ? ['ask'] : [];
      });

    it('sends them first, once, so the answer knows of them', async () => {
      const w = await started(program([say(of(CAT), text('a')), move, say(of(CAT), distance)]));
      await w.send({ type: 'advance', until: micros(3) });
      expect(kinds(w.heard)).toEqual(['say, translate', 'ask']);
      // Not all of this moment is sent yet, so nobody waiting for it may go on.
      expect(of_(w.heard, 'commands')[0]!.until).toBeLessThan(micros(1));
      const [ask] = of_(w.heard, 'ask');
      await w.send({ type: 'answer', id: ask!.id, result: { kind: 'distance', value: 2.5 } });
      expect(kinds(w.heard)).toEqual(['say, translate', 'ask', 'say']);
      expect(of_(w.heard, 'commands').at(-1)!.until).toBe(micros(3));
    });

    const cat = objectId('cat');
    const dog = objectId('dog');
    /** Every kind of question: the type makes a new one join this list. */
    const QUERIES: {
      readonly [K in StageQuery['kind']]: (at: number) => StageQuery & { kind: K };
    } = {
      transform: (at) => ({ kind: 'transform', object: cat, at }),
      drawn: (at) => ({ kind: 'drawn', object: cat, at }),
      distance: (at) => ({ kind: 'distance', from: cat, to: dog, at }),
      isColliding: (at) => ({ kind: 'isColliding', a: cat, b: dog, at }),
      isVisible: (at) => ({ kind: 'isVisible', object: cat, at }),
      size: (at) => ({ kind: 'size', object: cat, at }),
      look: (at) => ({ kind: 'look', object: cat, at }),
      vehicle: (at) => ({ kind: 'vehicle', object: cat, at }),
      sceneLook: (at) => ({ kind: 'sceneLook', at }),
      lamp: (at) => ({ kind: 'lamp', object: cat, at }),
      lens: (at) => ({ kind: 'lens', at }),
      naturalDuration: (at) => ({
        kind: 'naturalDuration',
        action: { kind: 'walk', object: cat, to: dog, gait: 'walk' },
        at,
      }),
      jointChain: (at) => ({ kind: 'jointChain', object: cat, chain: 'tail', at }),
    };
    const LIVE: RunMode = { kind: 'live', t0: 0, lookahead: micros(0.1), speed: 1 };

    describe.each([
      ['fixed', FIXED],
      ['live', LIVE],
    ] as const)('%s', (_, mode) => {
      it.each(Object.keys(QUERIES) as StageQuery['kind'][])(
        'posts each command once, in order, before a %s question',
        async (kind) => {
          const w = worker({
            ...library,
            *turn(_call, context) {
              yield { kind: 'ask', query: QUERIES[kind](context.now) };
              return null;
            },
          });
          const ask = (): Statement => ({
            id: id(),
            kind: 'call',
            target: of(CAT),
            callee: { kind: 'story', name: 'turn' },
            args: {},
            details: {},
          });
          await w.settle();
          await w.send(
            load(program([aMove(), ask(), aMove(), aMove(), ask(), say(of(CAT), text('a'))])),
          );
          await w.send({ type: 'start', mode });
          if (mode.kind === 'fixed') await w.send({ type: 'advance', until: micros(0.1) });
          for (let n = 0; n < 2; n++) {
            const asked = of_(w.heard, 'ask');
            expect(asked.map((m) => m.query.kind)).toEqual(Array(n + 1).fill(kind));
            // The runtime only hands the answer on, so any will do.
            const result = { kind: 'distance', value: 0 } as StageQueryResult;
            await w.send({ type: 'answer', id: asked[n]!.id, result });
          }
          expect(kinds(w.heard)).toEqual([
            'translate',
            'ask',
            'translate, translate',
            'ask',
            'say',
          ]);
          expect(of_(w.heard, 'commands').flatMap((m) => m.commands.map((c) => c.seq))).toEqual([
            0, 1, 2, 3,
          ]);
          // `until` is a promise: nothing sent later starts at or before it.
          const sent = of_(w.heard, 'commands');
          sent.forEach((m, i) =>
            sent
              .slice(i + 1)
              .forEach((later) =>
                later.commands.forEach((c) => expect(c.start).toBeGreaterThan(m.until)),
              ),
          );
          expect(sent.at(-1)!.until).toBe(micros(0.1));
        },
      );
    });

    it('sends which blocks started before their commands, in a traced run', async () => {
      const w = await started(program([move, say(of(CAT), distance)]), { ...FIXED, trace: true });
      await w.send({ type: 'advance', until: micros(1) });
      const types = w.heard.map((m) => m.type).filter((t) => t !== 'ready' && t !== 'loaded');
      expect(types.slice(-3)).toEqual(['ran', 'commands', 'ask']);
      expect(of_(w.heard, 'ran')[0]!.blocks[0]).toEqual({ node: move.id, at: 0 });
    });

    it('ignores an answer that comes after stop, as when the stage refused one of them', async () => {
      const w = await started(program([move, say(of(CAT), distance)]));
      await w.send({ type: 'advance', until: micros(1) });
      const [ask] = of_(w.heard, 'ask');
      await w.send({ type: 'stop' });
      await w.send({ type: 'answer', id: ask!.id, result: { kind: 'distance', value: 2.5 } });
      expect(w.heard.at(-1)).toEqual({ type: 'stopped' });
      // And the worker plays the next scene.
      await w.send(load(program([say(of(CAT), text('next'))])));
      await w.send({ type: 'start', mode: FIXED });
      await w.send({ type: 'advance', until: 0 });
      expect(said(w.heard)).toEqual(['0:cat next']);
    });
  });

  it('turns a stage error into a run error at the block', async () => {
    const w = await started(program([say(of(CAT), distance)]));
    await w.send({ type: 'advance', until: micros(1) });
    const [ask] = of_(w.heard, 'ask');
    await w.send({
      type: 'answer',
      id: ask!.id,
      result: { kind: 'error', code: 'unknown_object' },
    });
    expect(of_(w.heard, 'error')[0]?.error).toMatchObject({
      code: 'stage',
      stageCode: 'unknown_object',
    });
  });

  it("gives the Story API's own blocks the stage's whole answer", async () => {
    const w = worker(STORY_LIBRARY);
    await w.settle();
    const turn: Statement = {
      id: id(),
      kind: 'call',
      target: of(CAT),
      callee: { kind: 'story', name: 'turn' },
      args: {
        direction: { id: id(), kind: 'enum', type: 'TurnDirection', value: 'left' },
        amount: { ...distance, args: { other: of(DOG) } },
      },
      details: {},
    };
    await w.send(load(program([turn])));
    await w.send({ type: 'start', mode: FIXED });
    await w.send({ type: 'advance', until: micros(1) });
    const [ask] = of_(w.heard, 'ask');
    const answer: StageQueryResult = { kind: 'distance', value: 2.5 };
    await w.send({ type: 'answer', id: ask!.id, result: answer });
    expect(of_(w.heard, 'error')).toEqual([]);
    const turns = of_(w.heard, 'commands').flatMap((m) =>
      m.commands.flatMap((c) => (c.kind === 'rotate' ? [c.turns] : [])),
    );
    expect(turns).toEqual([2.5]);
  });

  it('ignores an answer to the wrong question', async () => {
    const w = await started(program([say(of(CAT), distance)]));
    await w.send({ type: 'advance', until: micros(1) });
    const [ask] = of_(w.heard, 'ask');
    await w.send({ type: 'answer', id: ask!.id + 1, result: { kind: 'distance', value: 1 } });
    expect(said(w.heard)).toEqual([]);
    await w.send({ type: 'answer', id: ask!.id, result: { kind: 'distance', value: 1 } });
    expect(said(w.heard)).toEqual(['0:cat 1']);
  });
});

describe('errors and stop', () => {
  const loop: Statement = {
    id: nodeId('looplp'),
    kind: 'while',
    condition: { id: id(), kind: 'boolean', value: true },
    body: [],
  };

  it('reports the fault with its block and time, after the commands so far', async () => {
    const w = await started(program([say(of(CAT), text('a')), loop]));
    await w.send({ type: 'advance', until: micros(2) });
    expect(of_(w.heard, 'error')[0]?.error).toMatchObject({
      code: 'infinite_loop',
      node: loop.id,
      at: micros(1),
    });
    expect(said(w.heard)).toEqual(['0:cat a']);
  });

  it('stop ends the run and says so', async () => {
    const w = await started(program([say(of(CAT), text('a'), 100)]));
    await w.send({ type: 'advance', until: 0 });
    await w.send({ type: 'stop' });
    expect(of_(w.heard, 'stopped')).toHaveLength(1);
    await w.send({ type: 'advance', until: micros(200) });
    expect(of_(w.heard, 'finished')).toEqual([]);
  });
});

describe('highlighting', () => {
  it('says when the running blocks change, and not otherwise', async () => {
    const a = say(of(CAT), text('a'), 2);
    const b = say(of(CAT), text('b'), 1);
    const w = await started(program([a, b]));
    await w.send({ type: 'advance', until: 0 });
    await w.send({ type: 'advance', until: micros(1) });
    await w.send({ type: 'advance', until: micros(2) });
    await w.send({ type: 'advance', until: micros(3) });
    expect(of_(w.heard, 'highlight').map((h) => [h.running, h.at])).toEqual([
      [[a.id], 0],
      [[b.id], micros(2)],
      [[], micros(3)],
    ]);
  });

  it('with trace, says when every block started, even one that starts and ends between frames', async () => {
    const a = say(of(CAT), text('a'), 0);
    const b = say(of(CAT), text('b'), 1.5);
    const c = say(of(CAT), text('c'), 1);
    const w = await started(program([a, b, c]), { kind: 'fixed', trace: true });
    await w.send({ type: 'advance', until: micros(1) });
    await w.send({ type: 'advance', until: micros(3) });
    expect(of_(w.heard, 'ran').map((r) => r.blocks)).toEqual([
      [
        { node: a.id, at: 0 },
        { node: b.id, at: 0 },
      ],
      [{ node: c.id, at: micros(1.5) }],
    ]);
    // Each `ran` comes before the commands of the same advance.
    const types = w.heard.map((m) => m.type).filter((m) => m === 'ran' || m === 'commands');
    expect(types.slice(0, 2)).toEqual(['ran', 'commands']);
  });

  it('sends no ran without trace', async () => {
    const w = await started(program([say(of(CAT), text('a'), 1)]));
    await w.send({ type: 'advance', until: micros(2) });
    expect(of_(w.heard, 'ran')).toEqual([]);
  });
});

describe('switching blocks off for a rehearsal', () => {
  it('skips them', async () => {
    const off = say(of(CAT), text('off'));
    const w = await started(program([off, say(of(CAT), text('on'))]), FIXED, [off.id]);
    await w.send({ type: 'advance', until: 0 });
    expect(said(w.heard)).toEqual(['0:cat on']);
  });
});

describe('live mode', () => {
  const live = (t0 = 0, lookahead = micros(0.1), speed = 1): RunMode => ({
    kind: 'live',
    t0,
    lookahead,
    speed,
  });

  it('runs ahead of the clock by the lookahead', async () => {
    const w = await started(program([say(of(CAT), text('a')), say(of(CAT), text('b'))]), live());
    await w.clock(0);
    expect(said(w.heard)).toEqual(['0:cat a']);
    await w.clock(850);
    expect(said(w.heard)).toEqual(['0:cat a']);
    await w.clock(900);
    expect(said(w.heard)).toEqual(['0:cat a', '1:cat b']);
  });

  it('stamps commands with when they were sent', async () => {
    const w = await started(program([say(of(CAT), text('a')), say(of(CAT), text('b'))]), live());
    await w.clock(950);
    expect(of_(w.heard, 'commands').map((m) => m.sentAt)).toEqual([0, 950]);
  });

  it('counts scene time from t0', async () => {
    const w = await started(
      program([say(of(CAT), text('a')), say(of(CAT), text('b'))]),
      live(5000),
    );
    await w.clock(5850);
    expect(said(w.heard)).toEqual(['0:cat a']);
    await w.clock(5900);
    expect(said(w.heard)).toHaveLength(2);
  });

  it('pauses, and resumes from the same scene time', async () => {
    const w = await started(program([say(of(CAT), text('a')), say(of(CAT), text('b'))]), live());
    await w.clock(500);
    await w.send({ type: 'pause' });
    expect(w.ticking()).toBe(false);
    await w.send({ type: 'resume', t0: 10_000 - 500 });
    await w.clock(10_350);
    expect(said(w.heard)).toEqual(['0:cat a']);
    await w.clock(10_400);
    expect(said(w.heard)).toHaveLength(2);
  });

  it('changes speed', async () => {
    const w = await started(program([say(of(CAT), text('a')), say(of(CAT), text('b'))]), live());
    await w.clock(0);
    await w.send({ type: 'speed', speed: 2, t0: 0 });
    await w.clock(450);
    expect(said(w.heard)).toHaveLength(2);
  });

  it('stops ticking on stop', async () => {
    const w = await started(program([say(of(CAT), text('a'), 100)]), live());
    await w.clock(0);
    await w.send({ type: 'stop' });
    expect(w.ticking()).toBe(false);
  });
});

describe('events', () => {
  const run = async (
    listeners: readonly ListenerDecl[],
    events: readonly ToRuntime[],
    until = 3,
  ) => {
    const w = await started(program([], listeners));
    await w.send({ type: 'advance', until: 0 });
    for (const e of events) await w.send(e);
    await w.send({ type: 'advance', until: micros(until) });
    return said(w.heard);
  };
  const object = param('model');

  it('runs sceneStart listeners with the entry method', async () => {
    expect(await run([listener('sceneStart', [say(of(CAT), text('hello'))])], [])).toEqual([
      '0:cat hello',
    ]);
  });

  it('fires clickOnObject with the object, and clickOnScreen for any click', async () => {
    const l = [
      listener('clickOnObject', [say(ref(object), text('me'))], { params: [object] }),
      listener('clickOnScreen', [say(of(DOG), text('screen'))]),
    ];
    expect(await run(l, [click('cat')])).toEqual(['0:dog screen', '0:cat me']);
  });

  describe('each object answers its own clicks (the owner, 30 Dec)', () => {
    /** Each says "a" and then "b", a second each. Clicked at the start: the cat, the dog, the cat. */
    const clicked = (policy?: string) => {
      const details: Args =
        policy === undefined
          ? {}
          : {
              multipleEventPolicy: {
                id: id(),
                kind: 'enum',
                type: 'MultipleEventPolicy',
                value: policy,
              },
            };
      const body = [say(ref(object), text('a')), say(ref(object), text('b'))];
      const l = listener('clickOnObject', body, { params: [object], details });
      return run([l], [click('cat'), click('dog'), click('cat')], 6);
    };
    const both = ['0:cat a', '0:dog a', '1:cat b', '1:dog b'];

    it.each([undefined, 'ignore'])(
      'a second click on the same one is ignored until it has finished (%s)',
      async (policy) => expect(await clicked(policy)).toEqual(both),
    );

    it('enqueued, a click waits for that object’s own blocks, not another’s', async () => {
      expect(await clicked('enqueue')).toEqual([...both, '2:cat a', '3:cat b']);
    });

    it('combined, every click runs at once, as before', async () => {
      expect(await clicked('combine')).toEqual([
        ...['0:cat a', '0:dog a', '0:cat a'],
        ...['1:cat b', '1:dog b', '1:cat b'],
      ]);
    });

    it('answers again once it has finished, and the screen’s clicks are still one of a kind', async () => {
      const l = [
        listener('clickOnObject', [say(ref(object), text('me'))], { params: [object] }),
        listener('clickOnScreen', [say(of(DOG), text('screen'))]),
      ];
      const w = await started(program([], l));
      await w.send({ type: 'advance', until: 0 });
      await w.send(click('cat'));
      await w.send(click('dog'));
      await w.send({ type: 'advance', until: micros(1.5) });
      await w.send(click('cat'));
      await w.send({ type: 'advance', until: micros(3) });
      expect(said(w.heard)).toEqual([
        ...['0:dog screen', '0:cat me', '0:dog me'],
        ...['1.5:dog screen', '1.5:cat me'],
      ]);
    });
  });

  it('a click on nothing is only a click on the screen', async () => {
    const l = [
      listener('clickOnObject', [say(of(CAT), text('object'))]),
      listener('clickOnScreen', [say(of(DOG), text('screen'))]),
    ];
    expect(await run(l, [click(null)])).toEqual(['0:dog screen']);
  });

  it('keeps to setOfVisuals', async () => {
    const only = listener('clickOnObject', [say(of(CAT), text('hit'))], {
      details: { setOfVisuals: list(of(CAT)) },
    });
    expect(await run([only], [click('dog')])).toEqual([]);
    expect(await run([only], [click('cat')])).toEqual(['0:cat hit']);
  });

  it('gives keyPress the key', async () => {
    const p = param('key');
    expect(
      await run([listener('keyPress', [say(of(CAT), ref(p))], { params: [p] })], [key('a')]),
    ).toEqual(['0:cat a']);
  });

  it('gives arrowKeyPress its directions, and ignores other keys', async () => {
    const move = param('moveDirection');
    const turn = param('turnDirection');
    const l = listener('arrowKeyPress', [say(of(CAT), ref(move)), say(of(CAT), ref(turn))], {
      params: [move, turn],
    });
    expect(await run([l], [key('up')])).toEqual(['0:cat forward', '1:cat forward']);
    expect(await run([l], [key('a')])).toEqual([]);
  });

  it('gives numberKeyPress the number', async () => {
    const p = param('number');
    const l = listener('numberKeyPress', [say(of(CAT), ref(p))], { params: [p] });
    expect(await run([l], [key('digit7')])).toEqual(['0:cat 7']);
    expect(await run([l], [key('a')])).toEqual([]);
  });

  describe('which keys (spec 02 section 6a)', () => {
    const keys = (...values: string[]): Args => ({
      keys: {
        id: id(),
        kind: 'arrayOf',
        of: { kind: 'story', name: 'Key' },
        items: values.map((value) => ({ id: id(), kind: 'enum', type: 'Key', value })),
      },
    });
    /** So a second key isn't ignored while the first one's handler runs. */
    const combine: Args = {
      multipleEventPolicy: {
        id: id(),
        kind: 'enum',
        type: 'MultipleEventPolicy',
        value: 'combine',
      },
    };

    it('runs a keyPress listener only for a key in its list', async () => {
      const k = param('key');
      const l = listener('keyPress', [say(of(CAT), ref(k))], {
        details: keys('space'),
        params: [k],
      });
      expect(await run([l], [key('a'), key('space'), key('b')])).toEqual(['0:cat space']);
    });

    it('takes several keys, and tells the handler which was pressed', async () => {
      const k = param('key');
      const l = listener('keyPress', [say(of(CAT), ref(k), 0.1)], {
        details: { ...keys('w', 'up'), ...combine },
        params: [k],
      });
      expect(await run([l], [key('a'), key('w'), key('up'), key('s')])).toEqual([
        '0:cat w',
        '0:cat up',
      ]);
    });

    it('keeps an arrow listener to its arrows', async () => {
      const move = param('moveDirection');
      const l = listener('arrowKeyPress', [say(of(CAT), ref(move))], {
        details: keys('left'),
        params: [move],
      });
      expect(await run([l], [key('up'), key('right'), key('left')])).toEqual(['0:cat left']);
    });

    it('keeps a number listener to its number keys', async () => {
      const p = param('number');
      const l = listener('numberKeyPress', [say(of(CAT), ref(p))], {
        details: keys('digit3'),
        params: [p],
      });
      expect(await run([l], [key('digit7'), key('digit3')])).toEqual(['0:cat 3']);
    });

    it('never runs a listener whose list is empty', async () => {
      const press = listener('keyPress', [say(of(CAT), text('key'))], { details: keys() });
      const arrow = listener('arrowKeyPress', [say(of(CAT), text('arrow'))], { details: keys() });
      const number = listener('numberKeyPress', [say(of(CAT), text('number'))], {
        details: keys(),
      });
      expect(
        await run([press, arrow, number], [key('a'), key('space'), key('up'), key('digit1')]),
      ).toEqual([]);
    });

    it('runs for every key the event is for without the detail, as before', async () => {
      const l = listener('keyPress', [say(of(CAT), text('key'), 0.1)], { details: combine });
      expect(await run([l], [key('a'), key('space')])).toHaveLength(2);
    });

    it('applies heldKeyPolicy to each key in the list', async () => {
      const k = param('key');
      const l = listener('keyPress', [say(of(CAT), ref(k), 0.1)], {
        details: {
          ...keys('w', 'up'),
          ...combine,
          heldKeyPolicy: {
            id: id(),
            kind: 'enum',
            type: 'HeldKeyPolicy',
            value: 'fireOnceOnPress',
          },
        },
        params: [k],
      });
      // Each listed key fires once while held; the unlisted one never does.
      expect(
        await run([l], [key('w'), key('w'), key('a'), key('up'), key('up'), key('w')]),
      ).toEqual(['0:cat w', '0:cat up']);
    });
  });

  describe('moves an object with the arrow keys (spec 22, section 5; the owner, 30 Dec)', () => {
    const up = (k: string): ToRuntime => ({
      type: 'event',
      event: { kind: 'keyRelease', key: k, at: 0 },
    });
    const PAUSE: ToRuntime = { type: 'pause' };
    /** What the stage is sent, as each message comes at its second; the scene runs to `until`. */
    const moved = async (
      acts: readonly (readonly [number, ToRuntime])[],
      until = 2,
      body: readonly Statement[] = [],
    ) => {
      const l = listener('moveWithArrowKeys', [], { args: { object: of(CAT) } });
      const w = worker(STORY_LIBRARY);
      await w.settle();
      await w.send(load(program(body, [l])));
      await w.send({ type: 'start', mode: FIXED });
      for (const [at, message] of acts) {
        await w.send({ type: 'advance', until: micros(at) });
        await w.send(message);
      }
      await w.send({ type: 'advance', until: micros(until) });
      expect(of_(w.heard, 'error')).toEqual([]);
      return of_(w.heard, 'commands')
        .flatMap((m) => m.commands)
        .filter((c) => c.kind === 'translate' || c.kind === 'rotate');
    };
    const metres = (commands: Awaited<ReturnType<typeof moved>>) =>
      commands.reduce((sum, c) => sum + (c.kind === 'translate' ? Math.abs(c.by.z) : 0), 0);
    const turns = (commands: Awaited<ReturnType<typeof moved>>) =>
      commands.reduce((sum, c) => sum + (c.kind === 'rotate' ? Math.abs(c.turns) : 0), 0);
    /** The last moment anything moves. */
    const end = (commands: Awaited<ReturnType<typeof moved>>) =>
      Math.max(...commands.map((c) => c.start + c.duration));

    it('pressed again after a let-go nobody heard, only one is going, and it stops (S1)', async () => {
      const twice = await moved(
        [
          [0.1, key('up')],
          // Let go at 0.6, but the picture wasn't told.
          [1.23, key('up')],
          [1.98, up('up')],
        ],
        4,
      );
      expect(end(twice)).toBe(micros(2));
      // One after another, never two at once.
      expect(twice.slice(1).map((c) => c.start)).toEqual(
        twice.slice(0, -1).map((c) => c.start + c.duration),
      );
    });

    it('a press is one step, however soon it’s let go', async () => {
      const step = { object: 'cat', start: micros(0.1), duration: micros(0.25) };
      const style = 'beginAndEndGently';
      const forwards = await moved([
        [0.1, key('up')],
        [0.15, up('up')],
      ]);
      expect(forwards).toMatchObject([{ ...step, kind: 'translate', by: { z: 0.25 }, style }]);
      const left = await moved([
        [0.1, key('left')],
        [0.15, up('left')],
      ]);
      expect(left).toMatchObject([{ ...step, kind: 'rotate', turns: 0.0625, style }]);
    });

    it('held, it goes on at 2.5 metres a second once the step ends, until it’s let go', async () => {
      const commands = await moved([
        [0, key('up')],
        [1.23, up('up')],
      ]);
      const [step, ...on] = commands;
      expect(step).toMatchObject({ duration: micros(0.25), by: { z: 0.25 } });
      expect(metres(on)).toBeCloseTo(2.5, 6);
      expect(on.every((c) => c.style === 'beginAndEndAbruptly')).toBe(true);
      // One straight after another, so it never stands still.
      on.forEach((c, i) => expect(c.start).toBe(commands[i]!.start + commands[i]!.duration));
      expect(end(commands)).toBe(micros(1.25));
    });

    it('stops within a twentieth of a second of being let go', async () => {
      const commands = await moved([
        [0, key('up')],
        [0.96, up('up')],
      ]);
      expect(end(commands)).toBeLessThanOrEqual(micros(1.01));
    });

    it('held, it turns a quarter turn a second, from the start', async () => {
      const commands = await moved([
        [0, key('right')],
        [0.98, up('right')],
      ]);
      expect(turns(commands)).toBeCloseTo(0.25, 6);
    });

    it('takes no notice of the browser’s repeats', async () => {
      const repeats = Array.from({ length: 15 }, (_, i) => [0.5 + i / 30, key('up')] as const);
      const still = [[0, key('up')] as const, [1.23, up('up')] as const];
      expect(await moved([still[0]!, ...repeats, still[1]!])).toEqual(await moved(still));
    });

    it('two arrows held both go on, though the browser repeats only the last', async () => {
      const commands = await moved([
        [0, key('up')],
        [0, key('left')],
        [0.6, key('left')],
        [1.23, up('up')],
        [1.23, up('left')],
      ]);
      expect(metres(commands)).toBeCloseTo(2.75, 6);
      expect(turns(commands)).toBeCloseTo(0.3125, 6);
    });

    it('a pause stops it, and a key that’s still down goes on after, with no step', async () => {
      const paused = await moved([
        [0, key('up')],
        [0.48, PAUSE],
      ]);
      expect(metres(paused)).toBeCloseTo(0.875, 6);
      const still = await moved(
        [
          [0, key('up')],
          [0.48, PAUSE],
          [1, key('up')],
          [1.48, up('up')],
        ],
        3,
      );
      expect(metres(still)).toBeCloseTo(2.125, 6);
      expect(still.filter((c) => c.duration === micros(0.25))).toHaveLength(1);
    });

    it('a key held from the scene before moves nothing until it’s heard again', async () => {
      const w = worker(STORY_LIBRARY);
      await w.settle();
      const l = listener('moveWithArrowKeys', [], { args: { object: of(CAT) } });
      await w.send(load(program([], [l])));
      await w.send({ type: 'held', keys: ['up'], buttons: [] });
      await w.send({ type: 'start', mode: FIXED });
      await w.send({ type: 'advance', until: micros(1) });
      const moves = () =>
        of_(w.heard, 'commands')
          .flatMap((m) => m.commands)
          .filter((c) => c.kind === 'translate');
      expect(moves()).toEqual([]);
      await w.send(key('up'));
      await w.send({ type: 'advance', until: micros(1.5) });
      expect(moves()[0]).toMatchObject({ start: micros(1), style: 'beginAndEndAbruptly' });
    });
  });

  describe('the joystick and its buttons (spec 22, section 5.2)', () => {
    const steer = (across: number, forwards: number): ToRuntime => ({
      type: 'event',
      event: { kind: 'steer', across, forwards, at: 0 },
    });
    const press = (button: 1 | 2, kind: 'button' | 'buttonRelease' = 'button'): ToRuntime => ({
      type: 'event',
      event: { kind, button, at: 0 },
    });
    const enumOf = (type: string, value: string): Expression => ({
      ...{ id: id(), kind: 'enum' },
      type,
      value,
    });
    const steering = (object: Expression, details: Args = {}) =>
      listener('steerWithJoystick', [], { args: { object }, details });
    const when = (button: 1 | 2, words: string, details: Args = {}) =>
      listener('buttonPress', [say(of(CAT), text(words), 0.1)], {
        args: { button: enumOf('JoystickButton', `button${button}`) },
        details: { multipleEventPolicy: enumOf('MultipleEventPolicy', 'enqueue'), ...details },
      });
    /** What the stage is sent as each of `pushes` comes, half a second apart. */
    const steered = async (
      listeners: readonly ListenerDecl[],
      pushes: readonly (readonly [number, number])[],
    ) => {
      const w = await started(program([], listeners));
      await w.send({ type: 'advance', until: 0 });
      for (const [i, [across, forwards]] of pushes.entries()) {
        await w.send(steer(across, forwards));
        await w.send({ type: 'advance', until: micros((i + 1) / 2) });
      }
      return {
        commands: of_(w.heard, 'commands').flatMap((m) => m.commands),
        error: of_(w.heard, 'error')[0]?.error.code,
      };
    };

    it('sends one command for each change, and holds until the next', async () => {
      const { commands } = await steered(
        [steering(of(CAT))],
        [
          [0, 0],
          [0.5, 1],
          [0.5, 1],
          [0, 0],
          [0, 0],
        ],
      );
      const steers = { kind: 'steer', object: 'cat', duration: 0 };
      expect(commands).toMatchObject([
        { ...steers, start: micros(0.5), across: 0.5, forwards: 1 },
        { ...steers, start: micros(1.5), across: 0, forwards: 0 },
      ]);
      // With no speed set, the stage uses its own.
      expect(commands.some((c) => 'speed' in c)).toBe(false);
    });

    it('steers two things at once, and one thing by the later of two events', async () => {
      const { commands } = await steered(
        [
          steering(of(CAT), { speed: num(1) }),
          steering(of(DOG)),
          steering(of(CAT), { speed: num(3) }),
        ],
        [[0, 1]],
      );
      expect(commands).toHaveLength(2);
      expect(commands).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ object: 'cat', speed: 3 }),
          expect.objectContaining({ object: 'dog', forwards: 1 }),
        ]),
      );
    });

    it('starts a scene with a push that came before its first moment', async () => {
      const w = await started(program([], [steering(of(CAT))]));
      await w.send(steer(0, 1));
      await w.send({ type: 'advance', until: micros(1) });
      expect(of_(w.heard, 'commands').flatMap((m) => m.commands)).toMatchObject([
        { kind: 'steer', object: 'cat', across: 0, forwards: 1, start: 0 },
      ]);
    });

    it('refuses a speed of nothing as the scene starts, pushed or not', async () => {
      for (const speed of [0, -1])
        expect((await steered([steering(of(CAT), { speed: num(speed) })], [[0, 0]])).error).toBe(
          'bad_value',
        );
    });

    it('does nothing in a scene that no joystick steers', async () => {
      expect(await steered([when(1, 'jump')], [[1, 1]])).toEqual({
        commands: [],
        error: undefined,
      });
    });

    it('runs once for a press, however long it’s held, and only for its own button', async () => {
      const held = [press(1), press(1), press(1), press(1, 'buttonRelease'), press(1)];
      expect(await run([when(1, 'jump'), when(2, 'duck')], held)).toEqual([
        '0:cat jump',
        '0.1:cat jump',
      ]);
    });

    it('runs again while it’s held, or as it’s let go, if the maker says so', async () => {
      const policy = (value: string): Args => ({ heldKeyPolicy: enumOf('HeldKeyPolicy', value) });
      const events = [press(2), press(2), press(2, 'buttonRelease')];
      expect(await run([when(2, 'go', policy('fireMultiple'))], events)).toHaveLength(2);
      expect(await run([when(2, 'go', policy('fireOnceOnRelease'))], events)).toHaveLength(1);
    });

    it('runs every event for the same button on one press', async () => {
      expect(await run([when(1, 'jump'), when(1, 'cheer')], [press(1)])).toEqual([
        '0:cat jump',
        '0:cat cheer',
      ]);
    });
  });

  it('fires a timer every so many seconds, with what it needs', async () => {
    const l = listener('timer', [say(of(CAT), text('tick'), 0.5)], { args: { seconds: num(1) } });
    expect(await run([l], [], 3)).toEqual(['1:cat tick', '2:cat tick', '3:cat tick']);
  });

  it('refuses a timer of no time', async () => {
    const l = listener('timer', [], { args: { seconds: num(0) } });
    const w = await started(program([], [l]));
    await w.send({ type: 'advance', until: micros(1) });
    expect(of_(w.heard, 'error')[0]?.error.code).toBe('bad_value');
  });

  const collision = (kind: 'collisionStart', a: string, b: string): ToRuntime => ({
    type: 'event',
    event: { kind, a: objectId(a), b: objectId(b), at: 0 } as StageEvent,
  });

  it('matches collisions either way round, and gives a and b in set order', async () => {
    const a = param('a');
    const b = param('b');
    const l = listener('collisionStart', [say(ref(a), text('hit')), say(ref(b), text('hit'))], {
      args: { setA: list(of(CAT)), setB: list(of(DOG)) },
      params: [a, b],
    });
    expect(await run([l], [collision('collisionStart', 'dog', 'cat')])).toEqual([
      '0:cat hit',
      '1:dog hit',
    ]);
    expect(await run([l], [collision('collisionStart', 'cat', 'cat')])).toEqual([]);
  });

  it('matches proximity on the distance too', async () => {
    const l = listener('proximityEnter', [say(of(CAT), text('near'))], {
      args: { setA: list(of(CAT)), setB: list(of(DOG)), distance: num(2) },
    });
    const near = (distance: number): ToRuntime => ({
      type: 'event',
      event: { kind: 'proximityEnter', a: objectId('cat'), b: objectId('dog'), distance, at: 0 },
    });
    expect(await run([l], [near(1)])).toEqual([]);
    expect(await run([l], [near(2)])).toEqual(['0:cat near']);
  });

  describe('multipleEventPolicy', () => {
    const policy = (value: string): Args => ({
      multipleEventPolicy: { id: id(), kind: 'enum', type: 'MultipleEventPolicy', value },
    });
    const twice = [click(null), click(null)];
    const handler = () => [say(of(CAT), text('run'))];

    it('ignores by default while the last run is going', async () => {
      expect(await run([listener('clickOnScreen', handler())], twice)).toEqual(['0:cat run']);
    });

    it('ignores, when asked', async () => {
      const l = listener('clickOnScreen', handler(), { details: policy('ignore') });
      expect(await run([l], twice)).toEqual(['0:cat run']);
    });

    it('enqueues: runs one after the other', async () => {
      const l = listener('clickOnScreen', handler(), { details: policy('enqueue') });
      expect(await run([l], twice)).toEqual(['0:cat run', '1:cat run']);
    });

    it('combines: runs at once', async () => {
      const l = listener('clickOnScreen', handler(), { details: policy('combine') });
      expect(await run([l], twice)).toEqual(['0:cat run', '0:cat run']);
    });

    it('fires again once the last run has ended', async () => {
      const w = await started(program([], [listener('clickOnScreen', handler())]));
      await w.send({ type: 'advance', until: 0 });
      await w.send(click(null));
      await w.send({ type: 'advance', until: micros(1) });
      await w.send(click(null));
      await w.send({ type: 'advance', until: micros(2) });
      expect(said(w.heard)).toEqual(['0:cat run', '1:cat run']);
    });
  });
});

describe('ending a scene (WP8.3)', () => {
  const block = (name: string, args: Args = {}, details: Args = {}): Statement => ({
    id: id(),
    kind: 'call',
    target: self(),
    callee: { kind: 'story', name },
    args,
    details,
  });
  const goTo = (scene: string) => block('goToScene', { scene: text(scene) });
  const ending = (heard: readonly FromRuntime[]) => of_(heard, 'sceneChange');

  async function ran(
    body: readonly Statement[],
    listeners: readonly ListenerDecl[] = [],
    until = 5,
  ) {
    const w = await started(program(body, listeners));
    await w.send({ type: 'advance', until: micros(until) });
    return w;
  }

  it('goToScene sends the commands so far, then the ending, and runs nothing after it', async () => {
    const w = await ran([say(of(CAT), text('a')), goTo('s2'), say(of(CAT), text('never'))]);
    expect(said(w.heard)).toEqual(['0:cat a']);
    expect(ending(w.heard)).toEqual([
      { type: 'sceneChange', at: micros(1), ending: { kind: 'goToScene', scene: 's2' } },
    ]);
    const types = w.heard.map((m) => m.type);
    expect(types.indexOf('sceneChange')).toBeGreaterThan(types.lastIndexOf('commands'));
    expect(types).not.toContain('finished');
    expect(types).not.toContain('stopped');
  });

  it('stops the blocks running alongside it in a do together', async () => {
    const together: Statement = {
      id: id(),
      kind: 'doTogether',
      body: [
        {
          id: id(),
          kind: 'doInOrder',
          body: [say(of(DOG), text('a'), 0.5), say(of(DOG), text('cut off'))],
        },
        { id: id(), kind: 'doInOrder', body: [say(of(CAT), text('b')), goTo('s2')] },
      ],
    };
    const w = await ran([together]);
    expect(said(w.heard)).toEqual(['0:dog a', '0:cat b', '0.5:dog cut off']);
    expect(ending(w.heard)[0]?.at).toBe(micros(1));
    await w.send({ type: 'advance', until: micros(10) });
    expect(said(w.heard)).toHaveLength(3);
  });

  it('crossfade carries its scene and duration, one second by default', async () => {
    const w = await ran([block('crossfade', { scene: text('s1') }, { duration: num(2.5) })]);
    expect(ending(w.heard)[0]?.ending).toEqual({
      kind: 'crossfade',
      scene: 's1',
      duration: micros(2.5),
    });
    const v = await ran([block('crossfade', { scene: text('s1') })]);
    expect(ending(v.heard)[0]?.ending).toEqual({
      kind: 'crossfade',
      scene: 's1',
      duration: micros(1),
    });
  });

  it('fadeToBlack ends the scene too, with its duration', async () => {
    const w = await ran([block('fadeToBlack', {}, { duration: num(0.5) })]);
    expect(ending(w.heard)[0]?.ending).toEqual({ kind: 'fadeToBlack', duration: micros(0.5) });
    const v = await ran([block('fadeToBlack')]);
    expect(ending(v.heard)[0]?.ending).toEqual({ kind: 'fadeToBlack', duration: micros(1) });
  });

  it('can come from a listener: a branching story', async () => {
    const l = listener('clickOnScreen', [goTo('s1')]);
    const w = await started(program([say(of(CAT), text('waiting'), 100)], [l]));
    await w.send({ type: 'advance', until: micros(1) });
    await w.send(click(null, micros(1)));
    await w.send({ type: 'advance', until: micros(2) });
    expect(ending(w.heard)).toEqual([
      { type: 'sceneChange', at: micros(1), ending: { kind: 'goToScene', scene: 's1' } },
    ]);
  });

  it('works in live mode', async () => {
    const live: RunMode = { kind: 'live', t0: 0, lookahead: micros(0.1), speed: 1 };
    const w = await started(program([say(of(CAT), text('a')), goTo('s2')]), live);
    await w.clock(950);
    expect(ending(w.heard)).toHaveLength(1);
    expect(w.ticking()).toBe(false);
  });

  it.each([
    ['a scene the production does not have', [goTo('s9')]],
    ['a scene that is not text', [block('goToScene', { scene: num(2) })]],
    ['a crossfade to nowhere', [block('crossfade', { scene: text('nope') })]],
    ['a negative duration', [block('fadeToBlack', {}, { duration: num(-1) })]],
  ])('refuses %s at that block', async (_, body) => {
    const w = await ran(body);
    expect(ending(w.heard)).toEqual([]);
    expect(of_(w.heard, 'error')[0]?.error).toMatchObject({ code: 'bad_value', node: body[0]!.id });
  });

  describe('loading the next scene into the same worker', () => {
    it('starts afresh at scene time 0, and can finish', async () => {
      const w = await ran([say(of(CAT), text('one')), goTo('s2')]);
      const before = w.heard.length;
      await w.send(load(program([say(of(DOG), text('two'))])));
      await w.send({ type: 'start', mode: FIXED });
      await w.send({ type: 'advance', until: micros(1) });
      const after = w.heard.slice(before);
      expect(after[0]).toEqual({ type: 'loaded' });
      expect(said(after)).toEqual(['0:dog two']);
      expect(of_(after, 'finished')).toEqual([
        { type: 'finished', at: micros(1), done: micros(1) },
      ]);
    });

    it('works after a stop or a fault, too', async () => {
      const loop: Statement = {
        id: id(),
        kind: 'while',
        condition: { id: id(), kind: 'boolean', value: true },
        body: [],
      };
      for (const first of [[loop], [say(of(CAT), text('long'), 50)]]) {
        const w = await ran(first, [], 1);
        await w.send({ type: 'stop' });
        const before = w.heard.length;
        await w.send(load(program([say(of(DOG), text('next'))])));
        await w.send({ type: 'start', mode: FIXED });
        await w.send({ type: 'advance', until: 0 });
        expect(said(w.heard.slice(before))).toEqual(['0:dog next']);
      }
    });

    it('still runs only one scene when the old one is never stopped', async () => {
      const w = await started(
        program([say(of(CAT), text('old'), 1), say(of(CAT), text('old again'))]),
      );
      await w.send({ type: 'advance', until: 0 });
      await w.send(load(program([say(of(DOG), text('new'))])));
      await w.send({ type: 'start', mode: FIXED });
      await w.send({ type: 'advance', until: micros(2) });
      expect(said(w.heard)).toEqual(['0:cat old', '0:dog new']);
    });
  });

  it('refuses a load without its scenes', async () => {
    const w = worker();
    const old: Record<string, unknown> = { ...load(program([])) };
    delete old.scenes;
    await w.send(old as ToRuntime);
    expect(of_(w.heard, 'error')[0]?.error.code).toBe('protocol');
  });
});

describe('the events #132 added (WP6.2)', () => {
  const run = async (listeners: readonly ListenerDecl[], events: readonly ToRuntime[]) => {
    const w = await started(program([], listeners));
    await w.send({ type: 'advance', until: 0 });
    for (const e of events) await w.send(e);
    await w.send({ type: 'advance', until: micros(5) });
    return w;
  };
  const event = (e: Record<string, unknown>): ToRuntime =>
    ({ type: 'event', event: { at: 0, ...e } }) as ToRuntime;
  const release = (k: string) => event({ kind: 'keyRelease', key: k });

  it('gives a click its place on the picture', async () => {
    const x = param('x');
    const y = param('y');
    const l = listener('clickOnScreen', [say(of(CAT), ref(x)), say(of(CAT), ref(y))], {
      params: [x, y],
    });
    const w = await run([l], [event({ kind: 'click', object: null, x: 0.25, y: 0.75 })]);
    expect(said(w.heard)).toEqual(['0:cat 0.25', '1:cat 0.75']);
  });

  describe('heldKeyPolicy', () => {
    const combine = (): Args => ({
      multipleEventPolicy: {
        id: id(),
        kind: 'enum',
        type: 'MultipleEventPolicy',
        value: 'combine',
      },
    });
    const policy = (value: string): Args => ({
      ...combine(),
      heldKeyPolicy: { id: id(), kind: 'enum', type: 'HeldKeyPolicy', value },
    });
    /** A key held down: the browser repeats it twice, then it's let go. */
    const holding = [key('a'), key('a'), key('a'), release('a')];
    const times = async (details: Args) => {
      const l = listener('keyPress', [say(of(CAT), text('fired'))], { details });
      return said((await run([l], holding)).heard).length;
    };

    it('fires on every press and repeat by default, and for fireMultiple', async () => {
      expect(await times(combine())).toBe(3);
      expect(await times(policy('fireMultiple'))).toBe(3);
    });

    it('fires once for fireOnceOnPress, and again after the key is let go', async () => {
      expect(await times(policy('fireOnceOnPress'))).toBe(1);
      const l = listener('keyPress', [say(of(CAT), text('fired'))], {
        details: policy('fireOnceOnPress'),
      });
      const w = await run([l], [...holding, ...holding]);
      expect(said(w.heard)).toHaveLength(2);
    });

    it('fires once, on release, for fireOnceOnRelease', async () => {
      expect(await times(policy('fireOnceOnRelease'))).toBe(1);
      const l = listener('keyPress', [say(of(CAT), text('fired'))], {
        details: policy('fireOnceOnRelease'),
      });
      const w = await run([l], [key('a'), key('a')]);
      expect(said(w.heard)).toEqual([]);
    });

    it('keeps each key apart', async () => {
      const k = param('key');
      const l = listener('keyPress', [say(of(CAT), ref(k), 0.1)], {
        details: policy('fireOnceOnPress'),
        params: [k],
      });
      const w = await run([l], [key('a'), key('b'), key('a'), release('a'), key('a')]);
      expect(said(w.heard).map((s) => s.split(' ')[1])).toEqual(['a', 'b', 'a']);
    });

    it('applies to arrow and number keys too', async () => {
      const arrow = listener('arrowKeyPress', [say(of(CAT), text('arrow'))], {
        details: policy('fireOnceOnPress'),
      });
      const number = listener('numberKeyPress', [say(of(DOG), text('number'))], {
        details: policy('fireOnceOnRelease'),
      });
      const w = await run(
        [arrow, number],
        [key('up'), key('up'), key('digit3'), key('digit3'), release('digit3')],
      );
      expect(said(w.heard)).toEqual(['0:cat arrow', '0:dog number']);
    });
  });

  it('fires collisionEnd with the pair in set order', async () => {
    const a = param('a');
    const l = listener('collisionEnd', [say(ref(a), text('apart'))], {
      args: { setA: list(of(CAT)), setB: list(of(DOG)) },
      params: [a],
    });
    const w = await run([l], [event({ kind: 'collisionEnd', a: 'dog', b: 'cat' })]);
    expect(said(w.heard)).toEqual(['0:cat apart']);
  });

  it('fires proximityExit for its own distance only', async () => {
    const l = listener('proximityExit', [say(of(CAT), text('far'))], {
      args: { setA: list(of(CAT)), setB: list(of(DOG)), distance: num(3) },
    });
    const away = (distance: number) =>
      event({ kind: 'proximityExit', a: 'cat', b: 'dog', distance });
    expect(said((await run([l], [away(2)])).heard)).toEqual([]);
    expect(said((await run([l], [away(3)])).heard)).toEqual(['0:cat far']);
  });

  it('fires viewEnter and viewExit for objects in their set, giving the model', async () => {
    const model = param('model');
    const enter = listener('viewEnter', [say(ref(model), text('in shot'))], {
      args: { set: list(of(CAT)) },
      params: [model],
    });
    const exit = listener('viewExit', [say(of(DOG), text('gone'))], {
      args: { set: list(of(CAT)) },
    });
    const w = await run(
      [enter, exit],
      [
        event({ kind: 'viewEnter', object: 'dog' }),
        event({ kind: 'viewEnter', object: 'cat' }),
        event({ kind: 'viewExit', object: 'cat' }),
      ],
    );
    expect(said(w.heard)).toEqual(['0:cat in shot', '0:dog gone']);
  });

  describe('the watch message', () => {
    const watches = (heard: readonly FromRuntime[]) => of_(heard, 'watch');

    it('tells the stage what the proximity and view listeners need, before any commands', async () => {
      const ls = [
        listener('proximityEnter', [], {
          args: { setA: list(of(CAT)), setB: list(of(DOG), of(CAT)), distance: num(2) },
        }),
        listener('proximityExit', [], {
          args: { setA: list(of(DOG)), setB: list(of(CAT)), distance: num(0) },
        }),
        listener('viewExit', [], { args: { set: list(of(DOG)) } }),
        listener('collisionStart', [], { args: { setA: list(of(CAT)), setB: list(of(DOG)) } }),
        listener('sceneStart', [say(of(CAT), text('hi'))]),
      ];
      const w = await run(ls, []);
      expect(watches(w.heard)).toEqual([
        {
          type: 'watch',
          watches: [
            { kind: 'proximity', a: ['cat'], b: ['dog', 'cat'], distance: 2 },
            { kind: 'proximity', a: ['dog'], b: ['cat'], distance: 0 },
            { kind: 'view', objects: ['dog'] },
          ],
        },
      ]);
      const types = w.heard.map((m) => m.type);
      expect(types.indexOf('watch')).toBeLessThan(types.indexOf('commands'));
    });

    it('is sent, empty, for a scene that watches nothing', async () => {
      const w = await run([], []);
      expect(watches(w.heard)).toEqual([{ type: 'watch', watches: [] }]);
    });

    it.each([
      ['a negative distance', { setA: list(of(CAT)), setB: list(of(DOG)), distance: num(-1) }],
      ['a set that is not a list', { setA: of(CAT), setB: list(of(DOG)), distance: num(1) }],
      ['a set holding a number', { setA: list(num(1)), setB: list(of(DOG)), distance: num(1) }],
    ])('refuses %s at the listener', async (_, args) => {
      const l = listener('proximityEnter', [], { args });
      const w = await run([l], []);
      expect(watches(w.heard)).toEqual([]);
      expect(of_(w.heard, 'error')[0]?.error).toMatchObject({ code: 'bad_value', node: l.id });
    });
  });
});

describe('what the viewer moves (spec 23)', () => {
  const PIG: FieldDecl = field('pig');
  const farm = (listeners: readonly ListenerDecl[]): Program => {
    const p = program([], listeners);
    return { ...p, types: p.types.map((type) => ({ ...type, fields: [CAT, DOG, PIG] })) };
  };
  const run = async (listeners: readonly ListenerDecl[], events: readonly ToRuntime[] = []) => {
    const w = await started(farm(listeners));
    await w.send({ type: 'advance', until: 0 });
    for (const e of events) await w.send(e);
    await w.send({ type: 'advance', until: micros(5) });
    return w;
  };
  const dropped = (object: string, ...onto: string[]): ToRuntime => ({
    type: 'event',
    event: { kind: 'dropped', object: objectId(object), onto: onto.map(objectId), at: 0 },
  });
  const drop = (
    objects: readonly FieldDecl[],
    onto: readonly FieldDecl[],
    words: string,
    details: Args = {},
  ) =>
    listener('droppedOn', [say(of(CAT), text(words))], {
      args: { objects: list(...objects.map(of)), onto: list(...onto.map(of)) },
      details,
    });
  const heardAt = async (ls: readonly ListenerDecl[], ...events: ToRuntime[]) =>
    said((await run(ls, events)).heard);

  it('tells the stage what can be moved, one watch for each block', async () => {
    const w = await run([
      listener('letViewerMove', [], { args: { objects: list(of(CAT), of(DOG)) } }),
      drop([CAT], [PIG], 'in'),
      listener('letViewerMove', [], { args: { objects: list(of(PIG)) } }),
    ]);
    expect(of_(w.heard, 'watch')).toEqual([
      {
        type: 'watch',
        watches: [
          { kind: 'viewerMove', objects: ['cat', 'dog'] },
          { kind: 'viewerMove', objects: ['pig'] },
        ],
      },
    ]);
  });

  it('refuses a list that holds no objects, at the block', async () => {
    const l = listener('letViewerMove', [], { args: { objects: list(num(1)) } });
    const w = await run([l]);
    expect(of_(w.heard, 'error')[0]?.error).toMatchObject({ code: 'bad_value', node: l.id });
  });

  it('runs nothing inside “let the viewer move”, however it’s moved', async () => {
    const l = listener('letViewerMove', [say(of(CAT), text('never'))], {
      args: { objects: list(of(CAT)) },
    });
    const drag: ToRuntime = {
      type: 'event',
      event: { kind: 'drag', object: objectId('cat'), at: 0 },
    };
    expect(await heardAt([l], drag, dropped('cat', 'dog'))).toEqual([]);
  });

  it('hands over what was dropped and what it’s on', async () => {
    const [object, target] = [param('object'), param('target')];
    const l = listener(
      'droppedOn',
      [say(ref(object), text('on')), say(ref(target), text('under'))],
      {
        args: { objects: list(of(CAT), of(PIG)), onto: list(of(DOG)) },
        params: [object, target],
      },
    );
    expect(await heardAt([l], dropped('pig', 'dog'))).toEqual(['0:pig on', '1:dog under']);
  });

  it('isn’t matched the other way round, or for anything it doesn’t name', async () => {
    const l = drop([CAT], [DOG], 'in');
    expect(await heardAt([l], dropped('dog', 'cat'))).toEqual([]);
    expect(await heardAt([l], dropped('cat', 'pig'))).toEqual([]);
    expect(await heardAt([l], dropped('pig', 'dog'))).toEqual([]);
  });

  it('counts only the first of what it’s on that a block names with that object', async () => {
    const right = drop([CAT], [DOG], 'right');
    const wrong = drop([CAT], [PIG], 'wrong');
    expect(await heardAt([wrong, right], dropped('cat', 'dog', 'pig'))).toEqual(['0:cat right']);
    expect(await heardAt([right, wrong], dropped('cat', 'pig', 'dog'))).toEqual(['0:cat wrong']);
    // The dog comes first, but only for the pig.
    const pigs = drop([PIG], [DOG], 'pigs only');
    expect(await heardAt([pigs, wrong], dropped('cat', 'dog', 'pig'))).toEqual(['0:cat wrong']);
  });

  it('runs every block that names the pair', async () => {
    const ls = [drop([CAT], [DOG], 'one'), drop([CAT, PIG], [PIG, DOG], 'two')];
    expect(await heardAt(ls, dropped('cat', 'dog'))).toEqual(['0:cat one', '0:cat two']);
  });

  it('runs again for the next drop, by its multipleEventPolicy', async () => {
    const twice = [dropped('cat', 'dog'), dropped('cat', 'dog')];
    const policy = (value: string): Args => ({
      multipleEventPolicy: { id: id(), kind: 'enum', type: 'MultipleEventPolicy', value },
    });
    const ignoring = drop([CAT], [DOG], 'in', policy('ignore'));
    expect(await heardAt([ignoring], ...twice)).toEqual(['0:cat in']);
    const together = drop([CAT], [DOG], 'in', policy('combine'));
    expect(await heardAt([together], ...twice)).toEqual(['0:cat in', '0:cat in']);
    // Unless it says, each drop has its turn.
    expect(await heardAt([drop([CAT], [DOG], 'in')], ...twice)).toEqual(['0:cat in', '1:cat in']);
  });

  it('keeps what each waiting drop was, and what it was on', async () => {
    const [object, target] = [param('object'), param('target')];
    const l = listener(
      'droppedOn',
      [say(ref(object), text('on')), say(ref(target), text('under'))],
      {
        args: { objects: list(of(CAT), of(PIG)), onto: list(of(DOG), of(PIG)) },
        params: [object, target],
      },
    );
    expect(await heardAt([l], dropped('pig', 'dog'), dropped('cat', 'pig'))).toEqual([
      '0:pig on',
      '1:dog under',
      '2:cat on',
      '3:pig under',
    ]);
  });

  it('forgets the drops still waiting when the scene ends, or starts again', async () => {
    const goTo: Statement = {
      id: id(),
      kind: 'call',
      target: self(),
      callee: { kind: 'story', name: 'goToScene' },
      args: { scene: text('s2') },
      details: {},
    };
    const ends = listener('droppedOn', [say(of(CAT), text('in')), goTo], {
      args: { objects: list(of(CAT)), onto: list(of(DOG)) },
    });
    const w = await run([ends], [dropped('cat', 'dog'), dropped('cat', 'dog')]);
    expect(said(w.heard)).toEqual(['0:cat in']);
    expect(of_(w.heard, 'sceneChange')).toHaveLength(1);

    const film = farm([drop([CAT], [DOG], 'in')]);
    const again = await started(film);
    await again.send({ type: 'advance', until: 0 });
    for (let i = 0; i < 3; i++) await again.send(dropped('cat', 'dog'));
    await again.send({ type: 'stop' });
    const before = again.heard.length;
    await again.send(load(film));
    await again.send({ type: 'start', mode: FIXED });
    await again.send({ type: 'advance', until: micros(5) });
    expect(said(again.heard.slice(before))).toEqual([]);
  });
});

describe('a scene variable (the owner’s choice of 2 Dec 2026; workplan 7.18)', () => {
  const GUESSES: FieldDecl = {
    id: nodeId('guessf'),
    kind: 'field',
    name: 'guesses',
    type: { kind: 'story', name: 'WholeNumber' },
    initial: { id: nodeId('guess0'), kind: 'wholeNumber', value: 0 },
  };
  const guesses = (): Expression => ({
    id: id(),
    kind: 'fieldRef',
    target: self(),
    field: GUESSES.id,
  });
  /** "set guesses to guesses + 1". */
  const counting = (): Statement => ({
    id: id(),
    kind: 'assign',
    target: guesses(),
    value: {
      id: id(),
      kind: 'arithmetic',
      op: 'add',
      left: guesses(),
      right: { id: id(), kind: 'wholeNumber', value: 1 },
    },
  });
  const withGuesses = (listeners: readonly ListenerDecl[]): Program => {
    const p = program([], listeners);
    return { ...p, types: [{ ...p.types[0]!, fields: [CAT, DOG, GUESSES] }] };
  };

  it('keeps its value from one run of a listener to the next, as a local doesn’t', async () => {
    const l = listener('clickOnScreen', [counting(), say(of(CAT), guesses(), 0.1)]);
    const w = await started(withGuesses([l]));
    await w.send({ type: 'advance', until: 0 });
    // A second apart: a listener still running lets a click go by.
    for (let i = 0; i < 3; i++) {
      await w.send(click(null, micros(i)));
      await w.send({ type: 'advance', until: micros(i + 0.5) });
    }
    expect(said(w.heard).map((s) => s.slice(s.indexOf(':') + 1))).toEqual([
      'cat 1',
      'cat 2',
      'cat 3',
    ]);
  });

  it('a key listener can go to another scene (D’s use case 9)', async () => {
    const goTo: Statement = {
      id: id(),
      kind: 'call',
      target: self(),
      callee: { kind: 'story', name: 'goToScene' },
      args: { scene: text('s2') },
      details: {},
    };
    const l = listener('keyPress', [counting(), say(of(CAT), guesses(), 0.1), goTo]);
    const w = await started(withGuesses([l]));
    await w.send({ type: 'advance', until: 0 });
    await w.send(key('a'));
    await w.send({ type: 'advance', until: micros(1) });
    expect(said(w.heard)).toEqual(['0:cat 1']);
    expect(of_(w.heard, 'sceneChange')).toEqual([
      expect.objectContaining({ ending: { kind: 'goToScene', scene: 's2' } }),
    ]);
  });
});

describe('the film’s own variables (section 3.1)', () => {
  const COINS = nodeId('coinsv');
  const coins = (): Expression => ({ id: id(), kind: 'filmRef', field: COINS });
  const add = (): Statement => ({
    id: id(),
    kind: 'assign',
    target: coins(),
    value: { id: id(), kind: 'arithmetic', op: 'add', left: coins(), right: num(1) },
  });
  const film = (body: readonly Statement[], listeners: readonly ListenerDecl[] = []): Program => ({
    ...program(body, listeners),
    variables: [
      {
        id: COINS,
        kind: 'field',
        name: 'coins',
        type: { kind: 'story', name: 'Number' },
        initial: num(2),
      },
    ],
  });
  const run = async (p: Program, variables?: Record<string, unknown>) => {
    const w = worker();
    await w.settle();
    await w.send({ ...load(p), ...(variables ? { variables } : {}) } as ToRuntime);
    await w.send({ type: 'start', mode: FIXED });
    return w;
  };
  const thousand = (): Statement => ({
    id: id(),
    kind: 'count',
    times: { id: id(), kind: 'wholeNumber', value: 1000 },
    body: [add()],
  });

  it('begin with the load’s values, or their start', async () => {
    for (const [variables, said_] of [
      [undefined, 'cat 2'],
      [{ [COINS]: 7 }, 'cat 7'],
      [{ [COINS]: 'seven', other1: 3 }, 'cat 2'],
    ] as const) {
      const w = await run(film([say(of(CAT), coins())]), variables);
      await w.send({ type: 'advance', until: micros(0.1) });
      expect(said(w.heard)).toEqual([`0:${said_}`]);
    }
  });

  it('tell each change with its time, once a moment, before the step’s commands', async () => {
    const w = await run(
      film([thousand(), say(of(CAT), coins(), 0.5), add(), say(of(CAT), coins())]),
    );
    await w.send({ type: 'advance', until: micros(0.4) });
    await w.send({ type: 'advance', until: micros(1) });
    expect(of_(w.heard, 'variables').map((m) => m.changes)).toEqual([
      [{ variable: COINS, value: 1002, at: 0 }],
      [{ variable: COINS, value: 1003, at: micros(0.5) }],
    ]);
    const types = w.heard.map((m) => m.type);
    expect(types.indexOf('variables')).toBeLessThan(types.indexOf('commands'));
  });

  it('say nothing in a film that sets none', async () => {
    const w = await run(film([say(of(CAT), coins())]));
    await w.send({ type: 'advance', until: micros(2) });
    expect(of_(w.heard, 'variables')).toEqual([]);
  });

  it('tell the last change before the scene ends', async () => {
    const goTo: Statement = {
      id: id(),
      kind: 'call',
      target: self(),
      callee: { kind: 'story', name: 'goToScene' },
      args: { scene: text('s2') },
      details: {},
    };
    const w = await run(film([add(), goTo]));
    await w.send({ type: 'advance', until: micros(1) });
    const types = w.heard.map((m) => m.type);
    expect(types.indexOf('variables')).toBeGreaterThan(0);
    expect(types.indexOf('variables')).toBeLessThan(types.indexOf('sceneChange'));
  });

  it('are refused in a load that isn’t a table of plain values', async () => {
    for (const variables of [[1], null, { [COINS]: { value: 1 } }, { [COINS]: NaN }]) {
      const w = worker();
      await w.settle();
      await w.send({ ...load(film([])), variables } as unknown as ToRuntime);
      expect(of_(w.heard, 'error')[0]?.error.code).toBe('protocol');
    }
  });

  it('stop the film when given what they can’t hold', async () => {
    const w = await run(film([{ id: id(), kind: 'assign', target: coins(), value: list(num(1)) }]));
    await w.send({ type: 'advance', until: micros(1) });
    expect(of_(w.heard, 'error')[0]?.error.code).toBe('bad_value');
  });
});

describe('the scene’s variables that the viewer sees (spec 22, section 2.1)', () => {
  const [POINTS, HIDDEN] = [nodeId('pointsv'), nodeId('hiddenv')];
  const read = (field: NodeId): Expression => ({
    id: id(),
    kind: 'fieldRef',
    target: self(),
    field,
  });
  const add = (field: NodeId): Statement => ({
    id: id(),
    kind: 'assign',
    target: read(field),
    value: { id: id(), kind: 'arithmetic', op: 'add', left: read(field), right: num(1) },
  });
  const run = async (body: readonly Statement[], points: Expression = num(2)) => {
    const p = program(body);
    const field = (name: NodeId, initial: Expression, shown?: string): FieldDecl => ({
      id: name,
      kind: 'field',
      name,
      type: { kind: 'story', name: 'Number' },
      initial,
      ...(shown === undefined ? {} : { shown }),
    });
    const fields = [field(HIDDEN, num(0)), field(POINTS, points, 'Points')];
    const types = p.types.map((t) =>
      t.methods.some((m) => m.id === MAIN) ? { ...t, fields: [...t.fields, ...fields] } : t,
    );
    const w = worker();
    await w.settle();
    await w.send(load({ ...p, types }));
    await w.send({ type: 'start', mode: FIXED });
    return w;
  };

  it('start with the scene, though nothing reads them, and tell each change once a moment', async () => {
    const thousand: Statement = {
      id: id(),
      kind: 'count',
      times: { id: id(), kind: 'wholeNumber', value: 1000 },
      body: [add(POINTS), add(HIDDEN)],
    };
    const w = await run([say(of(CAT), text('Hello.'), 0.5), thousand, say(of(CAT), text('Bye.'))]);
    await w.send({ type: 'advance', until: micros(0.4) });
    await w.send({ type: 'advance', until: micros(1) });
    expect(of_(w.heard, 'shown').map((m) => m.changes)).toEqual([
      [{ variable: POINTS, value: 2, at: 0 }],
      [{ variable: POINTS, value: 1002, at: micros(0.5) }],
    ]);
    const types = w.heard.map((m) => m.type);
    expect(types.indexOf('shown')).toBeLessThan(types.indexOf('commands'));
    expect(of_(w.heard, 'variables')).toEqual([]);
  });

  it('stop the scene as it starts if their start value can’t be worked out', async () => {
    const none: Expression = {
      id: id(),
      kind: 'arithmetic',
      op: 'divide',
      left: num(1),
      right: num(0),
    };
    const w = await run([say(of(CAT), text('Hello.'))], none);
    await w.send({ type: 'advance', until: micros(0.1) });
    expect(of_(w.heard, 'error')).toHaveLength(1);
    expect(said(w.heard)).toEqual([]);
  });
});
