import { nodeId } from '@storystage/ast';
import type { PlaybackEvent } from '@storystage/playback';
import { exampleProduction, type SceneId } from '@storystage/production';
import { micros, type StageCommand } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { NO_TIMINGS, TimingRecorder, timingOf, withTiming, type RunTiming } from './runTiming.ts';

const s1 = 's1' as SceneId;
const speak = nodeId('speak1');
const knock = nodeId('play1');
const bell = nodeId('play2');
const walk = nodeId('walk1');

let seq = 0;
const cmd = (start: number, duration: number, rest: object): StageCommand =>
  ({
    seq: seq++,
    start: micros(start),
    duration: micros(duration),
    style: 'beginAndEndGently',
    ...rest,
  }) as StageCommand;

const ran = (...blocks: [ReturnType<typeof nodeId>, number][]): PlaybackEvent => ({
  kind: 'ran',
  scene: s1,
  blocks: blocks.map(([node, at]) => ({ node, at: micros(at) })),
});
const commands = (...list: StageCommand[]): PlaybackEvent => ({
  kind: 'commands',
  scene: s1,
  commands: list,
});

const recorder = () =>
  new TimingRecorder(s1, [{ node: speak, scene: s1, object: 'cat', text: 'Hello there' }]);

describe('withTiming and timingOf', () => {
  const p = exampleProduction();
  const scene = p.manifest.runningOrder[0]!.scene;
  const whole: RunTiming = { whole: true, length: 4, sounds: [] };

  it('keeps a whole run only, and says when the code or set-up has changed since', () => {
    expect(withTiming(NO_TIMINGS, p, scene, { ...whole, whole: false })).toBe(NO_TIMINGS);
    expect(withTiming(NO_TIMINGS, p, scene, null)).toBe(NO_TIMINGS);
    const kept = withTiming(NO_TIMINGS, p, scene, whole);
    expect(withTiming(kept, p, scene, whole)).toBe(kept);
    expect(timingOf(kept, p, scene)).toEqual({ timing: whole, changed: false });
    expect(timingOf(kept, p, p.manifest.runningOrder[1]!.scene)).toBeNull();
    const coded = { ...p, program: { ...p.program } };
    expect(timingOf(kept, coded, scene)?.changed).toBe(true);
    const moved = {
      ...p,
      scenes: p.scenes.map((s) => (s.id === scene ? { ...s, setup: { ...s.setup } } : s)),
    };
    expect(timingOf(kept, moved, scene)?.changed).toBe(true);
    // Music placed in the scene isn't a change to its timing.
    const scored = {
      ...p,
      scenes: p.scenes.map((s) => (s.id === scene ? { ...s, music: [] } : s)),
    };
    expect(timingOf(kept, scored, scene)?.changed).toBe(false);
  });
});

describe('TimingRecorder', () => {
  it('times each speak line and sound by its block, and the scene to its last command', () => {
    const r = recorder();
    r.hear({ kind: 'scene', scene: s1, transition: null, at: micros(0), variables: {} });
    r.hear(ran([walk, 0], [speak, 0.5]));
    r.hear(
      commands(
        cmd(0, 3, { object: 'cat', kind: 'move', to: { x: 1, y: 0, z: 0 } }),
        cmd(0.5, 1.2, { object: 'cat', kind: 'say', text: 'Hello there', bubble: 'caption' }),
      ),
    );
    // Two sounds at once, in a do together: each names its own block.
    r.hear(ran([knock, 2], [bell, 2]));
    r.hear(
      commands(
        cmd(2, 0.75, { object: 'dog', kind: 'sound', sound: 'kenney/knock', node: knock }),
        cmd(2, 0, { object: 'cat', kind: 'sound', sound: 'sn9', missing: true, node: bell }),
      ),
    );
    expect(r.timing).toEqual({
      whole: false,
      length: 3,
      sounds: [
        { node: speak, kind: 'speech', start: 0.5, length: 1.2, text: 'Hello there' },
        { node: knock, kind: 'sound', start: 2, length: 0.75, ref: 'kenney/knock' },
        { node: bell, kind: 'sound', start: 2, length: 0, ref: 'sn9', missing: true },
      ],
    });
  });

  it('says how long the scene’s own blocks took, and when each first started (0097, 10.11)', () => {
    const r = new TimingRecorder(s1, [], true);
    r.hear({ kind: 'scene', scene: s1, transition: null, at: micros(10), variables: {} });
    r.hear(ran([walk, 10], [knock, 12], [walk, 13]));
    r.hear(commands(cmd(0, 7, { object: 'cat', kind: 'move', to: { x: 1, y: 0, z: 0 } })));
    expect(r.timing.played).toBeUndefined();
    r.hear({ kind: 'finished', scene: s1, at: micros(14) });
    expect(r.hear({ kind: 'own', scene: s1, at: micros(17) })).toBe(true);
    // A click a minute later isn't the scene's own time.
    r.hear(ran([bell, 70]));
    r.hear(commands(cmd(60, 2, { object: 'cat', kind: 'say', text: 'Ow', bubble: 'say' })));
    expect(r.timing.played).toEqual({
      scene: {
        scene: s1,
        transition: null,
        start: 0,
        length: micros(62),
        own: micros(7),
        waits: true,
      },
      blocks: [
        { scene: s1, node: walk, at: 0 },
        { scene: s1, node: knock, at: micros(2) },
        { scene: s1, node: bell, at: micros(60) },
      ],
    });
  });

  it('has none if the viewer clicked first, unless nothing in the scene waits for that', () => {
    for (const waits of [true, false]) {
      const r = new TimingRecorder(s1, [], waits);
      r.hear({ kind: 'own', scene: s1, at: micros(7) });
      expect(r.timing.played).toBeDefined();
      // The script has finished, and its last line is still being said.
      r.hear({ kind: 'viewer', scene: s1, at: micros(3) });
      expect(r.timing.played === undefined).toBe(waits);
    }
  });

  it('takes the sooner time when a block then changes the scene, and none from an error', () => {
    const r = new TimingRecorder(s1, [], true);
    r.hear({ kind: 'own', scene: s1, at: micros(7) });
    r.hear({ kind: 'own', scene: s1, at: micros(3) });
    expect(r.timing.played?.scene.own).toBe(micros(3));
    r.hear({ kind: 'fault', code: 'tooManyScenes', message: 'Stopped.' });
    expect(r.timing.played).toBeUndefined();
  });

  it('is whole when the scene ends or goes on to the next, not when stopped or at an error', () => {
    const ended = recorder();
    expect(ended.hear({ kind: 'finished', scene: s1, at: micros(4) })).toBe(true);
    expect(ended.timing.length).toBe(4);
    ended.hear({ kind: 'ended', stopped: false });
    expect(ended.timing.whole).toBe(true);

    const next = recorder();
    next.hear({ kind: 'next', heading: 'Scene 2' } as PlaybackEvent);
    expect(next.timing.whole).toBe(true);

    const stopped = recorder();
    expect(stopped.hear({ kind: 'ended', stopped: true })).toBe(false);
    expect(stopped.timing.whole).toBe(false);

    const failed = recorder();
    failed.hear({ kind: 'fault', message: 'Too many scenes' } as PlaybackEvent);
    failed.hear({ kind: 'ended', stopped: false });
    expect(failed.timing.whole).toBe(false);
  });

  it('ends where the scene changes, cutting what was still playing (S3’s review)', () => {
    const r = recorder();
    // A 5 s move and a speak line in a do together with the change, which comes at 1 s.
    r.hear(ran([walk, 0], [speak, 0]));
    r.hear(
      commands(
        cmd(0, 5, { object: 'cat', kind: 'move', to: { x: 1, y: 0, z: 0 } }),
        cmd(0, 3, { object: 'cat', kind: 'say', text: 'Hello there', bubble: 'caption' }),
      ),
    );
    r.hear(ran([nodeId('change1'), 1], [knock, 1]));
    // A sound in a do together with the change starts as the scene ends: it isn't heard.
    r.hear(commands(cmd(1, 0.75, { object: 'dog', kind: 'sound', sound: 'sn1', node: knock })));
    r.hear({ kind: 'next', heading: 'Scene 2' } as PlaybackEvent);
    expect(r.timing).toEqual({
      whole: true,
      length: 1,
      sounds: [{ node: speak, kind: 'speech', start: 0, length: 1, text: 'Hello there' }],
    });
  });

  it('is whole when a scene waiting for the viewer is stopped after it has done everything', () => {
    const r = recorder();
    r.hear(commands(cmd(0, 2, { object: 'cat', kind: 'move', to: { x: 1, y: 0, z: 0 } })));
    // Stopped before its script finishes: not whole.
    expect(r.stopped(micros(5))).toBe(false);
    r.hear({ kind: 'finished', scene: s1, at: micros(1) });
    // Still moving: not whole either.
    expect(r.stopped(micros(1.5))).toBe(false);
    expect(r.stopped(micros(2))).toBe(true);
    expect(r.timing).toEqual({ whole: true, length: 2, sounds: [] });
    expect(r.stopped(micros(9))).toBe(false);

    const failed = recorder();
    failed.hear({ kind: 'finished', scene: s1, at: micros(1) });
    failed.hear({ kind: 'fault', message: 'Too many scenes' } as PlaybackEvent);
    expect(failed.stopped(micros(5))).toBe(false);
  });

  it('times the scene to a puff still drifting, as the player ends it (spec 21, 4.1)', () => {
    // A puff of smoke (0.5 s, drifting 2 s more), then a shorter action: the scene is 2.5 s.
    const puff = { object: 'cat', kind: 'effect', effect: 'smoke', size: 1, lingers: micros(2) };
    const r = recorder();
    r.hear(commands(cmd(0, 0.5, puff), cmd(0.5, 0.5, { object: 'cat', kind: 'turn', by: 90 })));
    r.hear({ kind: 'finished', scene: s1, at: micros(1) });
    expect(r.timing.length).toBe(2.5);

    // Waiting for the viewer: stopped while the puff drifts isn't whole; after it, it is.
    const waiting = recorder();
    waiting.hear(commands(cmd(0, 0.5, puff)));
    waiting.hear({ kind: 'finished', scene: s1, at: micros(0.5) });
    expect(waiting.stopped(micros(1.5))).toBe(false);
    expect(waiting.stopped(micros(2.5))).toBe(true);
    expect(waiting.timing).toEqual({ whole: true, length: 2.5, sounds: [] });
  });

  it('pairs two speak lines on one speaker at once by the block each caption names', () => {
    const other = nodeId('speak2');
    const r = new TimingRecorder(s1, [
      { node: speak, scene: s1, object: 'cat', text: 'One' },
      { node: other, scene: s1, object: 'cat', text: 'Two' },
    ]);
    r.hear(ran([speak, 0], [other, 0]));
    // The second block's caption comes first: each still goes to its own block.
    r.hear(
      commands(
        cmd(0, 2, { object: 'cat', kind: 'say', text: 'Two', bubble: 'caption', node: other }),
        cmd(0, 1, { object: 'cat', kind: 'say', text: 'One', bubble: 'caption', node: speak }),
      ),
    );
    expect(r.timing.sounds.map((s) => [s.node, s.text])).toEqual([
      [other, 'Two'],
      [speak, 'One'],
    ]);
  });

  it('leaves out a caption with no speak line, and another scene’s events', () => {
    const r = recorder();
    r.hear(commands(cmd(1, 1, { object: 'cat', kind: 'say', text: 'Hi', bubble: 'caption' })));
    r.hear({
      kind: 'commands',
      scene: 's2' as SceneId,
      commands: [cmd(0, 9, { object: 'cat', kind: 'sound', sound: 'sn1', node: knock })],
    });
    expect(r.timing.sounds).toEqual([]);
    expect(r.timing.length).toBe(2);
  });
});
