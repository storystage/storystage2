import { nodeId, type Expression, type Statement } from '@storystage/ast';
import { exampleProduction, withFilmKind, type Production } from '@storystage/production';
import {
  inMemoryPorts,
  serve,
  type FromRuntime,
  type Port,
  type Timers,
  type ToRuntime,
} from '@storystage/runtime';
import { FakeStage } from '@storystage/stage/testing';
import { STORY_LIBRARY, micros, StageError, type StageCommand } from '@storystage/story-api';
import { describe, expect, it, vi } from 'vitest';
import type { PlaybackEvent, Timeline } from '@storystage/playback';
import { sceneId } from '@storystage/production';
import { segments, stillMoment } from './rough-cut.ts';
import {
  ScreeningPlayer,
  soundFrom,
  type ScreeningPlayerOptions,
  type ScreeningSounds,
  type ScreeningVoices,
} from './screening-player.ts';

const settle = async () => {
  for (let i = 0; i < 50; i++) await Promise.resolve();
};

/** Workers over in-memory ports, counting the ones ended. */
function workers() {
  let started = 0;
  let ended = 0;
  const start = () => {
    started++;
    const { main, worker } = inMemoryPorts();
    const timers: Timers = { now: () => 0, every: () => () => undefined };
    serve(worker, STORY_LIBRARY, timers);
    const port: Port<ToRuntime, FromRuntime> = main;
    return { port, terminate: () => ended++ };
  };
  return { start, started: () => started, ended: () => ended };
}

/** A FakeStage that counts its disposal. */
class CountedStage extends FakeStage {
  disposed = 0;
  override dispose(): void {
    this.disposed++;
    super.dispose();
  }
}

function setup(
  production: Production = exampleProduction(),
  more: Partial<ScreeningPlayerOptions> = {},
) {
  let wall = 0;
  const shown = new CountedStage();
  const hidden: CountedStage[] = [];
  const w = workers();
  const player = new ScreeningPlayer({
    production,
    stage: shown,
    measureStage: () => {
      const s = new CountedStage();
      hidden.push(s);
      return s;
    },
    startWorker: w.start,
    seed: 1,
    wall: () => wall,
    ...more,
  });
  return {
    player,
    shown,
    hidden,
    workers: w,
    /** Moves the wall clock on and draws a frame. */
    async after(ms: number) {
      wall += ms;
      await player.tick();
    },
  };
}

describe('ScreeningPlayer', () => {
  it('measures the film on a hidden stage, and lets that stage and its worker go', async () => {
    await settle();
    const { player, hidden, workers: w } = setup();
    const timeline = await player.prepare();
    expect(timeline?.scenes.map((s) => s.scene)).toEqual(['s1', 's2', 's3']);
    expect(player.state.timeline).toBe(timeline);
    expect(hidden).toHaveLength(1);
    expect(hidden[0]!.disposed).toBe(1);
    expect(w.ended()).toBe(w.started());
  });

  it('stops measuring when the learner leaves, and lets the stage go', async () => {
    await settle();
    const { player, hidden } = setup();
    const controller = new AbortController();
    const preparing = player.prepare(controller.signal);
    controller.abort();
    expect(await preparing).toBeNull();
    expect(hidden[0]!.disposed).toBe(1);
    expect(player.state.timeline).toBeNull();
  });

  it('plays on the shown stage with the clock, from the start', async () => {
    await settle();
    const { player, shown, after } = setup();
    await player.prepare();
    await player.play();
    expect(player.state.playing).toBe(true);
    await after(500);
    expect(player.state.time).toBe(micros(0.5));
    expect(shown.calls.filter((c) => c.method === 'load').length).toBeGreaterThan(0);
  });

  it('shows the captions of the moment', async () => {
    await settle();
    const { player, after } = setup();
    await player.prepare();
    await player.play();
    await after(200);
    expect(player.state.captions).toEqual([{ text: 'PIP: Oh no, the ice is moving!' }]);
  });

  describe('waits for the first pictures before its clock starts (S6 and S3)', () => {
    /** The stage's first pictures come when `draw` is called: how often they were waited for. */
    async function big() {
      await settle();
      const waiting: (() => void)[] = [];
      const h = setup(exampleProduction(), {
        pictures: () => new Promise<void>((resolve) => waiting.push(resolve)),
      });
      const timeline = (await h.player.prepare())!;
      await h.player.seek(0);
      const draw = async () => {
        waiting.at(-1)!();
        await settle();
      };
      return { ...h, timeline, waiting, draw };
    }

    it('so none of the opening is missed', async () => {
      const { player, after, waiting, draw } = await big();
      void player.play();
      await settle();
      await after(4000);
      expect(waiting).toHaveLength(1);
      // The button already says Pause.
      expect(player.state).toMatchObject({ playing: false, starting: { voices: null }, time: 0 });
      await draw();
      expect(player.state).toMatchObject({ playing: true, starting: null, time: 0 });
      await after(100);
      expect(player.state.time).toBe(micros(0.1));
    });

    it('but not to go on after a Pause, where nothing has moved', async () => {
      const { player, after, waiting, draw } = await big();
      void player.play();
      await settle();
      await draw();
      await after(300);
      player.pause();
      await player.play();
      expect(player.state).toMatchObject({ playing: true, time: micros(0.3) });
      expect(waiting).toHaveLength(1);
    });

    it('and Pause stops it from starting; the next Play waits again', async () => {
      const { player, after, waiting, draw } = await big();
      void player.play();
      await settle();
      // Pressed again while it waits, Play does nothing more.
      void player.play();
      await settle();
      expect(waiting).toHaveLength(1);
      player.pause();
      expect(player.state).toMatchObject({ playing: false, starting: null });
      await draw();
      await after(500);
      expect(player.state).toMatchObject({ playing: false, starting: null, time: 0 });
      void player.play();
      await settle();
      expect(waiting).toHaveLength(2);
      expect(player.state.playing).toBe(false);
      await draw();
      expect(player.state.playing).toBe(true);
    });

    it('from the start again, and from a saved place', async () => {
      const { player, after, waiting, draw, timeline } = await big();
      void player.play();
      await settle();
      await draw();
      await after(500);
      player.pause();
      void player.play(0);
      await settle();
      expect(waiting).toHaveLength(2);
      expect(player.state).toMatchObject({ playing: false, time: 0 });
      await draw();
      expect(player.state).toMatchObject({ playing: true, time: 0 });
      player.pause();
      void player.playFrom({ scene: timeline.scenes[1]!.scene, variables: {} });
      await settle();
      expect(waiting).toHaveLength(3);
      expect(player.state.playing).toBe(false);
      await draw();
      expect(player.state).toMatchObject({ playing: true, time: timeline.scenes[1]!.start });
    });

    it('of the place it was moved to meanwhile', async () => {
      const { player, after, waiting, draw, timeline } = await big();
      void player.play();
      await settle();
      const to = timeline.scenes[1]!.start;
      await player.seek(to);
      await draw();
      expect(player.state.playing).toBe(false);
      expect(waiting).toHaveLength(2);
      await draw();
      expect(player.state).toMatchObject({ playing: true, time: to });
      await after(200);
      expect(player.state.time).toBe(to + micros(0.2));
    });

    it('and what’s heard starts with the clock, not before', async () => {
      await settle();
      let draw = () => {};
      const calls: string[] = [];
      const sounds = new Proxy({} as ScreeningSounds, {
        get: (_, name) =>
          name === 'prepare' ? async () => {} : () => void calls.push(String(name)),
      });
      const { player } = setup(exampleProduction(), {
        pictures: () => new Promise<void>((resolve) => (draw = resolve)),
        sounds: () => sounds,
      });
      await player.prepare();
      void player.play();
      await settle();
      expect(calls).not.toContain('play');
      draw();
      await settle();
      expect(calls).toContain('play');
    });
  });

  it('holds still on Pause, and goes on from there', async () => {
    await settle();
    const { player, after } = setup();
    await player.prepare();
    await player.play();
    await after(300);
    player.pause();
    await after(1000);
    expect(player.state.time).toBe(micros(0.3));
    expect(player.state.playing).toBe(false);
    await player.play();
    await after(100);
    expect(player.state.time).toBe(micros(0.4));
  });

  /** A player whose worker's messages wait to be let through, and what it was told to hold. */
  function slow() {
    const holds: boolean[] = [];
    const waiting: (() => void)[] = [];
    let open = true;
    const w = workers();
    const made = setup(exampleProduction(), {
      hold: (on) => holds.push(on),
      startWorker: () => {
        const { port, terminate } = w.start();
        const late: Port<ToRuntime, FromRuntime> = {
          post: (m) => port.post(m),
          listen: (hear) => port.listen((m) => (open ? hear(m) : void waiting.push(() => hear(m)))),
        };
        return { port: late, terminate };
      },
    });
    return {
      ...made,
      holds,
      shut: () => (open = false),
      async let() {
        open = true;
        for (const hear of waiting.splice(0)) hear();
        await settle();
      },
    };
  }

  it('draws nothing more while a frame waits for the film’s code, and draws again once it’s there (S6)', async () => {
    await settle();
    const { player, after, holds, shut, let: letThrough } = slow();
    await player.prepare();
    await player.play();
    await after(100);
    holds.length = 0;
    shut();
    const late = after(100);
    // The page asks again on its next pictures: held once.
    await player.tick();
    await player.tick();
    expect(holds).toEqual([true]);
    await letThrough();
    await late;
    expect(holds).toEqual([true, false]);
    expect(player.state.time).toBe(micros(0.2));
    // A frame that's there in time holds nothing.
    await after(100);
    expect(holds).toEqual([true, false]);
  });

  it('draws where a jump leads, though a frame was late as the learner paused and jumped', async () => {
    await settle();
    const { player, after, holds, shut, let: letThrough } = slow();
    await player.prepare();
    await player.play();
    await after(100);
    holds.length = 0;
    shut();
    void after(100);
    await player.tick();
    player.pause();
    const jump = player.seek(micros(0.5));
    await letThrough();
    await jump;
    expect(holds.filter((on) => on)).toHaveLength(holds.filter((on) => !on).length);
    expect(holds.at(-1)).toBe(false);
  });

  it('plays from a moment in a later scene, loading that scene', async () => {
    await settle();
    const { player, shown } = setup();
    const timeline = (await player.prepare())!;
    const s2 = timeline.scenes[1]!;
    await player.seek(s2.start + micros(0.2));
    expect(player.state.time).toBe(s2.start + micros(0.2));
    const loads = shown.calls.filter((c) => c.method === 'load');
    expect(loads.length).toBeGreaterThan(0);
  });

  it('jumps to a scene with what the film’s variables hold there, as playing to it does', async () => {
    const COINS = nodeId('coinsv');
    const coins = (id: string): Expression => ({ id: nodeId(id), kind: 'filmRef', field: COINS });
    const whole = (id: string, value: number): Expression => ({
      id: nodeId(id),
      kind: 'wholeNumber',
      value,
    });
    const p = exampleProduction();
    const [one, two] = p.scenes.map((s) => s.method);
    const words: Expression = {
      id: nodeId('joined'),
      kind: 'join',
      left: coins('coinsb'),
      right: { id: nodeId('nowrds'), kind: 'text', value: '' },
    };
    const types = p.program.types.map((t) => ({
      ...t,
      methods: t.methods.map((m) => {
        const set = {
          id: nodeId('setcns'),
          kind: 'assign',
          target: coins('coinsa'),
          value: whole('threea', 3),
        } as const;
        if (m.id === one) return { ...m, body: [...m.body, set] };
        if (m.id !== two) return m;
        const body = m.body.map((s) =>
          s.kind === 'call' && s.args.text ? { ...s, args: { text: words } } : s,
        );
        return { ...m, body };
      }),
    }));
    const start = whole('zeroaa', 0);
    const type = { kind: 'story', name: 'WholeNumber' } as const;
    const variables = [{ id: COINS, kind: 'field', name: 'coins', type, initial: start } as const];
    await settle();
    const { player, shown } = setup({ ...p, program: { ...p.program, types, variables } });
    const timeline = (await player.prepare())!;
    await player.seek(timeline.scenes[1]!.start + micros(0.2));
    const said = shown.calls
      .filter((c) => c.method === 'schedule')
      .flatMap((c) => c.args[0] as StageCommand[])
      .flatMap((c) => (c.kind === 'say' ? [c.text] : []));
    expect(said).toEqual(['3']);
  });

  // S2's find: two moves waiting for a third both began as it ended, and the first could end last.
  it.each(
    [
      [0.5, 3, 0],
      [0, 3, 0.2],
      [3, 0, 3],
      [0.5, 3, 1],
      [0, 3.2, 0, 3, 0],
      [1, 2, 3, 0],
    ].map((order) => [order]),
  )('ends at the last of moves made together: %j', async (order) => {
    const { player } = setup();
    await player.prepare();
    await Promise.all(order.map((t) => player.seek(micros(t))));
    await settle();
    expect(player.state.time).toBe(micros(order.at(-1)!));
    expect(player.playsFromStart()).toBe(order.at(-1) === 0);
  });

  it('stops at the end of the film', async () => {
    await settle();
    const { player, after } = setup();
    const timeline = (await player.prepare())!;
    await player.play();
    for (let i = 0; i < 200 && player.state.playing; i++) await after(100);
    expect(player.state.playing).toBe(false);
    expect(player.state.time).toBe(timeline.length);
  });

  it('draws one frame at a time, so a slow frame never takes the bar back from the end', async () => {
    // The page asks for a frame on every animation frame; one still drawing when the next comes
    // (a slow CI runner, S1's flake of 23 Dec) once wrote its older time over the film's end.
    await settle();
    const { player, after } = setup();
    const timeline = (await player.prepare())!;
    const times: number[] = [];
    player.subscribe(() => times.push(player.state.time));
    await player.play();
    for (let i = 0; i < 400 && player.state.playing; i++) {
      // Two frames asked for before either is drawn, as when one is slow.
      const first = after(50);
      await player.tick();
      await first;
      await settle();
    }
    await settle();
    expect(player.state.playing).toBe(false);
    expect(player.state.time).toBe(timeline.length);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it("says at once when the film can't be played, from measuring", async () => {
    await settle();
    const w = workers();
    const player = new ScreeningPlayer({
      production: exampleProduction(),
      stage: new CountedStage(),
      // A hidden stage that can't make sense of the set-up. (A model it can't find no longer
      // stops a scene: it plays on as a stand-in, spec 03 section 1.3.)
      measureStage: () =>
        new (class extends CountedStage {
          override async load(): Promise<void> {
            throw new StageError('bad_argument', 'There is no paint called rainbow.');
          }
        })(),
      startWorker: w.start,
      seed: 1,
      wall: () => 0,
    });
    await player.prepare();
    expect(player.state.error).toEqual({
      words: 'The stage can’t do what this block asks. Check what you’ve put in its spaces.',
      node: null,
    });
  });

  it('says so when a scene won’t load for a reason it has no words for, and can be tried again (S1)', async () => {
    await settle();
    const { player, shown } = setup();
    const timeline = (await player.prepare())!;
    await player.seek(0);
    const load = shown.load.bind(shown);
    shown.load = () => Promise.reject(new TypeError('Cannot read the set.'));
    const there = timeline.scenes[1]!.start;
    vi.stubGlobal('reportError', vi.fn());
    await player.seek(there);
    vi.unstubAllGlobals();
    expect(player.state.error?.words).toMatch(/went wrong inside StoryStage/);
    expect(player.state.playing).toBe(false);
    shown.load = load;
    await player.seek(there);
    expect(player.state).toMatchObject({ error: null, time: there });
  });

  it('opens a film whose picture breaks part-way, and plays it up to there (S4)', async () => {
    await settle();
    vi.stubGlobal('reportError', vi.fn());
    const breaks = <T extends CountedStage>(s: T): T => {
      const seek = s.seek.bind(s);
      s.seek = (t) => {
        if (t > 500_000) throw new TypeError('Cannot read the shot.');
        seek(t);
      };
      return s;
    };
    const { player, after } = setup(exampleProduction(), {
      stage: breaks(new CountedStage()),
      measureStage: () => breaks(new CountedStage()),
    });
    const timeline = await player.prepare();
    expect(timeline?.end).toMatchObject({ kind: 'error', error: { code: 'internal' } });
    await player.play();
    expect(player.state.playing).toBe(true);
    for (let i = 0; i < 20 && player.state.playing; i++) await after(100);
    vi.unstubAllGlobals();
    expect(player.state.playing).toBe(false);
    expect(player.state.error?.words).toMatch(/went wrong inside StoryStage/);
  });

  it('stops at an error, in plain words, at its block', async () => {
    await settle();
    const p = exampleProduction();
    const [first, ...rest] = p.program.types;
    const bad: Statement = {
      id: nodeId('badbad'),
      kind: 'call',
      target: {
        id: nodeId('badtgt'),
        kind: 'fieldRef',
        target: { id: nodeId('badslf'), kind: 'this' },
        field: nodeId('scene1p'),
      } satisfies Expression,
      callee: { kind: 'story', name: 'say' },
      args: { text: { id: nodeId('badnum'), kind: 'number', value: 3 } },
      details: {},
    };
    const broken: Production = {
      ...p,
      program: {
        ...p.program,
        types: [{ ...first!, methods: [{ ...first!.methods[0]!, body: [bad] }] }, ...rest],
      },
    };
    const { player, after } = setup(broken);
    await player.prepare();
    await player.play();
    for (let i = 0; i < 10 && player.state.playing; i++) await after(100);
    expect(player.state.playing).toBe(false);
    expect(player.state.error).toMatchObject({ node: bad.id });
    expect(player.state.error?.words).toMatch(/can’t use/);
  });

  it('draws a still the film has passed without moving, and moves to one in another scene first', async () => {
    await settle();
    const { player, shown } = setup();
    const timeline = (await player.prepare())!;
    await player.seek(micros(0.7));
    const s1 = timeline.scenes[0]!;
    const here = await player.still(s1.start + micros(0.5), 64, 36);
    expect(here).toMatchObject({ width: 64, height: 36 });
    expect(player.state.time).toBe(micros(0.7));
    const pictures = shown.calls.filter((c) => c.method === 'picture');
    expect(pictures.at(-1)!.args).toEqual([micros(0.5), 64, 36]);
    const s2 = timeline.scenes[1]!;
    await player.still(s2.start + micros(0.3), 64, 36);
    expect(player.state.time).toBe(s2.start + micros(0.3));
    expect(shown.calls.filter((c) => c.method === 'picture').at(-1)!.args).toEqual([
      micros(0.3),
      64,
      36,
    ]);
  });

  it('draws a still further on in the same scene as the film shows it then', async () => {
    await settle();
    const { player } = setup();
    const timeline = (await player.prepare())!;
    for (const scene of timeline.scenes) {
      const at = scene.start + micros(0.5);
      // The film at the moment itself, then the still asked for from the scene's start: the stage
      // there knows nothing of what the blocks do next.
      await player.seek(at);
      const film = await player.still(at, 8, 8);
      await player.seek(scene.start);
      const still = await player.still(at, 8, 8);
      expect(String(still!.data)).toBe(String(film!.data));
    }
  });

  it('takes each scene’s last still in that scene, before a fade and before the next scene (S4)', async () => {
    await settle();
    // Each scene waits 0.99 s first, so its blocks end part-way between two pictures.
    const p = exampleProduction();
    const pause = (n: number): Statement => ({
      id: nodeId(`stillwa${n}`),
      kind: 'call',
      target: { id: nodeId(`stillth${n}`), kind: 'this' },
      callee: { kind: 'story', name: 'delay' },
      args: { duration: { id: nodeId(`stillse${n}`), kind: 'number', value: 0.99 } },
      details: {},
    });
    const types = p.program.types.map((t, n) => ({
      ...t,
      methods: t.methods.map((m) => ({ ...m, body: [pause(n), ...(m.body as Statement[])] })),
    }));
    const { player, shown } = setup({ ...p, program: { ...p.program, types } });
    const timeline = (await player.prepare())!;
    const [s1, s2] = timeline.scenes;
    // Scene 1 goes on to the next picture after its blocks; scene 2 fades out for half a second.
    expect(s1!.length - s1!.own).toBeGreaterThan(0);
    expect(s1!.length - s1!.own).toBeLessThan(micros(1 / 30));
    expect(s2!.length - s2!.own).toBeGreaterThanOrEqual(micros(0.5));
    const loads = () => shown.calls.filter((c) => c.method === 'load').length;
    for (const scene of timeline.scenes) {
      const last = p.frames.filter((f) => f.scene === scene.scene).at(-1)!;
      const at = stillMoment(p, timeline, last)!;
      expect(at).toBeLessThan(scene.start + scene.own);
      const before = loads();
      await player.still(at, 8, 8);
      // Only its own scene was put on the stage, not the one after it.
      expect(loads()).toBe(before + 1);
    }
  });

  it('never moves the film for a still of the scene on the stage', async () => {
    await settle();
    const { player, shown, hidden } = setup();
    const timeline = (await player.prepare())!;
    const [s1, s2] = timeline.scenes;
    const last = () => shown.calls.filter((c) => c.method === 'picture').at(-1)!.args[0];
    // Before there's a film on the stage, there's nothing to draw.
    expect(await player.stillHere(s1!.scene, 0, 64, 36)).toBeNull();
    await player.seek(s2!.start + micros(0.4));
    // A moment it has passed.
    const past = await player.stillHere(s2!.scene, s2!.start + micros(0.3), 64, 36);
    expect([past!.at, last()]).toEqual([s2!.start + micros(0.3), micros(0.3)]);
    // One it hasn't got to: none, and no other stage is opened for it. `still` goes there.
    const stages = hidden.length;
    expect(await player.stillHere(s2!.scene, s2!.start + micros(0.9), 8, 8)).toBeNull();
    expect(hidden).toHaveLength(stages);
    // With no moment of its own, it's as it is now, and says so.
    const now = await player.stillHere(s2!.scene, null, 64, 36);
    expect([past!.now, now!.now]).toEqual([false, true]);
    expect([now!.at, last()]).toEqual([s2!.start + micros(0.4), micros(0.4)]);
    expect(await player.stillHere(s1!.scene, 0, 64, 36)).toBeNull();
    expect(player.state.time).toBe(s2!.start + micros(0.4));
  });

  it('tells its listeners when anything changes', async () => {
    await settle();
    const { player, after } = setup();
    let heard = 0;
    const stop = player.subscribe(() => heard++);
    await player.prepare();
    await player.play();
    await after(100);
    const before = heard;
    stop();
    await after(100);
    expect(before).toBeGreaterThan(0);
    expect(heard).toBe(before);
  });

  it('ends every worker it started when disposed', async () => {
    await settle();
    const { player, workers: w, shown } = setup();
    await player.prepare();
    await player.play();
    player.dispose();
    expect(w.ended()).toBe(w.started());
    // The shown stage is the host's to dispose.
    expect(shown.disposed).toBe(0);
  });
});

/** A `ScreeningSounds` that writes down what it's told, seconds rounded to the millisecond. */
function heard() {
  const calls: unknown[][] = [];
  const ms = (n: number) => Math.round(n * 1000) / 1000;
  const sounds: ScreeningSounds = {
    prepare: (scenes, from) => (
      calls.push(['prepare', [...scenes], ms(from ?? 0)]),
      Promise.resolve()
    ),
    scene: (scene, at, length) => void calls.push(['scene', scene, ms(at), ms(length ?? NaN)]),
    play: (time, speed) => void calls.push(['play', ms(time), speed]),
    commands: (scene, commands, at) =>
      void calls.push([
        'commands',
        scene,
        commands.map((c) => [c.sound, c.start, c.duration]),
        ms(at ?? NaN),
      ]),
    speech: (scene, spans, at) =>
      void calls.push(['speech', scene, spans.map((s) => [s.start, s.end]), ms(at ?? NaN)]),
    pause: () => void calls.push(['pause']),
    end: () => void calls.push(['end']),
    dispose: () => void calls.push(['dispose']),
  };
  /** The calls since the last `take`. */
  const take = () => calls.splice(0);
  return { sounds, calls, take };
}

describe('soundFrom (the measured film’s music and sounds)', () => {
  const [S1, S2, S3] = [sceneId('s1'), sceneId('s2'), sceneId('s3')];
  const cut = { kind: 'cut', duration: 0 } as const;
  const timeline = {
    scenes: [
      { scene: S1, transition: null, start: 0, length: micros(4), own: micros(4), waits: false },
      {
        scene: S2,
        transition: cut,
        start: micros(4),
        length: micros(8),
        own: micros(8),
        waits: false,
      },
      {
        scene: S3,
        transition: cut,
        start: micros(12),
        length: micros(3),
        own: micros(3),
        waits: false,
      },
    ],
    blocks: [],
    lines: [],
    sounds: [
      { scene: S1, sound: 'bell', start: micros(1), duration: micros(2) },
      { scene: S2, sound: 'door', start: micros(5), duration: micros(1) },
      { scene: S2, sound: 'rain', start: micros(10), duration: micros(2) },
      { scene: S3, sound: 'bell', start: micros(13), duration: micros(1) },
    ],
    length: micros(15),
    end: { kind: 'finished' },
    missing: [],
  } as unknown as Timeline;
  const all = segments(exampleProduction(), timeline);

  it('places each scene from the one playing, at its measured start and length, then plays', () => {
    const h = heard();
    soundFrom(h.sounds, all, timeline, micros(6));
    expect(h.calls.slice(0, 4)).toEqual([
      ['end'],
      ['scene', S2, 4, 8],
      ['scene', S3, 12, 3],
      ['play', 6, 1],
    ]);
  });

  it('gives a sound its block’s own part and loudness, and one without them neither', () => {
    const own = { playFrom: micros(0.5), level: [[0, 0.4]] as const };
    const told: unknown[] = [];
    const h = heard();
    const spy = {
      ...h.sounds,
      commands: ((_, given) => void told.push(...given)) as ScreeningSounds['commands'],
    };
    const [bell, ...others] = timeline.sounds!;
    soundFrom(spy, all, { ...timeline, sounds: [{ ...bell!, ...own }, ...others] }, 0);
    expect(told[0]).toMatchObject({ sound: 'bell', ...own });
    for (const key of ['playFrom', 'level']) expect(told[1]).not.toHaveProperty(key);
  });

  it('gives each sound not over yet, from its scene’s start, so one playing is heard part-way', () => {
    const h = heard();
    soundFrom(h.sounds, all, timeline, micros(5.5));
    expect(h.calls.slice(4)).toEqual([
      // The door (5 to 6 s) is half over: the player starts it half-way through its file.
      [
        'commands',
        S2,
        [
          ['door', micros(1), micros(1)],
          ['rain', micros(6), micros(2)],
        ],
        4,
      ],
      ['commands', S3, [['bell', micros(1), micros(1)]], 12],
    ]);
    // One that's just over isn't given.
    const later = heard();
    soundFrom(later.sounds, all, timeline, micros(6));
    expect(later.calls.slice(4)[0]).toEqual(['commands', S2, [['rain', micros(6), micros(2)]], 4]);
  });

  it('gives a scene the running order plays twice only its own sounds, in its own place', () => {
    // A, B, A: a knock in each A.
    const twice = {
      ...timeline,
      scenes: [
        { scene: S1, transition: null, start: 0, length: micros(4), own: micros(4), waits: false },
        {
          scene: S2,
          transition: cut,
          start: micros(4),
          length: micros(2),
          own: micros(2),
          waits: false,
        },
        {
          scene: S1,
          transition: cut,
          start: micros(6),
          length: micros(4),
          own: micros(4),
          waits: false,
        },
      ],
      sounds: [
        { scene: S1, sound: 'knock', start: micros(1), duration: micros(1) },
        { scene: S1, sound: 'knock', start: micros(7.5), duration: micros(1) },
      ],
      length: micros(10),
    } as unknown as Timeline;
    const parts = segments(exampleProduction(), twice);
    /** Each sound given, at its film time: its place's start and its start in that place. */
    const filmTimes = (t: number) => {
      const h = heard();
      soundFrom(h.sounds, parts, twice, micros(t));
      return h.calls
        .filter((c) => c[0] === 'commands')
        .flatMap((c) => (c[2] as number[][]).map((k) => (c[3] as number) + k[1]! / 1e6));
    };
    expect(filmTimes(0)).toEqual([1, 7.5]);
    expect(filmTimes(7)).toEqual([7.5]);
  });

  it('gives the lines heard, so the music goes down under them, one under way included', () => {
    const h = heard();
    const lines = [
      { scene: S1, start: micros(1), end: micros(2) },
      { scene: S2, start: micros(5), end: micros(7) },
      { scene: S2, start: micros(9), end: micros(10) },
    ];
    soundFrom(h.sounds, all, timeline, micros(6), lines);
    // After Play, scene-relative, in the place each was heard: the one under way at 6 s too.
    const speech = h.calls.filter((c) => c[0] === 'speech');
    expect(speech).toEqual([
      [
        'speech',
        S2,
        [
          [micros(1), micros(3)],
          [micros(5), micros(6)],
        ],
        4,
      ],
    ]);
    expect(h.calls.findIndex((c) => c[0] === 'speech')).toBeGreaterThan(
      h.calls.findIndex((c) => c[0] === 'play'),
    );
  });
});

describe('ScreeningPlayer’s music and sounds', () => {
  const order = ['s1', 's2', 's3'];

  it('makes them on the first Play, in the press, from the measured film', async () => {
    await settle();
    const h = heard();
    const woken: string[] = [];
    let given: Timeline | null = null;
    const { player } = setup(exampleProduction(), {
      sounds: (t) => ((given = t), h.sounds),
      wake: () => void woken.push(h.calls.length === 0 ? 'before' : 'after'),
    });
    const timeline = (await player.prepare())!;
    await player.seek(0);
    expect(h.take()).toEqual([]);
    await player.play();
    expect(woken).toEqual(['before']);
    expect(given).toBe(timeline);
    const calls = h.take();
    expect(calls[0]).toEqual(['prepare', order, 0]);
    expect(calls[1]).toEqual(['end']);
    expect(calls.filter((c) => c[0] === 'scene').map((c) => c[1])).toEqual(order);
    expect(calls.at(-1)).toEqual(['play', 0, 1]);
  });

  it('reads the scenes in the order they played, past one a "go to scene" jumps over (S2)', async () => {
    await settle();
    const h = heard();
    const p = exampleProduction();
    const { method } = p.scenes.find((s) => s.id === 's1')!;
    const jump: Statement = {
      id: nodeId('jumptothird'),
      kind: 'call',
      target: { id: nodeId('jumpofscene'), kind: 'this' },
      callee: { kind: 'story', name: 'goToScene' },
      args: { scene: { id: nodeId('thethird'), kind: 'text', value: 's3' } },
      details: {},
    };
    const types = p.program.types.map((t) => ({
      ...t,
      methods: t.methods.map((m) => (m.id === method ? { ...m, body: [...m.body, jump] } : m)),
    }));
    const film = { ...p, program: { ...p.program, types } };
    const { player } = setup(film, { sounds: () => h.sounds });
    const timeline = (await player.prepare())!;
    expect(timeline.scenes.map((s) => s.scene)).toEqual(['s1', 's3']);
    const from = timeline.scenes[1]!.start + 500_000;
    await player.play(micros(from / 1_000_000));
    expect(h.take()[0]).toEqual(['prepare', ['s1', 's3'], Math.round(from / 1000) / 1000]);
    player.pause();
    h.take();
    // The same after a jump along the bar while it plays.
    await player.play(micros(0));
    h.take();
    const seeking = player.seek(micros(from / 1_000_000));
    expect(h.calls[1]).toEqual(['prepare', ['s1', 's3'], Math.round(from / 1000) / 1000]);
    await seeking;
  });

  it('goes quiet on Pause, and on Play goes on from there, sounds and all', async () => {
    await settle();
    const h = heard();
    const { player, after } = setup(exampleProduction(), { sounds: () => h.sounds });
    await player.prepare();
    await player.play();
    await after(300);
    h.take();
    player.pause();
    expect(h.take()).toEqual([['pause']]);
    await after(1000);
    await player.play();
    const calls = h.take();
    // Read from the paused place, and told everything again from there.
    expect(calls[0]).toEqual(['prepare', ['s1', 's2', 's3'], 0.3]);
    expect(calls[1]).toEqual(['end']);
    expect(calls.at(-1)).toEqual(['play', 0.3, 1]);
  });

  it('goes quiet as soon as a seek starts while playing, and plays on from there after', async () => {
    await settle();
    const h = heard();
    const { player } = setup(exampleProduction(), { sounds: () => h.sounds });
    const timeline = (await player.prepare())!;
    await player.play();
    h.take();
    const seeking = player.seek(timeline.scenes[1]!.start);
    // Before the new driver has fast-forwarded: quiet, and reading what's heard from there.
    expect(h.calls).toEqual([
      ['end'],
      ['prepare', ['s1', 's2', 's3'], Math.round(timeline.scenes[1]!.start / 1000) / 1000],
    ]);
    await seeking;
    expect(h.calls.at(-1)![0]).toBe('play');
  });

  it('follows a seek while playing, but not one while paused', async () => {
    await settle();
    const h = heard();
    const { player } = setup(exampleProduction(), { sounds: () => h.sounds });
    const timeline = (await player.prepare())!;
    const s2 = timeline.scenes[1]!;
    await player.seek(s2.start);
    expect(h.take()).toEqual([]);
    await player.play();
    h.take();
    await player.seek(s2.start + micros(0.5));
    const calls = h.take();
    expect(calls.filter((c) => c[0] === 'scene').map((c) => c[1])).toEqual(['s2', 's3']);
    expect(calls.at(-1)).toEqual(['play', (s2.start + micros(0.5)) / 1e6, 1]);
  });

  it('ends them at the film’s end, and lets them go when disposed', async () => {
    await settle();
    const h = heard();
    const { player, after } = setup(exampleProduction(), { sounds: () => h.sounds });
    await player.prepare();
    await player.play();
    for (let i = 0; i < 200 && player.state.playing; i++) await after(100);
    expect(h.calls.at(-1)).toEqual(['end']);
    player.dispose();
    expect(h.calls.at(-1)).toEqual(['dispose']);
  });

  it('measures a shelf sound by the shelf’s length, so the rough cut plays it', async () => {
    await settle();
    const door = 'kenney/Effect/door-creak';
    const p = exampleProduction();
    const [type1, ...types] = p.program.types;
    const [method, ...methods] = type1!.methods;
    const play: Statement = {
      id: nodeId('shelfpbb'),
      kind: 'call',
      target: { id: nodeId('shelfpbs'), kind: 'this' },
      callee: { kind: 'story', name: 'playAudio' },
      args: { audioSource: { id: nodeId('shelfpbx'), kind: 'text', value: door } },
      details: {},
    };
    const production: Production = {
      ...p,
      program: {
        ...p.program,
        types: [
          { ...type1!, methods: [{ ...method!, body: [play, ...method!.body] }, ...methods] },
          ...types,
        ],
      },
    };
    const { player } = setup(production, { shelf: [{ id: door, length: 0.5 }] });
    const timeline = (await player.prepare())!;
    expect(timeline.sounds).toEqual([
      { scene: 's1', sound: door, start: 0, duration: micros(0.5) },
    ]);
  });

  it('plays the picture without them where there’s no audio', async () => {
    await settle();
    const { player, after } = setup(exampleProduction(), { sounds: () => null });
    await player.prepare();
    await player.play();
    await after(200);
    expect(player.state.time).toBe(micros(0.2));
  });
});

/** Speech that records what it's told, with one line heard in scene 1. */
function spoken(lines = [{ scene: sceneId('s1'), start: micros(0.5), end: micros(1) }]) {
  const calls: unknown[][] = [];
  const speech: ScreeningVoices = {
    prepare: () => (calls.push(['prepare']), Promise.resolve()),
    heard: () => lines,
    from: (t) => void calls.push(['from', t]),
    follow: (_, t) => void calls.push(['follow', t]),
    stop: () => void calls.push(['stop']),
  };
  return { speech, calls, take: () => calls.splice(0) };
}

describe('ScreeningPlayer’s speech (the owner’s choice of 29 Nov 2026)', () => {
  it('makes it on the first Play, has the lines made first, then speaks from there', async () => {
    await settle();
    const h = heard();
    const s = spoken();
    let given: Timeline | null = null;
    const { player } = setup(exampleProduction(), {
      sounds: () => h.sounds,
      speech: (t) => ((given = t), s.speech),
    });
    const timeline = (await player.prepare())!;
    expect(s.take()).toEqual([]);
    await player.play();
    expect(given).toBe(timeline);
    expect(s.take()).toEqual([['prepare'], ['from', 0]]);
    // The music is told the lines heard, so it goes down under them.
    expect(h.calls).toContainEqual(['speech', 's1', [[micros(0.5), micros(1)]], 0]);
  });

  it('stops on Pause, at a seek while playing and at the end; speaks again on Play', async () => {
    await settle();
    const s = spoken();
    const { player, after } = setup(exampleProduction(), { speech: () => s.speech });
    const timeline = (await player.prepare())!;
    await player.play();
    await after(300);
    s.take();
    player.pause();
    expect(s.take()).toEqual([['stop']]);
    await player.play();
    expect(s.take()).toEqual([['from', micros(0.3)]]);
    const seeking = player.seek(timeline.scenes[1]!.start);
    expect(s.calls).toEqual([['stop']]);
    await seeking;
    expect(s.take().at(-1)).toEqual(['from', timeline.scenes[1]!.start]);
    for (let i = 0; i < 200 && player.state.playing; i++) await after(100);
    expect(s.calls.at(-1)).toEqual(['stop']);
    player.dispose();
    expect(s.calls.at(-1)).toEqual(['stop']);
  });

  it('speaks with no music and sounds, and plays silent without either', async () => {
    await settle();
    const s = spoken();
    const { player } = setup(exampleProduction(), { sounds: () => null, speech: () => s.speech });
    await player.prepare();
    await player.play();
    expect(s.calls).toContainEqual(['from', 0]);
    const quiet = setup(exampleProduction(), { speech: () => null });
    await quiet.player.prepare();
    await quiet.player.play();
    expect(quiet.player.state.playing).toBe(true);
  });
});

/** Speak lines that take until `made` is called for each, as a real film's first ones do. */
function slowSpeech(of: number) {
  const s = spoken();
  let told: ((m: { made: number; of: number }) => void) | undefined;
  let done = () => {};
  const speech: ScreeningVoices = {
    ...s.speech,
    prepare: (onMade) => {
      told = onMade;
      return new Promise((r) => (done = r));
    },
  };
  return { ...s, speech, made: (n: number) => (n < of ? told?.({ made: n, of }) : done()) };
}

describe('A press on Play, while the film gets ready (S4’s find, 27 Dec 2026)', () => {
  async function ready() {
    const s = slowSpeech(3);
    const it = setup(exampleProduction(), { speech: () => s.speech });
    const timeline = (await it.player.prepare())!;
    return { ...it, s, timeline };
  }

  it('shows at once, says how many voices are made, then plays', async () => {
    const { player, s } = await ready();
    const playing = player.play();
    expect(player.state).toMatchObject({ playing: false, starting: { voices: null } });
    await settle();
    s.made(1);
    expect(player.state.starting).toEqual({ voices: { made: 1, of: 3 } });
    s.made(3);
    await playing;
    expect(player.state).toMatchObject({ playing: true, starting: null, time: 0 });
  });

  it('starts the scene once, however often it’s pressed', async () => {
    const { player, s, workers: w } = await ready();
    const before = w.started();
    const presses = [player.play(), player.play(), player.play()];
    await settle();
    s.made(3);
    await Promise.all(presses);
    expect(w.started()).toBe(before + 1);
    expect(s.take().filter((c) => c[0] === 'from')).toHaveLength(1);
  });

  it('is stopped by Pause, and can be pressed again while the same voices are made', async () => {
    const { player, s, after } = await ready();
    const first = player.play();
    await settle();
    s.made(1);
    player.pause();
    expect(player.state).toMatchObject({ playing: false, starting: null });
    // One made after that says nothing.
    s.made(2);
    expect(player.state.starting).toBeNull();
    const again = player.play();
    expect(player.state.starting).toEqual({ voices: { made: 2, of: 3 } });
    s.made(3);
    await Promise.all([first, again]);
    expect(player.state.playing).toBe(true);
    await after(300);
    expect(player.state.time).toBe(micros(0.3));
  });

  it('stays stopped when the voices are made after a Pause', async () => {
    const { player, s, after } = await ready();
    const playing = player.play();
    await settle();
    player.pause();
    s.made(3);
    await playing;
    await after(300);
    expect(player.state).toMatchObject({ playing: false, starting: null, time: 0 });
    expect(s.take().filter((c) => c[0] === 'from')).toEqual([]);
  });

  it('plays from where the learner jumps meanwhile', async () => {
    const { player, s, timeline, after } = await ready();
    const playing = player.play();
    await settle();
    const to = timeline.scenes[1]!.start;
    const seeking = player.seek(to);
    s.made(3);
    await Promise.all([playing, seeking]);
    expect(player.state).toMatchObject({ playing: true, time: to });
    await after(300);
    expect(player.state.time).toBe(to + micros(0.3));
  });

  it('isn’t left starting when the scene can’t start', async () => {
    const { player, shown } = await ready();
    shown.load = () => Promise.reject(new Error('no'));
    await player.play().catch(() => undefined);
    expect(player.state).toMatchObject({ playing: false, starting: null });
  });
});

describe('A question to the viewer (spec 22, section 7)', () => {
  const PENGUIN = nodeId('scene1p');
  let made = 0;
  const id = () => nodeId(`qs${(made++).toString(36).padStart(4, '0')}`);
  const the = (field: typeof PENGUIN): Expression => ({
    id: id(),
    kind: 'fieldRef',
    target: { id: id(), kind: 'this' },
    field,
  });
  const words = (value: string): Expression => ({ id: id(), kind: 'text', value });
  const say = (text: Expression): Statement => ({
    id: id(),
    kind: 'call',
    target: the(PENGUIN),
    callee: { kind: 'story', name: 'say' },
    args: { text },
    details: {},
  });
  const ask = (): Expression => ({
    id: id(),
    kind: 'functionCall',
    target: the(PENGUIN),
    callee: { kind: 'story', name: 'getStringFromUser' },
    args: { message: words('Your name?') },
    details: {},
  });
  /** Scene 1 says one, asks for a name and says it, then says three: a second each. */
  const asking = (): Production => {
    const p = exampleProduction();
    const [first, ...rest] = p.program.types;
    const body = [say(words('one')), say(ask()), say(words('three'))];
    const method = { ...first!.methods[0]!, body };
    return withFilmKind(
      { ...p, program: { ...p.program, types: [{ ...first!, methods: [method] }, ...rest] } },
      'interactive',
    );
  };
  const quiet = () => {
    const calls: string[] = [];
    const note =
      (name: string) =>
      (...args: unknown[]) =>
        void calls.push(name === 'play' ? `play ${String(args[0])}` : name);
    const sounds = {
      prepare: () => Promise.resolve(),
      scene: note('scene'),
      play: note('play'),
      commands: note('commands'),
      speech: note('speech'),
      pause: note('pause'),
      end: note('end'),
      dispose: note('dispose'),
    } as unknown as ScreeningSounds;
    return { calls, sounds };
  };

  it('reads its sounds with every scene, as an answer may lead to any', async () => {
    await settle();
    expect(await readOnPlay(asking())).toEqual(['s1', 's2', 's3']);
  });

  async function playing(more: Partial<ScreeningPlayerOptions> = {}) {
    await settle();
    const s = setup(asking(), more);
    await s.player.prepare();
    await s.player.play();
    return s;
  }

  it('gives the variables on the screen, and has them right after a jump', async () => {
    await settle();
    const p = asking();
    const points = {
      id: nodeId('pointsv'),
      kind: 'field' as const,
      name: 'points',
      type: { kind: 'story' as const, name: 'Number' as const },
      initial: { id: nodeId('points0'), kind: 'number' as const, value: 0 },
      shown: 'Points',
    };
    const [first, ...rest] = p.program.types;
    const [method] = first!.methods;
    const add: Statement = {
      id: id(),
      kind: 'assign',
      target: { ...the(PENGUIN), field: points.id } as Expression,
      value: { id: id(), kind: 'number', value: 3 },
    };
    const type = {
      ...first!,
      fields: [...first!.fields, points],
      methods: [{ ...method!, body: [say(words('one')), add, say(words('two'))] }],
    };
    const film = { ...p, program: { ...p.program, types: [type, ...rest] } };
    const { player, after } = setup(film);
    const now = () => player.state.shown.map((v) => `${v.words} ${v.value}`);
    await player.prepare();
    expect(now()).toEqual([]);
    await player.play();
    await after(500);
    expect(now()).toEqual(['Points 0']);
    await after(600);
    expect(now()).toEqual(['Points 3']);
    await player.seek(micros(0.5));
    expect(now()).toEqual(['Points 0']);
    await player.seek(micros(1.5));
    expect(now()).toEqual(['Points 3']);
  });

  it('holds the film, still playing, and goes on from there with the answer', async () => {
    const { player, shown, after } = await playing();
    await after(500);
    expect(player.state.question).toBeNull();
    await after(900);
    expect(player.state).toMatchObject({
      playing: true,
      time: micros(1),
      question: { kind: 'words', message: 'Your name?' },
    });
    await after(60_000);
    expect(player.state.time).toBe(micros(1));
    expect(shown.time()).toBe(micros(1));
    const { id: asked } = player.state.question!;
    expect(player.answer(asked, 7)).toBe(false);
    expect(player.state.question).not.toBeNull();
    expect(player.answer(asked, 'Ada')).toBe(true);
    expect(player.state.question).toBeNull();
    await after(200);
    expect(player.state.time).toBe(micros(1.2));
    expect(player.state.captions).toEqual([{ text: 'PENGUIN: Ada' }]);
    // The answer has made the scene its own.
    expect(player.state.changed).toBe(true);
  });

  it('is quiet meanwhile, and heard again from the same moment', async () => {
    const { calls, sounds } = quiet();
    const { player, after } = await playing({ sounds: () => sounds });
    calls.length = 0;
    await after(1500);
    expect(calls.at(-1)).toBe('pause');
    player.answer(player.state.question!.id, 'Ada');
    expect(calls).toContain('play 1');
  });

  it('can be paused, and answered while it is', async () => {
    const { player, after } = await playing();
    await after(1500);
    const { id: asked } = player.state.question!;
    player.pause();
    expect(player.state).toMatchObject({ playing: false, question: { id: asked } });
    await player.play();
    await after(1000);
    expect(player.state).toMatchObject({ playing: true, time: micros(1) });
    player.pause();
    expect(player.answer(asked, 'Ada')).toBe(true);
    await after(1000);
    expect(player.state).toMatchObject({ playing: false, time: micros(1), question: null });
    await player.play();
    await after(100);
    expect(player.state.time).toBe(micros(1.1));
  });

  it('is dropped by a move elsewhere, and asked again if the film gets there again', async () => {
    const { player, after } = await playing();
    await after(1500);
    const before = player.state.question!.id;
    await player.seek(micros(1.5));
    expect(player.state).toMatchObject({ question: null, time: micros(1.5), playing: true });
    // It plays on: the way there gave the empty answer, as measured.
    await after(200);
    expect(player.state.time).toBe(micros(1.7));
    await player.seek(micros(0.5));
    await after(1000);
    expect(player.state.question?.message).toBe('Your name?');
    expect(player.answer(before + 1000, 'Ada')).toBe(false);
  });
});

/** The scenes whose sounds are read on Play, where scene 1 goes to scene 3 as it's measured. */
async function readOnPlay(production: Production): Promise<unknown> {
  const jump: Statement = {
    id: nodeId('jumptothird'),
    kind: 'call',
    target: { id: nodeId('jumpofscene'), kind: 'this' },
    callee: { kind: 'story', name: 'goToScene' },
    args: { scene: { id: nodeId('thethird'), kind: 'text', value: 's3' } },
    details: {},
  };
  const [first, ...rest] = production.program.types;
  const method = { ...first!.methods[0]!, body: [...first!.methods[0]!.body, jump] };
  const program = {
    ...production.program,
    types: [{ ...first!, methods: [method, ...first!.methods.slice(1)] }, ...rest],
  };
  const h = heard();
  const { player } = setup({ ...production, program }, { sounds: () => h.sounds });
  const timeline = (await player.prepare())!;
  expect(timeline.scenes.map((s) => s.scene)).toEqual(['s1', 's3']);
  await player.play();
  player.dispose();
  return h.calls.find((c) => c[0] === 'prepare')![1];
}

describe('A film with chances (spec 22, section 7.3)', () => {
  let made = 0;
  const id = () => nodeId(`qc${(made++).toString(36).padStart(4, '0')}`);
  const PENGUIN = nodeId('scene1p');
  /** Scene 1 says a random number, twice. */
  const film = (kind: 'interactive' | 'linear'): Production => {
    const p = exampleProduction();
    const say = (): Statement => ({
      id: id(),
      kind: 'call',
      target: { id: id(), kind: 'fieldRef', target: { id: id(), kind: 'this' }, field: PENGUIN },
      callee: { kind: 'story', name: 'say' },
      args: {
        text: {
          id: id(),
          kind: 'join',
          left: { id: id(), kind: 'text', value: '' },
          right: {
            id: id(),
            kind: 'randomNumber',
            gives: 'WholeNumber',
            from: { id: id(), kind: 'wholeNumber', value: 1 },
            to: { id: id(), kind: 'wholeNumber', value: 1_000_000 },
          },
        },
      },
      details: {},
    });
    const [first, ...rest] = p.program.types;
    const method = { ...first!.methods[0]!, body: [say(), say()] };
    return withFilmKind(
      { ...p, program: { ...p.program, types: [{ ...first!, methods: [method] }, ...rest] } },
      kind,
    );
  };
  const start = async (kind: 'interactive' | 'linear') => {
    await settle();
    let seed = 100;
    const s = setup(film(kind), { newSeed: () => ++seed });
    const timeline = (await s.player.prepare())!;
    const measured = timeline.lines.filter((l) => l.scene === 's1').map((l) => l.text);
    const caption = () => s.player.state.captions[0]?.text.replace('PENGUIN: ', '');
    return { ...s, measured, caption, seeds: () => seed - 100 };
  };

  it('reads its sounds with every scene, as chance may lead to any', async () => {
    await settle();
    expect(await readOnPlay(film('interactive'))).toEqual(['s1', 's2', 's3']);
    expect(await readOnPlay(film('linear'))).toEqual(['s1', 's3']);
  });

  it('has new ones each time it’s played from the beginning', async () => {
    const { player, after, measured, caption } = await start('interactive');
    const seen: (string | undefined)[] = [];
    for (let i = 0; i < 2; i++) {
      await player.play(0);
      await after(500);
      seen.push(caption());
      expect(player.state.changed).toBe(true);
      player.pause();
    }
    expect(seen[0]).toMatch(/^\d+$/);
    expect(new Set([...seen, measured[0]]).size).toBe(3);
  });

  it('keeps them through a pause, and has the measured film’s after a jump', async () => {
    const { player, after, measured, caption, seeds } = await start('interactive');
    await player.play();
    await after(300);
    const mine = caption();
    player.pause();
    await player.play();
    await after(100);
    expect(caption()).toBe(mine);
    expect(seeds()).toBe(1);
    await player.seek(micros(1.5));
    expect(caption()).toBe(measured[1]);
    expect(player.state.changed).toBe(false);
  });

  it('never changes in a linear film', async () => {
    const { player, after, measured, caption, seeds } = await start('linear');
    await player.play();
    await after(500);
    expect(caption()).toBe(measured[0]);
    expect(seeds()).toBe(0);
  });
});

describe('A play of the viewer’s own (spec 22, section 3)', () => {
  const COINS = nodeId('coinsv');
  let made = 0;
  const id = () => nodeId(`qo${(made++).toString(36).padStart(4, '0')}`);
  const whole = (value: number): Expression => ({ id: id(), kind: 'wholeNumber', value });
  const coins = (): Expression => ({ id: id(), kind: 'filmRef', field: COINS });
  /** Three scenes. The first sets coins to 3. With `broken`, the second goes wrong. */
  const film = (broken = false): Production => {
    const p = exampleProduction();
    const [one, two] = p.scenes.map((s) => s.method);
    const set = { id: id(), kind: 'assign', target: coins(), value: whole(3) } as Statement;
    const types = p.program.types.map((t) => ({
      ...t,
      methods: t.methods.map((m) => {
        if (m.id === one) return { ...m, body: [...m.body, set] };
        if (m.id !== two || !broken) return m;
        const body = m.body.map((b) =>
          b.kind === 'call' && b.args.text ? { ...b, args: { text: whole(3) } } : b,
        );
        return { ...m, body };
      }),
    }));
    const type = { kind: 'story', name: 'WholeNumber' } as const;
    const variables = [
      { id: COINS, kind: 'field', name: 'coins', type, initial: whole(0) } as const,
    ];
    return withFilmKind(
      { ...p, program: { ...p.program, types, variables } } as Production,
      'interactive',
    );
  };
  const start = async (production = film()) => {
    await settle();
    const said: string[] = [];
    const s = setup(production, {
      own: {
        scene: (scene, variables) =>
          void said.push(`${scene} ${JSON.stringify(Object.values(variables))}`),
        ended: () => void said.push('ended'),
      },
    });
    const timeline = (await s.player.prepare())!;
    await s.player.seek(0);
    /** Plays on for a while, a little at a time, as a screen does. */
    const on = async (ms: number) => {
      for (let t = 0; t < ms; t += 200) {
        await s.after(200);
        await settle();
      }
    };
    return { ...s, timeline, said, on, whole: timeline.length / 1000 };
  };

  it('says each scene that begins after the first, with the variables, then the end', async () => {
    const { player, said, on, whole: length } = await start();
    await player.play();
    await on(length + 2000);
    expect(said).toEqual(['s2 [3]', 's3 [3]', 'ended']);
  });

  it('says nothing after a jump, even to the end, until it’s played from the beginning', async () => {
    const { player, said, on, timeline, whole: length } = await start();
    await player.play();
    await player.seek(timeline.scenes[1]!.start);
    await on(length + 2000);
    expect(said).toEqual([]);
    await player.play();
    await on(length + 2000);
    expect(said).toEqual(['s2 [3]', 's3 [3]', 'ended']);
  });

  it('goes on saying after a pause', async () => {
    const { player, said, on, whole: length } = await start();
    await player.play();
    await on(400);
    player.pause();
    expect(player.playsFromStart()).toBe(false);
    await player.play();
    await on(length + 2000);
    expect(said).toHaveLength(3);
  });

  it('plays from a saved place, with its variables, and says what comes after it', async () => {
    const { player, said, on, timeline, whole: length } = await start();
    await player.playFrom({ scene: sceneId('s2'), variables: { [COINS]: 7 } });
    expect(player.state.time).toBe(timeline.scenes[1]!.start);
    expect(player.state.playing).toBe(true);
    await on(length + 2000);
    expect(said).toEqual(['s3 [7]', 'ended']);
  });

  it('plays from a saved scene that the measured film never played', async () => {
    const { player, on, timeline } = await start();
    // As if a click led there: the measured film is without it.
    const without = { ...timeline, scenes: timeline.scenes.filter((s) => s.scene !== 's2') };
    player.state = { ...player.state, timeline: without };
    await player.playFrom({ scene: sceneId('s2'), variables: {} });
    expect(player.state.showing?.scene).toBe('s2');
    await on(400);
    expect(player.state.error).toBeNull();
    expect(player.state.playing).toBe(true);
  });

  it('reads what’s heard from a saved place, wherever the scene comes', async () => {
    const h = heard();
    const { player } = setup(film(), { sounds: () => h.sounds });
    const timeline = (await player.prepare())!;
    const second = Math.round(timeline.scenes[1]!.start / 1000) / 1000;
    const place = { scene: sceneId('s2'), variables: {} };
    await player.playFrom(place);
    expect(h.take()[0]).toEqual(['prepare', ['s1', 's2', 's3'], second]);
    player.pause();
    // One the measured film never played comes after the one before it, not at that one's start.
    const without = { ...timeline, scenes: timeline.scenes.filter((s) => s.scene !== 's2') };
    player.state = { ...player.state, timeline: without };
    h.take();
    await player.playFrom(place);
    expect(h.take()[0]).toEqual(['prepare', ['s1', 's2', 's3'], second]);
    player.dispose();
  });

  it('knows when Play would start from the beginning', async () => {
    const { player, on, timeline, whole: length } = await start();
    expect(player.playsFromStart()).toBe(true);
    expect(player.playsFromStart(timeline.scenes[1]!.start)).toBe(false);
    await player.seek(timeline.scenes[1]!.start);
    expect(player.playsFromStart()).toBe(false);
    expect(player.playsFromStart(0)).toBe(true);
    await player.play();
    await on(length + 2000);
    // At its end, Play starts again.
    expect(player.playsFromStart()).toBe(true);
  });

  it.each(['load', 'seek'] as const)(
    'tries a saved place again after the stage fails there in a %s, and says nothing of it (S1)',
    async (what) => {
      const { player, said, on, shown, timeline, whole: length } = await start();
      vi.stubGlobal('reportError', vi.fn());
      const broken = vi.spyOn(shown, what).mockImplementation(() => {
        throw new TypeError('Cannot read the set.');
      });
      await player.playFrom({ scene: sceneId('s2'), variables: { [COINS]: 7 } });
      // A picture that can't be drawn is found out a moment later.
      await on(200);
      broken.mockRestore();
      vi.unstubAllGlobals();
      expect(player.state).toMatchObject({ playing: false, starting: null });
      expect(player.state.error?.words).toMatch(/Try it again/);
      expect(player.playsFromStart()).toBe(false);
      await on(length);
      // Neither a place to save nor an end, which would clear the one that's saved.
      expect(said).toEqual([]);
      await player.play();
      expect(player.state).toMatchObject({ playing: true, error: null });
      expect(player.state.time).toBe(timeline.scenes[1]!.start);
      await on(length + 2000);
      expect(said).toEqual(['s3 [7]', 'ended']);
    },
  );

  it('forgets a saved place that failed once the film is moved', async () => {
    const { player, said, on, shown, whole: length } = await start();
    vi.stubGlobal('reportError', vi.fn());
    const broken = vi.spyOn(shown, 'load').mockRejectedValue(new TypeError('no'));
    await player.playFrom({ scene: sceneId('s2'), variables: { [COINS]: 7 } });
    broken.mockRestore();
    vi.unstubAllGlobals();
    await player.seek(0);
    expect(player.playsFromStart()).toBe(true);
    await player.play();
    await on(length + 2000);
    expect(said).toEqual(['s2 [3]', 's3 [3]', 'ended']);
  });

  it('knows it before the film has finished moving there', async () => {
    const { player, timeline } = await start();
    // As when Play is pressed while the first scene is still starting, on a slow computer.
    const toStart = player.seek(0);
    expect(player.playsFromStart()).toBe(true);
    await toStart;
    const onwards = player.seek(timeline.scenes[1]!.start);
    expect(player.playsFromStart()).toBe(false);
    await onwards;
    // The last move asked for is the one that counts.
    const moves = [player.seek(0), player.seek(timeline.scenes[1]!.start)];
    await moves[0];
    expect(player.playsFromStart()).toBe(false);
    await moves[1];
  });

  it('is known as it will be when the film was paused during the move', async () => {
    const { player } = await start();
    await player.play();
    // Moved to the start while it plays, then paused before it gets there.
    const toStart = player.seek(0);
    player.pause();
    expect(player.playsFromStart()).toBe(true);
    await toStart;
    expect(player.playsFromStart()).toBe(true);
  });

  it('isn’t one after a jump made while Play waits for the first scene', async () => {
    // Whenever the jump comes, Play mustn't start between the two moves.
    for (const turns of [0, 1, 2, 4, 8, 16, 32]) {
      const { player, said, on, timeline, whole: length } = await start();
      const toStart = player.seek(0);
      const playing = player.play();
      for (let i = 0; i < turns; i++) await Promise.resolve();
      await Promise.all([toStart, playing, player.seek(timeline.scenes[1]!.start)]);
      expect(player.state.playing).toBe(true);
      await on(length + 2000);
      expect([turns, said]).toEqual([turns, []]);
      player.dispose();
    }
  });

  it('starts once the last of several jumps is made, as when somebody moves along the bar quickly', async () => {
    // As a real worker does, it answers only after what's under way here is done.
    const { start: startAtOnce } = workers();
    const startWorker = () => {
      const { port, terminate } = startAtOnce();
      const slow: Port<ToRuntime, FromRuntime> = Object.create(port, {
        post: { value: (m: ToRuntime) => void setTimeout(() => port.post(m)) },
      });
      return { port: slow, terminate };
    };
    const { player } = setup(film(), { startWorker });
    const timeline = (await player.prepare())!;
    const moves = [player.seek(0)];
    const playing = player.play();
    for (let n = 1; n <= 3; n++) moves.push(player.seek(timeline.scenes[1]!.start + n * 1000));
    await Promise.all([...moves, playing]);
    expect(player.state.playing).toBe(true);
    expect(player.state.time).toBe(timeline.scenes[1]!.start + 3000);
  });

  it('isn’t at the film’s end when a scene fails', async () => {
    const { player, said, on, whole: length } = await start(film(true));
    await player.play();
    await on(length + 4000);
    expect(player.state.playing).toBe(false);
    expect(said).not.toContain('ended');
  });

  it('isn’t at its end when it’s stopped, or can’t go on', async () => {
    const { player, said, on, timeline, whole: length } = await start();
    await player.play();
    await on(timeline.scenes[1]!.start / 1000 + 400);
    expect(said).toEqual(['s2 [3]']);
    const heard = (e: PlaybackEvent) =>
      (player as unknown as { heard(e: PlaybackEvent): void }).heard(e);
    heard({ kind: 'fault', code: 'scene_starts', message: '' });
    await on(length + 2000);
    expect(player.state.playing).toBe(false);
    expect(said).not.toContain('ended');
    await player.play();
    await on(400);
    player.dispose();
    await settle();
    expect(said).not.toContain('ended');
  });
});
