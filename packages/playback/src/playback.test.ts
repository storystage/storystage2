import {
  nodeId,
  type Args,
  type Expression,
  type ListenerDecl,
  type NodeId,
  type Statement,
} from '@storystage/ast';
import {
  TRACK_TYPE,
  checkReferences,
  exampleProduction,
  filmKindFor,
  sceneId,
  withFilmKind,
  type Production,
} from '@storystage/production';
import {
  RUNTIME_ERROR_CODES,
  inMemoryPorts,
  serve,
  type FromRuntime,
  type NoItem,
  type Port,
  type Timers,
  type ToRuntime,
} from '@storystage/runtime';
import { FakeStage, type FakeStageOptions } from '@storystage/stage/testing';
import {
  CAMERA,
  IDENTITY,
  SCENE,
  STORY_LIBRARY,
  StageError,
  micros,
  objectId,
  type StageCommand,
  type Transform,
  type StageQuery,
  type Vec3,
} from '@storystage/story-api';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveClock } from './clock.ts';
import { fastForward } from './fast-forward.ts';
import { FILM_CAP, measure } from './measure.ts';
import { Playback, type PlaybackEvent, type PlaybackOptions } from './playback.ts';
import { ERROR_WORDS, NEWER_WORDS, errorWords, noItemWords } from './words.ts';

// ---- A production to play --------------------------------------------------------------------

let counter = 0;
const id = (): NodeId => nodeId(`p${(counter++).toString(36).padStart(5, '0')}`);
const self = (): Expression => ({ id: id(), kind: 'this' });
/** Scene 1's objects, from the example production. */
const PENGUIN = nodeId('scene1p');
const FOX = nodeId('scene1f');
const the = (field: NodeId): Expression => ({ id: id(), kind: 'fieldRef', target: self(), field });
const text = (value: string): Expression => ({ id: id(), kind: 'text', value });
const say = (words: string | Expression): Statement => ({
  id: id(),
  kind: 'call',
  target: the(PENGUIN),
  callee: { kind: 'story', name: 'say' },
  args: { text: typeof words === 'string' ? text(words) : words },
  details: {},
});

const whole = (value: number): Expression => ({ id: id(), kind: 'wholeNumber', value });
/** A list of whole numbers called squares, and an item of it. */
const WHOLE = { kind: 'story', name: 'WholeNumber' } as const;
const squaresOf = (length: number) =>
  ({
    id: id(),
    kind: 'local',
    name: 'squares',
    type: { kind: 'array', of: WHOLE },
    value: {
      id: id(),
      kind: 'arrayOf',
      of: WHOLE,
      items: Array.from({ length }, () => whole(0)),
    },
  }) as const;
const item = (list: { readonly id: NodeId }, place: number): Expression => ({
  id: id(),
  kind: 'arrayItem',
  array: { id: id(), kind: 'variableRef', variable: list.id },
  index: whole(place),
});
const goTo = (scene: string): Statement => ({
  id: id(),
  kind: 'call',
  target: self(),
  callee: { kind: 'story', name: 'goToScene' },
  args: { scene: text(scene) },
  details: {},
});

/** The example production, with scene 1's code and listeners replaced: interactive if they are. */
function withSceneOne(
  body: readonly Statement[],
  listeners: readonly ListenerDecl[] = [],
): Production {
  const p = exampleProduction();
  const [first, ...rest] = p.program.types;
  const method = { ...first!.methods[0]!, body };
  const program = { ...p.program, types: [{ ...first!, methods: [method], listeners }, ...rest] };
  return withFilmKind({ ...p, program }, filmKindFor(program));
}

const listener = (event: string, body: readonly Statement[], args = {}): ListenerDecl => ({
  id: id(),
  kind: 'listener',
  event,
  args,
  details: {},
  params: [],
  body,
});

// ---- Playing it ------------------------------------------------------------------------------

const settle = async () => {
  for (let i = 0; i < 50; i++) await Promise.resolve();
};

/** A runtime worker over in-memory ports. `tap` sees what the driver sends it. */
function runtime(
  tap: (m: ToRuntime) => void = () => undefined,
  blocks: Parameters<typeof serve>[1] = STORY_LIBRARY,
) {
  const { main, worker } = inMemoryPorts();
  const timers: Timers = { now: () => 0, every: () => () => undefined };
  serve(worker, blocks, timers);
  const port: Port<ToRuntime, FromRuntime> = {
    post: (m) => {
      tap(m);
      main.post(m);
    },
    listen: (l) => main.listen(l),
  };
  return port;
}

/**
 * The fixed-step loop the export runs: frames at 30 a second until play ends or `seconds` pass.
 * `at` runs something before a given frame.
 */
async function play(
  production: Production,
  options: {
    mode?: 'production' | 'rehearse';
    from?: string;
    seconds?: number;
    disabled?: readonly NodeId[];
    shelf?: PlaybackOptions['shelf'];
    viewer?: boolean;
    port?: Port<ToRuntime, FromRuntime>;
    at?: (t: number, playback: Playback, stage: FakeStage) => void | Promise<void>;
    refuses?: FakeStageOptions['refuses'];
  } = {},
) {
  await settle();
  const stage = new FakeStage(options.refuses ? { refuses: options.refuses } : {});
  const playback = new Playback({
    production,
    stage,
    port: options.port ?? runtime(),
    mode: options.mode ?? 'production',
    seed: 1,
    ...(options.from === undefined ? {} : { from: sceneId(options.from) }),
    ...(options.disabled === undefined ? {} : { disabled: options.disabled }),
    ...(options.shelf === undefined ? {} : { shelf: options.shelf }),
    ...(options.viewer === undefined ? {} : { viewer: options.viewer }),
  });
  const events: PlaybackEvent[] = [];
  playback.on((e) => events.push(e));
  await playback.start();
  for (let frame = 1; frame <= (options.seconds ?? 20) * 30 && !playback.ended(); frame++) {
    const t = micros(frame / 30);
    await options.at?.(t, playback, stage);
    await playback.frame(t);
  }
  return { events, stage, playback };
}

const scenes = (events: readonly PlaybackEvent[]) =>
  events.flatMap((e) =>
    e.kind === 'scene' ? [`${e.scene} ${e.transition?.kind ?? 'start'}`] : [],
  );
const said = (stage: FakeStage) =>
  stage.calls
    .filter((c) => c.method === 'schedule')
    .flatMap((c) => c.args[0] as StageCommand[])
    .flatMap((c) => (c.kind === 'say' ? [c.text] : []));
const ended = (events: readonly PlaybackEvent[]) => events.filter((e) => e.kind === 'ended');

describe('playing a production', () => {
  it('plays the running order through with its transitions, and ends', async () => {
    const { events, stage } = await play(exampleProduction());
    expect(scenes(events)).toEqual(['s1 start', 's2 cut', 's3 fadeToBlack']);
    expect(said(stage)).toEqual([
      'Oh no, the ice is moving!',
      "Don't be scared. I'm lost too.",
      'Home! Thank you, Fox.',
    ]);
    expect(ended(events)).toEqual([{ kind: 'ended', stopped: false }]);
  });

  it('loads each scene onto the stage, with the fade the player asks for', async () => {
    const { stage } = await play(exampleProduction());
    expect(stage.calls.filter((c) => c.method === 'load')).toHaveLength(3);
    const fades = stage.calls
      .filter((c) => c.method === 'schedule')
      .flatMap((c) => c.args[0] as StageCommand[])
      .filter((c) => c.kind === 'fade');
    expect(fades.map((f) => (f.kind === 'fade' ? f.to : null))).toEqual([1, 1, 0]);
  });

  it('gives scene start times on the film’s clock', async () => {
    const { events } = await play(exampleProduction());
    const starts = events.flatMap((e) => (e.kind === 'scene' ? [e.at] : []));
    expect(starts[0]).toBe(0);
    expect(starts[1]).toBeGreaterThanOrEqual(micros(1));
    expect(starts[2]).toBeGreaterThan(starts[1]!);
  });

  it('plays the same way every time', async () => {
    const once = async () => {
      const { events } = await play(exampleProduction());
      return events.filter((e) => e.kind !== 'running');
    };
    expect(await once()).toEqual(await once());
  });

  it("asks the stage to draw a crossfade, over the new scene's time", async () => {
    const p = exampleProduction();
    const order = p.manifest.runningOrder.map((e, i) =>
      i === 1 ? { ...e, transition: { kind: 'crossfade' as const, duration: micros(0.5) } } : e,
    );
    const { events, stage } = await play({
      ...p,
      manifest: { ...p.manifest, runningOrder: order },
    });
    expect(scenes(events)).toEqual(['s1 start', 's2 cut', 's3 crossfade']);
    const loads = stage.calls.filter((c) => c.method === 'load');
    expect(loads.map((c) => c.args[1])).toEqual([undefined, undefined, { crossfade: micros(0.5) }]);
    expect(events.filter((e) => e.kind === 'crossfade')).toEqual([
      { kind: 'crossfade', from: 's2', to: 's3', duration: micros(0.5) },
    ]);
  });

  it('hands the stage the next scene to get ready, in a production only', async () => {
    const preloads = (stage: FakeStage) =>
      stage.calls
        .filter((c) => c.method === 'preload')
        .map((c) => (c.args[0] as { readonly objects: readonly unknown[] }).objects.length);
    const p = exampleProduction();
    const { stage } = await play(p);
    // After loading s1, s2 is likely; after s2, s3; after s3, nothing.
    expect(preloads(stage)).toHaveLength(2);
    const order = stage.calls.map((c) => c.method).filter((m) => m === 'load' || m === 'preload');
    expect(order).toEqual(['load', 'preload', 'load', 'preload', 'load']);
    const { stage: rehearsal } = await play(p, { mode: 'rehearse' });
    expect(preloads(rehearsal)).toEqual([]);
  });

  it('starts from a given scene', async () => {
    const { events } = await play(exampleProduction(), { from: 's2' });
    expect(scenes(events)).toEqual(['s2 start', 's3 fadeToBlack']);
  });
});

describe('Rehearse', () => {
  it('plays one scene, and ends when the scene does', async () => {
    const { events } = await play(exampleProduction(), { mode: 'rehearse', from: 's2' });
    expect(scenes(events)).toEqual(['s2 start']);
    expect(events.filter((e) => e.kind === 'next')).toEqual([]);
    expect(ended(events)).toEqual([{ kind: 'ended', stopped: false }]);
  });

  it('says what comes next, instead of going on, at a block that goes to another scene', async () => {
    const { events } = await play(withSceneOne([say('off we go'), goTo('s3')]), {
      mode: 'rehearse',
    });
    expect(scenes(events)).toEqual(['s1 start']);
    expect(events.filter((e) => e.kind === 'next')).toEqual([
      { kind: 'next', scene: 's3', heading: 'Ice shelf, evening' },
    ]);
    expect(ended(events)).toEqual([{ kind: 'ended', stopped: false }]);
  });

  it('skips blocks switched off for the run', async () => {
    const off = say('switched off');
    const { stage } = await play(withSceneOne([off, say('on')]), {
      mode: 'rehearse',
      disabled: [off.id],
    });
    expect(said(stage)).toEqual(['on']);
  });

  it('reports the running blocks as they change', async () => {
    const first = say('one');
    const second = say('two');
    const { events } = await play(withSceneOne([first, second]), { mode: 'rehearse' });
    const running = events.flatMap((e) => (e.kind === 'running' ? [e.nodes] : []));
    expect(running).toContainEqual([first.id]);
    expect(running).toContainEqual([second.id]);
  });

  it('stops from outside, and puts the set-up back', async () => {
    const posted: ToRuntime[] = [];
    const port = runtime((m) => posted.push(m));
    const { events, stage } = await play(withSceneOne([say('one'), say('two'), say('three')]), {
      mode: 'rehearse',
      port,
      at: async (t, playback) => {
        if (t === micros(0.5)) await playback.stop();
      },
    });
    expect(ended(events)).toEqual([{ kind: 'ended', stopped: true }]);
    expect(posted.at(-1)).toEqual({ type: 'stop' });
    const loads = stage.calls.filter((c) => c.method === 'load');
    expect(loads.at(-1)!.args[0]).toEqual(exampleProduction().scenes[0]!.setup);
    expect(said(stage)).toEqual(['one']);
  });
});

describe('the runtime’s messages', () => {
  it('times a walk from where an instant move put the walker (S4, 26 Dec)', async () => {
    const call = (name: string, args: Args, details: Args = {}): Statement => ({
      id: id(),
      kind: 'call',
      target: the(PENGUIN),
      callee: { kind: 'story', name },
      args,
      details,
    });
    const number = (value: number): Expression => ({ id: id(), kind: 'number', value });
    const move = () =>
      call(
        'move',
        {
          direction: { id: id(), kind: 'enum', type: 'MoveDirection', value: 'left' },
          amount: number(20),
        },
        { duration: number(0) },
      );
    const walk = () => call('walkTo', { target: the(FOX) });
    const walkTime = async (body: readonly Statement[]) => {
      const { stage, events } = await play(withSceneOne(body), { mode: 'rehearse' });
      expect(events.filter((e) => e.kind === 'error')).toEqual([]);
      const walks = stage.calls
        .filter((c) => c.method === 'schedule')
        .flatMap((c) => c.args[0] as StageCommand[])
        .filter((c) => c.kind === 'walk');
      expect(walks).toHaveLength(1);
      return walks[0]!.duration;
    };
    const delay = (seconds: number) => call('delay', { duration: number(seconds) });
    // Long after the move, in a step of its own.
    const apart = await walkTime([move(), delay(1), walk()]);
    expect(await walkTime([move(), walk()])).toBe(apart);
    // Within the runtime's lookahead, so still in the same step.
    expect(await walkTime([move(), delay(0.05), walk()])).toBe(apart);
    // From where it stood before the move, it's another time.
    expect(await walkTime([walk()])).not.toBe(apart);
  });

  describe('answers a question asked straight after an instant change with the change made', () => {
    const penguin = objectId('penguin');
    const fox = objectId('fox');
    const lamp = objectId('lamp');
    type Change = StageCommand extends infer C
      ? C extends unknown
        ? Omit<C, 'seq' | 'start' | 'duration' | 'style'>
        : never
      : never;
    type Query = StageQuery extends infer Q ? (Q extends unknown ? Omit<Q, 'at'> : never) : never;
    const toFox: Change = { kind: 'moveTo', object: penguin, target: fox };
    /** For each kind of question, a change that its answer depends on. */
    const cases: Record<
      // A model's joints never change.
      Exclude<StageQuery['kind'], 'jointChain'>,
      { readonly change: Change; readonly query: Query }
    > = {
      transform: { change: toFox, query: { kind: 'transform', object: penguin } },
      drawn: { change: toFox, query: { kind: 'drawn', object: penguin } },
      distance: { change: toFox, query: { kind: 'distance', from: penguin, to: fox } },
      isColliding: { change: toFox, query: { kind: 'isColliding', a: penguin, b: fox } },
      isVisible: {
        change: { kind: 'opacity', object: penguin, to: 0 },
        query: { kind: 'isVisible', object: penguin },
      },
      size: {
        change: { kind: 'resize', object: penguin, factor: { x: 2, y: 2, z: 2 } },
        query: { kind: 'size', object: penguin },
      },
      look: {
        change: { kind: 'paint', object: penguin, paint: '#ff0000' },
        query: { kind: 'look', object: penguin },
      },
      vehicle: {
        change: { kind: 'vehicle', object: penguin, vehicle: fox },
        query: { kind: 'vehicle', object: penguin },
      },
      sceneLook: {
        change: { kind: 'atmosphere', object: SCENE, colour: '#ff0000' },
        query: { kind: 'sceneLook' },
      },
      lamp: {
        change: { kind: 'lamp', object: lamp, reach: 7 },
        query: { kind: 'lamp', object: lamp },
      },
      lens: {
        change: { kind: 'lens', object: CAMERA, verticalAngle: 0.05 },
        query: { kind: 'lens' },
      },
      naturalDuration: {
        change: { kind: 'moveTo', object: penguin, target: { x: 20, y: 0, z: 0 } },
        query: {
          kind: 'naturalDuration',
          action: { kind: 'walk', object: penguin, to: fox, gait: 'walk' },
        },
      },
    };

    /** The stage's answer in a film that makes the change (or doesn't), waits, then asks. */
    const answer = async (change: Change | null, query: Query, wait: number) => {
      const answers: unknown[] = [];
      const port = runtime(undefined, {
        ...STORY_LIBRARY,
        // Stands in for a block that changes something and one that asks, one after the other.
        *say(_call, context) {
          if (change)
            context.emit({ ...change, duration: 0, style: 'beginAndEndGently' } as Parameters<
              typeof context.emit
            >[0]);
          yield { kind: 'sleep', duration: micros(wait) };
          answers.push(yield { kind: 'ask', query: { ...query, at: context.now } as StageQuery });
          return null;
        },
      });
      const p = withSceneOne([say('ask')]);
      const [first, ...rest] = p.scenes;
      const light = {
        id: lamp,
        model: { standIn: 'lamp' },
        class: 'Light',
        transform: IDENTITY,
      } as const;
      const setup = { ...first!.setup, objects: [...first!.setup.objects, light] };
      const production = { ...p, scenes: [{ ...first!, setup }, ...rest] };
      const { events } = await play(production, { mode: 'rehearse', port });
      expect(events.filter((e) => e.kind === 'error')).toEqual([]);
      expect(answers).toHaveLength(1);
      return answers[0];
    };

    it.each(Object.entries(cases))('%s', async (_, { change, query }) => {
      const right = await answer(change, query, 1);
      expect(await answer(null, query, 1)).not.toEqual(right);
      expect(await answer(change, query, 0)).toEqual(right);
      // Within the runtime's lookahead, so still in the same step.
      expect(await answer(change, query, 0.05)).toEqual(right);
    });
  });

  it('answers the runtime’s questions from the stage', async () => {
    const distance: Expression = {
      id: id(),
      kind: 'functionCall',
      target: the(PENGUIN),
      callee: { kind: 'story', name: 'getDistanceTo' },
      args: { other: the(FOX) },
      details: {},
    };
    const local: Statement = {
      id: id(),
      kind: 'local',
      name: 'far',
      type: { kind: 'story', name: 'Number' },
      value: distance,
    };
    const { stage, events } = await play(withSceneOne([local, say('measured')]), {
      mode: 'rehearse',
    });
    expect(stage.calls.some((c) => c.method === 'answer')).toBe(true);
    expect(events.filter((e) => e.kind === 'error')).toEqual([]);
    expect(said(stage)).toEqual(['measured']);
  });

  it('hands the stage what to watch', async () => {
    const near = listener('proximityEnter', [say('close')], {
      setA: {
        id: id(),
        kind: 'arrayOf',
        of: { kind: 'story', name: 'Thing' },
        items: [the(PENGUIN)],
      },
      setB: { id: id(), kind: 'arrayOf', of: { kind: 'story', name: 'Thing' }, items: [the(FOX)] },
      distance: { id: id(), kind: 'number', value: 1 },
    });
    const { stage } = await play(withSceneOne([say('hello')], [near]), { mode: 'rehearse' });
    const watches = stage.calls.filter((c) => c.method === 'watch');
    expect(watches.at(-1)!.args[0]).toEqual([
      { kind: 'proximity', a: ['penguin'], b: ['fox'], distance: 1 },
    ]);
  });

  it('sends the stage’s events to the runtime', async () => {
    const click = listener('clickOnScreen', [say('ouch')]);
    const { stage } = await play(withSceneOne([say('waiting')], [click]), {
      mode: 'rehearse',
      seconds: 4,
      at: (t, _, stage) => {
        if (t === micros(2)) stage.emit({ kind: 'click', object: null, x: 0.5, y: 0.5, at: t });
      },
    });
    expect(said(stage)).toEqual(['waiting', 'ouch']);
  });

  it('paused, passes on no click or key, but a key let go', async () => {
    const sent: string[] = [];
    const port = runtime((m) => {
      if (m.type === 'event') sent.push(m.event.kind);
    });
    await play(withSceneOne([say('waiting')], [listener('clickOnScreen', [])]), {
      mode: 'rehearse',
      seconds: 1,
      port,
      at: (t, playback, stage) => {
        if (t !== micros(0.5)) return;
        for (const paused of [true, false]) {
          playback.paused = paused;
          stage.emit({ kind: 'click', object: null, x: 0.5, y: 0.5, at: t });
          stage.emit({ kind: 'key', key: 'a', at: t });
          stage.emit({ kind: 'keyRelease', key: 'a', at: t });
        }
      },
    });
    expect(sent).toEqual(['keyRelease', 'click', 'key', 'keyRelease']);
  });

  describe('the joystick (spec 22, section 5.2)', () => {
    /** What the runtime hears, as `act` moves it at half a second and the story then goes on. */
    const heard = async (act: (playback: Playback) => void) => {
      const sent: string[] = [];
      let scenes = 0;
      const port = runtime((m) => {
        if (m.type === 'load') scenes++;
        if (m.type === 'event' && m.event.kind === 'steer')
          sent.push(`${scenes}: ${m.event.across} ${m.event.forwards}`);
      });
      await play(withSceneOne([say('waiting')], []), {
        viewer: true,
        seconds: 4,
        port,
        at: (t, playback) => {
          if (t === micros(0.5)) act(playback);
        },
      });
      return sent;
    };

    it('starts the next scene with the joystick as it is', async () => {
      expect(await heard((p) => p.control({ kind: 'steer', across: 0.5, forwards: 1 }))).toEqual([
        '1: 0.5 1',
        '2: 0.5 1',
        '3: 0.5 1',
      ]);
      expect(
        await heard((p) => {
          p.control({ kind: 'steer', across: 0.5, forwards: 1 });
          p.control({ kind: 'steer', across: 0, forwards: 0 });
        }),
      ).toEqual(['1: 0.5 1', '1: 0 0']);
    });

    it('starts the next scene with nothing, let go as that scene loads', async () => {
      expect(
        await heard((p) => {
          p.control({ kind: 'steer', across: 0.5, forwards: 1 });
          // Said once the next scene is asked for, and before the runtime has it.
          p.on((e) => {
            if (e.kind === 'scene') p.control({ kind: 'steer', across: 0, forwards: 0 });
          });
        }),
      ).toEqual(['1: 0.5 1']);
    });

    it('steers in the next scene with a push made in this one', async () => {
      // A scene with a joystick goes on only when its code says so.
      const base = withSceneOne([say('waiting'), goTo('s3')]);
      const types = base.program.types.map((t) => ({
        ...t,
        listeners: [listener('steerWithJoystick', [], { object: the(t.fields[0]!.id) })],
      }));
      const program = { ...base.program, types };
      const everyScene = withFilmKind({ ...base, program }, filmKindFor(program));
      const { events } = await play(everyScene, {
        viewer: true,
        seconds: 6,
        at: (t, playback) => {
          if (t === micros(0.5)) playback.control({ kind: 'steer', across: 0, forwards: 1 });
        },
      });
      const steers = events.flatMap((e) =>
        e.kind === 'commands'
          ? e.commands.flatMap((c) => (c.kind === 'steer' ? [`${e.scene} ${c.forwards}`] : []))
          : [],
      );
      expect(steers).toEqual(['s1 1', 's3 1']);
    });

    it('takes what it steers along for as long as it’s pushed', async () => {
      const base = withSceneOne([say('waiting')]);
      const who = base.program.types[0]!.fields.find((f) => f.name === 'penguin')!;
      const [first, ...rest] = base.program.types;
      const types = [
        { ...first!, listeners: [listener('steerWithJoystick', [], { object: the(who.id) })] },
        ...rest,
      ];
      const program = { ...base.program, types };
      const at = new Map<number, Vec3>();
      await play(withFilmKind({ ...base, program }, filmKindFor(program)), {
        viewer: true,
        seconds: 3,
        at: (t, playback, stage) => {
          at.set(t, stage.transform(objectId(who.name)).position);
          if (t === micros(0.5)) playback.control({ kind: 'steer', across: 0, forwards: 1 });
          if (t === micros(1.5)) playback.control({ kind: 'steer', across: 0, forwards: 0 });
        },
      });
      const far = (from: number, to: number) => {
        const [a, b] = [at.get(micros(from))!, at.get(micros(to))!];
        return Math.hypot(b.x - a.x, b.z - a.z);
      };
      expect(far(0.1, 0.5)).toBe(0);
      expect(far(0.5, 1)).toBeGreaterThan(0.2);
      expect(far(1, 1.5)).toBeGreaterThan(0.2);
      expect(far(2, 2.5)).toBe(0);
    });

    it('paused, passes on no push, but a joystick let go', async () => {
      expect(
        await heard((p) => {
          p.control({ kind: 'steer', across: 0, forwards: 1 });
          p.paused = true;
          p.control({ kind: 'steer', across: 0, forwards: 0.5 });
          p.control({ kind: 'steer', across: 0, forwards: 0 });
          p.control({ kind: 'steer', across: 1, forwards: 0 });
          p.paused = false;
        }),
      ).toEqual(['1: 0 1', '1: 0 0']);
    });
  });

  // S1's find: a slow press could skip a scene.
  describe.each([
    ['a key', 'keyPress', { kind: 'key', key: 'a' }, { kind: 'keyRelease', key: 'a' }],
    [
      'a button',
      'buttonPress',
      { kind: 'button', button: 1 },
      { kind: 'buttonRelease', button: 1 },
    ],
  ] as const)('%s held from one scene to the next', (_, event, press, release) => {
    const choice = (type: string, value: string): Expression => ({
      id: id(),
      kind: 'enum',
      type,
      value,
    });
    /** Scenes 1 and 2 each go on to the next at a press. Pressed from 0.5 s, 30 times a second. */
    const held = async (policy: string, act?: (scene: string) => 'up' | null) => {
      const base = exampleProduction();
      const types = base.program.types.map((t, i) =>
        i > 1
          ? t
          : {
              ...t,
              listeners: [
                {
                  ...listener(
                    event,
                    [goTo(`s${i + 2}`)],
                    event === 'buttonPress' ? { button: choice('JoystickButton', 'button1') } : {},
                  ),
                  details: { heldKeyPolicy: choice('HeldKeyPolicy', policy) },
                },
              ],
            },
      );
      const program = { ...base.program, types };
      let now = 's1';
      const { events } = await play(withFilmKind({ ...base, program }, 'interactive'), {
        viewer: true,
        seconds: 4,
        at: (t, playback) => {
          if (t === micros(1 / 30))
            playback.on((e) => {
              if (e.kind !== 'scene') return;
              now = e.scene;
              if (act?.(`${now} loads`) === 'up') playback.event({ ...release, at: 0 });
            });
          if (t < micros(0.5)) return;
          if (act?.(now) === 'up') playback.event({ ...release, at: 0 });
          playback.event({ ...press, at: 0 });
        },
      });
      return scenes(events).map((s) => s.split(' ')[0]);
    };

    it('is one press, not a new one in each scene', async () => {
      expect(await held('fireOnceOnPress')).toEqual(['s1', 's2']);
    });

    it('still counts as held, for an event that goes on while it is', async () => {
      expect(await held('fireMultiple')).toEqual(['s1', 's2', 's3']);
    });

    it('is a new press once it has been let go, in the scene or as it loads', async () => {
      let times = 0;
      const inScene = (scene: string) => (scene === 's2' && times++ === 10 ? 'up' : null);
      expect(await held('fireOnceOnPress', inScene)).toEqual(['s1', 's2', 's3']);
      const loading = (scene: string) => (scene === 's2 loads' ? 'up' : null);
      expect(await held('fireOnceOnPress', loading)).toEqual(['s1', 's2', 's3']);
    });
  });

  describe('things the viewer moves (spec 23)', () => {
    const penguin = objectId('penguin');
    const fox = objectId('fox');
    /** A scene that waits, so it's still playing when things are moved. */
    const waiting = () => withSceneOne([say('waiting')], [listener('clickOnScreen', [])]);
    /** Tries to pick the penguin up, and says whether it could. */
    const pick = (stage: FakeStage) => {
      stage.watch([{ kind: 'viewerMove', objects: [penguin] }]);
      return stage.viewer.pickUp(penguin);
    };

    it('hears of a move as the viewer taking part, and sends the program only what is dropped', async () => {
      const sent: string[] = [];
      const port = runtime((m) => {
        if (m.type === 'event') sent.push(m.event.kind);
      });
      const { events } = await play(waiting(), {
        mode: 'rehearse',
        seconds: 2,
        viewer: true,
        port,
        at: (t, _, stage) => {
          if (t !== micros(1)) return;
          expect(pick(stage)).toBe(true);
          stage.viewer.step('up');
          stage.viewer.step('up');
          expect(stage.viewer.putTouching(fox)).toBe(true);
          stage.viewer.putDown();
        },
      });
      expect(sent.filter((kind) => kind === 'drag' || kind === 'dropped')).toEqual(['dropped']);
      const [at] = events.flatMap((e) => (e.kind === 'viewer' ? [e.at] : []));
      expect(events.filter((e) => e.kind === 'viewer')).toHaveLength(1);
      expect(at).toBeGreaterThan(micros(0.9));
      expect(at).toBeLessThanOrEqual(micros(1));
      expect(events.filter((e) => e.kind === 'error')).toEqual([]);
    });

    it('by the program’s own blocks: only what’s listed moves, and a drop runs its block', async () => {
      const objects = (...fields: NodeId[]): Expression => ({
        id: id(),
        kind: 'arrayOf',
        of: { kind: 'story', name: 'Model' },
        items: fields.map(the),
      });
      const film = withSceneOne(
        [],
        [
          listener('letViewerMove', [], { objects: objects(PENGUIN) }),
          listener('droppedOn', [say('Got you!')], {
            objects: objects(PENGUIN),
            onto: objects(FOX),
          }),
        ],
      );
      const run = (viewer: boolean) =>
        play(film, {
          mode: 'rehearse',
          seconds: 4,
          viewer,
          at: (t, _, stage) => {
            if (t !== micros(1)) return;
            expect(stage.viewer.pickUp(fox)).toBe(false);
            expect(stage.viewer.pickUp(penguin)).toBe(viewer);
            if (!viewer) return;
            expect(stage.viewer.putTouching(fox)).toBe(true);
            // Held on it isn't dropped on it.
            expect(said(stage)).toEqual([]);
            stage.viewer.putDown();
          },
        });
      const watched = await run(true);
      expect(said(watched.stage)).toEqual(['Got you!']);
      expect(watched.events.filter((e) => e.kind === 'error')).toEqual([]);
      expect(watched.playback.ended()).toBe(false);
      expect(said((await run(false)).stage)).toEqual([]);
    });

    it('lets go on a pause, and nothing can be moved until Play', async () => {
      const { events } = await play(waiting(), {
        mode: 'rehearse',
        seconds: 1,
        viewer: true,
        at: (t, playback, stage) => {
          if (t !== micros(0.5)) return;
          expect(pick(stage)).toBe(true);
          stage.viewer.step('up');
          playback.paused = true;
          expect(stage.viewer.held()).toBeNull();
          expect(pick(stage)).toBe(false);
          playback.paused = false;
          expect(pick(stage)).toBe(true);
        },
      });
      expect(events.some((e) => e.kind === 'viewer')).toBe(true);
    });

    it('moves nothing in a run with no viewer, or once play is over', async () => {
      const unwatched = await play(waiting(), {
        mode: 'rehearse',
        seconds: 1,
        at: (_, __, stage) => expect(pick(stage)).toBe(false),
      });
      expect(unwatched.events.some((e) => e.kind === 'viewer')).toBe(false);
      const ended = await play(withSceneOne([say('done')]), { mode: 'rehearse', viewer: true });
      expect(ended.playback.ended()).toBe(true);
      expect(pick(ended.stage)).toBe(false);
      const stopped = await play(waiting(), { mode: 'rehearse', seconds: 1, viewer: true });
      expect(pick(stopped.stage)).toBe(true);
      await stopped.playback.stop();
      expect(pick(stopped.stage)).toBe(false);
      const left = await play(waiting(), { mode: 'rehearse', seconds: 1, viewer: true });
      left.playback.dispose();
      expect(pick(left.stage)).toBe(false);
    });

    it('started paused, waits for Play', async () => {
      const stage = new FakeStage();
      const playback = new Playback({
        production: waiting(),
        stage,
        port: runtime(),
        mode: 'rehearse',
        seed: 1,
        viewer: true,
      });
      playback.paused = true;
      await playback.start();
      expect(pick(stage)).toBe(false);
      playback.paused = false;
      expect(pick(stage)).toBe(true);
    });
  });

  it('in a linear film, a click does nothing, and the scene ends by itself (0097)', async () => {
    const click = listener('clickOnScreen', [say('ouch')]);
    const film = withFilmKind(withSceneOne([say('waiting')], [click]), 'linear');
    const { stage, events } = await play(film, {
      mode: 'rehearse',
      seconds: 4,
      at: (t, _, stage) => {
        if (t === micros(0.5)) stage.emit({ kind: 'click', object: null, x: 0.5, y: 0.5, at: t });
      },
    });
    expect(said(stage)).toEqual(['waiting']);
    expect(ended(events)).toEqual([{ kind: 'ended', stopped: false }]);
  });

  it('in a linear film, a question gives no answer and the film goes on (0097)', async () => {
    const question: Expression = {
      id: id(),
      kind: 'functionCall',
      target: the(PENGUIN),
      callee: { kind: 'story', name: 'getBooleanFromUser' },
      args: { message: text('Shall we go?') },
      details: {},
    };
    const choice: Statement = {
      id: id(),
      kind: 'if',
      condition: question,
      then: [say('Off we go')],
      else: [say('We stay')],
    };
    const film = withFilmKind(withSceneOne([choice]), 'linear');
    const { stage, events } = await play(film, { mode: 'rehearse' });
    expect(events.filter((e) => e.kind === 'error')).toEqual([]);
    expect(said(stage)).toEqual(['We stay']);
  });

  it('reports an error with its block, and ends', async () => {
    const bad = say({ id: id(), kind: 'number', value: 3 });
    const { events } = await play(withSceneOne([bad]), { mode: 'rehearse' });
    const error = events.find((e) => e.kind === 'error');
    expect(error).toMatchObject({
      kind: 'error',
      scene: 's1',
      error: { code: 'bad_value', node: bad.id },
      words: 'This block got something it can’t use. Check what you’ve put in its spaces.',
    });
    expect(ended(events)).toEqual([{ kind: 'ended', stopped: false }]);
  });

  it("says in words which list item isn't there, and goes on", async () => {
    const squares = squaresOf(9);
    const nine = item(squares, 9);
    const set: Statement = { id: id(), kind: 'assign', target: item(squares, -1), value: whole(1) };
    const body = [squares, say({ id: id(), kind: 'join', left: text('>'), right: nine }), set];
    const { events, stage } = await play(withSceneOne([...body, say('on')]), { mode: 'rehearse' });
    expect(said(stage)).toEqual(['>0', 'on']);
    const { id: node } = nine;
    expect(events.filter((e) => e.kind === 'noItem')).toEqual([
      {
        kind: 'noItem',
        scene: 's1',
        noItem: { node, place: 9, length: 9, did: 'gave0', at: 0 },
        words: 'There’s no item 9 in squares, so this block gave 0. Its items go from 0 to 8.',
      },
      {
        kind: 'noItem',
        scene: 's1',
        noItem: { node: set.id, place: -1, length: 9, did: 'nothing', at: 1_000_000 },
        words: 'There’s no item -1 in squares, so nothing changed. Its items go from 0 to 8.',
      },
    ]);
  });

  it('stopped by a list with nothing to give, says why in the error', async () => {
    const squares = squaresOf(0);
    const read = item(squares, 9);
    const film = withSceneOne([
      squares,
      say({ id: id(), kind: 'join', left: text('>'), right: read }),
    ]);
    const { events } = await play(film, { mode: 'rehearse' });
    expect(events.filter((e) => e.kind === 'noItem')).toEqual([]);
    expect(events.find((e) => e.kind === 'error')).toMatchObject({
      error: { code: 'bad_value', node: read.id },
      words: 'squares is empty, so it has no item 9. The film stopped.',
    });
    // Nobody can fill the list in a film from a newer StoryStage, which is only to watch.
    const newer = { ...film, program: { ...film.program, schemaVersion: '99.0.0' } };
    const { events: watched } = await play(newer, { mode: 'rehearse' });
    expect(watched.find((e) => e.kind === 'error')).toMatchObject({ words: NEWER_WORDS });
  });

  it("reports a scene the stage can't load as an error in plain words, and ends", async () => {
    await settle();
    // A stage that can't make sense of the set-up. (A model it can't find no longer stops a
    // scene: it plays on as a stand-in, spec 03 section 1.3.)
    const stage = new (class extends FakeStage {
      override async load(): Promise<void> {
        throw new StageError('bad_argument', 'There is no paint called rainbow.');
      }
    })();
    const playback = new Playback({
      production: exampleProduction(),
      stage,
      port: runtime(),
      mode: 'production',
      seed: 1,
    });
    const events: PlaybackEvent[] = [];
    playback.on((e) => events.push(e));
    await playback.start();
    expect(events.find((e) => e.kind === 'error')).toMatchObject({
      kind: 'error',
      scene: 's1',
      error: { code: 'stage', stageCode: 'bad_argument', node: null },
      words: 'The stage can’t do what this block asks. Check what you’ve put in its spaces.',
    });
    expect(playback.ended()).toBe(true);
    expect(ended(events)).toEqual([{ kind: 'ended', stopped: false }]);
  });

  it("says what a scene couldn't find, and plays on (spec 03 section 1.3)", async () => {
    await settle();
    const stage = new FakeStage({ knownModels: [] });
    const playback = new Playback({
      production: exampleProduction(),
      stage,
      port: runtime(),
      mode: 'production',
      seed: 1,
    });
    const events: PlaybackEvent[] = [];
    playback.on((e) => events.push(e));
    await playback.start();
    const missing = events.filter((e) => e.kind === 'missing');
    expect(missing[0]).toMatchObject({
      kind: 'missing',
      scene: 's1',
      missing: expect.arrayContaining([
        { kind: 'model', object: 'penguin', model: 'example/Flyer/penguin' },
      ]),
    });
    expect(events.some((e) => e.kind === 'error')).toBe(false);
    expect(playback.ended()).toBe(false);
  });

  it('drops what the old scene had in flight until the new scene has loaded', async () => {
    const { main, worker } = inMemoryPorts();
    const timers: Timers = { now: () => 0, every: () => () => undefined };
    serve(worker, STORY_LIBRARY, timers);
    const listeners = new Set<(m: FromRuntime) => void>();
    main.listen((m) => listeners.forEach((l) => l(m)));
    let loads = 0;
    const ghost: StageCommand = {
      seq: 0,
      object: objectId('ghost'),
      start: 0,
      duration: 0,
      style: 'beginAndEndAbruptly',
      kind: 'say',
      text: 'boo',
      bubble: 'say',
    };
    const port: Port<ToRuntime, FromRuntime> = {
      post: (m) => {
        // Before the second scene's load reaches the worker, a message from the first arrives.
        if (m.type === 'load' && ++loads === 2)
          listeners.forEach((l) => l({ type: 'commands', commands: [ghost], until: 0, sentAt: 0 }));
        main.post(m);
      },
      listen: (l) => {
        listeners.add(l);
        return () => listeners.delete(l);
      },
    };
    const { stage, events } = await play(exampleProduction(), { port });
    expect(scenes(events)).toEqual(['s1 start', 's2 cut', 's3 fadeToBlack']);
    expect(said(stage)).not.toContain('boo');
  });
});

describe('fastForward', () => {
  async function started(production: Production, trace = false) {
    await settle();
    const stage = new FakeStage();
    const playback = new Playback({
      production,
      stage,
      port: runtime(),
      mode: 'rehearse',
      seed: 1,
      ...(trace ? { trace: true } : {}),
    });
    await playback.start();
    return { playback, stage };
  }

  it('runs to a block and stops when it is running', async () => {
    const target = say('three');
    const { playback } = await started(withSceneOne([say('one'), say('two'), target]));
    const result = await fastForward(playback, 0, { node: target.id });
    expect(result.reached).toBe(true);
    expect(result.at).toBeGreaterThanOrEqual(micros(2));
    expect(result.at).toBeLessThan(micros(2.2));
  });

  it('with trace, finds a block that starts and ends between frames, at its moment', async () => {
    // An instant block between two lines: never in a frame's `running` snapshot.
    const blink = {
      ...say('blink'),
      details: { duration: { id: id(), kind: 'number', value: 0 } },
    } as Statement;
    const { playback } = await started(withSceneOne([say('one'), blink, say('two')]), true);
    const result = await fastForward(playback, 0, { node: blink.id });
    expect(result.reached).toBe(true);
    expect(result.at).toBeGreaterThanOrEqual(micros(1));
    expect(result.at).toBeLessThan(micros(1.1));
  });

  it('says so when the block never runs', async () => {
    const never = say('never');
    const { playback } = await started(withSceneOne([say('one')]));
    const result = await fastForward(playback, 0, { node: never.id }, { limit: micros(3) });
    expect(result.reached).toBe(false);
  });

  it('runs to a time', async () => {
    const { playback, stage } = await started(withSceneOne([say('one'), say('two'), say('three')]));
    const result = await fastForward(playback, 0, micros(1.5));
    expect(result).toEqual({ at: micros(1.5), reached: true });
    expect(stage.time()).toBe(micros(1.5));
  });
});

// ---- Questions (spec 22, section 7) -------------------------------------------------------------

const ask = (message: string, name = 'getStringFromUser'): Expression => ({
  id: id(),
  kind: 'functionCall',
  target: the(PENGUIN),
  callee: { kind: 'story', name },
  args: { message: text(message) },
  details: {},
});
const questions = (events: readonly PlaybackEvent[]) =>
  events.flatMap((e) =>
    e.kind === 'question' ? [`${e.at / 1e6} ${e.question?.message ?? 'none'}`] : [],
  );

describe('an arrow held down (the owner, 30 Dec)', () => {
  const press = { kind: 'key', key: 'up', at: 0 } as const;
  const release = { kind: 'keyRelease', key: 'up', at: 0 } as const;
  /** Where the penguin is on the way it faces, each thirtieth of a second, as `act` has its way. */
  const placed = async (
    production: Production,
    seconds: number,
    act: (frame: number, playback: Playback) => void,
  ) => {
    const where: number[] = [];
    const { events } = await play(withFilmKind(production, 'interactive'), {
      viewer: true,
      seconds,
      at: (t, playback, stage) => {
        const { value } = stage.answer({
          kind: 'transform',
          object: objectId('penguin'),
          at: stage.time(),
        });
        where.push((value as Transform).position.z);
        act(Math.round((t * 30) / 1e6), playback);
      },
    });
    return { where, events };
  };
  const moves = listener('moveWithArrowKeys', [], { object: the(PENGUIN) });
  const still = (where: readonly number[], from: number) =>
    new Set(where.slice(from).map((z) => z.toFixed(6))).size === 1;
  const gone = (where: readonly number[], a: number, b: number) => Math.abs(where[b]! - where[a]!);

  it('moves the penguin 2.5 metres in a second, and stops as it’s let go', async () => {
    const { where } = await placed(withSceneOne([], [moves]), 4, (frame, playback) => {
      if (frame === 5) playback.event(press);
      if (frame === 60) playback.event(release);
    });
    expect(gone(where, 20, 50)).toBeCloseTo(2.5, 2);
    expect(still(where, 63)).toBe(true);
  });

  it.each([
    ['a let-go that’s heard', true],
    ['one that isn’t', false],
  ])('stays still after a pause, with %s', async (_, heard) => {
    const { where } = await placed(withSceneOne([], [moves]), 4, (frame, playback) => {
      if (frame === 5) playback.event(press);
      if (frame === 40) playback.paused = true;
      if (frame === 45 && heard) playback.event(release);
      if (frame === 50) playback.paused = false;
    });
    expect(gone(where, 10, 38)).toBeGreaterThan(1);
    expect(still(where, 55)).toBe(true);
  });

  it('stays still after a question, if the key was let go in its box', async () => {
    const asks = [say('one'), say(ask('Your name?')), say('three')];
    const { where, events } = await placed(withSceneOne(asks, [moves]), 4, (frame, playback) => {
      if (frame === 5) playback.event(press);
      if (frame === 50) playback.answer(playback.question()!.id, 'Ada');
    });
    expect(questions(events)).toContain('1 Your name?');
    expect(gone(where, 10, 28)).toBeGreaterThan(1);
    expect(still(where, 55)).toBe(true);
  });

  it('doesn’t go on by itself in the next scene, but does when the key is heard there', async () => {
    const base = exampleProduction();
    const types = base.program.types.map((t, i) =>
      i > 1 ? t : { ...t, listeners: i === 0 ? [] : [moves] },
    );
    const film = { ...base, program: { ...base.program, types } };
    let since: number | null = null;
    const run = async (again: boolean) => {
      since = null;
      const { where } = await placed(film, 12, (frame, playback) => {
        if (since === null && playback.current() === 's2') since = frame;
        if (since === null) playback.event(press);
        if (again && since !== null && frame === since + 20) playback.event(press);
      });
      return where;
    };
    const silent = await run(false);
    expect(still(silent.slice(since! + 1, since! + 60), 0)).toBe(true);
    const heard = await run(true);
    expect(gone(heard, since! + 25, since! + 55)).toBeCloseTo(2.5, 2);
  });
});

describe('a question to the viewer', () => {
  const film = () => withSceneOne([say('one'), say(ask('Your name?')), say('three')]);

  it('holds the picture at its moment until it’s answered, however late the clock', async () => {
    const seen: (number | null)[] = [];
    const { events, stage, playback } = await play(film(), {
      viewer: true,
      seconds: 3,
      at: (t, p, s) => {
        if (t === micros(2.5)) seen.push(s.time(), p.heldAt(), p.ended() ? 1 : 0);
      },
    });
    expect(questions(events)).toEqual(['1 Your name?']);
    expect(seen).toEqual([micros(1), micros(1), 0]);
    expect(stage.time()).toBe(micros(1));
    expect(said(stage)).toEqual(['one']);
    expect(playback.question()).toMatchObject({ kind: 'words', message: 'Your name?' });
  });

  it('goes on from there with the answer', async () => {
    const { stage, playback, events } = await play(film(), { viewer: true, seconds: 2 });
    const { id: asked } = playback.question()!;
    expect(playback.answer(asked + 1, 'Ada')).toBe(false);
    expect(playback.answer(asked, 3)).toBe(false);
    expect(playback.question()).not.toBeNull();
    expect(playback.answer(asked, 'Ada')).toBe(true);
    expect(playback.answer(asked, 'Bob')).toBe(false);
    expect(playback.heldAt()).toBeNull();
    for (let t = 1; t <= 2.5; t += 0.1) await playback.frame(micros(t));
    expect(said(stage).slice(0, 3)).toEqual(['one', 'Ada', 'three']);
    expect(questions(events)).toEqual(['1 Your name?', '1 none']);
    // The film isn't as it was measured from here.
    expect(events.filter((e) => e.kind === 'viewer')).toMatchObject([{ at: micros(1) }]);
  });

  it('lets go of what’s being moved, with no drop, until it’s answered', async () => {
    const penguin = objectId('penguin');
    const sent: string[] = [];
    let held: unknown = null;
    const { playback, stage } = await play(film(), {
      viewer: true,
      seconds: 3,
      port: runtime((m) => void (m.type === 'event' && sent.push(m.event.kind))),
      at: (t, _, s) => {
        if (t !== micros(0.5)) return;
        s.watch([{ kind: 'viewerMove', objects: [penguin] }]);
        expect(s.viewer.pickUp(penguin)).toBe(true);
        expect(s.viewer.putTouching(objectId('fox'))).toBe(true);
        held = s.viewer.held();
      },
    });
    expect(held).toBe(penguin);
    expect(playback.question()).not.toBeNull();
    expect(stage.viewer.held()).toBeNull();
    expect(stage.viewer.pickUp(penguin)).toBe(false);
    expect(sent.filter((kind) => kind === 'dropped')).toEqual([]);
    expect(playback.answer(playback.question()!.id, 'Ada')).toBe(true);
    expect(stage.viewer.pickUp(penguin)).toBe(true);
  });

  it('lets nothing else be clicked, pressed or moved meanwhile', async () => {
    const sent: ToRuntime[] = [];
    const { playback, stage } = await play(film(), {
      viewer: true,
      seconds: 2,
      port: runtime((m) => sent.push(m)),
    });
    const allow = vi.spyOn(stage.viewer, 'allow');
    playback.paused = false;
    expect(allow).toHaveBeenLastCalledWith(false);
    playback.event({ kind: 'click', object: null, x: 0, y: 0, at: 0 });
    playback.event({ kind: 'key', key: 'a', at: 0 });
    expect(sent.filter((m) => m.type === 'event')).toEqual([]);
    playback.answer(playback.question()!.id, 'Ada');
    expect(allow).toHaveBeenLastCalledWith(true);
    playback.event({ kind: 'key', key: 'a', at: 0 });
    expect(sent.filter((m) => m.type === 'event')).toHaveLength(1);
  });

  describe('at the first moment of a scene that fades in', () => {
    /** Scene 1 goes on to scene 2 by `kind`, over a second, and scene 2 asks at once. */
    async function quiz(kind: 'fadeToBlack' | 'crossfade') {
      const base = exampleProduction();
      const types = base.program.types.map((t, i) =>
        i === 1
          ? {
              ...t,
              methods: [{ ...t.methods[0]!, body: [say(ask('Which?')), say('after')] }],
            }
          : t,
      );
      const runningOrder = base.manifest.runningOrder.map((e, i) =>
        i === 0 ? { ...e, transition: { kind, duration: micros(1) } } : e,
      );
      const production = withFilmKind(
        {
          ...base,
          program: { ...base.program, types },
          manifest: { ...base.manifest, runningOrder },
        },
        'interactive',
      );
      return play(production, { viewer: true, seconds: 6 });
    }

    it('shows the scene, after a fade to black', async () => {
      const { playback, stage } = await quiz('fadeToBlack');
      expect(playback.question()?.message).toBe('Which?');
      expect(stage.fade()).toBe(0);
      const at = playback.heldAt()!;
      playback.answer(playback.question()!.id, 'this one');
      for (const later of [0, 0.1, 0.4]) {
        await playback.frame(micros(at / 1e6 + later));
        expect(stage.fade()).toBe(0);
      }
    });

    it('still fades out at its own end', async () => {
      const { playback, stage, events } = await quiz('fadeToBlack');
      const at = playback.heldAt()!;
      playback.answer(playback.question()!.id, 'this one');
      let blackest = 0;
      for (let later = 0; later < 10 && scenes(events).length < 3; later += 1 / 30) {
        await playback.frame(micros(at / 1e6 + later));
        if (scenes(events).length < 3) blackest = Math.max(blackest, stage.fade());
      }
      expect(scenes(events).at(-1)).toBe('s3 fadeToBlack');
      expect(blackest).toBeGreaterThan(0.9);
    });

    it('shows the scene, not the one before, in a crossfade', async () => {
      const { playback, stage } = await quiz('crossfade');
      expect(playback.question()?.message).toBe('Which?');
      expect(stage.calls.filter((c) => c.method === 'endCrossfade')).toHaveLength(1);
    });
  });

  it('is gone when the film is stopped', async () => {
    const { playback, events } = await play(film(), { viewer: true, seconds: 2 });
    await playback.stop();
    expect(playback.question()).toBeNull();
    expect(questions(events)).toEqual(['1 Your name?', '1 none']);
  });

  it('gets its empty answer with nobody watching, or in a linear film', async () => {
    for (const [production, viewer] of [
      [film(), false],
      [withFilmKind(film(), 'linear'), true],
    ] as const) {
      const { events, stage } = await play(production, { viewer });
      expect(questions(events)).toEqual([]);
      expect(said(stage).slice(0, 3)).toEqual(['one', '', 'three']);
      expect(ended(events)).toEqual([{ kind: 'ended', stopped: false }]);
    }
  });

  it('is asked again by a loop at the same moment, as a new question', async () => {
    const quiz: Statement = {
      id: id(),
      kind: 'while',
      condition: {
        id: id(),
        kind: 'compare',
        op: 'notEqual',
        left: ask('Capital of France?'),
        right: text('Paris'),
      },
      body: [],
    };
    const ids: number[] = [];
    const { stage } = await play(withSceneOne([quiz, say('Yes!')]), {
      viewer: true,
      seconds: 1,
      at: (_, p) => {
        const q = p.question();
        if (!q) return;
        ids.push(q.id);
        p.answer(q.id, ids.length === 3 ? 'Paris' : 'Rome');
      },
    });
    expect(new Set(ids).size).toBe(3);
    expect(said(stage)).toContain('Yes!');
  });

  describe('run ahead of', () => {
    async function watched(production: Production, port = runtime()) {
      await settle();
      const stage = new FakeStage();
      const options = { production, stage, port, seed: 1, trace: true, viewer: true } as const;
      const playback = new Playback({ ...options, mode: 'rehearse' });
      await playback.start();
      return { playback, stage };
    }

    it('to a time after it, gets its empty answer; one at that time is asked', async () => {
      const production = withSceneOne([say(ask('First?')), say(ask('Second?'))]);
      const { playback, stage } = await watched(production);
      expect(await fastForward(playback, 0, micros(1))).toMatchObject({ at: micros(1) });
      expect(playback.question()?.message).toBe('Second?');
      expect(stage.time()).toBe(micros(1));
    });

    it('takes no click, key or push on the way, and starts from there with the joystick as it is', async () => {
      const sent: string[] = [];
      const port = runtime((m) => {
        if (m.type === 'event') sent.push(m.event.kind);
      });
      const production = withSceneOne([say('one'), say('two')], [listener('clickOnScreen', [])]);
      const { playback, stage } = await watched(production, port);
      const allow = vi.spyOn(stage.viewer, 'allow');
      let changed = 0;
      let acted = 0;
      playback.on((e) => {
        if (e.kind === 'viewer') changed++;
        if (e.kind !== 'commands' || acted++ > 0) return;
        stage.emit({ kind: 'click', object: null, x: 0.5, y: 0.5, at: 0 });
        playback.event({ kind: 'key', key: 'a', at: 0 });
        playback.control({ kind: 'button', button: 1 });
        playback.control({ kind: 'steer', across: 0, forwards: 1 });
      });
      await fastForward(playback, 0, micros(0.9));
      expect(acted).toBeGreaterThan(0);
      expect(sent).toEqual(['steer']);
      expect(changed).toBe(1);
      expect(allow).toHaveBeenLastCalledWith(true);
      stage.emit({ kind: 'click', object: null, x: 0.5, y: 0.5, at: 0 });
      expect(sent).toEqual(['steer', 'click']);
    });

    it('to a block, is answered on the way, and asked at the block itself', async () => {
      const here = say(ask('Second?'));
      const production = withSceneOne([say(ask('First?')), here, say('three')]);
      const { playback } = await watched(production);
      const result = await fastForward(playback, 0, { node: here.id });
      expect(result).toEqual({ at: micros(1), reached: true });
      expect(playback.question()?.message).toBe('Second?');
    });
  });
});

describe('LiveClock', () => {
  it('counts from play, holds on pause, and keeps its place through a change of speed', () => {
    let wall = 1000;
    const clock = new LiveClock(() => wall);
    expect(clock.time()).toBe(0);
    clock.play();
    wall += 500;
    expect(clock.time()).toBe(micros(0.5));
    clock.pause();
    wall += 5000;
    expect(clock.time()).toBe(micros(0.5));
    clock.play();
    clock.setSpeed(2);
    wall += 500;
    expect(clock.time()).toBe(micros(1.5));
    clock.setSpeed(0.5);
    wall += 1000;
    expect(clock.time()).toBe(micros(2));
    clock.setTime(micros(10));
    expect(clock.time()).toBe(micros(10));
  });

  it('refuses a speed of nothing', () => {
    expect(() => new LiveClock(() => 0).setSpeed(0)).toThrow();
  });
});

describe('dispose', () => {
  it('stops listening and ends the worker', async () => {
    await settle();
    const stage = new FakeStage();
    let ended = 0;
    const playback = new Playback({
      production: exampleProduction(),
      stage,
      port: runtime(),
      mode: 'rehearse',
      seed: 1,
      terminate: () => ended++,
    });
    const events: PlaybackEvent[] = [];
    playback.on((e) => events.push(e));
    await playback.start();
    playback.dispose();
    stage.emit({ kind: 'click', object: null, x: 0, y: 0, at: 0 });
    await playback.frame(micros(1));
    expect(ended).toBe(1);
    expect(playback.ended()).toBe(true);
    // The example's made-up backdrop is reported missing as it loads; nothing comes after dispose.
    expect(events.map((e) => e.kind).filter((k) => k !== 'missing')).toEqual(['scene']);
  });
});

describe('a film from a newer StoryStage', () => {
  const later = (p: Production, what: 'format' | 'program'): Production =>
    what === 'format'
      ? { ...p, manifest: { ...p.manifest, formatVersion: '99.0.0' } }
      : { ...p, program: { ...p.program, schemaVersion: '99.0.0' } };
  const juggle = (): Statement => ({
    id: id(),
    kind: 'call',
    target: the(PENGUIN),
    callee: { kind: 'story', name: 'juggle' },
    args: {},
    details: {},
  });
  const words = (events: readonly PlaybackEvent[]) =>
    events.flatMap((e) => (e.kind === 'error' ? [e.words] : []));

  it('plays to its end with a field this version does not know', async () => {
    const p = later(exampleProduction(), 'program');
    const types = p.program.types.map((t) => ({ ...t, fromLater: true }));
    const { events } = await play({ ...p, program: { ...p.program, types } });
    expect(words(events)).toEqual([]);
    expect(scenes(events)).toHaveLength(3);
    expect(ended(events)).toEqual([{ kind: 'ended', stopped: false }]);
  });

  it.each(['format', 'program'] as const)(
    'says to update StoryStage at a block it can’t play, as nobody can take it out: a newer %s',
    async (what) => {
      const { events, stage } = await play(later(withSceneOne([say('One'), juggle()]), what));
      expect(said(stage)).toEqual(['One']);
      expect(words(events)).toEqual([NEWER_WORDS]);
    },
  );

  it.each(RUNTIME_ERROR_CODES)('gives nobody a change to make in a film to watch: %s', (code) => {
    const error = {
      code,
      node: null,
      at: 0,
      ...(code === 'stage' ? { stageCode: 'unknown_model' as const } : {}),
    };
    // These two are StoryStage's own, and Play may put them right.
    const own = code === 'protocol' || code === 'internal';
    expect(errorWords(error, true)).toBe(own ? errorWords(error) : NEWER_WORDS);
  });

  it('says to take it out in a film of this version', async () => {
    const { events } = await play(withSceneOne([juggle()]));
    expect(words(events)).toEqual([ERROR_WORDS.not_built]);
  });
});

describe('noItemWords', () => {
  const words = (did: NoItem['did'], length: number, name: string | null = 'squares') =>
    noItemWords({ node: nodeId('n00000'), place: 9, length, did, at: 0 }, name);

  it('says what the block did, and which items there are (spec 22, section 2.2)', () => {
    expect(words('gave0', 9)).toBe(
      'There’s no item 9 in squares, so this block gave 0. Its items go from 0 to 8.',
    );
    expect(words('gaveNoWords', 9)).toBe(
      'There’s no item 9 in squares, so this block gave no words. Its items go from 0 to 8.',
    );
    expect(words('gaveFalse', 9)).toBe(
      'There’s no item 9 in squares, so this block gave false. Its items go from 0 to 8.',
    );
    expect(words('nothing', 1)).toBe(
      'There’s no item 9 in squares, so nothing changed. Its only item is item 0.',
    );
    expect(words('stopped', 3)).toBe(
      'There’s no item 9 in squares, so the film stopped. Its items go from 0 to 2.',
    );
    expect(words('nothing', 0)).toBe('squares is empty, so it has no item 9. Nothing changed.');
  });

  it('says "this list" for one with no name', () => {
    expect(words('gave0', 2, null)).toBe(
      'There’s no item 9 in this list, so this block gave 0. Its items go from 0 to 1.',
    );
    expect(words('stopped', 0, null)).toBe(
      'This list is empty, so it has no item 9. The film stopped.',
    );
  });
});

describe('errorWords', () => {
  it('has plain words for every code, with no technical words', () => {
    const codes = [
      'infinite_loop',
      'recursion_limit',
      'time_slice',
      'bad_value',
      'protocol',
      'internal',
    ] as const;
    const stageCodes = [
      'unknown_object',
      'unknown_joint',
      'unknown_model',
      'bad_argument',
    ] as const;
    const all = [
      ...codes.map((code) => errorWords({ code, node: null, at: 0 })),
      ...stageCodes.map((stageCode) => errorWords({ code: 'stage', node: null, at: 0, stageCode })),
      errorWords({ code: 'stage', node: null, at: 0 }),
      NEWER_WORDS,
    ];
    for (const words of all) {
      expect(words).toMatch(/\.$/);
      expect(words).not.toMatch(/\b(ast|node|field|invocation|edit|token|schema|api|sorry)\b/i);
    }
  });
});

describe('a track (spec 24)', () => {
  /** Scene 1 with a straight railway of 10 m, and its penguin sent along it. */
  const withRailway = (details: Record<string, number> = {}): Production => {
    const railway = nodeId('railwayf');
    const p = withSceneOne([
      {
        id: id(),
        kind: 'call',
        target: the(PENGUIN),
        callee: { kind: 'story', name: 'goAlong' },
        args: { track: the(railway) },
        details: Object.fromEntries(
          Object.entries(details).map(([name, value]) => [
            name,
            { id: id(), kind: 'number', value },
          ]),
        ),
      },
      say('Here!'),
    ]);
    const [first, ...types] = p.program.types;
    const field = { ...first!.fields[0]!, id: railway, name: 'railway', initial: null };
    const fields = [...first!.fields, { ...field, type: TRACK_TYPE }];
    const track = {
      id: objectId('railway'),
      looped: false,
      points: [{ position: { x: 0, y: 0, z: 0 } }, { position: { x: 0, y: 0, z: 10 } }],
    };
    return {
      ...p,
      program: { ...p.program, types: [{ ...first!, fields }, ...types] },
      scenes: p.scenes.map((s, i) =>
        i === 0 ? { ...s, setup: { ...s.setup, tracks: [track] } } : s,
      ),
    };
  };
  const play = async (details?: Record<string, number>) => {
    const production = withRailway(details);
    expect(checkReferences(production)).toEqual([]);
    const stage = new FakeStage();
    const sent: StageCommand[] = [];
    const schedule = stage.schedule.bind(stage);
    stage.schedule = (commands) => {
      sent.push(...commands);
      schedule(commands);
    };
    await measure({ production, stage, port: runtime(), seed: 1 });
    const [go, line] = ['goAlong', 'say'].map((kind) => sent.find((c) => c.kind === kind)!);
    expect(line!.start).toBe(go!.duration);
    return go!;
  };

  it('is gone along by the block, which waits for the way there and all of the track', async () => {
    const usual = await play();
    expect(usual).toMatchObject({ object: 'penguin', track: 'railway', start: 0 });
    // Ten metres and the way to its start, so five times as fast takes a fifth of the time.
    const slow = await play({ speed: 1 });
    const fast = await play({ speed: 5 });
    expect(slow.duration).toBeGreaterThan(micros(10));
    expect(fast.duration).toBeCloseTo(slow.duration / 5, -1);
    expect((await play({ duration: 3 })).duration).toBe(micros(3));
  });
});

describe('sounds (decision 0076, workplan 11.7)', () => {
  const playAudio = (sound: string, details: Record<string, number> = {}): Statement => ({
    id: id(),
    kind: 'call',
    target: the(PENGUIN),
    callee: { kind: 'story', name: 'playAudio' },
    args: { audioSource: text(sound) },
    details: Object.fromEntries(
      Object.entries(details).map(([name, value]) => [name, { id: id(), kind: 'number', value }]),
    ),
  });
  /** Scene 1 plays `sound` and then says "after"; the film has one clip, sn1, trimmed to 1.5 s. */
  const withSound = (sound: string, details?: Record<string, number>): Production => {
    const p = withSceneOne([playAudio(sound, details), say('after')]);
    const clip = {
      id: 'sn1',
      file: 'sn1.mp3',
      label: 'Door knock',
      length: 4,
      bytes: 1000,
      trim: { start: 0.5, end: 2 },
      licence: 'not-sure' as const,
      credit: 'A sound, source not checked',
    };
    return { ...p, manifest: { ...p.manifest, sounds: [clip] } };
  };
  const sounds = (stage: FakeStage) =>
    stage.calls
      .filter((c) => c.method === 'schedule')
      .flatMap((c) => c.args[0] as StageCommand[])
      .filter((c) => c.kind === 'sound');

  it("sends the runtime each clip's trimmed length, and the block waits for it", async () => {
    const loads: ToRuntime[] = [];
    const { stage } = await play(withSound('sn1'), {
      mode: 'rehearse',
      port: runtime((m) => {
        if (m.type === 'load') loads.push(m);
      }),
    });
    expect(loads[0]).toMatchObject({ sounds: { sn1: 1.5 } });
    expect(sounds(stage)).toMatchObject([
      { kind: 'sound', sound: 'sn1', start: 0, duration: micros(1.5) },
    ]);
    const after = stage.calls
      .filter((c) => c.method === 'schedule')
      .flatMap((c) => c.args[0] as StageCommand[])
      .find((c) => c.kind === 'say');
    expect(after?.start).toBe(micros(1.5));
  });

  it('plays a shelf sound whole, by the shelf’s length, beside the film’s own clips', async () => {
    const loads: ToRuntime[] = [];
    const door = 'kenney/Effect/door-creak';
    const { stage, events } = await play(withSound(door), {
      mode: 'rehearse',
      shelf: [
        { id: door, length: 0.8 },
        // A length that can't be timed is left out, so that sound plays as missing.
        { id: 'kenney/Effect/broken', length: Number.NaN },
      ],
      port: runtime((m) => {
        if (m.type === 'load') loads.push(m);
      }),
    });
    expect(loads[0]).toMatchObject({ sounds: { sn1: 1.5, [door]: 0.8 } });
    expect(Object.keys((loads[0] as { sounds: object }).sounds)).not.toContain(
      'kenney/Effect/broken',
    );
    expect(sounds(stage)).toMatchObject([{ kind: 'sound', sound: door, duration: micros(0.8) }]);
    expect(
      events.some((e) => e.kind === 'missing' && e.missing.some((m) => m.kind === 'sound')),
    ).toBe(false);
  });

  it('says when a scene plays a sound the film hasn’t got, with the whole list, and plays on', async () => {
    const { events, stage } = await play(withSound('sn9'), { mode: 'rehearse' });
    expect(sounds(stage)).toMatchObject([{ sound: 'sn9', missing: true, duration: 0 }]);
    const missing = events.flatMap((e) => (e.kind === 'missing' ? [e] : []));
    // The load's report first (the fake stage's backdrop), then the list again with the sound.
    const last = missing.at(-1)!;
    expect(last.scene).toBe('s1');
    expect(last.missing.slice(0, missing[0]!.missing.length)).toEqual(missing[0]!.missing);
    expect(last.missing.filter((m) => m.kind === 'sound')).toEqual([
      { kind: 'sound', sound: 'sn9' },
    ]);
    expect(events.some((e) => e.kind === 'error')).toBe(false);
  });

  it('measures every sound the film plays, on the film’s clock, for the export’s mix', async () => {
    await settle();
    const played = await measure({
      production: withSound('sn1'),
      stage: new FakeStage(),
      port: runtime(),
      seed: 1,
    });
    expect(played.sounds).toEqual([{ scene: 's1', sound: 'sn1', start: 0, duration: micros(1.5) }]);
    // One the film hasn't got plays silent, so the mix has nothing to play for it.
    const silent = await measure({
      production: withSound('sn9'),
      stage: new FakeStage(),
      port: runtime(),
      seed: 1,
    });
    expect(silent.sounds).toEqual([]);
  });

  it('measures the part a block plays, its loudness and the shorter scene (workplan 11.13)', async () => {
    const film = (details?: Record<string, number>) =>
      measure({
        production: withSound('sn1', details),
        stage: new FakeStage(),
        port: runtime(),
        seed: 1,
      });
    const whole = await film();
    const part = await film({ playFrom: 0.5, playTo: 1.25, volume: 0.5, fadeOut: 0.25 });
    expect(part.sounds).toEqual([
      {
        scene: 's1',
        sound: 'sn1',
        start: 0,
        duration: micros(0.75),
        playFrom: micros(0.5),
        level: [
          [0, 0.5],
          [micros(0.5), 0.5],
          [micros(0.75), 0],
        ],
      },
    ]);
    // What comes after it starts sooner, so the scene is shorter by as much, to within a frame.
    const shorter = whole.scenes[0]!.length - part.scenes[0]!.length;
    expect(Math.abs(shorter - micros(0.75))).toBeLessThan(micros(1 / 30));
    // With nothing left to play, there's nothing for the mix or the credits.
    expect((await film({ playFrom: 5 })).sounds).toEqual([]);
  });

  it('measures a missing sound into its scene’s list, after what the load couldn’t find', async () => {
    await settle();
    const timeline = await measure({
      production: withSound('sn9'),
      stage: new FakeStage(),
      port: runtime(),
      seed: 1,
    });
    const first = timeline.missing.find((m) => m.scene === 's1');
    expect(first?.missing).toContainEqual({ kind: 'sound', sound: 'sn9' });
  });
});

describe('measure', () => {
  const measured = async (production: Production, limit?: number) => {
    await settle();
    return measure({
      production,
      stage: new FakeStage(),
      port: runtime(),
      seed: 1,
      ...(limit === undefined ? {} : { limit: micros(limit) }),
    });
  };

  it('gives questions the empty answers, and ends a scene whose loop would ask for ever', async () => {
    const quiz: Statement = {
      id: id(),
      kind: 'while',
      condition: {
        id: id(),
        kind: 'compare',
        op: 'notEqual',
        left: ask('Capital of France?'),
        right: text('Paris'),
      },
      body: [say('Try again.')],
    };
    const timeline = await measured(withSceneOne([quiz, say('Yes!')]));
    expect(timeline.end.kind).not.toBe('error');
    expect(timeline.lines.filter((l) => l.scene === 's1').map((l) => l.text)).toEqual([
      'Try again.',
    ]);
    expect(timeline.scenes).toHaveLength(3);
    expect(timeline.scenes[0]!.length).toBeLessThan(micros(3));
  });

  it('gives each scene its start and length, end to end, and the whole length', async () => {
    const timeline = await measured(exampleProduction());
    expect(timeline.end).toEqual({ kind: 'ended' });
    expect(timeline.scenes.map((s) => [s.scene, s.transition?.kind ?? null])).toEqual([
      ['s1', null],
      ['s2', 'cut'],
      ['s3', 'fadeToBlack'],
    ]);
    expect(timeline.scenes[0]!.start).toBe(0);
    for (const [i, s] of timeline.scenes.entries()) {
      expect(s.length).toBeGreaterThan(0);
      const next = timeline.scenes[i + 1];
      expect(s.start + s.length).toBe(next ? next.start : timeline.length);
    }
    expect(timeline.scenes.every((s) => !s.waits)).toBe(true);
  });

  it('gives every line, on the film clock, for captions', async () => {
    const timeline = await measured(exampleProduction());
    expect(timeline.lines.map((l) => [l.scene, l.object, l.kind, l.text])).toEqual([
      ['s1', 'penguin', 'say', 'Oh no, the ice is moving!'],
      ['s2', 'fox', 'say', "Don't be scared. I'm lost too."],
      ['s3', 'penguin', 'say', 'Home! Thank you, Fox.'],
    ]);
    for (const line of timeline.lines) {
      const scene = timeline.scenes.find((s) => s.scene === line.scene)!;
      expect(line.start).toBeGreaterThanOrEqual(scene.start);
      expect(line.start + line.duration).toBeLessThanOrEqual(scene.start + scene.length);
    }
  });

  it('says when each block started running', async () => {
    const first = say('First.');
    const second = say('Second.');
    const timeline = await measured(withSceneOne([first, second]));
    const at = (node: NodeId) => timeline.blocks.filter((b) => b.node === node);
    expect(at(first.id)).toEqual([{ scene: 's1', node: first.id, at: 0 }]);
    expect(at(second.id)).toHaveLength(1);
    expect(at(second.id)[0]!.at).toBeGreaterThan(0);
  });

  it('gives the same timeline every time', async () => {
    expect(await measured(exampleProduction())).toEqual(await measured(exampleProduction()));
  });

  it('marks a scene that waits on the viewer, and ends it after its last command', async () => {
    const timeline = await measured(
      withSceneOne([say('Click me.')], [listener('clickOnObject', [say('Ow.')])]),
    );
    expect(timeline.end).toEqual({ kind: 'ended' });
    expect(timeline.scenes[0]).toMatchObject({ scene: 's1', waits: true });
    expect(timeline.scenes.map((s) => s.scene)).toEqual(['s1', 's2', 's3']);
  });

  it('says how long each scene’s own blocks take, without the wait for a viewer (0097, 10.11)', async () => {
    const line = say('Click me.');
    const film = withSceneOne([line], [listener('clickOnObject', [say('Ow.')])]);
    const scenes = async (viewerWait: number) => {
      await settle();
      const production = film;
      return (
        await measure({ production, stage: new FakeStage(), port: runtime(), seed: 1, viewerWait })
      ).scenes;
    };
    const [none, five] = [await scenes(0), await scenes(micros(5))];
    expect(five[0]!.length).toBeGreaterThan(none[0]!.length);
    expect(five.map((s) => s.own)).toEqual(none.map((s) => s.own));
    // To the exact time, not the picture it was seen in.
    for (const s of none) {
      expect(s.own).toBeGreaterThan(0);
      expect(s.own).toBeLessThanOrEqual(s.length);
    }
    expect(none[0]!.length - none[0]!.own).toBeLessThan(micros(0.05));
  });

  it('gives the same time whatever the picture rate, as Rehearse runs at the screen’s (S5)', async () => {
    const hello = withSceneOne([say('Hello')]);
    for (const fps of [30, 59, 24]) {
      await settle();
      const timeline = await measure({
        production: hello,
        stage: new FakeStage(),
        port: runtime(),
        seed: 1,
        fps,
      });
      expect(timeline.scenes[0]!.own).toBe(micros(1));
    }
  });

  it('gives a scene that never finishes its own blocks its whole length', async () => {
    const forever = withSceneOne([
      {
        id: id(),
        kind: 'while',
        condition: { id: id(), kind: 'boolean', value: true },
        body: [say('Again.')],
      } as Statement,
    ]);
    await settle();
    const timeline = await measure({
      production: forever,
      stage: new FakeStage(),
      port: runtime(),
      seed: 1,
      limit: micros(20),
    });
    expect(timeline.end).toEqual({ kind: 'cap' });
    expect(timeline.scenes[0]!.own).toBe(timeline.scenes[0]!.length);
  });

  it.each(['numberKeyPress', 'moveWithArrowKeys'])(
    'in Rehearse, a scene with %s waits for the viewer (S1, 0097)',
    async (event) => {
      const args = event === 'moveWithArrowKeys' ? { object: the(PENGUIN) } : {};
      const { events } = await play(withSceneOne([say('Go on.')], [listener(event, [], args)]), {
        mode: 'rehearse',
        seconds: 12,
      });
      expect(events.some((e) => e.kind === 'finished')).toBe(true);
      expect(ended(events)).toEqual([]);
    },
  );

  it('goes on past a waiting scene with a timer, not to the 10-minute limit (#1293)', async () => {
    const tick = say('Tick.');
    const timer = listener('timer', [tick], {
      seconds: { id: id(), kind: 'number', value: 2 },
    });
    const film = withSceneOne([say('Click me.')], [listener('clickOnObject', []), timer]);
    // A timer that goes off just as the scene's planned length is reached starts nothing.
    const planned = {
      ...film,
      frames: film.frames.map((f) => (f.scene === 's1' ? { ...f, lengthSeconds: 8 } : f)),
    };
    await settle();
    const timeline = await measure({
      production: planned,
      stage: new FakeStage(),
      port: runtime(),
      seed: 1,
      viewerWait: micros(5),
      limit: micros(60),
    });
    expect(timeline.end).toEqual({ kind: 'ended' });
    expect(timeline.scenes.map((s) => s.scene)).toEqual(['s1', 's2', 's3']);
    // To the scene's length, or the end of the line under way then.
    expect(timeline.scenes[0]!.length).toBeGreaterThanOrEqual(micros(8));
    expect(timeline.scenes[0]!.length).toBeLessThan(micros(10));
    const ticks = timeline.lines.filter((l) => l.text === 'Tick.');
    expect(ticks.length).toBeGreaterThan(1);
    for (const t of ticks) {
      expect(t.start).toBeLessThan(micros(8));
      expect(t.duration, 'whole, not cut off').toBe(t.length);
    }
  });

  it('ends at an error, with the error in plain words', async () => {
    const bad: Statement = {
      id: id(),
      kind: 'call',
      target: the(PENGUIN),
      callee: { kind: 'story', name: 'say' },
      args: { text: { id: id(), kind: 'number', value: 3 } },
      details: {},
    };
    const timeline = await measured(withSceneOne([say('Before.'), bad]));
    expect(timeline.end).toMatchObject({
      kind: 'error',
      scene: 's1',
      error: { code: 'bad_value', node: bad.id },
    });
    expect(timeline.scenes.map((s) => s.scene)).toEqual(['s1']);
    expect(timeline.lines.map((l) => l.text)).toEqual(['Before.']);
  });

  it('stops when cancelled, ending the worker, and says so', async () => {
    await settle();
    const controller = new AbortController();
    let ended = 0;
    const running = measure({
      production: exampleProduction(),
      stage: new FakeStage(),
      port: runtime(),
      seed: 1,
      terminate: () => ended++,
      signal: controller.signal,
    });
    controller.abort();
    await expect(running).rejects.toMatchObject({ name: 'AbortError' });
    expect(ended).toBe(1);
  });

  it("lists what each scene couldn't find, and measures the film to the end", async () => {
    await settle();
    const timeline = await measure({
      production: exampleProduction(),
      stage: new FakeStage({ knownModels: [] }),
      port: runtime(),
      seed: 1,
    });
    expect(timeline.end).toEqual({ kind: 'ended' });
    expect(timeline.scenes.map((s) => s.scene)).toEqual(['s1', 's2', 's3']);
    expect(timeline.missing.map((m) => m.scene)).toEqual(['s1', 's2', 's3']);
    expect(timeline.missing[0]!.missing).toContainEqual({
      kind: 'model',
      object: 'penguin',
      model: 'example/Flyer/penguin',
    });
  });

  describe('a scene that waits for the viewer and never ends (S1, 30 Dec)', () => {
    const forever = (listeners: readonly ListenerDecl[]) =>
      withSceneOne(
        [
          {
            id: id(),
            kind: 'while',
            condition: { id: id(), kind: 'boolean', value: true },
            body: [say('Again.')],
          } as Statement,
        ],
        listeners,
      );
    const click = () => listener('clickOnScreen', [say('Hello.')]);
    const until = async (production: Production, waitsPast?: number) => {
      await settle();
      return measure({
        production,
        stage: new FakeStage(),
        port: runtime(),
        seed: 1,
        limit: micros(20),
        ...(waitsPast === undefined ? {} : { waitsPast: micros(waitsPast) }),
      });
    };
    /** Its frames' planned lengths. */
    const PLANNED = 3;

    it('is measured only so long past its planned length', async () => {
      const timeline = await until(forever([click()]), 4);
      expect(timeline.end).toEqual({ kind: 'goesOn' });
      expect(timeline.scenes.map((s) => s.scene)).toEqual(['s1']);
      expect(timeline.scenes[0]!.waits).toBe(true);
      expect(timeline.length).toBe(micros(PLANNED + 4));
    });

    it('is measured to the limit unless it’s asked for, as an export and the check do', async () => {
      const timeline = await until(forever([click()]));
      expect(timeline.end).toEqual({ kind: 'cap' });
      expect(timeline.length).toBe(micros(20));
    });

    it('leaves one that nobody can take part in as it was', async () => {
      expect((await until(forever([]), 4)).end).toEqual({ kind: 'cap' });
    });

    it('leaves a film whose scenes end in time as it was', async () => {
      const film = withSceneOne([say('Hello.')], [click()]);
      const whole = await until(film);
      expect(whole.end).toEqual({ kind: 'ended' });
      expect(await until(film, 4)).toEqual(whole);
    });
  });

  it('stops at the length cap', async () => {
    const timeline = await measured(exampleProduction(), 1.5);
    expect(timeline.end).toEqual({ kind: 'cap' });
    expect(timeline.length).toBe(micros(1.5));
    const last = timeline.scenes.at(-1)!;
    expect(last.start + last.length).toBe(micros(1.5));
    expect(FILM_CAP).toBe(micros(600));
  });
});

describe('a block the stage refuses (S1, 3 Dec)', () => {
  // Painting the penguin, which these stages refuse as a stage that can't do it yet would.
  const refused = (): Statement => ({
    id: id(),
    kind: 'call',
    target: the(PENGUIN),
    callee: { kind: 'story', name: 'setPaint' },
    args: { paint: text('red') },
    details: {},
  });
  const refuses: FakeStageOptions['refuses'] = (c) => c.kind === 'paint';
  const stage = () => new FakeStage({ refuses });

  it('stops play with an error in plain words, and ends, instead of waiting for ever', async () => {
    const block = refused();
    const { events, stage } = await play(withSceneOne([say('hello'), block, say('never')]), {
      mode: 'rehearse',
      refuses,
    });
    expect(events.find((e) => e.kind === 'error')).toMatchObject({
      kind: 'error',
      scene: 's1',
      error: { code: 'stage', stageCode: 'bad_argument' },
      words: 'The stage can’t do what this block asks. Check what you’ve put in its spaces.',
    });
    expect(ended(events)).toEqual([{ kind: 'ended', stopped: false }]);
    // What came before it played; nothing after it did.
    expect(said(stage)).toEqual(['hello']);
  });

  it('lets measuring finish, ending in the error, so Export film says why', async () => {
    await settle();
    const timeline = await measure({
      production: withSceneOne([say('hello'), refused()]),
      stage: stage(),
      port: runtime(),
      seed: 1,
    });
    expect(timeline.end).toMatchObject({ kind: 'error', error: { code: 'stage' } });
  });

  it('names the block it refused when the run is traced, as the check and measuring run it', async () => {
    await settle();
    const block = refused();
    const playback = new Playback({
      production: withSceneOne([say('hello'), block]),
      stage: stage(),
      port: runtime(),
      mode: 'rehearse',
      seed: 1,
      trace: true,
    });
    const events: PlaybackEvent[] = [];
    playback.on((e) => events.push(e));
    await playback.start();
    for (let frame = 1; frame <= 20 * 30 && !playback.ended(); frame++)
      await playback.frame(micros(frame / 30));
    expect(playback.ended()).toBe(true);
    expect(events.find((e) => e.kind === 'error')).toMatchObject({
      error: { code: 'stage', node: block.id },
    });
  });
});

describe('a fault in the stage that it has no words for (S4, 30 Dec)', () => {
  const broken = () => new TypeError('Cannot read the shot.');
  /** A stage that breaks at a scene's own block, where a refusal would be a `StageError`. */
  const stage = () => {
    const s = new FakeStage();
    const schedule = s.schedule.bind(s);
    s.schedule = (commands) => {
      if (commands.some((c) => c.kind === 'say' && c.text === 'hello')) throw broken();
      schedule(commands);
    };
    return s;
  };
  /** What was given to the page's problem log. */
  const told = vi.fn();
  beforeEach(() => {
    told.mockClear();
    vi.stubGlobal('reportError', told);
  });
  afterEach(() => void vi.unstubAllGlobals());
  const film = withSceneOne([say('hello')]);

  it('stops play in plain words, and ends, instead of waiting for ever', async () => {
    await settle();
    const playback = new Playback({
      production: film,
      stage: stage(),
      port: runtime(),
      mode: 'rehearse',
      seed: 1,
    });
    const events: PlaybackEvent[] = [];
    playback.on((e) => events.push(e));
    await playback.start();
    for (let frame = 1; frame <= 30 && !playback.ended(); frame++)
      await playback.frame(micros(frame / 30));
    expect(events.filter((e) => e.kind === 'error')).toMatchObject([
      {
        scene: 's1',
        error: { code: 'internal' },
        words: expect.stringContaining('went wrong inside StoryStage'),
      },
    ]);
    expect(ended(events)).toEqual([{ kind: 'ended', stopped: false }]);
    // Once, so the problem log has what really happened.
    expect(told.mock.calls).toEqual([[broken()]]);
  });

  it('lets measuring finish, so the Screening room and Export film say why', async () => {
    await settle();
    const timeline = await measure({ production: film, stage: stage(), port: runtime(), seed: 1 });
    expect(timeline.end).toMatchObject({ kind: 'error', error: { code: 'internal' } });
    // What was thrown goes with it, as nobody else will hear of it.
    expect(timeline.end).toHaveProperty('cause', broken());
  });

  it('says when in the scene it was, for the step a check puts it on', async () => {
    await settle();
    const later = withSceneOne([say('first'), say('hello')]);
    const timeline = await measure({ production: later, stage: stage(), port: runtime(), seed: 1 });
    expect(timeline.end).toMatchObject({ kind: 'error', error: { at: micros(1) } });
  });

  /** Plays the example until `stage` breaks: what was thrown, and what play said. */
  const until = async (stage: FakeStage) => {
    await settle();
    const playback = new Playback({
      production: exampleProduction(),
      stage,
      port: runtime(),
      mode: 'production',
      seed: 1,
    });
    const events: PlaybackEvent[] = [];
    playback.on((e) => events.push(e));
    let thrown: unknown = null;
    try {
      await playback.start();
      for (let frame = 1; frame <= 20 * 30 && !playback.ended(); frame++)
        await playback.frame(micros(frame / 30));
    } catch (e) {
      thrown = e;
    }
    return { events, thrown, playback };
  };
  const errors = (events: readonly PlaybackEvent[]) =>
    events.flatMap((e) => (e.kind === 'error' ? [`${e.scene} ${e.error.code}`] : []));
  /** A stage whose load of scene `n` fails with `e`. */
  const unloadable = (n: number, e: Error) => {
    const s = new FakeStage();
    const load = s.load.bind(s);
    let loads = 0;
    s.load = async (...args) => {
      if (++loads === n) throw e;
      await load(...args);
    };
    return s;
  };

  it.each([
    [1, 's1'],
    [2, 's2'],
  ])('ends play, and whoever waits goes on, when load %i fails (S1)', async (n, scene) => {
    const { events, thrown, playback } = await until(unloadable(n, broken()));
    expect(thrown).toBeNull();
    expect(told.mock.calls).toEqual([[broken()]]);
    expect(errors(events)).toEqual([`${scene} internal`]);
    expect(playback.ended()).toBe(true);
    expect(ended(events)).toHaveLength(1);
  });

  it('ends play, and whoever waits goes on, when the picture can’t be moved on (S4)', async () => {
    const s = new FakeStage();
    const seek = s.seek.bind(s);
    s.seek = (t) => {
      if (t > micros(0.5)) throw broken();
      seek(t);
    };
    const { events, thrown } = await until(s);
    expect(thrown).toBeNull();
    expect(told.mock.calls).toEqual([[broken()]]);
    expect(errors(events)).toEqual(['s1 internal']);
    expect(ended(events)).toHaveLength(1);
  });

  it('leaves lost graphics to the page, which has its own words for them (#1669)', async () => {
    const lost = Object.assign(new Error('gone'), { name: 'GraphicsLost' });
    const { events, thrown } = await until(unloadable(2, lost));
    expect(thrown).toBe(lost);
    expect(errors(events)).toEqual([]);
    expect(told).not.toHaveBeenCalled();
  });

  it('says nothing of a load refused because the learner has left (S1)', async () => {
    await settle();
    const s = new FakeStage();
    let refuse: (e: Error) => void = () => undefined;
    s.load = () => new Promise((_, no) => void (refuse = no));
    const playback = new Playback({
      production: exampleProduction(),
      stage: s,
      port: runtime(),
      mode: 'production',
      seed: 1,
    });
    const events: PlaybackEvent[] = [];
    playback.on((e) => events.push(e));
    const starting = playback.start();
    playback.dispose();
    refuse(broken());
    await starting;
    expect(events).toEqual([]);
    expect(told).not.toHaveBeenCalled();
  });
});
