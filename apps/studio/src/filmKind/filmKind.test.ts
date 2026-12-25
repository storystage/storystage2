import { nodeId, type ListenerDecl, type Statement } from '@storystage/ast';
import {
  duplicateScene,
  exampleProduction,
  type Production,
  type SceneId,
} from '@storystage/production';
import { describe, expect, it } from 'vitest';
import { newProduction } from '../storyboard/edits.ts';
import { filmKind, setFilmKind, viewerOnlyScenes } from './filmKind.ts';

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

describe('linear or interactive (0097)', () => {
  it('starts a new film linear', () => {
    expect(filmKind(newProduction())).toBe('linear');
  });

  it('opens a film with a click or key event as interactive', () => {
    expect(filmKind(film({ 2: { listeners: [listener('keyPress')] } }))).toBe('interactive');
    expect(filmKind(film({ 2: { listeners: [listener('timer')] } }))).toBe('linear');
  });

  it('switches, and leaves the blocks alone', () => {
    const p = film({ 2: { listeners: [listener('clickOnScreen', goTo(4))] } });
    const linear = setFilmKind(p, 'linear');
    expect(filmKind(linear)).toBe('linear');
    expect(linear.program).toBe(p.program);
    expect(filmKind(setFilmKind(linear, 'interactive'))).toBe('interactive');
  });
});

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
