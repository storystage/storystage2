import type { NodeId } from '@storystage/ast';
import { describe, expect, it } from 'vitest';
import { ENTRIES } from '../catalog/entries.ts';
import {
  EFFECT_LINGERS,
  type StageCommand,
  type StageQuery,
  type StageQueryResult,
} from '../stage-commands.ts';
import { CAMERA, IDENTITY, SCENE, micros, type Quat, type Transform } from '../vocabulary.ts';
import { STORY_LIBRARY } from './library.ts';
import { StoryFault, type StoryCall, type StoryWait, type Value } from './types.ts';

const obj = (id: string): Value => ({ kind: 'object', id, type: null });
const choice = (type: string, value: string): Value => ({ kind: 'enum', type, value });

type Sent = Omit<StageCommand, 'seq' | 'start'>;

/** Runs one block to the end, answering its questions with `answer`. */
function run(
  name: string,
  call: Partial<StoryCall> = {},
  answer: (q: StageQuery) => StageQueryResult = () => {
    throw new Error('No questions expected.');
  },
  sounds?: Readonly<Record<string, number>>,
) {
  const sent: Sent[] = [];
  const waits: StoryWait[] = [];
  const context = {
    now: micros(3),
    emit: (c: Sent) => sent.push(c),
    random: () => 0,
    ...(sounds ? { sounds } : {}),
  };
  const block = STORY_LIBRARY[name];
  if (!block) throw new Error(`No block ${name}.`);
  const steps = block(
    { node: 'n1' as NodeId, target: obj('cat'), name, args: {}, details: {}, ...call },
    context,
  );
  let input: unknown;
  for (;;) {
    const step = steps.next(input);
    if (step.done) return { value: step.value, sent, waits };
    waits.push(step.value);
    input = step.value.kind === 'ask' ? answer(step.value.query) : undefined;
  }
}

const at = (x: number, y: number, z: number): Transform => ({ ...IDENTITY, position: { x, y, z } });

describe('the library', () => {
  it('has a block for every entry the stage runs, and nothing else', () => {
    const staged = ENTRIES.filter((e) => /^(command|query):/.test(e.runs)).map((e) => e.name);
    expect(Object.keys(STORY_LIBRARY).sort()).toEqual([...new Set(staged)].sort());
  });
});

describe('procedures', () => {
  it('point a joint at what’s straight behind it by half a turn, and stay at what’s in one place', () => {
    const target = { kind: 'joint', object: 'cat', joint: 'head' } as const;
    const point = (z: number) =>
      run('pointAt', { target, args: { target: obj('dog') } }, (q) => {
        const { position, rotation } = at(0, 0, q.kind === 'drawn' && q.object === 'dog' ? z : 0);
        return { kind: 'drawn', value: { position, rotation, axes: rotation } };
      }).sent;
    const head = { object: 'cat', kind: 'joint', joint: 'head' };
    expect(point(-2)).toMatchObject([{ ...head, axis: { x: 0, y: 1, z: 0 }, turns: 0.5 }]);
    expect(point(2)).toMatchObject([{ ...head, turns: 0 }]);
    expect(point(0)).toMatchObject([{ ...head, turns: 0 }]);
  });

  it('point a hand from where it rests, by its own axes, as they always have', () => {
    const asked: string[] = [];
    const target = { kind: 'joint', object: 'cat', joint: 'leftHand' } as const;
    const point = (x: number, z: number) =>
      run('pointAt', { target, args: { target: obj('dog') } }, (q) => {
        asked.push(q.kind);
        const dog = q.kind === 'transform' && q.object === 'dog';
        return { kind: 'transform', value: dog ? at(x, 0, z) : IDENTITY };
      }).sent;
    const turned = { joint: 'leftHand', axis: { x: 0, y: 1, z: 0 }, turns: 0.25 };
    expect(point(2, 0)).toMatchObject([turned]);
    expect(asked).toEqual(['transform', 'transform']);
    // Straight behind, it stays as it is.
    expect(point(0, -2)).toMatchObject([{ joint: 'leftHand', turns: 0 }]);
  });

  it('send one command, with Alice’s default second and style, and wait for it', () => {
    const { sent, waits, value } = run('move', {
      args: { direction: choice('MoveDirection', 'left'), amount: 2 },
    });
    expect(sent).toEqual([
      {
        object: 'cat',
        kind: 'translate',
        by: { x: 2, y: 0, z: 0 },
        space: 'self',
        duration: micros(1),
        style: 'beginAndEndGently',
      },
    ]);
    expect(waits).toEqual([{ kind: 'sleep', duration: micros(1) }]);
    expect(value).toBeNull();
  });

  it('take their details: duration, style and the axes they go by', () => {
    const { sent, waits } = run('turn', {
      args: { direction: choice('TurnDirection', 'forward'), amount: 0.25 },
      details: {
        duration: 0,
        animationStyle: choice('AnimationStyle', 'beginAndEndAbruptly'),
        asSeenBy: obj('dog'),
      },
    });
    expect(sent[0]).toMatchObject({
      kind: 'rotate',
      axis: { x: 1, y: 0, z: 0 },
      turns: 0.25,
      space: { asSeenBy: 'dog' },
      duration: 0,
      style: 'beginAndEndAbruptly',
    });
    expect(waits).toEqual([]);
  });

  it('move away with a negative amount', () => {
    const { sent } = run('moveAwayFrom', { args: { target: obj('dog'), amount: 2 } });
    expect(sent[0]).toMatchObject({ kind: 'moveToward', target: 'dog', amount: -2 });
  });

  it('move a joint of a film from Alice along its own axes (spec 25, section 2.4)', () => {
    const target = { kind: 'joint', object: 'cat', joint: 'leftUpperArm' } as const;
    const args = { direction: choice('MoveDirection', 'up'), amount: 0.1 };
    const { sent, waits } = run('move', { target, args });
    expect(sent).toEqual([
      {
        object: 'cat',
        kind: 'jointMove',
        joint: 'leftUpperArm',
        by: { x: 0, y: 0.1, z: 0 },
        along: 'joint',
        duration: micros(1),
        style: 'beginAndEndGently',
      },
    ]);
    expect(waits).toEqual([{ kind: 'sleep', duration: micros(1) }]);
  });

  it('move a joint straight towards something, or away, the way worked out as it starts', () => {
    const target = { kind: 'joint', object: 'cat', joint: 'leftHand' } as const;
    const go = (name: string, dog: Transform) =>
      run(name, { target, args: { target: obj('dog'), amount: 0.5 } }, (q) => {
        const to = q.kind === 'drawn' && q.object === 'dog' ? dog : at(1, 1, 0);
        return { kind: 'drawn', value: { ...to, axes: to.rotation } };
      }).sent;
    const moved = { object: 'cat', kind: 'jointMove', joint: 'leftHand', along: 'straight' };
    // The hand is at (1, 1, 0), and the dog 5 metres from it.
    const [toward] = go('moveToward', at(4, 5, 0));
    expect(toward).toMatchObject(moved);
    const by = (toward as unknown as { by: { x: number; y: number; z: number } }).by;
    expect([by.x, by.y, by.z].map((n) => Number(n.toFixed(9)))).toEqual([0.3, 0.4, 0]);
    expect(go('moveAwayFrom', at(1, 1, 2))).toMatchObject([{ ...moved, by: { z: -0.5 } }]);
    // At the same place there's no way to go: the scene's +Z, as in Alice.
    expect(go('moveToward', at(1, 1, 0))).toMatchObject([{ ...moved, by: { x: 0, z: 0.5 } }]);
  });

  it('keep the volume when resizing one way, unless told not to', () => {
    const kept = run('resizeWidth', { args: { factor: 4 } }).sent[0];
    expect(kept).toMatchObject({ kind: 'resize', factor: { x: 4, y: 0.5, z: 0.5 } });
    const loose = run('resizeWidth', {
      args: { factor: 4 },
      details: { isVolumePreserved: false },
    });
    expect(loose.sent[0]).toMatchObject({ factor: { x: 4, y: 1, z: 1 } });
  });

  it('set a size with a policy', () => {
    const { sent } = run('setHeight', {
      args: { height: 2 },
      details: { policy: choice('SetDimensionPolicy', 'preserveNothing') },
    });
    expect(sent[0]).toMatchObject({
      kind: 'setSize',
      dimension: 'height',
      to: 2,
      policy: 'preserveNothing',
    });
  });

  it('speak line: a caption timed by its words, or by its duration, naming its block (spec 06, 4.2 and 4.7)', () => {
    const { sent } = run('speakLine', { args: { text: 'Here is the key.' } });
    expect(sent).toEqual([
      {
        object: 'cat',
        kind: 'say',
        text: 'Here is the key.',
        bubble: 'caption',
        node: 'n1',
        duration: micros(2),
        style: 'beginAndEndGently',
      },
    ]);
    const timed = run('speakLine', {
      args: { text: 'Here is the key.' },
      details: { duration: 3, line: 'l7' },
    });
    expect(timed.sent[0]).toMatchObject({ duration: micros(3), line: 'l7' });
    expect(() => run('speakLine', { args: { text: 'Hi' }, details: { duration: -1 } })).toThrow(
      StoryFault,
    );
  });

  it('play audio: the sound for the part the film uses, waiting for it (decision 0076)', () => {
    const none = () => {
      throw new Error('No questions expected.');
    };
    const sounds = { sn1: 2.5, 'kenney/impact/door-knock': 0.75 };
    const clip = run('playAudio', { args: { audioSource: 'sn1' } }, none, sounds);
    expect(clip.sent).toEqual([
      {
        object: 'cat',
        kind: 'sound',
        sound: 'sn1',
        node: 'n1',
        duration: micros(2.5),
        style: 'beginAndEndGently',
      },
    ]);
    expect(clip.waits).toEqual([{ kind: 'sleep', duration: micros(2.5) }]);
    const shelf = run(
      'playAudio',
      {
        args: { audioSource: 'kenney/impact/door-knock' },
        target: { kind: 'object', id: SCENE, type: null },
      },
      none,
      sounds,
    );
    expect(shelf.sent[0]).toMatchObject({
      object: SCENE,
      sound: 'kenney/impact/door-knock',
      duration: micros(0.75),
    });
    expect(() => run('playAudio', { args: { audioSource: 3 } }, none, sounds)).toThrow(StoryFault);
  });

  it('play audio: a part of the sound, at its own volume and with its fades (11.13)', () => {
    const none = () => {
      throw new Error('No questions expected.');
    };
    const play = (details: Record<string, number>, sound = 'sn1') =>
      run('playAudio', { args: { audioSource: sound }, details }, none, { sn1: 4 }).sent[0] as {
        duration: number;
        playFrom?: number;
        level?: readonly (readonly [number, number])[];
        missing?: true;
      };
    const seconds = (level?: readonly (readonly [number, number])[]) =>
      level?.map(([t, v]) => [t / 1_000_000, v]);
    // The block waits only for what it plays.
    const part = run(
      'playAudio',
      { args: { audioSource: 'sn1' }, details: { playFrom: 1, playTo: 3 } },
      none,
      { sn1: 4 },
    );
    expect(part.sent[0]).toMatchObject({ playFrom: micros(1), duration: micros(2) });
    expect(part.sent[0]).not.toHaveProperty('level');
    expect(part.waits).toEqual([{ kind: 'sleep', duration: micros(2) }]);
    // An end past the sound's is its end.
    expect(play({ playTo: 9 }).duration).toBe(micros(4));
    expect(play({ playTo: 9 })).not.toHaveProperty('playFrom');
    expect(seconds(play({ volume: 0.5 }).level)).toEqual([[0, 0.5]]);
    expect(seconds(play({ volume: 0.5, fadeIn: 1, fadeOut: 2, playFrom: 0.5 }).level)).toEqual([
      [0, 0],
      [1, 0.5],
      [1.5, 0.5],
      [3.5, 0],
    ]);
    // Together longer than the part: both shortened, 3 to 1.
    expect(seconds(play({ fadeIn: 6, fadeOut: 2 }).level)).toEqual([
      [0, 0],
      [3, 1],
      [4, 0],
    ]);
    // A fade too short to have a length is none: it doesn't leave the sound at 0 (S3).
    expect(seconds(play({ fadeIn: 1e-7, fadeOut: 1e-7, volume: 0.5 }).level)).toEqual([[0, 0.5]]);
    expect(play({ fadeIn: 1e-7 })).toEqual(play({}));
    // The usual values send just what a block without them does.
    expect(play({ volume: 1, fadeIn: 0, fadeOut: 0, playFrom: 0 })).toEqual(play({}));
    // Nothing left to play: silent and instant, and not missing.
    for (const details of [{ playFrom: 4 }, { playFrom: 3, playTo: 2 }] as Record<
      string,
      number
    >[]) {
      const nothing = play({ ...details, fadeIn: 1, volume: 0.2 });
      expect(nothing).toMatchObject({ duration: 0 });
      for (const key of ['missing', 'playFrom', 'level']) expect(nothing).not.toHaveProperty(key);
    }
    const bad: Record<string, number>[] = [
      { volume: 1.5 },
      { volume: -1 },
      { fadeIn: -1 },
      { fadeOut: Number.NaN },
      { playFrom: -0.1 },
      { playTo: 0 },
    ];
    for (const details of bad) {
      expect(() => play(details)).toThrow(StoryFault);
      expect(() => play(details, 'gone')).toThrow(StoryFault);
    }
  });

  it('play audio: a sound the film hasn’t got is missing, silent and instant', () => {
    const none = () => {
      throw new Error('No questions expected.');
    };
    const cases: (Readonly<Record<string, number>> | undefined)[] = [
      undefined,
      { sn1: 2 },
      { sn9: 0 },
      { sn9: Number.NaN },
    ];
    for (const sounds of cases) {
      const { sent, waits } = run('playAudio', { args: { audioSource: 'sn9' } }, none, sounds);
      expect(sent).toEqual([
        {
          object: 'cat',
          kind: 'sound',
          sound: 'sn9',
          missing: true,
          node: 'n1',
          duration: 0,
          style: 'beginAndEndGently',
        },
      ]);
      expect(waits).toEqual([]);
    }
    // Not a name from the object's own properties, either.
    expect(run('playAudio', { args: { audioSource: 'toString' } }, none, {}).sent[0]).toMatchObject(
      {
        missing: true,
      },
    );
  });

  it('play nothing where no sound was chosen, and a joint’s sound from its object', () => {
    const none = () => {
      throw new Error('asked the stage');
    };
    expect(run('playAudio', { args: { audioSource: null } }, none, { sn1: 4 })).toMatchObject({
      sent: [],
      waits: [],
    });
    const target = { kind: 'joint', object: 'cat', joint: 'head' } as const;
    const made = run('playAudio', { target, args: { audioSource: 'sn1' } }, none, { sn1: 4 });
    expect(made.sent).toMatchObject([{ object: 'cat', kind: 'sound', sound: 'sn1' }]);
  });

  it('say and think with Alice’s bubble, naming their block', () => {
    const { sent } = run('think', { args: { text: 'Hmm' } });
    expect(sent[0]).toMatchObject({
      kind: 'say',
      text: 'Hmm',
      bubble: 'think',
      node: 'n1',
      look: {
        position: 'automatic',
        textScale: 1,
        textStyle: 'plain',
        font: 'default',
        textColour: 'black',
        fillColour: 'white',
        outlineColour: 'white',
      },
    });
  });

  it('paint with a colour name or #rrggbb', () => {
    expect(run('setPaint', { args: { paint: choice('Color', 'red') } }).sent[0]).toMatchObject({
      paint: 'red',
    });
    expect(run('setPaint', { args: { paint: '#336699' } }).sent[0]).toMatchObject({
      paint: '#336699',
    });
  });

  it('take a paint off, front or back, with the original colours', () => {
    const original = { args: { paint: choice('ModelPaint', 'original') } };
    expect(run('setPaint', original).sent[0]).toMatchObject({ kind: 'paint', paint: null });
    expect(run('setBackPaint', original).sent[0]).toMatchObject({ kind: 'backPaint', paint: null });
  });

  it('ride on the scene again', () => {
    const { sent, waits } = run('setVehicle', { args: { vehicle: obj(SCENE) } });
    expect(sent[0]).toMatchObject({ kind: 'vehicle', vehicle: null, duration: 0 });
    expect(waits).toEqual([]);
  });

  it('send the scene’s and the camera’s blocks to them', () => {
    const sky = run('setAtmosphereColor', {
      target: obj(SCENE),
      args: { color: choice('Color', 'blue') },
    });
    expect(sky.sent[0]).toMatchObject({ object: SCENE, kind: 'atmosphere', colour: 'blue' });
    const light = run('setFromBelowLightColor', {
      target: obj(SCENE),
      args: { color: choice('Color', 'red') },
    });
    expect(light.sent[0]).toMatchObject({ kind: 'light', from: 'below', duration: micros(1) });
    const lens = run('setVerticalViewingAngle', { target: obj(CAMERA), args: { angle: 0.1 } });
    expect(lens.sent[0]).toMatchObject({
      object: CAMERA,
      kind: 'lens',
      verticalAngle: 0.1,
      duration: 0,
    });
    // fadeToBlack isn't here: it ends the scene in the runtime (spec 02, section 9, rule 8).
    expect(STORY_LIBRARY['fadeToBlack']).toBeUndefined();
  });

  it('walk, run, enter and leave a way, which the usual way leaves out (17 Dec 2026)', () => {
    const natural = (q: StageQuery): StageQueryResult => {
      expect(q.kind).toBe('naturalDuration');
      return { kind: 'naturalDuration', value: micros(2) } as StageQueryResult;
    };
    const walked = run(
      'walkTo',
      { args: { target: obj('tree') }, details: { way: choice('Way', 'sneaking') } },
      natural,
    );
    expect(walked.sent).toEqual([
      {
        object: 'cat',
        kind: 'walk',
        to: 'tree',
        gait: 'walk',
        way: 'sneaking',
        duration: micros(2),
        style: 'beginAndEndGently',
      },
    ]);
    const entered = run(
      'enterFrom',
      { args: { edge: choice('SceneEdge', 'left') }, details: { way: choice('Way', 'crawling') } },
      natural,
    );
    expect(entered.sent[0]).toMatchObject({ kind: 'enter', from: 'left', way: 'crawling' });
    const usual = run(
      'runTo',
      { args: { target: obj('tree') }, details: { way: choice('Way', 'usual') } },
      natural,
    );
    expect(usual.sent[0]).not.toHaveProperty('way');
    expect(
      run('exitTo', { args: { edge: choice('SceneEdge', 'right') } }, natural).sent[0],
    ).not.toHaveProperty('way');
  });

  it('do a move once at its own pace, or keep it going, repeating, for that long', () => {
    const asked: StageQuery[] = [];
    const natural = (q: StageQuery): StageQueryResult => {
      asked.push(q);
      return { kind: 'naturalDuration', value: micros(4.4) } as StageQueryResult;
    };
    const move = (m: string, keepGoingFor?: number) =>
      run(
        'doMove',
        {
          args: { move: choice('BodyMove', m) },
          details: keepGoingFor === undefined ? {} : { keepGoingFor },
        },
        natural,
      ).sent;
    expect(move('chop')).toEqual([
      {
        object: 'cat',
        kind: 'clip',
        clip: 'chop',
        duration: micros(4.4),
        style: 'beginAndEndGently',
      },
    ]);
    expect(asked).toEqual([
      {
        kind: 'naturalDuration',
        action: { object: 'cat', kind: 'clip', clip: 'chop' },
        at: micros(3),
      },
    ]);
    // Kept going: the loop half, repeating at its own pace, for the time given; no question asked.
    asked.length = 0;
    expect(move('chop', 10)).toEqual([
      {
        object: 'cat',
        kind: 'clip',
        clip: 'chopping',
        repeat: true,
        duration: micros(10),
        style: 'beginAndEndGently',
      },
    ]);
    expect(asked).toEqual([]);
    // A loop on its own plays one time through, or repeats; a once on its own stretches.
    expect(move('pushUps')[0]).toMatchObject({ clip: 'pushUps', duration: micros(4.4) });
    expect(move('pushUps')[0]).not.toHaveProperty('repeat');
    expect(move('fishingReel', 3)[0]).toMatchObject({ clip: 'fishingReel', repeat: true });
    expect(move('longJump', 3)[0]).toMatchObject({ clip: 'jumpLong', duration: micros(3) });
    expect(move('longJump', 3)[0]).not.toHaveProperty('repeat');
  });

  it('appear: turns fully visible at once, then plays the clip', () => {
    const { sent } = run(
      'doMove',
      { args: { move: choice('BodyMove', 'appearFromGround') } },
      () => ({ kind: 'naturalDuration', value: micros(1.5) }) as StageQueryResult,
    );
    expect(sent).toEqual([
      { object: 'cat', kind: 'opacity', to: 1, duration: 0, style: 'beginAndEndGently' },
      {
        object: 'cat',
        kind: 'clip',
        clip: 'appearFromGround',
        duration: micros(1.5),
        style: 'beginAndEndGently',
      },
    ]);
  });

  it('refuse a move that isn’t one, or kept going for no time', () => {
    expect(() => run('doMove', { args: { move: choice('BodyMove', 'fly') } })).toThrow(StoryFault);
    expect(() =>
      run('doMove', { args: { move: choice('BodyMove', 'chop') }, details: { keepGoingFor: 0 } }),
    ).toThrow(StoryFault);
  });

  it('make one puff at the stage’s own pace, from the object or a joint', () => {
    const asked: StageQuery[] = [];
    const natural = (q: StageQuery): StageQueryResult => {
      asked.push(q);
      return { kind: 'naturalDuration', value: micros(0.5) } as StageQueryResult;
    };
    const splash = { args: { effect: choice('ParticleEffect', 'splash') } };
    const puff = { kind: 'effect', effect: 'splash', size: 1, lingers: EFFECT_LINGERS.splash };
    const timed = { duration: micros(0.5), style: 'beginAndEndGently' };
    const { sent, waits } = run('makeEffect', splash, natural);
    expect(sent).toEqual([{ object: 'cat', ...puff, ...timed }]);
    expect(asked).toEqual([
      { kind: 'naturalDuration', action: { object: 'cat', ...puff }, at: micros(3) },
    ]);
    // The block ends with the puff, not with what drifts on after it.
    expect(waits.at(-1)).toEqual({ kind: 'sleep', duration: micros(0.5) });

    const hand: Value = { kind: 'joint', object: 'cat', joint: 'leftHand' };
    expect(run('makeEffect', { ...splash, target: hand }, natural).sent).toEqual([
      { object: 'cat', joint: 'leftHand', ...puff, ...timed },
    ]);
  });

  it('make a stream for as long as it’s kept going, in a size and colour', () => {
    const { sent } = run('makeEffect', {
      args: { effect: choice('ParticleEffect', 'smoke') },
      details: { keepGoingFor: 4, effectSize: 2, effectColor: choice('Color', 'green') },
    });
    expect(sent).toEqual([
      {
        object: 'cat',
        kind: 'effect',
        effect: 'smoke',
        size: 2,
        colour: 'green',
        repeat: true,
        lingers: EFFECT_LINGERS.smoke,
        duration: micros(4),
        style: 'beginAndEndGently',
      },
    ]);
  });

  it('go along a track over the time the stage says, at one speed (spec 24)', () => {
    const asked: StageQuery[] = [];
    const natural = (q: StageQuery): StageQueryResult => {
      asked.push(q);
      return { kind: 'naturalDuration', value: micros(12.5) };
    };
    const go = { object: 'cat', kind: 'goAlong', track: 'line' };
    const plain = { args: { track: obj('line') } };
    const { sent, waits } = run('goAlong', plain, natural);
    expect(sent).toEqual([{ ...go, duration: micros(12.5), style: 'beginAndEndAbruptly' }]);
    expect(asked).toEqual([{ kind: 'naturalDuration', action: go, at: micros(3) }]);
    expect(waits.at(-1)).toEqual({ kind: 'sleep', duration: micros(12.5) });

    // Its speed and the rest are in the question too, as they change the answer.
    const details = {
      speed: 3,
      laps: 2,
      trackDirection: choice('TrackDirection', 'backwards'),
      faceAlong: false,
      animationStyle: choice('AnimationStyle', 'beginGentlyAndEndAbruptly'),
    };
    const all = { ...go, speed: 3, laps: 2, backwards: true, faceAlong: false };
    expect(run('goAlong', { ...plain, details }, natural).sent).toEqual([
      { ...all, duration: micros(12.5), style: 'beginGentlyAndEndAbruptly' },
    ]);
    expect(asked[1]).toMatchObject({ action: all });
    // The usual values say no more than none.
    const usual = { trackDirection: choice('TrackDirection', 'forwards'), faceAlong: true };
    expect(run('goAlong', { ...plain, details: usual }, natural).sent).toEqual(sent);
    // Given how long it takes, it asks nothing.
    expect(run('goAlong', { ...plain, details: { duration: 4 } }).sent).toEqual([
      { ...go, duration: micros(4), style: 'beginAndEndAbruptly' },
    ]);
  });

  it('change the weather, half as heavy as it can be unless told', () => {
    const rain = { target: obj(SCENE), args: { weather: choice('Weather', 'rain') } };
    const sent = { object: SCENE, kind: 'weather', weather: 'rain', style: 'beginAndEndGently' };
    expect(run('setWeather', rain).sent).toEqual([
      { ...sent, heaviness: 0.5, duration: micros(1) },
    ]);
    expect(run('setWeather', { ...rain, details: { heaviness: 1, duration: 0 } }).sent).toEqual([
      { ...sent, heaviness: 1, duration: 0 },
    ]);
  });

  it('change how the film looks, on the camera (spec 21, section 6)', () => {
    const camera = { target: obj(CAMERA) };
    const sent = { object: CAMERA, duration: micros(1), style: 'beginAndEndGently' };
    expect(run('focusOn', { ...camera, args: { target: obj('dog') } }).sent).toEqual([
      { ...sent, kind: 'focus', target: 'dog', blur: 0.5 },
    ]);
    const nose: Value = { kind: 'joint', object: 'dog', joint: 'head' };
    expect(
      run('focusOn', { ...camera, args: { target: nose }, details: { blur: 1, duration: 0 } }).sent,
    ).toEqual([
      { ...sent, kind: 'focus', target: { object: 'dog', joint: 'head' }, blur: 1, duration: 0 },
    ]);
    expect(run('focusOnEverything', camera).sent).toEqual([
      { ...sent, kind: 'focus', target: null, blur: 0 },
    ]);
    const sepia = { ...camera, args: { look: choice('ColorLook', 'sepia') } };
    expect(run('setColorLook', sepia).sent).toEqual([
      { ...sent, kind: 'colourLook', look: 'sepia' },
    ]);
    for (const [name, kind] of [
      ['setDarkCorners', 'darkCorners'],
      ['setSunFlare', 'sunFlare'],
    ] as const)
      expect(run(name, { ...camera, args: { amount: 0.3 } }).sent).toEqual([
        { ...sent, kind, amount: 0.3 },
      ]);
  });

  it('change one value of a light, and leave the others to the stage (spec 21, section 5)', () => {
    const lamp = obj('lantern');
    const sent = { object: 'lantern', kind: 'lamp', style: 'beginAndEndGently' };
    expect(run('setBrightness', { target: lamp, args: { brightness: 0 } }).sent).toEqual([
      { ...sent, brightness: 0, duration: micros(1) },
    ]);
    const red = { target: lamp, args: { color: choice('Color', 'red') }, details: { duration: 3 } };
    expect(run('setColor', red).sent).toEqual([{ ...sent, colour: 'red', duration: micros(3) }]);
    expect(run('setReach', { target: lamp, args: { reach: 7.5 } }).sent).toEqual([
      { ...sent, reach: 7.5, duration: micros(1) },
    ]);
  });

  it('refuse a value out of range or of the wrong kind', () => {
    const smoke = { effect: choice('ParticleEffect', 'smoke') };
    const bad: [string, Partial<StoryCall>][] = [
      ['makeEffect', { args: { effect: choice('ParticleEffect', 'fire') } }],
      ['goAlong', {}],
      ['goAlong', { args: { track: obj('line') }, details: { speed: 0 } }],
      ['goAlong', { args: { track: obj('line') }, details: { laps: 0 } }],
      ['goAlong', { args: { track: obj('line') }, details: { duration: -1 } }],
      ['makeEffect', { args: smoke, details: { keepGoingFor: 0 } }],
      ['makeEffect', { args: smoke, details: { effectSize: 0 } }],
      ['makeEffect', { args: smoke, details: { effectColor: 'cheese' } }],
      ['setWeather', { args: { weather: choice('Weather', 'fog') } }],
      ['setWeather', { args: { weather: choice('Weather', 'rain') }, details: { heaviness: 2 } }],
      ['focusOn', { args: { target: obj(CAMERA) } }],
      ['focusOn', { args: { target: obj('dog') }, details: { blur: 1.1 } }],
      ['setColorLook', { args: { look: choice('ColorLook', 'neon') } }],
      ['setDarkCorners', { args: { amount: -0.1 } }],
      ['setSunFlare', { args: { amount: 2 } }],
      ['setOpacity', { args: { opacity: 2 } }],
      ['setBrightness', { args: { brightness: 1.5 } }],
      ['setReach', { args: { reach: 0 } }],
      ['setColor', { args: { color: 'reddish' } }],
      ['setAtmosphereColor', { target: obj(SCENE), args: { color: '#12345' } }],
      ['resize', { args: { factor: 0 } }],
      ['move', { args: { direction: choice('TurnDirection', 'left'), amount: 1 } }],
      ['move', { args: { direction: choice('MoveDirection', 'left'), amount: Number.NaN } }],
      ['turnToFace', { args: { target: 'dog' } }],
      ['say', { args: { text: 'Hi' }, details: { duration: -1 } }],
    ];
    for (const [name, call] of bad) expect(() => run(name, call), name).toThrow(StoryFault);
  });
});

describe('functions', () => {
  it('ask the stage at the current time and give back its answer', () => {
    const { value, waits } = run('getDistanceTo', { args: { other: obj('dog') } }, () => ({
      kind: 'distance',
      value: 4,
    }));
    expect(value).toBe(4);
    expect(waits).toEqual([
      { kind: 'ask', query: { kind: 'distance', from: 'cat', to: 'dog', at: micros(3) } },
    ]);
    // A joint too, at either end.
    const hand = { kind: 'joint', object: 'dog', joint: 'rightHand' } as const;
    const head = { kind: 'joint', object: 'cat', joint: 'head' } as const;
    const far = run('getDistanceTo', { target: head, args: { other: hand } }, () => ({
      kind: 'distance',
      value: 2,
    }));
    expect(far.value).toBe(2);
    expect(far.waits).toMatchObject([
      {
        query: {
          from: { object: 'cat', joint: 'head' },
          to: { object: 'dog', joint: 'rightHand' },
        },
      },
    ]);
  });

  it('give a model’s own paint as its original colours, and a colour by name where they can', () => {
    const look = (paint: string | null) => () =>
      ({ kind: 'look', value: { paint, opacity: 1, backPaint: null, text: null } }) as const;
    // So painting another thing with it leaves that in its own colours too, not white.
    expect(run('getPaint', {}, look(null)).value).toEqual(choice('ModelPaint', 'original'));
    expect(run('getPaint', {}, look('red')).value).toEqual(choice('Color', 'red'));
    expect(run('getPaint', {}, look('#ff0000')).value).toEqual(choice('Color', 'red'));
    expect(run('getPaint', {}, look('#123456')).value).toBe('#123456');
  });

  it('name the sky’s colour, and give the fog as 0 to 1', () => {
    const sky = () =>
      ({
        kind: 'sceneLook',
        value: { atmosphere: '#0000ff', fromAbove: '#ffffff', fromBelow: '#010203', fog: 0.3 },
      }) as const;
    const scene = { target: obj(SCENE) };
    expect(run('getAtmosphereColor', scene, sky).value).toEqual(choice('Color', 'blue'));
    expect(run('getFromBelowLightColor', scene, sky).value).toBe('#010203');
    expect(run('getFogDensity', scene, sky).value).toBe(0.3);
  });

  it('set the sky and lights to a colour with no name, as the questions give it', () => {
    const none = () => {
      throw new Error('asked the stage');
    };
    const args = { color: '#010203' };
    for (const name of ['setAtmosphereColor', 'setFromAboveLightColor', 'setFromBelowLightColor'])
      expect(run(name, { target: obj(SCENE), args }, none).sent[0], name).toMatchObject({
        colour: '#010203',
      });
    expect(run('setColor', { args }, none).sent[0]).toMatchObject({ colour: '#010203' });
    const smoke = { effect: choice('ParticleEffect', 'smoke') };
    const details = { keepGoingFor: 4, effectColor: '#010203' };
    const puff = run('makeEffect', { args: smoke, details }, none);
    expect(puff.sent[0]).toMatchObject({ colour: '#010203' });
  });

  it('give a light’s own values, its colour by name where they can', () => {
    const lamp = (colour: string) => () =>
      ({ kind: 'lamp', value: { brightness: 0.4, colour, reach: 6 } }) as const;
    expect(run('getBrightness', {}, lamp('#ff0000')).value).toBe(0.4);
    expect(run('getReach', {}, lamp('#ff0000')).value).toBe(6);
    expect(run('getColor', {}, lamp('#ff0000')).value).toEqual(choice('Color', 'red'));
    // A flame's colour, from Backstage, has no name.
    expect(run('getColor', {}, lamp('#ffb066')).value).toBe('#ffb066');
    expect(run('getReach', {}, lamp('#ff0000')).waits).toEqual([
      { kind: 'ask', query: { kind: 'lamp', object: 'cat', at: micros(3) } },
    ]);
  });

  it('give the scene as the vehicle of something riding on nothing', () => {
    const { value } = run('getVehicle', {}, () => ({ kind: 'vehicle', value: null }));
    expect(value).toEqual(obj(SCENE));
  });

  it('tell whether one thing faces another', () => {
    const where = (dogZ: number) => (q: StageQuery) =>
      ({
        kind: 'drawn',
        value: {
          ...at(0, 0, q.kind === 'drawn' && q.object === 'dog' ? dogZ : 0),
          axes: at(0, 0, 0).rotation,
        },
      }) as const;
    expect(run('isFacing', { args: { other: obj('dog') } }, where(3)).value).toBe(true);
    expect(run('isFacing', { args: { other: obj('dog') } }, where(-3)).value).toBe(false);
    const head = { kind: 'joint', object: 'cat', joint: 'head' } as const;
    const facing = run('isFacing', { target: head, args: { other: obj('dog') } }, where(3));
    expect(facing.value).toBe(true);
    expect(facing.waits[0]).toMatchObject({ query: { object: { object: 'cat', joint: 'head' } } });
  });

  it('measure above and to the left by the gap between their boxes', () => {
    // Both are a metre cube standing on its origin; the cat is 3 m up and 2 m to the left.
    const answer = (q: StageQuery): StageQueryResult => {
      if (q.kind === 'size')
        return { kind: 'size', value: { x: 1, y: 1, z: 1 }, centre: { x: 0, y: 0.5, z: 0 } };
      if (q.kind !== 'transform') throw new Error(q.kind);
      return { kind: 'transform', value: q.object === 'cat' ? at(2, 3, 0) : at(0, 0, 0) };
    };
    const other = { args: { other: obj('dog') } };
    expect(run('getDistanceAbove', other, answer).value).toBeCloseTo(2, 6);
    expect(run('isBelow', other, answer).value).toBe(false);
    expect(run('getDistanceToTheLeftOf', other, answer).value).toBeCloseTo(1, 6);
    expect(run('isToTheRightOf', other, answer).value).toBe(false);
    expect(run('getDistanceInFrontOf', other, answer).value).toBe(-1);
  });

  it('measure from where a box sits about its origin, turned with it', () => {
    // The dog is a metre cube standing on its origin. The cat's is 20 cm across, 3 m up, and its
    // middle is 0.5 m along the cat's own X.
    const measured = (rotation: Quat) => {
      const answer = (q: StageQuery): StageQueryResult => {
        if (q.kind !== 'size' && q.kind !== 'transform') throw new Error(q.kind);
        const cat = q.object === 'cat';
        if (q.kind === 'size')
          return cat
            ? { kind: 'size', value: { x: 0.2, y: 0.2, z: 0.2 }, centre: { x: 0.5, y: 0, z: 0 } }
            : { kind: 'size', value: { x: 1, y: 1, z: 1 }, centre: { x: 0, y: 0.5, z: 0 } };
        const place = cat ? at(0, 3, 0) : at(0, 0, 0);
        return { kind: 'transform', value: cat ? { ...place, rotation } : place };
      };
      return run('getDistanceAbove', { args: { other: obj('dog') } }, answer).value;
    };
    expect(measured({ x: 0, y: 0, z: 0, w: 1 })).toBeCloseTo(1.9, 6);
    // Rolled a quarter turn, its own X is up.
    const quarter = Math.SQRT1_2;
    expect(measured({ x: 0, y: 0, z: quarter, w: quarter })).toBeCloseTo(2.4, 6);
  });
});
