import { describe, expect, it } from 'vitest';
import { nodeId, type ListenerDecl } from '@storystage/ast';
import type { FromRuntime } from '@storystage/runtime';
import { micros, type StageCommand } from '@storystage/story-api';
import { exampleProduction } from './example.ts';
import { withFilmKind } from './film-kind.ts';
import { ProductionPlayer, VIEWER_WAIT, plannedLength, type PlayerAction } from './player.ts';
import { SCENE_START_LIMIT } from './playback.ts';
import { sceneId, type Production } from './types.ts';

// The example's running order: s1 (cut), s2 (fade to black, 1 s), s3 (crossfade, 0.5 s).
const p = exampleProduction();

const command = (start: number, duration: number): StageCommand => ({
  kind: 'fade',
  seq: 1,
  object: 'scene' as never,
  start: micros(start),
  duration: micros(duration),
  style: 'beginAndEndAbruptly',
  to: 0,
});
/** A puff of smoke (or, with `repeat`, a stream) that drifts on for `lingers` (spec 21, 4.1). */
const puff = (start: number, duration: number, lingers: number, repeat?: true): StageCommand => ({
  kind: 'effect',
  seq: 1,
  object: 'scene' as never,
  start: micros(start),
  duration: micros(duration),
  style: 'beginAndEndAbruptly',
  effect: 'smoke',
  size: 1,
  lingers: micros(lingers),
  ...(repeat ? { repeat } : {}),
});
const commands = (...c: StageCommand[]): FromRuntime => ({
  type: 'commands',
  commands: c,
  until: 0,
  sentAt: 0,
});
const finished = (at: number, done = at): FromRuntime => ({
  type: 'finished',
  at: micros(at),
  done: micros(done),
});
const goTo = (scene: string, at: number): FromRuntime => ({
  type: 'sceneChange',
  at: micros(at),
  ending: { kind: 'goToScene', scene },
});
const kinds = (actions: PlayerAction[]) => actions.map((a) => a.kind);
const loads = (actions: PlayerAction[]) => actions.flatMap((a) => (a.kind === 'load' ? [a] : []));

/** The example as an interactive film, with its first scene waiting for a click. */
function waiting(): Production {
  const listener: ListenerDecl = {
    id: nodeId('scene1l'),
    kind: 'listener',
    event: 'clickOnObject',
    args: {},
    details: {},
    params: [],
    body: [],
  };
  return {
    ...withFilmKind(p, 'interactive'),
    program: {
      ...p.program,
      types: p.program.types.map((t, i) => (i === 0 ? { ...t, listeners: [listener] } : t)),
    },
  };
}

/** The same, with scene 1's one frame planned at `seconds`; `null` for no frame at all. */
const planned = (seconds: number | null): Production => {
  const q = waiting();
  return {
    ...q,
    frames: q.frames.flatMap((f) =>
      f.scene !== 's1' ? [f] : seconds === null ? [] : [{ ...f, lengthSeconds: seconds }],
    ),
  };
};
/** A player as the export runs it: no viewer. */
const unwatched = (q: Production) =>
  new ProductionPlayer(q, { mode: 'production', seed: 100, viewerWait: VIEWER_WAIT });

const player = (q: Production = p, mode: 'production' | 'rehearse' = 'production', from?: string) =>
  new ProductionPlayer(q, { mode, seed: 100, ...(from ? { from: sceneId(from) } : {}) });

describe('ProductionPlayer', () => {
  it('loads the first scene, self-contained, with its own seed', () => {
    const [load] = player().start();
    expect(load).toEqual({
      kind: 'load',
      scene: 's1',
      entry: p.scenes[0]!.method,
      setup: p.scenes[0]!.setup,
      seed: 101,
      chance: { seed: 100, visit: 1 },
      scenes: ['s1', 's2', 's3'],
      transition: null,
      commands: [],
    });
  });

  it('ends a scene once its method has finished and its last command has ended on screen', () => {
    const pl = player();
    pl.start();
    pl.runtime(commands(command(0, 4)));
    pl.runtime(finished(1));
    expect(pl.now(micros(3.9))).toEqual([]);
    const actions = pl.now(micros(4));
    expect(kinds(actions)).toEqual(['stop', 'load', 'preload']);
    expect(loads(actions)[0]).toMatchObject({
      scene: 's2',
      seed: 102,
      transition: { kind: 'cut' },
    });
  });

  describe('waits for a puff still drifting when the scene would end (spec 21, 4.1)', () => {
    it('after a shorter action that follows it', () => {
      const pl = player();
      pl.start();
      // A puff (0.5 s, drifting 2 s more), then a 0.5 s action: the scene ends at 2.5 s, not 1 s.
      pl.runtime(commands(puff(0, 0.5, 2), command(0.5, 0.5)));
      pl.runtime(finished(1));
      expect(pl.now(micros(2.4))).toEqual([]);
      expect(loads(pl.now(micros(2.5)))[0]).toMatchObject({ scene: 's2' });
    });

    it('after a stream, from when the stream stops', () => {
      const pl = player();
      pl.start();
      pl.runtime(commands(puff(0, 3, 2, true)));
      pl.runtime(finished(3));
      expect(pl.now(micros(4.9))).toEqual([]);
      expect(loads(pl.now(micros(5)))[0]).toMatchObject({ scene: 's2' });
    });

    it('in an export, before a waiting scene starts its viewerWait', () => {
      const pl = unwatched(planned(null));
      pl.start();
      pl.runtime(commands(puff(0, 0.5, 2)));
      pl.runtime(finished(1));
      expect(pl.now(micros(7.4))).toEqual([]);
      expect(loads(pl.now(micros(7.5)))[0]).toMatchObject({ scene: 's2' });
    });

    it('but not when a block ends the scene: Go to scene ends it at once', () => {
      const pl = player();
      pl.start();
      pl.runtime(commands(puff(0, 0.5, 2)));
      pl.runtime(goTo('s3', 0.5));
      expect(loads(pl.now(micros(0.5)))[0]).toMatchObject({ scene: 's3' });
    });
  });

  it("doesn't end a scene that waits on the viewer, until a block ends it", () => {
    const pl = player(waiting());
    pl.start();
    pl.runtime(finished(0));
    expect(pl.now(micros(60))).toEqual([]);
    pl.runtime(goTo('s3', 61));
    expect(loads(pl.now(micros(61)))[0]).toMatchObject({ scene: 's3' });
  });

  it('in an export, ends a waiting scene viewerWait after its last command (rule 11)', () => {
    const pl = unwatched(planned(30));
    pl.start();
    pl.runtime(commands(command(0, 3)));
    pl.runtime(finished(1));
    expect(pl.now(micros(7.9))).toEqual([]);
    // A later command (a timer, say) moves the end on.
    pl.runtime(commands(command(6, 2)));
    expect(pl.now(micros(12.9))).toEqual([]);
    const actions = pl.now(micros(13));
    expect(kinds(actions)).toEqual(['stop', 'load', 'preload']);
    expect(loads(actions)[0]).toMatchObject({ scene: 's2', transition: { kind: 'cut' } });
  });

  describe('says when the scene’s own blocks are done (0097, 10.11)', () => {
    it('once its script and what that began have ended, however long the scene then waits', () => {
      const run = player(waiting());
      run.start();
      expect(run.ownEnd()).toBeNull();
      run.runtime(commands(command(0, 3)));
      expect(run.ownEnd()).toBeNull();
      run.runtime(finished(2));
      expect(run.ownEnd()).toBe(micros(3));
      run.runtime(commands(command(10, 4)));
      expect(run.ownEnd()).toBe(micros(3));
    });

    it('to the exact time, though the scene ends with the step it finished in (S5)', () => {
      const run = player();
      run.start();
      run.runtime(finished(1.2, 1));
      expect(run.ownEnd()).toBe(micros(1));
      expect(run.now(micros(1.1))).toEqual([]);
      expect(run.now(micros(1.2))).not.toEqual([]);
    });

    it('where a block changes the scene, if that comes first', () => {
      const run = player();
      run.start();
      run.runtime(commands(command(0, 9)));
      run.runtime(goTo('s3', 4));
      expect(run.ownEnd()).toBe(micros(4));
    });

    it('afresh for each scene', () => {
      const run = player();
      run.start();
      run.runtime(finished(2));
      run.now(micros(3));
      run.now(micros(30));
      expect(run.current()).not.toBe('s1');
      expect(run.ownEnd()).toBeNull();
    });
  });

  describe('in an export, a waiting scene goes on no longer than its length (rule 11; #1293)', () => {
    /** Starts scene 1, whose own blocks finish at `own`, and a timer's line every 2 s after it. */
    const ticking = (q: Production, own: number) => {
      const pl = unwatched(q);
      pl.start();
      pl.runtime(commands(command(0, own)));
      pl.runtime(finished(own));
      for (let t = own + 2; t < 60; t += 2) pl.runtime(commands(command(t, 1)));
      return pl;
    };

    it('its planned length, however often a timer goes off', () => {
      const pl = ticking(planned(11), 2);
      expect(pl.now(micros(10.9))).toEqual([]);
      expect(kinds(pl.now(micros(11)))).toEqual(['stop', 'load', 'preload']);
    });

    it('its own blocks, where they need longer than the plan: nothing is cut off', () => {
      const pl = ticking(planned(3), 7);
      expect(pl.now(micros(6.9))).toEqual([]);
      expect(loads(pl.now(micros(7)))[0]).toMatchObject({ scene: 's2' });
    });

    it('viewerWait after its own blocks, where it has no frames, and later commands don’t move it', () => {
      const pl = ticking(planned(null), 2);
      expect(pl.now(micros(6.9))).toEqual([]);
      expect(loads(pl.now(micros(7)))[0]).toMatchObject({ scene: 's2' });
    });

    it('stops the code there, and lets what is under way finish', () => {
      const pl = unwatched(planned(6));
      pl.start();
      pl.runtime(commands(command(0, 2)));
      pl.runtime(finished(2));
      expect(pl.runsTo()).toBeLessThan(micros(6));
      pl.runtime(commands(command(5, 3)));
      // Begun as the scene's length was reached: not waited for.
      pl.runtime(commands(command(6, 9)));
      expect(kinds(pl.now(micros(6)))).toEqual(['stop']);
      expect(pl.now(micros(7.9))).toEqual([]);
      // Already stopped, so it isn't told to again.
      expect(kinds(pl.now(micros(8)))).toEqual(['load', 'preload']);
      // The next scene starts afresh.
      expect(pl.runsTo()).toBeNull();
    });

    it('but not one whose clicks are played in, as by a viewer (the study’s tasks)', () => {
      const pl = new ProductionPlayer(planned(3), {
        mode: 'production',
        seed: 100,
        viewerWait: VIEWER_WAIT,
        watched: true,
      });
      pl.start();
      pl.runtime(finished(1));
      expect(pl.runsTo()).toBeNull();
      expect(pl.now(micros(5.9))).toEqual([]);
      expect(loads(pl.now(micros(6)))[0]).toMatchObject({ scene: 's2' });
    });
  });

  it('gives a scene’s planned length, the sum of its frames’, or null without any', () => {
    expect(plannedLength(planned(4.5), sceneId('s1'))).toBe(micros(4.5));
    expect(plannedLength(planned(null), sceneId('s1'))).toBeNull();
    const twice = planned(3);
    const both = { ...twice, frames: [...twice.frames, { ...twice.frames[0]!, order: 1 }] };
    expect(plannedLength(both, sceneId('s1'))).toBe(micros(6));
  });

  it('in an export, still lets a block end a waiting scene first', () => {
    const pl = unwatched(planned(30));
    pl.start();
    pl.runtime(finished(0));
    pl.runtime(goTo('s3', 2));
    pl.runtime(commands(command(2, 10))); // left over from before the change: moves nothing on
    expect(loads(pl.now(micros(2)))[0]).toMatchObject({ scene: 's3' });
  });

  it('fades to black: out over the first half, then the next scene loads and fades in', () => {
    const pl = player();
    pl.start();
    pl.runtime(goTo('s2', 0)); // s1 ends with a cut into s2
    pl.now(0);
    pl.runtime(finished(2)); // s2 ends with its 1 s fade to black into s3
    const out = pl.now(micros(2));
    expect(out).toEqual([
      { kind: 'stop' },
      {
        kind: 'stageCommands',
        commands: [
          expect.objectContaining({ kind: 'fade', to: 1, start: micros(2), duration: micros(0.5) }),
        ],
      },
    ]);
    expect(pl.current()).toBe('s2');
    expect(pl.now(micros(2.4))).toEqual([]);
    const [load] = pl.now(micros(2.5));
    expect(load).toMatchObject({ kind: 'load', scene: 's3', transition: { kind: 'fadeToBlack' } });
    if (load?.kind !== 'load') return;
    expect(load.commands).toEqual([
      expect.objectContaining({ kind: 'fade', to: 1, start: 0, duration: 0 }),
      expect.objectContaining({ kind: 'fade', to: 0, start: 0, duration: micros(0.5) }),
    ]);
    expect(pl.current()).toBe('s3');
  });

  it('counts each visit to a scene for its chances, those before a jump included', () => {
    const p = exampleProduction();
    const order = ['s1', 's2', 's1', 's2'].map(sceneId);
    const go = (pl: ProductionPlayer, scene: string) => {
      pl.runtime({ type: 'sceneChange', at: micros(1), ending: { kind: 'goToScene', scene } });
      // Scene 2 goes on with a fade to black, so what follows it loads later.
      return [...pl.now(micros(1)), ...pl.now(micros(5))];
    };
    const loadOf = (actions: readonly PlayerAction[]) =>
      actions.flatMap((a) => (a.kind === 'load' ? [{ seed: a.seed, chance: a.chance }] : []))[0];
    const pl = new ProductionPlayer(p, { mode: 'production', seed: 100 });
    const played = [loadOf(pl.start()), ...order.slice(1).map((s) => loadOf(go(pl, s)))];
    expect(played.map((l) => l?.chance)).toEqual(
      [1, 1, 2, 2].map((visit) => ({ seed: 100, visit })),
    );
    order.forEach((from, i) => {
      const before = order.slice(0, i);
      const jump = new ProductionPlayer(p, { mode: 'production', seed: 100, from, before });
      expect(loadOf(jump.start())).toEqual(played[i]);
    });
  });

  it('crossfades: the old scene keeps playing while the next loads', () => {
    const pl = player();
    pl.start();
    pl.runtime({
      type: 'sceneChange',
      at: micros(1),
      ending: { kind: 'crossfade', scene: 's3', duration: micros(1) },
    });
    expect(pl.now(micros(1))).toEqual([
      { kind: 'crossfade', from: 's1', to: 's3', duration: micros(1) },
      expect.objectContaining({
        kind: 'load',
        scene: 's3',
        transition: { kind: 'crossfade', duration: micros(1) },
      }),
    ]);
  });

  it('ends the film after the last scene, in black when it fades to black', () => {
    const pl = player(p, 'production', 's3');
    pl.start();
    pl.runtime(finished(1));
    expect(pl.now(micros(1))).toEqual([{ kind: 'stop' }, { kind: 'end', fadeOut: null }]);
    expect(pl.ended()).toBe(true);

    const black = player(p, 'production', 's3');
    black.start();
    black.runtime({
      type: 'sceneChange',
      at: micros(1),
      ending: { kind: 'fadeToBlack', duration: micros(2) },
    });
    expect(kinds(black.now(micros(1)))).toEqual(['stageCommands']);
    expect(black.now(micros(1.99))).toEqual([]);
    expect(black.now(micros(2))).toEqual([{ kind: 'end', fadeOut: null }]);
  });

  it('stops after the scene start limit, with a plain message', () => {
    const pl = player();
    pl.start();
    let last: PlayerAction[] = [];
    for (let i = 0; i < SCENE_START_LIMIT + 1 && !pl.ended(); i++) {
      pl.runtime(goTo('s1', 0));
      last = pl.now(0);
    }
    expect(last[0]).toMatchObject({
      kind: 'fault',
      code: 'tooManyScenes',
      message: expect.stringMatching(/200 times/),
    });
    expect(pl.ended()).toBe(true);
  });

  it("stops at a scene the production doesn't have", () => {
    const pl = player();
    pl.start();
    pl.runtime(goTo('s9', 0));
    expect(pl.now(0)).toEqual([
      { kind: 'fault', code: 'noSuchScene', message: "There's no scene called s9." },
      { kind: 'end', fadeOut: null },
    ]);
  });

  it('in Rehearse, shows "Next" instead of jumping, and ends', () => {
    const pl = player(p, 'rehearse', 's2');
    expect(loads(pl.start())[0]).toMatchObject({ scene: 's2' });
    pl.runtime(goTo('s3', 2));
    expect(pl.now(micros(2))).toEqual([
      { kind: 'next', scene: 's3', heading: 'Ice shelf, evening' },
      { kind: 'end', fadeOut: null },
    ]);
  });

  it('stops on a runtime error, and on Stop, and then does nothing more', () => {
    const pl = player();
    pl.start();
    expect(pl.runtime({ type: 'error', error: { code: 'infinite_loop' } as never })).toEqual([
      { kind: 'stop' },
    ]);
    expect(pl.ended()).toBe(true);
    expect(pl.now(micros(100))).toEqual([]);

    const stopped = player();
    stopped.start();
    expect(stopped.stop()).toEqual([{ kind: 'stop' }, { kind: 'end', fadeOut: null }]);
    expect(stopped.stop()).toEqual([]);
  });

  it("hints at the running order's next scene after each load, so the stage can fetch it", () => {
    const pl = player();
    const started = pl.start();
    expect(kinds(started)).toEqual(['load', 'preload']);
    expect(started[1]).toEqual({ kind: 'preload', scene: 's2', setup: p.scenes[1]!.setup });
    // From the last scene there's nothing to preload; nor in Rehearse, which plays one scene.
    pl.runtime(goTo('s3', 0));
    expect(kinds(pl.now(0))).toEqual(['load']);
    expect(kinds(player(p, 'rehearse', 's1').start())).toEqual(['load']);
  });

  it('gives the same seeds on a rerun', () => {
    const run = () => {
      const pl = player();
      const seeds = loads(pl.start()).map((l) => l.seed);
      pl.runtime(goTo('s2', 0));
      seeds.push(...loads(pl.now(0)).map((l) => l.seed));
      return seeds;
    };
    expect(run()).toEqual([101, 102]);
    expect(run()).toEqual(run());
  });
});
