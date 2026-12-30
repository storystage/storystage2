import {
  nodeId,
  type Expression,
  type ListenerDecl,
  type Statement,
  type TypeDecl,
} from '@storystage/ast';
import { exampleProduction, sceneId, withFilmKind, type Production } from '@storystage/production';
import { inMemoryPorts, serve, type Timers } from '@storystage/runtime';
import { FakeStage } from '@storystage/stage/testing';
import { STORY_LIBRARY, micros, type StageCommand } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import {
  ScreeningPlayer,
  type ScreeningPlayerOptions,
  type ScreeningSounds,
  type ScreeningVoices,
} from './screening-player.ts';

// A film with a scene that waits for the viewer plays as the picture does (the owner's choice of
// 25 Dec 2026, S6's find): its captions, sounds, voices, label and bar never leave the picture.

let n = 0;
const id = () => nodeId(`lf${String(n++).padStart(5, '0')}`);
const text = (value: string): Expression => ({ id: id(), kind: 'text', value });
const call = (name: string, args: Record<string, Expression>, target?: Expression): Statement => ({
  id: id(),
  kind: 'call',
  target: target ?? { id: id(), kind: 'this' },
  callee: { kind: 'story', name },
  args,
  details: {},
});
const PENGUIN = nodeId('scene1p');
const penguin = (): Expression => ({
  id: id(),
  kind: 'fieldRef',
  target: { id: id(), kind: 'this' },
  field: PENGUIN,
});
const say = (words: string) => call('say', { text: text(words) }, penguin());
const speak = (words: string) => call('speakLine', { text: text(words) }, penguin());
const play = (sound: string) => call('playAudio', { audioSource: text(sound) });
const wait = (seconds: number) =>
  call('delay', { duration: { id: id(), kind: 'number', value: seconds } });
const goTo = (scene: string) => call('goToScene', { scene: text(scene) });
const clicked = (...body: Statement[]): ListenerDecl => ({
  id: id(),
  kind: 'listener',
  event: 'clickOnScreen',
  args: {},
  details: {},
  params: [],
  body,
});

/** The example film: scene 1 waits for a click, which runs `body`. Its scenes last 1, 1.5, 1 s. */
function waiting(
  body: Statement[],
  kind: 'linear' | 'interactive' = 'interactive',
  /** Blocks after scene 1's own. */
  after: Statement[] = [],
  /** What a click runs alongside `body`. */
  also: Statement[] = [],
): Production {
  const p = exampleProduction();
  const method = p.scenes.find((s) => s.id === 's1')!.method;
  const types = p.program.types.map((t) =>
    t.methods.some((m) => m.id === method)
      ? {
          ...t,
          methods: t.methods.map((m) =>
            m.id === method ? { ...m, body: [...m.body, ...after] } : m,
          ),
          listeners: [clicked(...body), ...(also.length > 0 ? [clicked(...also)] : [])],
        }
      : t,
  );
  return withFilmKind({ ...p, program: { ...p.program, types } }, kind);
}

async function room(production: Production, more: Partial<ScreeningPlayerOptions> = {}) {
  let wall = 0;
  const stage = new FakeStage();
  const player = new ScreeningPlayer({
    production,
    stage,
    measureStage: () => new FakeStage(),
    startWorker: () => {
      const { main, worker } = inMemoryPorts();
      const timers: Timers = { now: () => 0, every: () => () => undefined };
      serve(worker, STORY_LIBRARY, timers);
      return { port: main, terminate: () => undefined };
    },
    seed: 1,
    wall: () => wall,
    ...more,
  });
  const timeline = (await player.prepare())!;
  /** The scene on the stage, by the set-up it loaded last. */
  const picture = () => {
    const setup = JSON.stringify(stage.calls.filter((c) => c.method === 'load').at(-1)?.args[0]);
    return production.scenes.find((s) => JSON.stringify(s.setup) === setup)?.id;
  };
  /** Lets `seconds` pass in frames of 50 ms. */
  const pass = async (seconds: number) => {
    for (let i = 0; i < Math.round(seconds * 20); i++) {
      wall += 50;
      await player.tick();
    }
  };
  const click = () => stage.emit({ kind: 'click', object: null, x: 0.5, y: 0.5, at: 0 } as never);
  const captions = () => player.state.captions.map((c) => c.text);
  return { player, stage, timeline, picture, pass, click, captions };
}

describe('a film with a scene that waits for the viewer', () => {
  it('waits, captions, label, bar and all, however long the viewer takes', async () => {
    const r = await room(waiting([goTo('s2')]));
    await r.player.play();
    await r.pass(0.9);
    expect(r.player.state.waiting).toBe(false);
    await r.pass(20);
    expect(r.player.state.changed).toBe(false);
    expect(r.picture()).toBe('s1');
    expect(r.captions()).toEqual([]);
    expect(r.player.state).toMatchObject({ playing: true, waiting: true });
    expect(r.player.state.showing?.scene).toBe('s1');
    // Just inside scene 1's part of the bar, which ends where scene 2's starts.
    expect(r.player.state.time).toBe(r.timeline.scenes[1]!.start - 1);
  });

  it('goes where the click leads, the captions and the bar with it, then on to the end', async () => {
    const r = await room(waiting([goTo('s3')]));
    await r.player.play();
    await r.pass(5);
    r.click();
    await r.pass(0.3);
    const third = r.timeline.scenes[2]!;
    expect(r.picture()).toBe('s3');
    expect(r.captions()).toEqual(['PIP: Home! Thank you, Fox.']);
    expect(r.player.state.showing?.scene).toBe('s3');
    expect(r.player.state.waiting).toBe(false);
    expect(r.player.state.time).toBeGreaterThanOrEqual(third.start);
    expect(r.player.state.time).toBeLessThan(third.start + micros(0.4));
    await r.pass(2);
    expect(r.player.state).toMatchObject({ playing: false, time: r.timeline.length });
  });

  it('captions what a click makes them say', async () => {
    const r = await room(waiting([say('You found me!')]));
    await r.player.play();
    await r.pass(3);
    r.click();
    await r.pass(0.3);
    expect(r.captions()).toEqual([expect.stringMatching(/: You found me!$/)]);
    expect(r.picture()).toBe('s1');
    // The scene is the viewer's own now, for Compare's still.
    expect(r.player.state.changed).toBe(true);
    await r.pass(20);
    expect(r.captions()).toEqual([]);
    expect(r.player.state.waiting).toBe(true);
  });

  it('holds on Pause and goes on from there, still waiting', async () => {
    const r = await room(waiting([goTo('s2')]));
    await r.player.play();
    await r.pass(4);
    r.player.pause();
    await r.pass(4);
    await r.player.play();
    await r.pass(1);
    expect(r.picture()).toBe('s1');
    r.click();
    await r.pass(0.2);
    expect(r.picture()).toBe('s2');
    expect(r.captions()).toEqual(["FOX: Don't be scared. I'm lost too."]);
  });

  it('takes no click while it’s paused, then or on Play (S6’s find)', async () => {
    const r = await room(waiting([goTo('s2')]));
    await r.player.play();
    await r.pass(3);
    r.player.pause();
    r.click();
    await r.player.play();
    await r.pass(1);
    expect(r.picture()).toBe('s1');
    r.click();
    await r.pass(0.2);
    expect(r.picture()).toBe('s2');
    // Jumped to while paused, it takes none either.
    r.player.pause();
    await r.player.seek(micros(0.5));
    r.click();
    await r.player.play();
    await r.pass(2);
    expect(r.picture()).toBe('s1');
  });

  it('jumps past the waiting scene from the bar', async () => {
    const r = await room(waiting([goTo('s2')]));
    await r.player.play();
    await r.pass(4);
    await r.player.seek(r.timeline.scenes[1]!.start + micros(0.2));
    expect(r.picture()).toBe('s2');
    expect(r.captions()).toEqual(["FOX: Don't be scared. I'm lost too."]);
    await r.pass(1.5);
    expect(r.picture()).toBe('s3');
    expect(r.player.state.showing?.scene).toBe('s3');
  });

  it('goes back into the waiting scene from after it, and waits there again', async () => {
    const r = await room(waiting([goTo('s3')]));
    const [first, second] = r.timeline.scenes;
    await r.player.seek(second!.start + micros(0.2));
    await r.player.play();
    await r.pass(0.3);
    expect(r.picture()).toBe('s2');
    // Part-way into scene 1, while playing.
    await r.player.seek(first!.start + micros(0.4));
    expect(r.picture()).toBe('s1');
    expect(r.player.state).toMatchObject({ playing: true, time: micros(0.4), waiting: false });
    expect(r.captions()).toEqual(['PIP: Oh no, the ice is moving!']);
    await r.pass(5);
    expect(r.picture()).toBe('s1');
    expect(r.player.state).toMatchObject({ waiting: true, time: second!.start - 1 });
    r.click();
    await r.pass(0.3);
    expect(r.picture()).toBe('s3');
  });

  it('jumps while paused, in a waiting scene and out of it, and stays paused', async () => {
    const r = await room(waiting([goTo('s3')]));
    const third = r.timeline.scenes[2]!;
    await r.player.play();
    await r.pass(4);
    r.player.pause();
    await r.player.seek(micros(0.2));
    expect(r.player.state).toMatchObject({ playing: false, waiting: false, time: micros(0.2) });
    await r.player.seek(third.start);
    await r.pass(2);
    expect(r.picture()).toBe('s3');
    expect(r.player.state).toMatchObject({ playing: false, waiting: false, time: third.start });
    expect(r.player.state.showing?.scene).toBe('s3');
    await r.player.play();
    await r.pass(2);
    expect(r.player.state).toMatchObject({ playing: false, time: r.timeline.length });
    // Played again, it starts at the beginning, and waits.
    await r.player.play();
    await r.pass(4);
    expect(r.picture()).toBe('s1');
    expect(r.player.state.waiting).toBe(true);
  });

  it('shows a scene only a click leads to, though the bar has no part for it', async () => {
    // Scene 1 goes to scene 3 by itself, so the measured film never plays scene 2.
    const r = await room(waiting([goTo('s2')], 'interactive', [goTo('s3')]));
    expect(r.timeline.scenes.map((x) => x.scene)).toEqual(['s1', 's3']);
    await r.player.play();
    await r.pass(0.5);
    r.click();
    // Past scene 1's caption, which shows for a second at least, as in the exported film.
    await r.pass(0.6);
    expect(r.picture()).toBe('s2');
    expect(r.captions()).toEqual(["FOX: Don't be scared. I'm lost too."]);
    expect(r.player.state.showing?.scene).toBe('s2');
    // The bar stays where scene 1 left it, then goes to scene 3's part.
    expect(r.player.state.time).toBeLessThan(r.timeline.scenes[1]!.start);
    await r.pass(1.5);
    expect(r.picture()).toBe('s3');
    expect(r.player.state.time).toBeGreaterThanOrEqual(r.timeline.scenes[1]!.start);
  });

  it('draws a still from the film as it plays by itself, once the viewer has clicked', async () => {
    const r = await room(waiting([say('Ouch!')]));
    await r.player.play();
    await r.pass(0.5);
    r.player.pause();
    const loads = () => r.stage.calls.filter((c) => c.method === 'load').length;
    const before = loads();
    await r.player.still(micros(0.3), 32, 18);
    expect(loads()).toBe(before);
    await r.player.play();
    r.click();
    await r.pass(0.1);
    r.player.pause();
    await r.player.still(micros(0.3), 32, 18);
    expect(loads()).toBe(before + 1);
  });

  it('as a linear film, plays through by the measured film, as it always has', async () => {
    const r = await room(waiting([goTo('s3')], 'linear'));
    await r.player.play();
    await r.pass(0.5);
    r.click();
    await r.pass(0.7);
    expect(r.picture()).toBe('s2');
    expect(r.player.state).toMatchObject({ showing: null, waiting: false });
    expect(r.captions()).toEqual(["FOX: Don't be scared. I'm lost too."]);
  });
});

describe('a jump while the joystick is pushed (spec 22, section 5.2)', () => {
  /** Every push the stage was sent, by when in the scene it began. */
  const steers = (stage: FakeStage) =>
    stage.calls
      .filter((c) => c.method === 'schedule')
      .flatMap((c) => c.args[0] as StageCommand[])
      .flatMap((c) => (c.kind === 'steer' ? [`${c.start / 1_000_000}: ${c.forwards}`] : []));
  const film = () => {
    const p = waiting([]);
    const [first, ...rest] = p.program.types;
    const steering: ListenerDecl = {
      ...clicked(),
      event: 'steerWithJoystick',
      args: { object: penguin() },
    };
    const types = [{ ...first!, listeners: [steering] }, ...rest];
    return { ...p, program: { ...p.program, types } };
  };
  /** Steered in scenes 1 and 2; a click in scene 1 goes on to scene 2. */
  const both = () => {
    const p = waiting([goTo('s2')]);
    const [first, second, ...rest] = p.program.types;
    const steering = (type: TypeDecl): ListenerDecl => ({
      ...clicked(),
      event: 'steerWithJoystick',
      args: {
        object: {
          id: id(),
          kind: 'fieldRef',
          target: { id: id(), kind: 'this' },
          field: type.fields[1]!.id,
        },
      },
    });
    const types = [
      { ...first!, listeners: [...first!.listeners, steering(first!)] },
      { ...second!, listeners: [steering(second!)] },
      ...rest,
    ];
    return { ...p, program: { ...p.program, types } };
  };

  it('goes on steering from there, though nothing more comes from the joystick', async () => {
    const { player, stage, pass } = await room(film());
    await player.play();
    await pass(0.2);
    player.control({ kind: 'steer', across: 0, forwards: 1 });
    await pass(0.2);
    // A push counts 0.1 s on, as the film's code runs that far ahead of the picture.
    expect(steers(stage)).toEqual(['0.3: 1']);
    stage.calls.length = 0;
    await player.seek(micros(0.5));
    await pass(0.2);
    // So does one that's still held after a jump.
    expect(steers(stage)).toEqual(['0.6: 1']);
  });

  it('goes on steering when it’s carried on from a saved place', async () => {
    const { player, stage, pass, picture } = await room(both());
    await player.play();
    await pass(0.2);
    player.control({ kind: 'steer', across: 0, forwards: 1 });
    stage.calls.length = 0;
    await player.playFrom({ scene: sceneId('s2'), variables: {} });
    await pass(0.2);
    expect(picture()).toBe('s2');
    expect(steers(stage).at(-1)).toMatch(/: 1$/);
  });

  it('is the film as measured again, once the joystick has been let go', async () => {
    const { player, pass } = await room(film());
    await player.play();
    await pass(0.2);
    player.control({ kind: 'steer', across: 0, forwards: 1 });
    player.control({ kind: 'steer', across: 0, forwards: 0 });
    await pass(0.2);
    expect(player.state.changed).toBe(true);
    await player.seek(micros(0.5));
    await pass(0.1);
    expect(player.state.changed).toBe(false);
  });

  it('counts a scene that starts with the joystick pushed as changed', async () => {
    const { player, stage, pass, picture, click } = await room(both());
    await player.play();
    await pass(0.2);
    player.control({ kind: 'steer', across: 0, forwards: 1 });
    stage.calls.length = 0;
    click();
    await pass(0.3);
    expect(picture()).toBe('s2');
    expect(steers(stage).at(-1)).toBe('0: 1');
    expect(player.state.changed).toBe(true);
  });

  it('stays still if the joystick has been let go, or the film is paused', async () => {
    const { player, stage, pass } = await room(film());
    await player.play();
    await pass(0.2);
    player.control({ kind: 'steer', across: 0, forwards: 1 });
    player.control({ kind: 'steer', across: 0, forwards: 0 });
    stage.calls.length = 0;
    await player.seek(micros(0.5));
    await pass(0.2);
    expect(steers(stage)).toEqual([]);
    player.control({ kind: 'steer', across: 0, forwards: 1 });
    player.pause();
    stage.calls.length = 0;
    await player.seek(micros(0.5));
    expect(steers(stage)).toEqual([]);
  });
});

describe('its music, sounds and voices', () => {
  /** What they're told, in order, seconds to the hundredth. */
  function heard() {
    const calls: unknown[][] = [];
    const s = (x: number | undefined) => (x === undefined ? null : Math.round(x * 100) / 100);
    const sounds: ScreeningSounds = {
      prepare: async () => undefined,
      scene: (scene, at, length) => void calls.push(['scene', scene, s(at), s(length)]),
      play: (t) => void calls.push(['play', s(t)]),
      commands: (scene, all, at) => {
        for (const c of all)
          calls.push(['sound', scene, c.sound, c.seq, s(c.duration / 1e6), s(at)]);
      },
      speech: (scene, spans, at) => void calls.push(['speech', scene, spans.length, s(at)]),
      pause: () => void calls.push(['pause']),
      end: () => void calls.push(['end']),
      dispose: () => undefined,
    };
    let lines: readonly { text: string }[] = [];
    const speech: ScreeningVoices = {
      prepare: async () => undefined,
      heard: () => [],
      from: (t) => void calls.push(['say from', s(t / 1e6), lines.map((l) => l.text)]),
      follow: (all, t) => {
        lines = all.filter((l) => l.kind === 'caption');
        if (t !== null) calls.push(['say', lines.map((l) => l.text)]);
      },
      stop: () => void calls.push(['quiet']),
    };
    const take = (...kinds: string[]) =>
      calls.splice(0).filter((c) => kinds.length === 0 || kinds.includes(c[0] as string));
    return { take, options: { sounds: () => sounds, speech: () => speech } };
  }
  const film = () => {
    const p = waiting(
      [speak('Who is there?'), play('bell')],
      'interactive',
      [],
      [wait(6), goTo('s2')],
    );
    return {
      ...p,
      manifest: {
        ...p.manifest,
        sounds: [{ id: 'bell', name: 'Bell', length: 30, trim: { start: 0, end: 30 } }],
      },
    } as unknown as Production;
  };

  it('are read with every scene in the running order, as any may come next', async () => {
    const h = heard();
    const read: unknown[] = [];
    const sounds = (): ScreeningSounds => ({
      ...h.options.sounds(),
      prepare: async (scenes) => void read.push([...scenes]),
    });
    // Measured without a click, scene 1 goes to scene 3; a click may take it to scene 2.
    const r = await room(waiting([goTo('s2')], 'interactive', [goTo('s3')]), {
      ...h.options,
      sounds,
    });
    await r.player.play();
    expect(read).toEqual([['s1', 's2', 's3']]);
  });

  it('start with the scene on the stage, not the ones after it', async () => {
    const h = heard();
    const r = await room(film(), h.options);
    await r.player.play();
    expect(h.take()).toEqual([['end'], ['scene', 's1', 0, null], ['play', 0], ['say from', 0, []]]);
    await r.pass(10);
    expect(h.take('scene', 'sound')).toEqual([]);
  });

  it('play what a click starts, and cut it where its scene ends', async () => {
    const h = heard();
    const r = await room(film(), h.options);
    await r.player.play();
    await r.pass(4);
    h.take();
    r.click();
    await r.pass(3);
    const during = h.take('sound', 'say');
    expect(during).toContainEqual(['say', ['Who is there?']]);
    expect(during).toContainEqual(['sound', 's1', 'bell', 0, 30, 0]);
    // Its scene ends 6 seconds after the click, with the bell still ringing.
    await r.pass(4);
    const [cut] = h.take('sound');
    expect(cut!.slice(0, 4)).toEqual(['sound', 's1', 'bell', 0]);
    expect(cut![4]).toBeGreaterThan(3);
    expect(cut![4]).toBeLessThan(6);
    expect(r.picture()).toBe('s2');
  });

  it('go on after a pause from where they were, without starting the scene again', async () => {
    const h = heard();
    const r = await room(film(), h.options);
    await r.player.play();
    await r.pass(4);
    r.click();
    await r.pass(0.5);
    r.player.pause();
    h.take();
    await r.player.play();
    const now = h.take();
    expect(now[0]).toEqual(['play', 4.5]);
    expect(now.some((c) => c[0] === 'scene')).toBe(false);
    expect(now).toContainEqual(['say from', 4.5, ['Who is there?']]);
  });

  it('move to the next scene when the click does, on the same clock', async () => {
    const h = heard();
    const p = waiting([goTo('s2')]);
    const r = await room(p, h.options);
    await r.player.play();
    await r.pass(6);
    h.take();
    r.click();
    await r.pass(0.3);
    const [scene] = h.take('scene');
    expect(scene).toEqual(['scene', sceneId('s2'), expect.any(Number), null]);
    expect(scene![2]).toBeGreaterThanOrEqual(6);
    expect(scene![2]).toBeLessThan(6.3);
  });
});

describe('a game that never ends by itself (S1, 30 Dec)', () => {
  const forever = (): Statement => ({
    id: id(),
    kind: 'while',
    condition: { id: id(), kind: 'boolean', value: true },
    body: [wait(1)],
  });
  const game = () => waiting([goTo('s2')], 'interactive', [forever()]);

  it('is ready after a minute past its plan, and plays on after that and into the next scenes', async () => {
    const { player, timeline, picture, pass, click, captions } = await room(game());
    expect(timeline.end).toEqual({ kind: 'goesOn' });
    expect(timeline.scenes.map((s) => s.scene)).toEqual(['s1']);
    expect(timeline.length).toBe(micros(3 + 60));
    await player.play();
    await pass(70);
    expect(player.state.playing).toBe(true);
    // The bar waits at its end.
    expect(player.state.time).toBeLessThan(timeline.length);
    click();
    await pass(0.5);
    expect(picture()).toBe('s2');
    expect(player.state.showing?.scene).toBe('s2');
    expect(captions()).toEqual(["FOX: Don't be scared. I'm lost too."]);
    await pass(5);
    // Scene 3 has played too, and the film has ended.
    expect(picture()).toBe('s3');
    expect(player.state.playing).toBe(false);
    expect(player.state.error).toBeNull();
  });

  it('carries on from a scene after it, though that was never measured', async () => {
    const { player, picture, pass, captions } = await room(game());
    await player.playFrom({ scene: sceneId('s3'), variables: {} });
    await pass(0.5);
    expect(player.state.playing).toBe(true);
    expect(picture()).toBe('s3');
    expect(player.state.showing?.scene).toBe('s3');
    expect(captions()).toEqual(['PIP: Home! Thank you, Fox.']);
    await pass(3);
    expect(player.state.playing).toBe(false);
  });
});
