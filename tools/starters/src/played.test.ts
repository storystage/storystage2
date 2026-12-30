/**
 * The interactive starters, played: each click, tap and key goes to the real runtime, as a viewer's
 * would (`traceScene`), and the test reads what was said and whether the film went on. An exported
 * film can't show that these paths work, as nobody clicks in it.
 */
import { traceScene } from '@storystage/check';
import { inMemoryPorts, serve } from '@storystage/runtime';
import { FakeStage } from '@storystage/stage/testing';
import { STORY_LIBRARY, micros, type StageEvent } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { buildStarter, typeset, type StarterSpec } from './build.ts';
import { theGate, theGateLocalCount } from './class-films/the-gate.ts';
import { CLASS_FILMS } from './class-films.ts';
import { STARTERS } from './starters.ts';
import { balloonOrBoat } from './starters/balloon-or-boat.ts';
import { missingLens } from './starters/missing-lens.ts';
import { spaceshipTrials } from './starters/spaceship-trials.ts';

function startWorker() {
  const { main, worker } = inMemoryPorts();
  serve(worker, STORY_LIBRARY, { now: () => 0, every: () => () => undefined });
  return { port: main, terminate: () => undefined };
}

/**
 * What a viewer does: an object to click (`owl`), a key pressed and let go (`key:digit1`), a key
 * down, which comes again while it's held (`down:digit1`), or a place (`at:0.2`).
 */
async function playScene(spec: StarterSpec, name: string, acts: readonly [number, string][]) {
  const production = buildStarter(spec);
  const index = spec.scenes.findIndex((s) => s.name === name);
  const scene = production.scenes[index]!;
  const events = acts.flatMap(([seconds, act]): StageEvent | StageEvent[] => {
    const at = micros(seconds);
    if (act.startsWith('key:')) {
      const key = act.slice(4);
      return [
        { kind: 'key', key, at },
        { kind: 'keyRelease', key, at: micros(seconds + 0.1) },
      ];
    }
    if (act.startsWith('down:')) return { kind: 'key', key: act.slice(5), at };
    if (act.startsWith('at:'))
      return { kind: 'click', object: null, x: Number(act.slice(3)), y: 0.5, at };
    const place = spec.scenes[index]!.objects.findIndex((o) => o.name === act);
    if (place < 0) throw new Error(`No ${act} in ${name}.`);
    return { kind: 'click', object: scene.setup.objects[place]!.id, x: 0.5, y: 0.5, at };
  });
  const run = await traceScene({
    production,
    stage: new FakeStage(),
    startWorker,
    scene: scene.id,
    events,
  });
  expect(run.error).toBeNull();
  const went = new Set<string>();
  const find = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    const { id, callee, args } = node as {
      id?: string;
      callee?: { name?: string };
      args?: { scene?: { value?: string } };
    };
    if (callee?.name === 'goToScene' && run.blocks.some((b) => b.node === id))
      went.add(
        spec.scenes[production.scenes.findIndex((s) => JSON.stringify(args).includes(`"${s.id}"`))]!
          .name,
      );
    Object.values(node).forEach(find);
  };
  find(production.program);
  /** Where an object ends, across the stage: +x is the camera's left. */
  const endsAt = (object: string) => {
    const place = spec.scenes[index]!.objects.findIndex((o) => o.name === object);
    const seen = run.samples.map((s) => s.characters.get(scene.setup.objects[place]!.id));
    return seen.at(-1)!.transform.position.x;
  };
  return { endsAt, said: run.said.map((s) => s.text), went: [...went], unplayed: run.unplayed };
}

describe('The Missing Observatory Lens, played', () => {
  const play = (acts: readonly [number, string][]) => playScene(missingLens, 'clues', acts);
  const last = (said: readonly string[]) => said.at(-1);

  const wait = typeset('Not yet! Look at the telescope and the lantern first.');

  it('won’t let anybody be named with no clue', async () => {
    expect(last((await play([[8, 'bell']])).said)).toBe(wait);
  });

  it.each(['telescope', 'box', 'lantern'])('nor with only one, the %s', async (clue) => {
    const run = await play([
      [8, clue],
      [14, 'bell'],
      [20, 'owl'],
    ]);
    expect(run.said).toContain(wait);
    expect(run.went).toEqual([]);
  });

  it('goes to the ending when Owl is named, by click', async () => {
    const run = await play([
      [8, 'telescope'],
      [14, 'lantern'],
      [21, 'bell'],
      [27, 'owl'],
    ]);
    expect(run.went).toEqual(['found']);
  });

  it('plays the same by the number keys alone', async () => {
    const run = await play([
      [8, 'key:digit1'],
      [15, 'key:digit2'],
      [21, 'key:digit6'],
      [27, 'key:digit5'],
    ]);
    expect(run.went).toEqual(['found']);
  });

  it('says why a wrong name is wrong, and needs the bell again', async () => {
    const run = await play([
      [8, 'telescope'],
      [14, 'lantern'],
      [21, 'bell'],
      [27, 'cat'],
      // Not named again: Owl only talks until the bell rings.
      [34, 'owl'],
      [40, 'bell'],
      [46, 'parrot'],
    ]);
    expect(run.said).toContain('Not Cat. Cat can’t fly! Ring the bell to try again.');
    expect(run.said).toContain('Me? I was flying about all night. Why?');
    expect(last(run.said)).toMatch(/^Not Parrot\./);
    expect(run.went).toEqual([]);
  });

  it('counts a name chosen while the bell still rings', async () => {
    const run = await play([
      [8, 'telescope'],
      [14, 'lantern'],
      [21, 'bell'],
      [21.5, 'parrot'],
    ]);
    expect(last(run.said)).toMatch(/^Not Parrot\./);
  });

  it('names nobody in a clue', async () => {
    const run = await play([
      [8, 'telescope'],
      [14, 'lantern'],
    ]);
    expect(run.said.slice(2).join(' ')).not.toMatch(/Cat|Parrot|Owl/);
  });
});

describe('Spaceship: The Three Trials, played', () => {
  it('trial 1: the right order goes on, by click and by key', async () => {
    for (const taps of [
      ['blue', 'green', 'gold'],
      ['key:digit2', 'key:digit3', 'key:digit1'],
    ]) {
      const run = await playScene(
        spaceshipTrials,
        'signal',
        taps.map((tap, i) => [9 + i * 2, tap]),
      );
      expect(run.went).toEqual(['rocks']);
    }
  });

  it('trial 1: a wrong crystal shows the signal again, and then it can be won', async () => {
    const run = await playScene(spaceshipTrials, 'signal', [
      [9, 'blue'],
      [11, 'gold'],
      [18, 'blue'],
      [20, 'green'],
      [22, 'gold'],
    ]);
    expect(run.said).toContain('Not that one. Watch again!');
    expect(run.went).toEqual(['rocks']);
  });

  it('trial 1: a tap while the signal plays does nothing', async () => {
    const run = await playScene(spaceshipTrials, 'signal', [[3, 'gold']]);
    expect(run.said).not.toContain('Not that one. Watch again!');
  });

  it('trial 1: quick taps in the right order count', async () => {
    const run = await playScene(spaceshipTrials, 'signal', [
      [9, 'blue'],
      [9.2, 'green'],
      [9.4, 'gold'],
      // Once it's copied, one more tap can't start the signal again.
      [9.6, 'blue'],
    ]);
    expect(run.said).not.toContain('Not that one. Watch again!');
    expect(run.went).toEqual(['rocks']);
  });

  it('trial 1: a key held too long answers once', async () => {
    const run = await playScene(spaceshipTrials, 'signal', [
      ...[9, 9.5, 9.7, 9.9].map((at): [number, string] => [at, 'down:digit2']),
      [10.1, 'key:digit2'],
      [11, 'key:digit3'],
      [13, 'key:digit1'],
    ]);
    expect(run.said).not.toContain('Not that one. Watch again!');
    expect(run.went).toEqual(['rocks']);
  });

  it('trial 1: quick wrong taps show the signal again once', async () => {
    const run = await playScene(spaceshipTrials, 'signal', [
      [9, 'gold'],
      [9.2, 'green'],
      [9.4, 'gold'],
    ]);
    expect(run.said.filter((s) => s === 'Not that one. Watch again!')).toHaveLength(1);
  });

  it('trial 2: always goes on, and moving changes the bumps', async () => {
    const bumps = async (acts: readonly [number, string][]) => {
      const run = await playScene(spaceshipTrials, 'rocks', acts);
      expect(run.went).toEqual(['fuel']);
      const words = run.said.find((s) => s.startsWith('Phew!'))!;
      expect(words).toBe(`Phew! Bumps: ${run.said.filter((s) => s === 'Bump!').length}`);
      return words;
    };
    const ways = await Promise.all([
      bumps([]),
      bumps([[1, 'key:left']]),
      bumps([[1, 'key:right']]),
      bumps([[1, 'at:0.1']]),
      bumps([[1, 'at:0.9']]),
    ]);
    expect(ways[3]).toBe(ways[1]);
    expect(ways[4]).toBe(ways[2]);
    expect(new Set(ways).size).toBeGreaterThan(1);
  });

  it('trial 2: Kofi goes the way the viewer chose, and stops at the last lane', async () => {
    const ends = async (acts: readonly [number, string][]) =>
      (await playScene(spaceshipTrials, 'rocks', acts)).endsAt('kofi');
    expect(await ends([[1, 'key:left']])).toBeCloseTo(2);
    expect(await ends([[1, 'at:0.9']])).toBeCloseTo(-2);
    const right = 'key:right';
    expect(
      await ends([
        [1, right],
        [2, right],
        [3, right],
      ]),
    ).toBeCloseTo(-2);
  });

  it('trial 3: exactly 10 goes on, and too much empties the tank', async () => {
    const won = await playScene(spaceshipTrials, 'fuel', [
      [11, 'green'],
      [15, 'green'],
      [19, 'purple'],
    ]);
    expect(won.went).toEqual(['launch']);
    const keys = await playScene(spaceshipTrials, 'fuel', [
      [11, 'key:digit4'],
      [15, 'key:digit3'],
      [19, 'key:digit3'],
    ]);
    expect(keys.went).toEqual(['launch']);
    const over = await playScene(spaceshipTrials, 'fuel', [
      [11, 'purple'],
      [15, 'purple'],
      [19, 'purple'],
      [27, 'green'],
    ]);
    expect(over.said).toContain('Too much! That made 12');
    expect(over.said.at(-1)).toBe('Fuel: 3');
    expect(over.went).toEqual([]);
  });

  it('trial 3: a tap while a crystal hops isn’t counted, so two can’t go past 10 together', async () => {
    const over = await playScene(spaceshipTrials, 'fuel', [
      [11, 'purple'],
      [15, 'purple'],
      [19, 'purple'],
      [19.2, 'green'],
      [27, 'green'],
    ]);
    expect(over.said.filter((s) => s.startsWith('Too much!'))).toEqual(['Too much! That made 12']);
    expect(over.said.at(-1)).toBe('Fuel: 3');
    const won = await playScene(spaceshipTrials, 'fuel', [
      [11, 'green'],
      [13, 'green'],
      [15, 'purple'],
      [15.2, 'green'],
    ]);
    expect(won.went).toEqual(['launch']);
  });

  it('trial 3: the same crystal counts again a second later', async () => {
    const run = await playScene(spaceshipTrials, 'fuel', [
      [11, 'purple'],
      [12.1, 'green'],
      [13.2, 'green'],
    ]);
    expect(run.went).toEqual(['launch']);
  });
});

describe('The Balloon or the Boat?, played', () => {
  it.each([
    ['left', 'The balloon! Up we go!', 'sky'],
    ['right', 'The boat! All aboard!', 'sea'],
  ])('a held %s arrow chooses once', async (key, line, scene) => {
    const run = await playScene(balloonOrBoat, 'beach', [
      [8, `down:${key}`],
      [8.5, `down:${key}`],
      [9, `down:${key}`],
      [12, `down:${key}`],
    ]);
    expect(run.said.filter((said) => said === line)).toHaveLength(1);
    expect(run.went).toEqual([scene]);
  });
});

describe('The Gate, played', () => {
  /** A key down for five seconds, coming again as often as Windows sends it. */
  const held = Array.from({ length: 150 }, (_, i): [number, string] => [8 + i / 30, 'down:digit5']);

  it.each([
    ['finished', theGate, 1],
    // It says the count before each reply.
    ['with the bug in its count', theGateLocalCount, 2],
  ])('answers once for each press, %s', async (_, film, lines) => {
    expect((await playScene(film, 'game', held)).said).toHaveLength(lines);
    const twice = await playScene(film, 'game', [
      [8, 'key:digit5'],
      [14, 'key:digit5'],
    ]);
    expect(twice.said).toHaveLength(2 * lines);
  });
});

/** Otherwise the button for a key offers "Press again to stop", and one tap goes on and on. */
it('no starter or class film answers a key again while it’s held', () => {
  const keys = [...STARTERS, ...CLASS_FILMS].flatMap((starter) =>
    starter.scenes.flatMap((scene) =>
      (scene.listeners ?? [])
        .filter(({ event }) => event.endsWith('KeyPress'))
        .map(({ details }) => [starter.id, details?.heldKeyPolicy]),
    ),
  );
  expect(new Set(keys.map(([id]) => id)).size).toBe(5);
  expect(keys.filter(([, held]) => held !== 'fireOnceOnPress')).toEqual([]);
});
