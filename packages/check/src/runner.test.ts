/**
 * WP11's done-when for the check (spec 08 section 9.8): through the real runtime on the fake
 * stage, a frame that matches its storyboard gives no flags, and each of five planted differences
 * is flagged: a missing character, a mirrored position, an unsaid line, a frame twice its planned
 * length, and a character off camera.
 */
import { applyEdit, nodeId, type Expression, type Statement } from '@storystage/ast';
import type { MeasuredBlock, MeasuredScene } from '@storystage/playback';
import {
  exampleProduction,
  frameId,
  lineId,
  sceneId,
  withFilmKind,
  withMarkerFields,
  type CheckItem,
  type Frame,
  type PlacedSketch,
  type Production,
  type SceneId,
  sketchesInRows,
} from '@storystage/production';
import {
  inMemoryPorts,
  serve,
  type FromRuntime,
  type Port,
  type Timers,
  type ToRuntime,
} from '@storystage/runtime';
import type { Stage } from '@storystage/stage';
import { FakeStage } from '@storystage/stage/testing';
import {
  IDENTITY,
  STORY_LIBRARY,
  micros,
  backstageId,
  objectId,
  type BackstageId,
  type Quat,
  type StageCommand,
  type StandIn,
  type Transform,
} from '@storystage/story-api';
import { describe, expect, it, vi } from 'vitest';
import {
  checkFilm,
  checkFrame,
  checkScene,
  sameOrNew,
  traceScene,
  type CheckRun,
} from './runner.ts';
import { scriptWords } from './script-words.ts';
import { ownSpans } from './spans.ts';
import { checkState } from './status.ts';

const settle = async () => {
  for (let i = 0; i < 50; i++) await Promise.resolve();
};

const S1 = sceneId('s1');
const F1 = frameId('f1');
const PENGUIN: StandIn = { standIn: 'penguin' };
const FOX: StandIn = { standIn: 'fox' };
/** Half a turn about the vertical: facing the camera, which looks along +Z. */
const FACING_CAMERA: Quat = { x: 0, y: 1, z: 0, w: 0 };
const say = (words: string, seconds: number): Statement => ({
  id: nodeId('scene1b'),
  kind: 'call',
  target: {
    id: nodeId('scene1r'),
    kind: 'fieldRef',
    target: { id: nodeId('scene1s'), kind: 'this' },
    field: nodeId('scene1p'),
  },
  callee: { kind: 'story', name: 'say' },
  args: { text: { id: nodeId('scene1x'), kind: 'text', value: words } },
  details: { duration: { id: nodeId('scene1d'), kind: 'number', value: seconds } },
});
/** The penguin's speak line (spec 06 section 4.1), from script line `line` if given. */
const speak = (n: string, words: string, line?: string): Statement => ({
  id: nodeId(`speak${n}b`),
  kind: 'call',
  target: {
    id: nodeId(`speak${n}r`),
    kind: 'fieldRef',
    target: { id: nodeId(`speak${n}s`), kind: 'this' },
    field: nodeId('scene1p'),
  },
  callee: { kind: 'story', name: 'speakLine' },
  args: { text: { id: nodeId(`speak${n}x`), kind: 'text', value: words } },
  details: {
    duration: { id: nodeId(`speak${n}d`), kind: 'number', value: 1 },
    ...(line ? { line: { id: nodeId(`speak${n}l`), kind: 'text', value: line } } : {}),
  },
});
/** The fox moving sideways, a long way, quickly. */
const foxLeaves: Statement = {
  id: nodeId('scene1g'),
  kind: 'call',
  target: {
    id: nodeId('scene1q'),
    kind: 'fieldRef',
    target: { id: nodeId('sound1u'), kind: 'this' },
    field: nodeId('scene1f'),
  },
  callee: { kind: 'story', name: 'move' },
  args: {
    direction: { id: nodeId('scene1k'), kind: 'enum', type: 'MoveDirection', value: 'left' },
    amount: { id: nodeId('scene1m2'), kind: 'number', value: 20 },
  },
  details: { duration: { id: nodeId('scene1n'), kind: 'number', value: 0.5 } },
};

interface Plant {
  /** The penguin's and the fox's places across the world: +X is the picture's left. */
  readonly penguinX?: number;
  readonly foxX?: number;
  readonly noFox?: boolean;
  readonly line?: string;
  readonly planned?: number;
  readonly body?: readonly Statement[];
  /** A second dialogue line, not pinned, for speak lines to come from. */
  readonly line2?: string;
}

/**
 * The example with scene 1 made to match its one frame: the penguin on the picture's left and the
 * fox on its right, both facing the camera; the penguin says the pinned line for 6 seconds.
 */
function film(plant: Plant = {}): Production {
  const p = exampleProduction();
  const [scene1, ...scenes] = p.scenes;
  const objects = [
    {
      id: objectId('penguin'),
      model: PENGUIN,
      class: 'Flyer' as const,
      transform: {
        ...IDENTITY,
        position: { x: plant.penguinX ?? 1, y: 0, z: 0 },
        rotation: FACING_CAMERA,
      },
    },
    {
      id: objectId('fox'),
      model: FOX,
      class: 'Quadruped' as const,
      transform: {
        ...IDENTITY,
        position: { x: plant.foxX ?? -1, y: 0, z: 0 },
        rotation: FACING_CAMERA,
      },
    },
  ].filter((o) => !(plant.noFox && o.id === 'fox'));
  const [type1, ...types] = p.program.types;
  const method = { ...type1!.methods[0]!, body: plant.body ?? [say('Here is the key.', 6)] };
  const frame: Frame = {
    id: F1,
    scene: S1,
    order: 0,
    caption: 'Pip finds the key',
    shot: 'twoShot',
    lengthSeconds: plant.planned ?? 6,
    sketches: [
      {
        id: 'k1',
        item: PENGUIN,
        facing: 'front',
        pose: null,
        x: 0.3,
        y: 0.6,
        scale: 1,
        flipped: false,
        layer: 0,
      },
      {
        id: 'k2',
        item: FOX,
        facing: 'front',
        pose: null,
        x: 0.7,
        y: 0.6,
        scale: 1,
        flipped: false,
        layer: 1,
      },
    ],
    links: [nodeId('scene1b')],
  };
  return {
    ...p,
    program: { ...p.program, types: [{ ...type1!, methods: [method] }, ...types] },
    scenes: [{ ...scene1!, setup: { ...scene1!.setup, objects } }, ...scenes],
    storyboard: {
      ...p.storyboard,
      cards: p.storyboard.cards.map((c) => (c.id === S1 ? { ...c, cast: [PENGUIN, FOX] } : c)),
    },
    frames: [frame, ...p.frames.filter((f) => f.scene !== S1)],
    script: [
      {
        id: lineId('l1'),
        scene: S1,
        kind: 'dialogue',
        character: 'PIP',
        text: plant.line ?? 'Here is the key.',
        pinnedFrame: F1,
      },
      ...(plant.line2 === undefined
        ? []
        : [
            {
              id: lineId('l2'),
              scene: S1,
              kind: 'dialogue' as const,
              character: 'PIP',
              text: plant.line2,
              pinnedFrame: null,
            },
          ]),
      ...p.script.filter((l) => l.scene !== S1),
    ],
  };
}

function workers() {
  let started = 0;
  let ended = 0;
  return {
    start: () => {
      started++;
      const { main, worker } = inMemoryPorts();
      const timers: Timers = { now: () => 0, every: () => () => undefined };
      serve(worker, STORY_LIBRARY, timers);
      const port: Port<ToRuntime, FromRuntime> = main;
      return { port, terminate: () => ended++ };
    },
    counts: () => ({ started, ended }),
  };
}

async function flagsFor(production: Production) {
  await settle();
  const result = await checkFrame({
    production,
    stage: new FakeStage(),
    startWorker: workers().start,
    frame: F1,
  });
  return result.items.filter((i) => i.outcome === 'flag');
}

describe('the automatic check (WP11 done-when)', () => {
  it('gives no flags on a frame that matches its storyboard, and says what passed', async () => {
    await settle();
    const result = await checkFrame({
      production: film(),
      stage: new FakeStage(),
      startWorker: workers().start,
      frame: F1,
    });
    expect(result.items.filter((i) => i.outcome === 'flag')).toEqual([]);
    const passed = result.items.filter((i) => i.outcome === 'passed').map((i) => i.words);
    expect(passed).toEqual(
      expect.arrayContaining([
        'Penguin is on screen',
        'Fox is on screen',
        'Penguin is on the left, as in your sketch',
        'Fox is on the right, as in your sketch',
        'Penguin faces as in your sketch',
        'Line 1.1 is said',
        'This frame lasts about 6 seconds, as planned',
      ]),
    );
  });

  it('notes a sound the film hasn’t got on the frame it plays in, at its block', async () => {
    await settle();
    const play: Statement = {
      id: nodeId('sound1a'),
      kind: 'call',
      target: { id: nodeId('sound1t'), kind: 'this' },
      callee: { kind: 'story', name: 'playAudio' },
      args: { audioSource: { id: nodeId('sound1u'), kind: 'text', value: 'sn9' } },
      details: {},
    };
    const result = await checkFrame({
      production: film({ body: [play, say('Here is the key.', 6)] }),
      stage: new FakeStage(),
      startWorker: workers().start,
      frame: F1,
    });
    expect(result.items.filter((i) => i.id.startsWith('silentSound:'))).toEqual([
      {
        id: 'silentSound:sound1a',
        kind: 'missing',
        outcome: 'note',
        words: 'A sound played here isn’t in this film, so it’s silent',
        node: 'sound1a',
      },
    ]);
    expect(result.items.filter((i) => i.outcome === 'flag')).toEqual([]);
  });

  it('notes a sound whose block stops it before it starts, at its block', async () => {
    await settle();
    const seconds = (id: string, value: number) => ({
      id: nodeId(id),
      kind: 'number' as const,
      value,
    });
    const play = (id: string, from: number, to: number): Statement => ({
      id: nodeId(id),
      kind: 'call',
      target: { id: nodeId(`${id}t`), kind: 'this' },
      callee: { kind: 'story', name: 'playAudio' },
      args: { audioSource: { id: nodeId(`${id}u`), kind: 'text', value: 'sn1' } },
      details: { playFrom: seconds(`${id}f`, from), playTo: seconds(`${id}e`, to) },
    });
    const clip = {
      id: 'sn1',
      file: 'sn1.mp3',
      label: 'Bell',
      length: 4,
      bytes: 1000,
      trim: { start: 0, end: 4 },
      licence: 'not-sure' as const,
      credit: 'A sound, source not checked',
    };
    const p = film({
      body: [play('sound1p', 1, 3), play('sound1n', 3, 1), say('Here is the key.', 6)],
    });
    const result = await checkFrame({
      production: { ...p, manifest: { ...p.manifest, sounds: [clip] } },
      stage: new FakeStage(),
      startWorker: workers().start,
      frame: F1,
    });
    expect(result.items.filter((i) => i.kind === 'missing')).toEqual([
      {
        id: 'emptySound:sound1n',
        kind: 'missing',
        outcome: 'note',
        words: 'A sound here has nothing to play. Check its “play from” and “play to”.',
        node: 'sound1n',
      },
    ]);
  });

  describe("a list item that isn't there (spec 22, section 2.2)", () => {
    const WHOLE = { kind: 'story', name: 'WholeNumber' } as const;
    const whole = (id: string, value: number): Expression => ({
      id: nodeId(id),
      kind: 'wholeNumber',
      value,
    });
    const squares = (length: number): Statement => ({
      id: nodeId('listdec'),
      kind: 'local',
      name: 'squares',
      type: { kind: 'array', of: WHOLE },
      value: {
        id: nodeId('listval'),
        kind: 'arrayOf',
        of: WHOLE,
        items: Array.from({ length }, (_, i) => whole(`listit${i}`, 0)),
      },
    });
    /** "set item … of squares to 1", with no time of its own. */
    const set = (index: Expression): Statement => ({
      id: nodeId('listset'),
      kind: 'assign',
      target: {
        id: nodeId('listtgt'),
        kind: 'arrayItem',
        array: { id: nodeId('listref'), kind: 'variableRef', variable: nodeId('listdec') },
        index,
      },
      value: whole('listone', 1),
    });
    const itemsFor = async (production: Production) => {
      await settle();
      const result = await checkFrame({
        production,
        stage: new FakeStage(),
        startWorker: workers().start,
        frame: F1,
      });
      return result.items.filter((i) => i.outcome === 'flag' || i.id.startsWith('noItem:'));
    };
    const note = {
      id: 'noItem:listset',
      kind: 'missing',
      outcome: 'note',
      words: 'There’s no item 9 in squares, so nothing changed. Its items go from 0 to 8.',
      node: 'listset',
    };

    it('is a note at its block, even as the last thing in the scene', async () => {
      const talk = say('Here is the key.', 6);
      const nine = set(whole('listnin', 9));
      expect(await itemsFor(film({ body: [squares(9), nine, talk] }))).toEqual([note]);
      expect(await itemsFor(film({ body: [squares(9), talk, nine] }))).toEqual([note]);
    });

    it('where it stops the film, says so in the problem', async () => {
      const read: Statement = {
        id: nodeId('listget'),
        kind: 'local',
        name: 'one',
        type: WHOLE,
        value: {
          id: nodeId('listrea'),
          kind: 'arrayItem',
          array: { id: nodeId('listref'), kind: 'variableRef', variable: nodeId('listdec') },
          index: whole('listnin', 9),
        },
      };
      const items = await itemsFor(film({ body: [squares(0), say('Here is the key.', 6), read] }));
      expect(items).toEqual([
        {
          id: 'problem',
          kind: 'problem',
          outcome: 'flag',
          words: 'squares is empty, so it has no item 9. The film stopped.',
          node: 'listrea',
        },
      ]);
    });

    it("isn't noted where the place may come from an answer nobody could give", async () => {
      const talk = say('Here is the key.', 6);
      const answer: Expression = {
        id: nodeId('listask'),
        kind: 'functionCall',
        target: { id: nodeId('listths'), kind: 'this' },
        callee: { kind: 'story', name: 'getIntegerFromUser' },
        args: { message: { id: nodeId('listmsg'), kind: 'text', value: 'Which square?' } },
        details: {},
      };
      const lessOne = (left: Expression): Expression => ({
        id: nodeId('listsub'),
        kind: 'arithmetic',
        op: 'subtract',
        left,
        right: whole('listsuo', 1),
      });
      const asked = film({ body: [squares(9), set(lessOne(answer)), talk] });
      expect(await itemsFor(withFilmKind(asked, 'interactive'))).toEqual([]);

      // Nor where an earlier scene may have kept that answer in one of the film's own variables.
      const kept: Expression = { id: nodeId('listkep'), kind: 'filmRef', field: nodeId('listvar') };
      const p = withFilmKind(film({ body: [squares(9), set(lessOne(kept)), talk] }), 'interactive');
      const variable = {
        id: nodeId('listvar'),
        kind: 'field' as const,
        name: 'square',
        type: WHOLE,
        initial: whole('listini', 0),
      };
      const withVariable = {
        ...p,
        program: { ...p.program, schemaVersion: '1.1.0', variables: [variable] },
      } as Production;
      expect(await itemsFor(withVariable)).toMatchObject([{ id: 'noItem:listset' }]);
      const [first, second, ...rest] = withVariable.program.types;
      const keep: Statement = {
        id: nodeId('listkee'),
        kind: 'assign',
        target: { id: nodeId('listket'), kind: 'filmRef', field: nodeId('listvar') },
        value: answer,
      };
      const [method, ...methods] = second!.methods;
      const asking = {
        ...second!,
        methods: [{ ...method!, body: [...method!.body, keep] }, ...methods],
      };
      const asks = {
        ...withVariable,
        program: { ...withVariable.program, types: [first!, asking, ...rest] },
      } as Production;
      expect(await itemsFor(asks)).toEqual([]);
      // In a linear film nobody is ever asked, so the viewers' film has that 0 too.
      expect(await itemsFor(withFilmKind(asks, 'linear'))).toMatchObject([
        { id: 'noItem:listset' },
      ]);
    });
  });

  it('flags a missing character', async () => {
    expect(await flagsFor(film({ noFox: true }))).toMatchObject([
      { kind: 'onScreen', words: 'Fox isn’t on screen at the end of this frame', sketch: 'k2' },
    ]);
  });

  it('flags a mirrored position', async () => {
    const flags = await flagsFor(film({ penguinX: -1, foxX: 1 }));
    expect(flags.map((f) => f.kind)).toEqual(['position', 'position', 'order']);
    expect(flags[0]!.words).toBe('Penguin ends on the right; your sketch has it on the left');
  });

  it('flags an unsaid line', async () => {
    expect(await flagsFor(film({ line: 'Where is the door?' }))).toMatchObject([
      { kind: 'line', words: 'Line 1.1 is never said', line: 'l1' },
    ]);
  });

  it('flags a frame twice its planned length', async () => {
    expect(await flagsFor(film({ planned: 3 }))).toMatchObject([
      { kind: 'length', words: 'This frame lasts 6 seconds; you planned 3' },
    ]);
  });

  it('flags a character that goes off camera', async () => {
    expect(await flagsFor(film({ body: [say('Here is the key.', 6), foxLeaves] }))).toMatchObject([
      { kind: 'offCamera', words: 'Fox walks off camera during this frame' },
    ]);
  });

  it("doesn't say one walks off that faded out where it was (S3, 26 Dec)", async () => {
    const fades: Statement = {
      ...foxLeaves,
      callee: { kind: 'story', name: 'setOpacity' },
      args: { opacity: { id: nodeId('scene1k'), kind: 'number', value: 0 } },
    } as Statement;
    expect(
      await flagsFor(film({ body: [fades, say('Here is the key.', 6)], planned: 7 })),
    ).toMatchObject([{ kind: 'onScreen', words: 'Fox isn’t on screen at the end of this frame' }]);
  });

  it("doesn't note a placed light, which can't be seen (S3, 26 Dec)", async () => {
    const extras = async (objectClass: 'Light' | 'Prop') => {
      const p = film();
      const [scene, ...scenes] = p.scenes;
      const [penguin] = scene!.setup.objects;
      const lantern = {
        ...penguin!,
        id: objectId('lantern'),
        model: backstageId('storystage/Light/lantern'),
        class: objectClass,
        // Up in the air, as a new light is put: it has no height of its own.
        transform: { ...IDENTITY, position: { x: 0, y: 1.6, z: 0 } },
      };
      const objects = [...scene!.setup.objects, lantern];
      const lit = { ...p, scenes: [{ ...scene!, setup: { ...scene!.setup, objects } }, ...scenes] };
      const results = await checkScene({
        production: lit,
        stage: new FakeStage(),
        startWorker: workers().start,
        scene: S1,
      });
      return results
        .get(F1)!
        .items.filter((i) => i.id === 'extra:lantern')
        .map((i) => i.words);
    };
    expect(await extras('Prop')).toEqual(['Lantern is on screen, but not in your sketch']);
    expect(await extras('Light')).toEqual([]);
  });

  it('judges a wide shot by people and animals, not things (S3, 26 Dec)', async () => {
    const close = (foxClass: 'Quadruped' | 'Prop') => {
      const p = film();
      const [scene, ...scenes] = p.scenes;
      const { camera, objects } = scene!.setup;
      // The fox right in front of the camera; the penguin where it was.
      const near = {
        ...camera.transform.position,
        x: -0.2,
        y: 1.1,
        z: camera.transform.position.z + 1.2,
      };
      return {
        ...p,
        scenes: [
          {
            ...scene!,
            setup: {
              ...scene!.setup,
              objects: objects.map((o) =>
                o.id === 'fox'
                  ? { ...o, class: foxClass, transform: { ...o.transform, position: near } }
                  : o,
              ),
            },
          },
          ...scenes,
        ],
        frames: p.frames.map((f) => (f.id === F1 ? { ...f, shot: 'wide' as const } : f)),
      };
    };
    const shots = async (p: Production) => (await flagsFor(p)).filter((i) => i.kind === 'shot');
    expect(await shots(close('Quadruped'))).toMatchObject([
      { words: 'The wide shot is too close to Fox' },
    ]);
    expect(await shots(close('Prop'))).toEqual([]);
  });
});

describe('running the check', () => {
  it("gives every frame of a scene a result whose basis is the frame's, and ends its workers", async () => {
    await settle();
    const w = workers();
    const results = await checkScene({
      production: film(),
      stage: new FakeStage(),
      startWorker: w.start,
      scene: S1,
    });
    expect([...results.keys()]).toEqual([F1]);
    expect(results.get(F1)!.basis).toMatch(/^[0-9a-f]+$/);
    expect(w.counts().ended).toBe(w.counts().started);
  });

  it('checks the whole film, scene after scene, counting frames as it goes', async () => {
    await settle();
    const progress: string[] = [];
    const p = film();
    const results = await checkFilm({
      production: p,
      stage: new FakeStage(),
      startWorker: workers().start,
      onProgress: (done, total) => progress.push(`${done}/${total}`),
    });
    expect(results.size).toBe(p.frames.length);
    expect(progress[0]).toBe(`0/${p.frames.length}`);
    expect(progress.at(-1)).toBe(`${p.frames.length}/${p.frames.length}`);
  });

  it('stops when the learner leaves', async () => {
    await settle();
    const stop = new AbortController();
    stop.abort();
    await expect(
      checkScene({
        production: film(),
        stage: new FakeStage(),
        startWorker: workers().start,
        scene: S1,
        signal: stop.signal,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('stands aside part-way, and goes on from there with the same results (S1, 30 Dec)', async () => {
    const run = { production: film(), stage: new FakeStage(), startWorker: workers().start };
    await settle();
    const plain = await checkScene({ ...run, scene: S1 });
    let asked = 0;
    let goOn = () => {};
    const giveWay = () =>
      ++asked === 20 ? new Promise<void>((resolve) => (goOn = resolve)) : undefined;
    const later = checkScene({ ...run, stage: new FakeStage(), scene: S1, giveWay });
    await vi.waitFor(() => expect(asked).toBe(20));
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(asked).toBe(20);
    goOn();
    expect(await later).toEqual(plain);
    expect(asked).toBeGreaterThan(20);
  });

  it('stops when the learner leaves while it stands aside', async () => {
    await settle();
    const stop = new AbortController();
    let goOn = () => {};
    const run = checkScene({
      production: film(),
      stage: new FakeStage(),
      startWorker: workers().start,
      scene: S1,
      signal: stop.signal,
      giveWay: () => new Promise<void>((resolve) => (goOn = resolve)),
    });
    const stopped = expect(run).rejects.toMatchObject({ name: 'AbortError' });
    await vi.waitFor(() => expect(String(goOn)).not.toBe('() => {}'));
    stop.abort();
    goOn();
    await stopped;
  });

  it('hands back the previous result unchanged when nothing in it changed', () => {
    const items = [
      { id: 'length', kind: 'length' as const, outcome: 'passed' as const, words: 'x' },
    ];
    const previous = { basis: 'b', items, kept: [] };
    expect(sameOrNew(previous, { basis: 'b', items: [...items] }).items).toBe(items);
    expect(sameOrNew(previous, { basis: 'c', items: [...items] }).items).not.toBe(items);
  });
});

describe('speak lines against the script (spec 06 section 4.1)', () => {
  /** The frame's items about speak lines: those that name a block other than the say. */
  async function speakItems(production: Production) {
    await settle();
    const result = await checkFrame({
      production,
      stage: new FakeStage(),
      startWorker: workers().start,
      frame: F1,
    });
    return { result, items: result.items.filter((i) => i.id.startsWith('speak:')) };
  }
  const body = (...more: Statement[]) => [say('Here is the key.', 6), ...more];

  it('passes a speak line whose words are its script line’s, naming the block and the line', async () => {
    const { items } = await speakItems(
      film({ line2: 'Come with me!', body: body(speak('a', 'Come with me!', 'l2')) }),
    );
    expect(items).toEqual([
      {
        id: 'speak:speakab',
        kind: 'line',
        outcome: 'passed',
        words: 'Penguin says line 1.2 as written',
        node: 'speakab',
        line: 'l2',
      },
    ]);
  });

  it('flags a speak line whose words differ from its script line, whichever changed', async () => {
    const { items } = await speakItems(
      film({ line2: 'Come with me, Fox!', body: body(speak('a', 'Come with me!', 'l2')) }),
    );
    expect(items).toMatchObject([
      {
        outcome: 'flag',
        words: 'Penguin’s words aren’t the same as line 1.2 in the script',
        node: 'speakab',
        line: 'l2',
      },
    ]);
  });

  it('notes a speak line whose line has been taken out of the script', async () => {
    const { items } = await speakItems(film({ body: body(speak('a', 'Come with me!', 'l9')) }));
    expect(items).toMatchObject([
      {
        outcome: 'note',
        words: 'Penguin says a line that’s no longer in the script',
        node: 'speakab',
      },
    ]);
    expect(items[0]).not.toHaveProperty('line');
  });

  it('notes words the script hasn’t got, and passes ones it has, as advice', async () => {
    const { items } = await speakItems(
      film({
        line2: 'Come with me!',
        body: body(speak('a', 'Look out!'), speak('b', 'Come with me!')),
      }),
    );
    expect(items).toMatchObject([
      {
        id: 'speak:speakab',
        outcome: 'note',
        words: 'Penguin says words that aren’t in the script',
      },
      {
        id: 'speak:speakbb',
        outcome: 'passed',
        words: 'Penguin says line 1.2 as written',
        line: 'l2',
      },
    ]);
  });

  it('gives no second item for a line pinned to the frame, which has its own', async () => {
    const { result, items } = await speakItems(
      // The frame starts at its linked block, the `say`, so the speak line comes after it.
      film({ body: [say('Hello.', 1), speak('a', 'Here is the key.', 'l1')] }),
    );
    expect(items).toEqual([]);
    expect(result.items.find((i) => i.id === 'line:l1')?.words).toBe('Line 1.1 is said');
  });

  it('goes stale when the script line its item names changes', async () => {
    const p = film({ line2: 'Come with me!', body: body(speak('a', 'Come with me!', 'l2')) });
    const { result } = await speakItems(p);
    const saved: Production = {
      ...p,
      frames: p.frames.map((f) => (f.id === F1 ? { ...f, check: { ...result, kept: [] } } : f)),
    };
    expect(checkState(saved.frames[0]!, saved)?.stale).toBe(false);
    const changed: Production = {
      ...saved,
      script: saved.script.map((l) => (l.id === 'l2' ? { ...l, text: 'Come on!' } : l)),
    };
    expect(checkState(changed.frames[0]!, changed)?.stale).toBe(true);
  });

  it('gives the edit that puts the script’s words in the block, for Use the new words', async () => {
    const p = film({ line2: 'Come with me, Fox!', body: body(speak('a', 'Come with me!', 'l2')) });
    const { items } = await speakItems(p);
    const edit = scriptWords(p, items[0]!);
    expect(edit).toMatchObject({
      kind: 'setArgument',
      node: 'speakab',
      slot: 'args',
      param: 'text',
      value: { kind: 'text', value: 'Come with me, Fox!' },
      label: 'Use the script’s words for line 1.2',
    });
    const next = applyEdit(p.program, edit!);
    expect(JSON.stringify(next.program)).toContain('Come with me, Fox!');
    expect(scriptWords(p, { id: 'length', kind: 'length', outcome: 'passed', words: 'x' })).toBe(
      null,
    );
  });
});

describe('traceScene, the run without the comparison (spec 14, 6.4)', () => {
  /** The film, with "when something is clicked, the fox says Woof". */
  function woof(plant: Plant = {}): Production {
    const p = film(plant);
    const [type1, ...types] = p.program.types;
    const fox = (n: string) => ({
      id: nodeId(`woof${n}r`),
      kind: 'fieldRef' as const,
      target: { id: nodeId(`woof${n}s`), kind: 'this' as const },
      field: nodeId('scene1f'),
    });
    const listener = {
      id: nodeId('wooflis'),
      kind: 'listener' as const,
      event: 'clickOnObject',
      args: {},
      details: {},
      params: [],
      body: [
        {
          id: nodeId('woofblk'),
          kind: 'call' as const,
          target: fox('1'),
          callee: { kind: 'story' as const, name: 'say' },
          args: { text: { id: nodeId('wooftxt'), kind: 'text' as const, value: 'Woof' } },
          details: {},
        },
      ],
    };
    return {
      ...withFilmKind(p, 'interactive'),
      program: { ...p.program, types: [{ ...type1!, listeners: [listener] }, ...types] },
    };
  }

  const trace = async (production: Production, clickAt?: number) => {
    await settle();
    return traceScene({
      production,
      stage: new FakeStage(),
      startWorker: workers().start,
      scene: S1,
      ...(clickAt === undefined
        ? {}
        : {
            events: [
              { kind: 'click', object: objectId('fox'), x: 0.7, y: 0.4, at: micros(clickAt) },
            ],
          }),
    });
  };

  it('says who said what, and when, with each step’s places', async () => {
    const run = await trace(film());
    expect(run.said).toEqual([{ object: 'penguin', text: 'Here is the key.', start: 0 }]);
    expect(run.error).toBeNull();
    expect(run.samples[0]!.characters.get('fox')?.transform.position.x).toBe(-1);
    expect(run.length).toBeGreaterThanOrEqual(micros(6));
  });

  it('goes to a marker, and to a place beside one, by its field (format 1.20.0)', async () => {
    const p = film();
    const at = { position: { x: 3, y: 1, z: 2 }, rotation: FACING_CAMERA, scale: IDENTITY.scale };
    const scenes = p.scenes.map((s) =>
      s.id === S1
        ? { ...s, setup: { ...s.setup, markers: [{ id: 'marker1', transform: at }] } }
        : s,
    );
    const marked = withMarkerFields(p.program, scenes);
    const type = marked.program.types[0]!;
    const ref = (n: string, name: string) => ({
      id: nodeId(`mark${n}r`),
      kind: 'fieldRef' as const,
      target: { id: nodeId(`mark${n}s`), kind: 'this' as const },
      field: type.fields.find((f) => f.name === name)!.id,
    });
    const goes = (n: string, who: string, name: string, args = {}): Statement => ({
      id: nodeId(`mark${n}b`),
      kind: 'call',
      target: ref(`${n}a`, who),
      callee: { kind: 'story', name },
      args: { ...args, target: ref(`${n}t`, 'marker1') },
      details: {},
    });
    const above = {
      id: nodeId('markabove'),
      kind: 'enum',
      type: 'SpatialRelation',
      value: 'above',
    };
    const body = [
      goes('1', 'camera', 'moveAndOrientTo'),
      goes('2', 'penguin', 'moveTo'),
      goes('3', 'fox', 'place', { spatialRelation: above }),
    ];
    const run = await trace({
      ...p,
      scenes: marked.scenes,
      program: {
        ...marked.program,
        types: marked.program.types.map((t) =>
          t === type
            ? { ...t, methods: t.methods.map((m, i) => (i === 0 ? { ...m, body } : m)) }
            : t,
        ),
      },
    });
    expect(run.error).toBeNull();
    const end = run.samples.at(-1)!;
    const close = (got: Transform['position'] | undefined, x: number, y: number, z: number) => {
      expect(got?.x).toBeCloseTo(x);
      expect(got?.y).toBeCloseTo(y);
      expect(got?.z).toBeCloseTo(z);
    };
    close(end.camera.position, 3, 1, 2);
    expect(Math.abs(end.camera.rotation.y)).toBeCloseTo(1);
    close(end.characters.get('penguin')?.transform.position, 3, 1, 2);
    close(end.characters.get('fox')?.transform.position, 3, 1, 2);
  });

  it('plays a click in at its time, as the learner’s would be', async () => {
    const clicked = await trace(woof(), 1);
    const said = clicked.said.find((s) => s.text === 'Woof');
    expect(said?.object).toBe('fox');
    expect(said!.start).toBeGreaterThanOrEqual(micros(1));
    // Within a tenth of a second after, as a click in Rehearse is (the runtime's lookahead).
    expect(said!.start).toBeLessThan(micros(1.2));
    expect(clicked.unplayed).toEqual([]);
    expect((await trace(woof())).said.map((s) => s.text)).not.toContain('Woof');
  });

  it('plays a click at the very start, once the runtime’s listeners are there (S2’s finding)', async () => {
    for (const at of [0, 0.02]) {
      const run = await trace(woof(), at);
      const said = run.said.find((s) => s.text === 'Woof');
      expect(said?.object, `a click at ${at} s`).toBe('fox');
      expect(said!.start).toBeLessThan(micros(0.2));
    }
  });

  it('ends a waiting scene at its length when nobody clicks, as the export does (#1293)', async () => {
    const p = woof();
    const [type1, ...types] = p.program.types;
    const click = type1!.listeners[0]!;
    const timer = {
      ...click,
      id: nodeId('ticklis'),
      event: 'timer',
      args: { seconds: { id: nodeId('ticknum'), kind: 'number' as const, value: 2 } },
      body: click.body.map((b) => ({ ...b, id: nodeId('tickblk') })),
    };
    // Two frames with one listener apart would share ids: the click's own body goes.
    const ticking: Production = {
      ...p,
      program: {
        ...p.program,
        types: [{ ...type1!, listeners: [{ ...click, body: [] }, timer] }, ...types],
      },
    };
    expect((await trace(ticking)).length).toBeLessThan(micros(20));
  });

  it('says how long the scene’s own blocks took, not its wait for a click (0097, 10.11)', async () => {
    await settle();
    const played: [MeasuredScene, readonly MeasuredBlock[]][] = [];
    const p = woof({ planned: 20 });
    const run = {
      production: p,
      stage: new FakeStage(),
      startWorker: workers().start,
      onPlayed: (scene: MeasuredScene, blocks: readonly MeasuredBlock[]) =>
        void played.push([scene, blocks]),
    };
    await checkScene({ ...run, scene: S1 });
    expect(played).toHaveLength(1);
    const [scene, blocks] = played[0]!;
    // The line takes 6 seconds, then it waits 5 more.
    expect(scene).toMatchObject({ scene: S1, waits: true, own: micros(6) });
    expect(scene.length).toBeGreaterThanOrEqual(micros(11));
    const frames = p.frames.filter((f) => f.scene === S1);
    const last = [...ownSpans(scene, frames, blocks).values()].at(-1)!;
    expect(last.end).toBe(micros(6));
  });

  it('gives no length for a scene that stops with an error', async () => {
    await settle();
    const played: SceneId[] = [];
    const nowhere = { ...say('Hello.', 1), callee: { kind: 'story' as const, name: 'notABlock' } };
    const results = await checkScene({
      production: film({ body: [nowhere as Statement] }),
      stage: new FakeStage(),
      startWorker: workers().start,
      onPlayed: (scene) => void played.push(scene.scene),
      scene: S1,
    });
    expect(JSON.stringify(results.get(F1))).toContain('StoryStage can’t do this block yet');
    expect(played).toEqual([]);
  });

  it('gives back a click that came after the scene ended, never played', async () => {
    const run = await trace(woof(), 30);
    expect(run.said.map((s) => s.text)).not.toContain('Woof');
    expect(run.unplayed).toEqual([
      { kind: 'click', object: objectId('fox'), x: 0.7, y: 0.4, at: micros(30) },
    ]);
    expect(run.length).toBeLessThan(micros(30));
  });
});

describe('a block the stage refuses (S1, 3 Dec)', () => {
  it('finishes the check, and notes the error on the frame it stopped in', async () => {
    await settle();
    const paint: Statement = {
      id: nodeId('paint1b'),
      kind: 'call',
      target: {
        id: nodeId('paint1r'),
        kind: 'fieldRef',
        target: { id: nodeId('paint1s'), kind: 'this' },
        field: nodeId('scene1p'),
      },
      // Painting the penguin, which this stage refuses as a stage that can't do it yet would.
      callee: { kind: 'story', name: 'setPaint' },
      args: { paint: { id: nodeId('paint1c'), kind: 'text', value: 'red' } },
      details: {},
    };
    const progress: [number, number][] = [];
    const results = await checkScene({
      production: film({ body: [paint] }),
      stage: new FakeStage({ refuses: (c) => c.kind === 'paint' }),
      startWorker: workers().start,
      scene: S1,
      onProgress: (done, total) => progress.push([done, total]),
    });
    const items = [...results.values()].flatMap((r) => r.items);
    expect(items).toContainEqual(
      expect.objectContaining({
        words: 'The stage can’t do what this block asks. Check what you’ve put in its spaces.',
      }),
    );
    // On one frame, at the block, so Look at goes to it.
    expect(items.filter((i) => i.kind === 'problem')).toEqual([
      expect.objectContaining({ outcome: 'flag', node: nodeId('paint1b') }),
    ]);
    // The count never passes the frames there are.
    expect(progress.every(([done, total]) => done <= total)).toBe(true);
    expect(progress.at(-1)).toEqual([results.size, results.size]);
  });
});

it('ends, and says so on a frame, when the stage breaks in a way it has no words for (S4)', async () => {
  vi.stubGlobal('reportError', vi.fn());
  const stage = new FakeStage();
  const schedule = stage.schedule.bind(stage);
  stage.schedule = (commands) => {
    if (commands.some((c) => c.kind === 'say')) throw new TypeError('Cannot read the shot.');
    schedule(commands);
  };
  const results = await checkScene({
    production: exampleProduction(),
    stage,
    startWorker: workers().start,
    scene: S1,
  });
  const problems = [...results.values()]
    .flatMap((r) => r.items)
    .filter((i) => i.kind === 'problem');
  expect(problems).toEqual([
    expect.objectContaining({
      outcome: 'flag',
      words: expect.stringContaining('went wrong inside StoryStage') as string,
    }),
  ]);
  vi.unstubAllGlobals();
});

/** `CHECK_KINDS` as version 0.1.1 has it: it drops a frame's result with any other. */
const KINDS_OF_0_1_1 = [
  ...['onScreen', 'offCamera', 'position', 'order', 'facing'],
  ...['shot', 'line', 'length', 'problem', 'missing'],
];

describe('two characters in each other (the owner, 27 Dec 2026)', () => {
  const deep = (depth: number, share: number, x = 0) => ({
    ...{ a: null, b: null, depth, share },
    point: { x, y: 0.5, z: 0 },
  });
  /** A stage that says the two are this deep in each other wherever they are. */
  function stageSaying(overlap: ReturnType<typeof deep> | null) {
    const stage = new FakeStage();
    const asked = vi.spyOn(stage as Stage, 'overlap').mockReturnValue(overlap);
    return { stage, asked };
  }
  async function noted(production: Production, stage: FakeStage) {
    await settle();
    const { items } = await checkFrame({
      ...{ production, stage, startWorker: workers().start, frame: F1 },
    });
    return items.filter((i) => i.id.startsWith('overlap:'));
  }
  const together = { penguinX: 0.1, foxX: 0 };

  it('is a note on the frame, saved as a position', async () => {
    const { stage } = stageSaying(deep(0.2, 3));
    expect(await noted(film(together), stage)).toEqual([
      {
        id: 'overlap:penguin+fox',
        kind: 'position',
        outcome: 'note',
        words: 'Penguin and Fox are partly inside each other at the end of this frame',
      },
    ]);
  });

  it('is left out for light contact, a hug, and what is out of the picture', async () => {
    for (const [depth, share, x] of [
      [0.04, 9, 0],
      [0.35, 0.84, 0],
      [0.07, 1.46, 0],
      [0.2, 3, 50],
    ] as const)
      expect(await noted(film(together), stageSaying(deep(depth, share, x)).stage)).toEqual([]);
    expect(await noted(film(together), stageSaying(deep(0.17, 1.48)).stage)).toHaveLength(1);
    expect(await noted(film(together), stageSaying(deep(0.05, 5.6)).stage)).toHaveLength(1);
  });

  it('asks only about two whose boxes touch, and each by itself first', async () => {
    const apart = stageSaying(deep(0.2, 3));
    await noted(film(), apart.stage);
    expect(apart.asked).not.toHaveBeenCalled();
    const near = stageSaying(null);
    await noted(film(together), near.stage);
    expect(near.asked.mock.calls).toEqual([
      ['penguin', 'penguin'],
      ['fox', 'fox'],
      ['penguin', 'fox'],
    ]);
  });

  it('leaves out someone riding, and things', async () => {
    const riding = stageSaying(deep(0.2, 3));
    const { answer } = riding.stage;
    vi.spyOn(riding.stage, 'answer').mockImplementation((q) =>
      q.kind === 'vehicle' && q.object === 'penguin'
        ? { kind: 'vehicle', value: objectId('fox') }
        : answer.call(riding.stage, q),
    );
    expect(await noted(film(together), riding.stage)).toEqual([]);
    const p = film(together);
    const [scene, ...rest] = p.scenes;
    const objects = scene!.setup.objects.map((o) => ({ ...o, class: 'Prop' as const }));
    const things = { ...p, scenes: [{ ...scene!, setup: { ...scene!.setup, objects } }, ...rest] };
    expect(await noted(things, stageSaying(deep(0.2, 3)).stage)).toEqual([]);
  });

  it('links to the block that last moved either, and changes nothing else', async () => {
    const nudge = {
      ...foxLeaves,
      args: {
        direction: { id: nodeId('scene1k'), kind: 'enum', type: 'MoveDirection', value: 'left' },
        amount: { id: nodeId('scene1m2'), kind: 'number', value: 0.1 },
      },
    } as Statement;
    const production = film({ ...together, body: [say('Here is the key.', 6), nudge], planned: 7 });
    const { stage } = stageSaying(deep(0.2, 3));
    expect(await noted(production, stage)).toMatchObject([{ node: 'scene1g' }]);
    const run = { production, startWorker: workers().start, frame: F1 };
    const withNote = await checkFrame({ ...run, stage });
    const without = await checkFrame({ ...run, stage: new FakeStage() });
    expect(withNote.items.filter((i) => !i.id.startsWith('overlap:'))).toEqual(without.items);
  });

  it('saves only what version 0.1.1 keeps when it opens the film', async () => {
    const production = film(together);
    await settle();
    const results = await checkFilm({
      ...{ production, stage: stageSaying(deep(0.2, 3)).stage, startWorker: workers().start },
    });
    for (const { items } of results.values())
      for (const item of items) {
        // What 0.1.1 lets a frame's result hold (`checkedFrame` in its production package).
        expect(KINDS_OF_0_1_1).toContain(item.kind);
        expect(['passed', 'flag', 'note']).toContain(item.outcome);
        expect(item.id.length).toBeLessThanOrEqual(200);
      }
  });
});

describe('a scene that uses the film’s variables (spec 22, section 2)', () => {
  const COINS = nodeId('coinsv');
  const coins = (id: string): Expression => ({ id: nodeId(id), kind: 'filmRef', field: COINS });
  const whole = (id: string, value: number): Expression => ({
    id: nodeId(id),
    kind: 'wholeNumber',
    value,
  });
  /** Scene 1 sets coins to 3; scene 2's fox says them; scene 3 doesn't use them. */
  function counting(): Production {
    const p = exampleProduction();
    const [one, two] = p.scenes.map((s) => s.method);
    const set: Statement = {
      id: nodeId('setcns'),
      kind: 'assign',
      target: coins('coinsa'),
      value: whole('threea', 3),
    };
    const words: Expression = {
      id: nodeId('joined'),
      kind: 'join',
      left: coins('coinsb'),
      right: { id: nodeId('nowrds'), kind: 'text', value: '' },
    };
    const types = p.program.types.map((t) => ({
      ...t,
      methods: t.methods.map((m) => {
        if (m.id === one) return { ...m, body: [...m.body, set] };
        if (m.id !== two) return m;
        const said = m.body.map((s) =>
          s.kind === 'call' && s.args.text ? { ...s, args: { text: words } } : s,
        );
        return { ...m, body: said };
      }),
    }));
    const variables = [
      {
        id: COINS,
        kind: 'field',
        name: 'coins',
        type: { kind: 'story', name: 'WholeNumber' },
        initial: whole('zeroaa', 0),
      } as const,
    ];
    return { ...p, program: { ...p.program, types, variables } };
  }
  /** What the scenes checked said, and how many workers it took. */
  async function said(check: (run: CheckRun) => Promise<unknown>) {
    await settle();
    const w = workers();
    const stage = new FakeStage();
    await check({ production: counting(), stage, startWorker: w.start });
    expect(w.counts().ended).toBe(w.counts().started);
    const words = stage.calls
      .filter((c) => c.method === 'schedule')
      .flatMap((c) => c.args[0] as StageCommand[])
      .flatMap((c) => (c.kind === 'say' && /^\d+$/.test(c.text) ? [c.text] : []));
    // Running through to a scene plays its first moment too, so words can come twice.
    return { words: [...new Set(words)], workers: w.counts().started };
  }

  it('is played with what the scenes before it leave, in the film and by itself', async () => {
    expect(await said((run) => checkFilm(run))).toEqual({ words: ['3'], workers: 4 });
    expect(await said((run) => checkScene({ ...run, scene: sceneId('s2') }))).toEqual({
      words: ['3'],
      workers: 2,
    });
  });

  it('costs a scene that doesn’t use them nothing', async () => {
    const { workers: used } = await said((run) => checkScene({ ...run, scene: sceneId('s3') }));
    expect(used).toBe(1);
  });

  it('is played with the start values, or those given, where only the scene is traced', async () => {
    const scene = sceneId('s2');
    expect((await said((run) => traceScene({ ...run, scene }))).words).toEqual(['0']);
    const variables = { [COINS]: 8 };
    expect((await said((run) => traceScene({ ...run, scene, variables }))).words).toEqual(['8']);
  });
});

describe('an imported Alice world’s first frame (spec 19, section 8)', () => {
  const [CAT, DOG] = ['alice/Quadruped/cat', 'alice/Quadruped/dog'] as BackstageId[];
  /** Two of the world's models on the stage, the other way round from the rows they're drawn in. */
  const world = (over: Partial<PlacedSketch> = {}): Production => {
    const p = film({ penguinX: -1, foxX: 1 });
    const [scene1, ...scenes] = p.scenes;
    const objects = scene1!.setup.objects.map((o, i) => ({ ...o, model: [CAT!, DOG!][i]! }));
    const [k1, k2] = sketchesInRows([
      { id: CAT!, aspect: 1 },
      { id: DOG!, aspect: 2 },
    ]);
    const [frame, ...frames] = p.frames;
    return {
      ...p,
      manifest: { ...p.manifest, origin: 'alice' },
      scenes: [{ ...scene1!, setup: { ...scene1!.setup, objects } }, ...scenes],
      frames: [{ ...frame!, sketches: [{ ...k1!, ...over }, k2!] }, ...frames],
    };
  };
  const check = async (production: Production) => {
    await settle();
    const stage = new FakeStage();
    return (await checkFrame({ production, stage, startWorker: workers().start, frame: F1 })).items;
  };
  const places = ['onScreen', 'position', 'facing', 'order'];

  it('says nothing about where the models the import drew are', async () => {
    const items = await check(world());
    expect(items.filter((i) => places.includes(i.kind))).toEqual([]);
    expect(items.length).toBeGreaterThan(0);
  });

  it('says nothing about a model the import couldn’t draw, until its last sketch is gone', async () => {
    const p = world();
    const [frame, ...frames] = p.frames;
    const only = (sketches: PlacedSketch[]) => ({
      ...p,
      frames: [{ ...frame!, sketches }, ...frames],
    });
    const extra = (items: CheckItem[]) => items.filter((i) => i.id.startsWith('extra:')).length;
    expect(extra([...(await check(only([frame!.sketches[0]!])))])).toBe(0);
    expect(extra([...(await check(only([])))])).toBe(2);
  });

  it('checks one the learner has moved, and still says nothing about the rest', async () => {
    const items = await check(world({ x: 0.1 }));
    const about = items.filter((i) => places.includes(i.kind));
    expect(about.some((i) => i.kind === 'position' && i.outcome === 'flag')).toBe(true);
    expect(new Set(about.map((i) => i.sketch))).toEqual(new Set(['k1']));
  });
});
