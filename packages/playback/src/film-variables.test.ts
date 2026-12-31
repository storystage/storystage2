/** The film's own variables from one scene to the next (`docs/spec/18-runtime.md`, section 3.1). */
import {
  nodeId,
  withoutShown,
  type Expression,
  type FieldDecl,
  type ListenerDecl,
  type NodeId,
  type Statement,
} from '@storystage/ast';
import {
  exampleProduction,
  filmKindFor,
  sceneId,
  withFilmKind,
  type Production,
} from '@storystage/production';
import { inMemoryPorts, serve, type Timers } from '@storystage/runtime';
import { FakeStage } from '@storystage/stage/testing';
import { STORY_LIBRARY, micros, type StageCommand } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { measure } from './measure.ts';
import { Playback, type PlaybackEvent, type PlaybackOptions } from './playback.ts';

let counter = 0;
const id = (): NodeId => nodeId(`v${(counter++).toString(36).padStart(5, '0')}`);
const COINS = nodeId('coinsv');
const WORD = nodeId('wordvv');
const num = (value: number): Expression => ({ id: id(), kind: 'wholeNumber', value });
const text = (value: string): Expression => ({ id: id(), kind: 'text', value });
const film = (field: NodeId): Expression => ({ id: id(), kind: 'filmRef', field });
const variable = (field: NodeId, name: string, type: string, initial: Expression): FieldDecl => ({
  id: field,
  kind: 'field',
  name,
  type: { kind: 'story', name: type },
  initial,
});
const set = (field: NodeId, value: Expression): Statement => ({
  id: id(),
  kind: 'assign',
  target: film(field),
  value,
});
const addCoins = (n: number) =>
  set(COINS, { id: id(), kind: 'arithmetic', op: 'add', left: film(COINS), right: num(n) });
const onScene = (name: string, args: Record<string, Expression>) =>
  ({
    id: id(),
    kind: 'call',
    target: { id: id(), kind: 'this' },
    callee: { kind: 'story', name },
    args,
    details: {},
  }) as Statement;
const wait = (seconds: number) =>
  onScene('delay', { duration: { id: id(), kind: 'number', value: seconds } });
const goTo = (scene: string) => onScene('goToScene', { scene: text(scene) });
const when = (event: string, body: readonly Statement[], seconds?: number): ListenerDecl => ({
  id: id(),
  kind: 'listener',
  event,
  args: seconds === undefined ? {} : { seconds: { id: id(), kind: 'number', value: seconds } },
  details: {},
  params: [],
  body,
});

interface Code {
  readonly body?: readonly Statement[];
  readonly listeners?: readonly ListenerDecl[];
}

/** The example's three scenes, each with only this code, and two film variables. */
function filmOf(...code: readonly Code[]): Production {
  const p = exampleProduction();
  const methods = p.scenes.map((s) => s.method);
  const program = {
    ...p.program,
    types: p.program.types.map((t) => {
      const scene = methods.findIndex((m) => t.methods.some((x) => x.id === m));
      if (scene < 0) return t;
      const { body = [], listeners = [] } = code[scene] ?? {};
      return {
        ...t,
        listeners,
        methods: t.methods.map((m) => (m.id === methods[scene] ? { ...m, body } : m)),
      };
    }),
    variables: [
      variable(COINS, 'coins', 'WholeNumber', num(0)),
      variable(WORD, 'word', 'Text', text('none')),
    ],
  };
  return withFilmKind({ ...p, program }, filmKindFor(program));
}

const settle = async () => {
  for (let i = 0; i < 50; i++) await Promise.resolve();
};

function runtime() {
  const { main, worker } = inMemoryPorts();
  const timers: Timers = { now: () => 0, every: () => () => undefined };
  serve(worker, STORY_LIBRARY, timers);
  return main;
}

/** Plays a film at `fps`, and gives each scene with the coins and the word it began with. */
async function play(
  production: Production,
  options: Partial<PlaybackOptions> & {
    fps?: number;
    seconds?: number;
    each?: (t: number, p: Playback) => void;
  } = {},
) {
  const { fps = 30, seconds = 20, each, ...more } = options;
  await settle();
  const playback = new Playback({
    production,
    stage: new FakeStage(),
    port: runtime(),
    mode: 'production',
    seed: 1,
    ...more,
  });
  const starts: string[] = [];
  const errors: string[] = [];
  playback.on((e: PlaybackEvent) => {
    if (e.kind === 'scene') starts.push(`${e.scene} ${e.variables[COINS]} ${e.variables[WORD]}`);
    if (e.kind === 'error') errors.push(e.error.detail ?? e.error.code);
  });
  await playback.start();
  for (let frame = 1; frame <= seconds * fps && !playback.ended(); frame++) {
    each?.(frame / fps, playback);
    await playback.frame(micros(frame / fps));
  }
  expect(errors).toEqual([]);
  return { starts, playback };
}

describe('film variables', () => {
  it('go from scene to scene, whichever way a scene ends, and into its code', async () => {
    const seen = [
      {
        id: id(),
        kind: 'if' as const,
        condition: ifCoins(3),
        then: [set(WORD, text('three'))],
        else: [],
      },
    ];
    const { starts } = await play(
      filmOf(
        { body: [addCoins(3), wait(0.5)] },
        { body: [...seen, addCoins(1), wait(0.2), goTo('s3')] },
        { body: [wait(0.1)] },
      ),
    );
    expect(starts).toEqual(['s1 0 none', 's2 3 none', 's3 4 three']);
  });

  it('are kept when the story goes back, and begin again only with the film', async () => {
    const back: Statement = {
      id: id(),
      kind: 'if',
      condition: ifCoins(1),
      then: [goTo('s1')],
      else: [],
    };
    const p = filmOf({ body: [addCoins(1), wait(0.1)] }, { body: [wait(0.1), back] }, {});
    const first = ['s1 0 none', 's2 1 none', 's1 1 none', 's2 2 none', 's3 2 none'];
    expect((await play(p)).starts).toEqual(first);
    expect((await play(p)).starts).toEqual(first);
  });

  it('count what a scene did up to its end, at any picture rate, not what runs on after', async () => {
    // A scene of 1 second, and a timer that adds a coin every 0.24: at 0.24, 0.48, 0.72 and 0.96.
    // The next, at 1.2, is before the fade ends; the runtime runs 0.1 s ahead of the picture.
    const p = filmOf(
      { body: [wait(1)], listeners: [when('timer', [addCoins(1)], 0.24)] },
      { body: [wait(1)], listeners: [when('timer', [addCoins(1)], 0.24)] },
    );
    for (const fps of [7, 24, 30, 60, 144]) {
      const { starts } = await play(p, { fps });
      expect(starts, `${fps}`).toEqual(['s1 0 none', 's2 4 none', 's3 8 none']);
    }
  });

  it('say what they hold at the picture’s time, which is behind the runtime’s', async () => {
    const p = filmOf({ body: [wait(0.5), addCoins(1), wait(5)] });
    const { playback } = await play(p, { seconds: 0.45 });
    expect(playback.filmAt(micros(0.45))[COINS]).toBe(0);
    expect(playback.filmAt(micros(0.5))[COINS]).toBe(1);
  });

  it('keep what a viewer’s click changed, and the click that ended the scene', async () => {
    const p = filmOf({
      listeners: [
        when('clickOnScreen', [addCoins(5), goTo('s3')]),
        when('keyPress', [addCoins(2)]),
      ],
    });
    const { starts } = await play(p, {
      seconds: 3,
      each: (t, playback) => {
        if (Math.abs(t - 1) < 0.001) playback.event({ kind: 'key', key: 'a', at: micros(1) });
        if (Math.abs(t - 2) < 0.001)
          playback.event({ kind: 'click', object: null, x: 0.5, y: 0.5, at: micros(2) });
      },
    });
    expect(starts).toEqual(['s1 0 none', 's3 7 none']);
  });

  it('begin with the values given, in the scene played, and leave the film as it is', async () => {
    const p = filmOf({}, { body: [addCoins(1), wait(0.1)] });
    const before = JSON.stringify(p);
    const { starts } = await play(p, {
      from: sceneId('s2'),
      variables: { [COINS]: 10, [WORD]: 3, gone12: 'x' },
    });
    expect(starts).toEqual(['s2 10 none', 's3 11 none']);
    const rehearsed = await play(p, {
      mode: 'rehearse',
      from: sceneId('s2'),
      variables: { [COINS]: 4 },
    });
    expect(rehearsed.starts).toEqual(['s2 4 none']);
    expect(JSON.stringify(p)).toBe(before);
  });

  it('are in the measured film, scene by scene', async () => {
    const timeline = await measure({
      production: filmOf({ body: [addCoins(2), wait(0.1)] }, { body: [set(WORD, text('b'))] }),
      stage: new FakeStage(),
      port: runtime(),
      seed: 1,
    });
    expect(timeline.scenes.map((s) => s.variables)).toEqual([
      { [COINS]: 0, [WORD]: 'none' },
      { [COINS]: 2, [WORD]: 'none' },
      { [COINS]: 2, [WORD]: 'b' },
    ]);
  });

  it('say their words in a scene, as any value does', async () => {
    const p = filmOf({ body: [addCoins(12), sayCoins()] });
    const stage = new FakeStage();
    await play(p, { stage, seconds: 1 });
    const said = stage.calls
      .filter((c) => c.method === 'schedule')
      .flatMap((c) => c.args[0] as StageCommand[])
      .flatMap((c) => (c.kind === 'say' ? [c.text] : []));
    expect(said).toEqual(['12 coins']);
  });
});

/** The variables on the viewer's screen (spec 22, section 2.1). */
describe('variables shown to the viewer', () => {
  const POINTS = nodeId('pointsv');
  /** `p` with the film's coins shown, and points of the first scene's own, which begin at 5. */
  const showing = (p: Production): Production => {
    const first = p.scenes[0]!.method;
    const points = { ...variable(POINTS, 'points', 'Number', num(5)), shown: 'Points' };
    return {
      ...p,
      program: {
        ...p.program,
        types: p.program.types.map((t) =>
          t.methods.some((m) => m.id === first) ? { ...t, fields: [...t.fields, points] } : t,
        ),
        variables: p.program.variables!.map((v) => (v.id === COINS ? { ...v, shown: 'Coins' } : v)),
      },
    };
  };
  const points = (): Expression => ({
    id: id(),
    kind: 'fieldRef',
    target: { id: id(), kind: 'this' },
    field: POINTS,
  });
  const score = (to: number): Statement => ({
    id: id(),
    kind: 'assign',
    target: points(),
    value: num(to),
  });
  /** What the screen says, each time it changes: when, and the words with their values. */
  async function watch(p: Production, options: Parameters<typeof play>[1] = {}) {
    const seen: string[] = [];
    let now = 0;
    let listening = false;
    await play(p, {
      viewer: true,
      ...options,
      each: (t, playback) => {
        now = t;
        if (listening) return;
        listening = true;
        playback.on((e) => {
          if (e.kind !== 'shown') return;
          expect(playback.shown()).toBe(e.shown);
          seen.push(`${now.toFixed(1)} ${e.shown.map((v) => `${v.words} ${v.value}`).join(', ')}`);
        });
      },
    });
    return seen;
  }
  const game = (p: Production) => withFilmKind(showing(p), 'interactive');
  const story = () =>
    filmOf(
      { body: [wait(1), score(6), addCoins(1), wait(1)] },
      { body: [wait(1), addCoins(2), wait(1)] },
    );

  it('change as the picture gets there, not as the runtime does: a scene’s go with it', async () => {
    // At 10 pictures a second, and the runtime 0.1 s ahead.
    expect(await watch(game(story()), { fps: 10 })).toEqual([
      '0.1 Coins 0, Points 5',
      '1.0 Coins 1, Points 6',
      '2.0 Coins 1',
      '3.0 Coins 3',
    ]);
  });

  it('are never on the screen of a linear film, or with nobody watching', async () => {
    expect(await watch(withFilmKind(showing(story()), 'linear'))).toEqual([]);
    expect(await watch(game(story()), { viewer: false })).toEqual([]);
  });

  it('leave the film as it is in every other way', async () => {
    const lengths = async (p: Production) =>
      (await measure({ production: p, stage: new FakeStage(), port: runtime(), seed: 1 })).scenes;
    const p = game(story());
    const plain = { ...p, program: withoutShown(p.program) };
    expect(plain).not.toEqual(p);
    expect(await lengths(p)).toEqual(await lengths(plain));
    expect(await lengths(p)).toHaveLength(3);
  });

  it('go from the screen when play is stopped', async () => {
    const { playback } = await play(game(story()), { viewer: true, seconds: 0.5 });
    expect(playback.shown()).toHaveLength(2);
    await playback.stop();
    expect(playback.shown()).toEqual([]);
  });
});

function ifCoins(n: number): Expression {
  return { id: id(), kind: 'compare', op: 'equal', left: film(COINS), right: num(n) };
}

function sayCoins(): Statement {
  return {
    id: id(),
    kind: 'call',
    target: {
      id: id(),
      kind: 'fieldRef',
      target: { id: id(), kind: 'this' },
      field: nodeId('scene1p'),
    },
    callee: { kind: 'story', name: 'say' },
    args: { text: { id: id(), kind: 'join', left: film(COINS), right: text(' coins') } },
    details: {},
  };
}
