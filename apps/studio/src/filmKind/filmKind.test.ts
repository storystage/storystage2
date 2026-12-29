import { nodeId, type Expression, type ListenerDecl, type Statement } from '@storystage/ast';
import {
  duplicateScene,
  exampleProduction,
  withFilmKind,
  type Production,
  type SceneId,
} from '@storystage/production';
import { describe, expect, it } from 'vitest';
import { NO_LENGTHS, lengthsOf, withLength } from '../lengths/sceneLengths.ts';
import { NO_TIMINGS, timingOf, withTiming } from '../production/runTiming.ts';
import { viewerOnlyScenes } from './filmKind.ts';

let ids = 0;
const id = () => nodeId(`kind${++ids}`);
const call = (name: string, scene?: string): Statement => ({
  id: id(),
  kind: 'call',
  target: { id: id(), kind: 'this' },
  callee: { kind: 'story', name },
  args: scene ? { scene: { id: id(), kind: 'text', value: scene } } : {},
  details: {},
});
const listener = (event: string, ...body: Statement[]): ListenerDecl => ({
  id: id(),
  kind: 'listener',
  event,
  args: {},
  details: {},
  params: [],
  body,
});

/** The example with four scenes; `code` gives a scene (by its place) its script and listeners. */
function film(
  code: Record<number, { script?: Statement[]; listeners?: ListenerDecl[] }>,
): Production {
  const base = exampleProduction();
  const last = base.manifest.runningOrder.at(-1)!.scene;
  let seed = 1;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const dup = duplicateScene(base, last, { heading: 'Again', label: 'Duplicate' }, random);
  if (!dup.ok) throw new Error('not duplicated');
  const p = dup.step.production;
  const methods = p.manifest.runningOrder.map(
    (r) => p.scenes.find((s) => s.id === r.scene)!.method,
  );
  return {
    ...p,
    program: {
      ...p.program,
      types: p.program.types.map((t) => {
        const n = methods.findIndex((m) => t.methods.some((x) => x.id === m)) + 1;
        const c = code[n];
        if (n === 0) return t;
        return {
          ...t,
          methods: t.methods.map((m) =>
            m.id === methods[n - 1] ? { ...m, body: c?.script ?? [] } : m,
          ),
          listeners: c?.listeners ?? [],
        };
      }),
    },
  };
}
const scenes = film({}).manifest.runningOrder.map((r) => r.scene);
/** The places, from 1, of the scenes only a click or key reaches. */
const cut = (p: Production) => viewerOnlyScenes(p).map((s: SceneId) => scenes.indexOf(s) + 1);
const goTo = (n: number) => call('goToScene', scenes[n - 1]!);

describe('scenes only a click or a key reaches', () => {
  it('names none where the running order gets to them all', () => {
    expect(cut(film({}))).toEqual([]);
    // Without its viewer, scene 1 goes on to scene 2, and so to 3 and 4.
    expect(cut(film({ 1: { listeners: [listener('clickOnScreen', goTo(3))] } }))).toEqual([]);
  });

  it('names one the script always jumps over, that a click goes to', () => {
    // A choice in scene 1: a click for 3; otherwise 2, which goes to the ending, 4.
    const p = film({
      1: { listeners: [listener('clickOnObject', goTo(3))] },
      2: { script: [call('say'), goTo(4)] },
    });
    expect(cut(p)).toEqual([3]);
    // A key does the same, and so does a crossfade.
    expect(
      cut(
        film({
          1: { listeners: [listener('keyPress', call('crossfade', scenes[2]))] },
          2: { script: [goTo(4)] },
        }),
      ),
    ).toEqual([3]);
  });

  it('names every scene after one that loops for ever, until it’s clicked', () => {
    const forever: Statement = {
      id: id(),
      kind: 'while',
      condition: { id: id(), kind: 'boolean', value: true },
      body: [call('turn')],
    };
    const click = listener('clickOnScreen', call('fadeToBlack'));
    expect(cut(film({ 2: { script: [forever], listeners: [click] } }))).toEqual([3, 4]);
    // A timer ends it without a viewer.
    const timer = listener('timer', goTo(3));
    expect(cut(film({ 2: { script: [forever], listeners: [click, timer] } }))).toEqual([]);
  });

  it('doesn’t name one it can’t be sure of, or one nothing reaches', () => {
    const clicks = { listeners: [listener('clickOnObject', goTo(3))] };
    const maybe: Statement = {
      id: id(),
      kind: 'if',
      condition: { id: id(), kind: 'boolean', value: true },
      then: [goTo(4)],
      else: [],
    };
    expect(cut(film({ 1: clicks, 2: { script: [maybe] } }))).toEqual([]);
    // Scene 3 is out of the film either way, so the switch changes nothing.
    expect(cut(film({ 2: { script: [goTo(4)] } }))).toEqual([]);
  });

  it('names one that only an answer reaches, as a linear film’s answers are all empty (27.6)', () => {
    const ask = (name: string): Expression => ({
      id: id(),
      kind: 'functionCall',
      target: { id: id(), kind: 'this' },
      callee: { kind: 'story', name },
      args: { message: { id: id(), kind: 'text', value: 'Which door?' } },
      details: {},
    });
    const is = (
      left: Expression,
      value: string,
      op: 'equal' | 'sameWord' = 'equal',
    ): Expression => ({
      id: id(),
      kind: 'compare',
      op,
      left,
      right: { id: id(), kind: 'text', value },
    });
    const either = (condition: Expression, yes: number, no: number) =>
      cut(
        film({
          1: { script: [{ id: id(), kind: 'if', condition, then: [goTo(yes)], else: [goTo(no)] }] },
          2: { script: [goTo(4)] },
        }),
      );
    // Yes goes to 3, and no to 2, which goes to 4.
    expect(either(ask('getBooleanFromUser'), 3, 2)).toEqual([3]);
    expect(either({ id: id(), kind: 'not', value: ask('getBooleanFromUser') }, 2, 3)).toEqual([3]);
    expect(either(is(ask('getStringFromUser'), 'left'), 3, 2)).toEqual([3]);
    expect(either(is(ask('getStringFromUser'), 'left', 'sameWord'), 3, 2)).toEqual([3]);
    // The empty answer goes there itself.
    expect(either(ask('getBooleanFromUser'), 2, 3)).toEqual([2]);
    // One it can't tell: what's asked is held in a variable.
    const held: Expression = { id: id(), kind: 'variableRef', variable: id() };
    expect(either(is(held, 'left'), 3, 2)).toEqual([]);
  });

  it('names one a timer went to while the scene waited (S2)', () => {
    // The scene now ends when its blocks do, which may be before the timer.
    const timer = listener('timer', goTo(3));
    const onward = { script: [goTo(4)] };
    expect(cut(film({ 1: { listeners: [listener('keyPress'), timer] }, 2: onward }))).toEqual([3]);
    // In a scene that never waited, the switch changes nothing.
    expect(cut(film({ 1: { listeners: [timer] }, 2: onward }))).toEqual([]);
  });

  it('ignores blocks below a jump, which never run (S2)', () => {
    const clicks = [listener('clickOnScreen', goTo(3))];
    const left = (...script: Statement[]) => cut(film({ 2: { script, listeners: clicks } }));
    expect(left(goTo(1), goTo(4))).toEqual([3, 4]);
    expect(left(goTo(1), call('fadeToBlack'))).toEqual([3, 4]);
    // Inside another block too, but not beside the jump in a "do together".
    const inside = (kind: 'doInOrder' | 'doTogether'): Statement => ({
      id: id(),
      kind,
      body: [goTo(1), goTo(4)],
    });
    expect(left(inside('doInOrder'))).toEqual([3, 4]);
    expect(left(inside('doTogether'))).toEqual([3]);
  });

  it('knows that a scene waiting for its viewer never moves on by itself (S2)', () => {
    // Nobody could get past scene 1 before the switch, so it cuts nothing off.
    const p = film({
      1: { listeners: [listener('clickOnScreen', goTo(1))] },
      3: { script: [goTo(2)], listeners: [listener('clickOnScreen', goTo(4))] },
    });
    expect(cut(p)).toEqual([]);
  });

  it('takes a jump to a scene worked out as it plays to go anywhere', () => {
    const somewhere = {
      ...(goTo(4) as Extract<Statement, { kind: 'call' }>),
      args: { scene: { id: id(), kind: 'variableRef' as const, variable: id() } },
    } as Statement;
    const clicks = { listeners: [listener('clickOnObject', goTo(3))] };
    expect(cut(film({ 1: clicks, 2: { script: [somewhere] } }))).toEqual([]);
  });

  it('ignores blocks that are switched off, and follows a procedure', () => {
    const clicks = { listeners: [listener('clickOnObject', goTo(3))] };
    const off = { ...goTo(4), enabled: false as const };
    expect(cut(film({ 1: clicks, 2: { script: [off] } }))).toEqual([]);

    const p = film({ 1: clicks, 2: { script: [] } });
    const jump = id();
    const second = p.scenes.find((s) => s.id === scenes[1])!.method;
    const types = p.program.types.map((t) => {
      const m = t.methods.find((x) => x.id === second);
      if (!m) return t;
      const run: Statement = {
        id: id(),
        kind: 'call',
        target: { id: id(), kind: 'this' },
        callee: { kind: 'user', method: jump },
        args: {},
        details: {},
      };
      return {
        ...t,
        methods: [
          { ...m, body: [run] },
          { ...m, id: jump, name: 'onward', body: [goTo(4)] },
        ],
      };
    });
    expect(cut({ ...p, program: { ...p.program, types } })).toEqual([3]);
  });
});

describe('what’s kept from before a switch (S2)', () => {
  const p = withFilmKind(film({ 2: { listeners: [listener('clickOnScreen')] } }), 'interactive');
  const linear = withFilmKind(p, 'linear');

  it('lets go of lengths and timings if the switch changes what plays', () => {
    const played = (scene: SceneId) => ({
      film: p,
      scene: {
        scene,
        transition: null,
        start: 0,
        length: 0,
        own: 7_000_000,
        waits: false,
      } as never,
      blocks: [{ scene, node: id(), at: 0 } as never],
    });
    let lengths = NO_LENGTHS;
    let timings = NO_TIMINGS;
    for (const scene of scenes.slice(0, 2)) {
      lengths = withLength(lengths, played(scene));
      timings = withTiming(timings, p, scene, { whole: true, length: 7, sounds: [] });
    }
    const now = (q: Production, n: number) => lengthsOf(lengths, q, scenes[n - 1]!).now?.seconds;
    const changed = (q: Production, n: number) => timingOf(timings, q, scenes[n - 1]!)?.changed;
    expect([now(p, 1), now(p, 2)]).toEqual([7, 7]);
    expect([now(linear, 1), now(linear, 2)]).toEqual([undefined, undefined]);
    expect([changed(p, 1), changed(p, 2)]).toEqual([false, false]);
    expect([changed(linear, 1), changed(linear, 2)]).toEqual([true, true]);
  });

  it('keeps them if there’s nothing for a viewer to do', () => {
    const plain = film({});
    const timings = withTiming(NO_TIMINGS, plain, scenes[0]!, {
      whole: true,
      length: 7,
      sounds: [],
    });
    const other = withFilmKind(plain, 'interactive');
    expect(timingOf(timings, other, scenes[0]!)?.changed).toBe(false);
  });
});
