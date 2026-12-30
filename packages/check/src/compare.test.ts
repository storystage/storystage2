import { nodeId } from '@storystage/ast';
import {
  frameId,
  lineId,
  sceneId,
  type Frame,
  type PlacedSketch,
  type ScriptLine,
} from '@storystage/production';
import {
  IDENTITY,
  micros,
  type BackstageId,
  type Quat,
  type StandIn,
  type Transform,
} from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { compareFrame, type FrameRun, type Seen } from './compare.ts';

const S = sceneId('s2');
const LENS = 0.5 / (2 * Math.PI);
const OWL = 'class/Flyer/owl' as BackstageId;
const FOX = 'class/Quadruped/fox' as BackstageId;
const aboutY = (turns: number): Quat => ({
  x: 0,
  y: Math.sin(turns * Math.PI),
  z: 0,
  w: Math.cos(turns * Math.PI),
});
const FACING_CAMERA = aboutY(0.5);
const at = (x: number, z: number, rotation: Quat = FACING_CAMERA): Transform => ({
  ...IDENTITY,
  position: { x, y: 0, z },
  rotation,
});
/** The camera at eye height, looking along +Z: +X is the picture's left. */
const CAMERA: Transform = { ...IDENTITY, position: { x: 0, y: 1, z: 0 } };

const sketch = (
  id: string,
  item: BackstageId | StandIn,
  x: number,
  facing: PlacedSketch['facing'] = 'front',
): PlacedSketch => ({
  id,
  item,
  facing,
  pose: null,
  x,
  y: 0.6,
  scale: 1,
  flipped: false,
  layer: 0,
});

const frame = (over: Partial<Frame> = {}): Frame => ({
  id: frameId('f21'),
  scene: S,
  order: 0,
  caption: 'Owl meets Fox',
  shot: 'twoShot',
  lengthSeconds: 3,
  // The owl on the left of the sketch, the fox on the right.
  sketches: [sketch('k1', OWL, 0.25), sketch('k2', FOX, 0.75)],
  links: [nodeId('blockA')],
  ...over,
});

const seen = (
  object: string,
  model: BackstageId | StandIn,
  transform: Transform,
  over: Partial<Seen> = {},
): Seen => ({
  object,
  name: object === 'owl' ? 'Owl' : 'Fox',
  model,
  transform,
  height: 1,
  showing: true,
  seenDuring: true,
  ...over,
});

const line = (id: string, text: string, pinned: string | null = 'f21'): ScriptLine => ({
  id: lineId(id),
  scene: S,
  kind: 'dialogue',
  character: 'OWL',
  text,
  pinnedFrame: pinned === null ? null : frameId(pinned),
});

/** A frame that matches its storyboard: the owl on the left, the fox on the right, both facing us. */
function matching(over: Partial<FrameRun> = {}): FrameRun {
  return {
    frame: frame(),
    sceneNumber: 2,
    frameNumber: '2.1',
    span: { start: micros(10), end: micros(13) },
    camera: CAMERA,
    lens: LENS,
    // +X is the picture's left: the owl at x = 1, the fox at x = -1, 6 m ahead.
    characters: [seen('owl', OWL, at(1, 6)), seen('fox', FOX, at(-1, 6))],
    script: [line('l1', 'Here is the key.')],
    said: [{ text: 'Here is the key.', start: micros(11) }],
    spoken: [],
    lines: new Map(),
    otherFrames: [],
    error: null,
    missing: [],
    silent: [],
    cast: [OWL, FOX],
    ...over,
  };
}

const flags = (run: FrameRun) => compareFrame(run).filter((i) => i.outcome === 'flag');

describe('compareFrame', () => {
  it('gives no flags on a frame that matches its storyboard', () => {
    expect(flags(matching())).toEqual([]);
    const words = compareFrame(matching()).map((i) => i.words);
    expect(words).toContain('Owl is on screen');
    expect(words).toContain('Owl is on the left, as in your sketch');
    expect(words).toContain('Line 2.1 is said');
    expect(words).toContain('This frame lasts about 3 seconds, as planned');
  });

  describe('several objects of one model (S3, 26 Dec)', () => {
    const TREE = 'class/Prop/fir-tree' as BackstageId;
    const tree = (n: number, x: number, over: Partial<Seen> = {}) =>
      seen(`tree${n}`, TREE, at(x, 6), { name: `Tree ${n}`, ...over });
    /** Sketches of trees at these places across the picture, and these trees in the scene. */
    const trees = (sketches: readonly number[], characters: readonly Seen[]) =>
      matching({
        frame: frame({ sketches: sketches.map((x, i) => sketch(`t${i + 1}`, TREE, x)) }),
        characters,
        cast: [TREE],
      });
    const words = (run: FrameRun) => compareFrame(run).map((i) => i.words);

    it("doesn't pair a sketch with one that's off screen, or hidden, while another is on", () => {
      // Off the picture's left, and hidden in its middle: both were paired first, left to right.
      const off = tree(1, 30, { seenDuring: false });
      const hidden = tree(2, 0, { showing: false, seenDuring: false });
      const run = trees([0.25, 0.75], [off, hidden, tree(3, 1), tree(4, -1)]);
      expect(flags(run)).toEqual([]);
      expect(words(run)).toContain('Tree 3 is on the left, as in your sketch');
      expect(words(run)).toContain('Tree 4 is on the right, as in your sketch');
    });

    it('pairs a sketch with the nearest across the picture, and notes the others', () => {
      const run = trees([0.75], [tree(1, 1.5), tree(2, 0), tree(3, -1)]);
      expect(flags(run)).toEqual([]);
      expect(words(run)).toContain('Tree 3 is on the right, as in your sketch');
      expect(words(run)).toContain('Tree 1 is on screen, but not in your sketch');
    });

    it('still flags one on the wrong side', () => {
      expect(flags(trees([0.25, 0.75], [tree(1, 1), tree(2, 1.9)])).map((i) => i.words)).toEqual([
        'Tree 1 ends on the left; your sketch has it on the right',
      ]);
    });

    it('still flags two swapped over, where their sketches tell them apart', () => {
      // The left one is sketched facing us and the right one from behind; in the film it's the
      // other way about.
      const run = trees(
        [0.25, 0.75],
        [tree(1, -1), tree(2, 1, { transform: at(1, 6, IDENTITY.rotation) })],
      );
      const [left, right] = run.frame.sketches;
      const swapped = {
        ...run,
        frame: { ...run.frame, sketches: [left!, { ...right!, facing: 'back' as const }] },
      };
      expect(flags(swapped).map((i) => i.words)).toEqual([
        'Tree 2 faces away; your sketch has it facing the camera',
        'Tree 1 faces the camera; your sketch has it facing away',
      ]);
    });

    it("leaves the furthest sketch without one, when there aren't enough on screen", () => {
      const run = trees([0.25, 0.75], [tree(1, -1), tree(2, 30, { seenDuring: false })]);
      expect(flags(run)).toMatchObject([
        { words: 'Tree 2 isn’t on screen at the end of this frame', sketch: 't1' },
      ]);
    });

    it("gives the model's name when it can't tell which one is missing", () => {
      const gone = { seenDuring: false };
      const run = trees([0.25, 0.75], [tree(1, -1), tree(2, 30, gone), tree(3, -30, gone)]);
      expect(flags(run).map((i) => i.words)).toEqual([
        'Fir tree isn’t on screen at the end of this frame',
      ]);
    });

    it('says which one walked off, when only one did', () => {
      const run = trees(
        [0.25, 0.75],
        [tree(1, -1), tree(2, 30), tree(3, -30, { seenDuring: false })],
      );
      expect(flags(run).map((i) => i.words)).toEqual(['Tree 2 walks off camera during this frame']);
    });
  });

  it("doesn't say something walks off when it never moved, or was hidden (S3, 26 Dec)", () => {
    const gone = (over: Partial<Seen>, x = -20) =>
      flags(
        matching({ characters: [seen('owl', OWL, at(1, 6)), seen('fox', FOX, at(x, 6), over)] }),
      );
    // The camera turned away from it.
    expect(gone({ still: true })).toMatchObject([
      { kind: 'onScreen', words: 'Fox isn’t on screen at the end of this frame' },
    ]);
    // It faded out where it was.
    expect(gone({ showing: false }, -1)).toMatchObject([
      { kind: 'onScreen', words: 'Fox isn’t on screen at the end of this frame' },
    ]);
  });

  describe('a wide shot (S3, 26 Dec)', () => {
    const wide = (characters: readonly Seen[]) =>
      compareFrame(matching({ frame: frame({ shot: 'wide' }), characters })).filter(
        (i) => i.kind === 'shot',
      );

    it('goes by people and animals, not buildings', () => {
      const tower = seen('owl', OWL, at(1, 6), { height: 5, thing: true });
      expect(wide([tower, seen('fox', FOX, at(-1, 6))])).toMatchObject([{ outcome: 'passed' }]);
      expect(wide([tower, seen('fox', FOX, at(-1, 6), { height: 5 })])).toMatchObject([
        { outcome: 'flag', words: 'The wide shot is too close to Fox' },
      ]);
    });

    it("isn't judged with nobody in it", () => {
      expect(wide([seen('owl', OWL, at(1, 6), { height: 5, thing: true })])).toEqual([]);
    });
  });

  it('flags a missing character', () => {
    const run = matching({ characters: [seen('owl', OWL, at(1, 6))] });
    expect(flags(run).map((i) => i.words)).toEqual([
      'Fox isn’t on screen at the end of this frame',
    ]);
  });

  it('flags a character that walks off camera during the frame', () => {
    const run = matching({
      characters: [seen('owl', OWL, at(1, 6)), seen('fox', FOX, at(-20, 6), { seenDuring: true })],
    });
    expect(flags(run)).toMatchObject([
      { kind: 'offCamera', words: 'Fox walks off camera during this frame', sketch: 'k2' },
    ]);
  });

  it("counts a character that isn't showing as not on screen", () => {
    const run = matching({
      characters: [
        seen('owl', OWL, at(1, 6)),
        seen('fox', FOX, at(-1, 6), { showing: false, seenDuring: false }),
      ],
    });
    expect(flags(run).map((i) => i.kind)).toEqual(['onScreen']);
  });

  it('flags a mirrored position, and the swapped order', () => {
    const run = matching({ characters: [seen('owl', OWL, at(-1, 6)), seen('fox', FOX, at(1, 6))] });
    expect(flags(run).map((i) => i.words)).toEqual([
      'Owl ends on the right; your sketch has it on the left',
      'Fox ends on the left; your sketch has it on the right',
      'Owl and Fox are the other way round from your sketch',
    ]);
  });

  it("doesn't flag a character near the middle, or two close together", () => {
    const run = matching({
      characters: [seen('owl', OWL, at(0.1, 6)), seen('fox', FOX, at(-0.1, 6))],
    });
    expect(flags(run)).toEqual([]);
  });

  it('flags facing away when the sketch faces the camera, but not a small turn', () => {
    const away = matching({
      characters: [seen('owl', OWL, at(1, 6, aboutY(0))), seen('fox', FOX, at(-1, 6))],
    });
    expect(flags(away).map((i) => i.words)).toEqual([
      'Owl faces away; your sketch has it facing the camera',
    ]);
    const slight = matching({
      characters: [seen('owl', OWL, at(1, 6, aboutY(0.5 + 0.1))), seen('fox', FOX, at(-1, 6))],
    });
    expect(flags(slight)).toEqual([]);
  });

  it('counts a close-up’s character on screen by its head, though its middle is below (S1)', () => {
    const run = matching({
      frame: frame({ shot: 'closeUp', sketches: [sketch('k1', OWL, 0.5)] }),
      // A metre tall and a metre away, with the camera at head height: head and shoulders.
      characters: [seen('owl', OWL, at(0, 1))],
    });
    expect(flags(run)).toEqual([]);
    expect(compareFrame(run).map((i) => i.words)).toContain('Owl is on screen');
  });

  it('flags a close-up that does not fill the picture with its character', () => {
    const run = matching({
      frame: frame({ shot: 'closeUp', sketches: [sketch('k1', OWL, 0.5)] }),
      characters: [seen('owl', OWL, at(0, 6))],
    });
    expect(flags(run).map((i) => i.words)).toEqual([
      'The close-up doesn’t fill the picture with Owl',
    ]);
    const close = matching({
      frame: frame({ shot: 'closeUp', sketches: [sketch('k1', OWL, 0.5)] }),
      // 2 m tall, so its middle is at the camera's height and it fills the picture.
      characters: [seen('owl', OWL, at(0, 1.2), { height: 2 })],
    });
    expect(flags(close)).toEqual([]);
  });

  it('flags an unsaid line, and notes one said in another frame', () => {
    expect(flags(matching({ said: [] })).map((i) => i.words)).toEqual(['Line 2.1 is never said']);
    const later = compareFrame(
      matching({
        said: [{ text: 'Here is the key!', start: micros(15) }],
        otherFrames: [{ frameNumber: '2.2', span: { start: micros(13), end: micros(18) } }],
      }),
    );
    expect(later.filter((i) => i.outcome !== 'passed').map((i) => [i.outcome, i.words])).toEqual([
      ['note', 'Line 2.1 is said in frame 2.2'],
    ]);
  });

  it('flags a frame twice its planned length, but not one a little over', () => {
    const twice = matching({ span: { start: micros(10), end: micros(16) } });
    expect(flags(twice).map((i) => i.words)).toEqual(['This frame lasts 6 seconds; you planned 3']);
    const over = matching({ span: { start: micros(10), end: micros(14) } });
    expect(flags(over)).toEqual([]);
  });

  it('flags an error in the frame with its own words, at its block', () => {
    const run = matching({
      error: {
        at: micros(12),
        node: nodeId('badbad'),
        words: 'This block got something it can’t use.',
      },
    });
    expect(flags(run)).toMatchObject([
      { kind: 'problem', words: 'This block got something it can’t use.', node: 'badbad' },
    ]);
  });

  it('notes a model this device could not find', () => {
    const run = matching({ missing: [{ kind: 'model', object: 'owl' as never, model: OWL }] });
    expect(
      compareFrame(run)
        .filter((i) => i.outcome === 'note')
        .map((i) => i.words),
    ).toEqual(['owl can’t be found on this device, so it shows as an outline']);
  });

  it("notes the joints a model hasn't got, each object once (S3's #542)", () => {
    const run = matching({
      missing: [
        { kind: 'joint', object: 'owl' as never, joint: 'tailFan' as never },
        { kind: 'joint', object: 'owl' as never, joint: 'crest' as never },
        { kind: 'joint', object: 'pip' as never, joint: 'tailFan' as never },
      ],
    });
    const notes = compareFrame(run).filter((i) => i.outcome === 'note');
    expect(notes.map((i) => i.words)).toEqual([
      'owl has no joints called tailFan and crest, so those parts of its pose aren’t shown',
      'pip has no joint called tailFan, so that part of its pose isn’t shown',
    ]);
    expect(notes.map((i) => i.id)).toEqual(['missingJoints:owl', 'missingJoints:pip']);
  });

  it('notes a sound the film hasn’t got where it plays, at its block (decision 0076)', () => {
    const run = matching({
      missing: [{ kind: 'sound', sound: 'sn9' }],
      silent: [
        // In this frame (10 s to 13 s), twice from one block in a loop, and once from another.
        { node: nodeId('playa1'), sound: 'sn9', start: micros(10) },
        { node: nodeId('playa1'), sound: 'sn9', start: micros(11) },
        { node: nodeId('playb1'), sound: 'kenney/impact/door-knock', start: micros(12.5) },
        // In the next frame.
        { node: nodeId('playc1'), sound: 'sn9', start: micros(13) },
      ],
    });
    const notes = compareFrame(run).filter((i) => i.kind === 'missing');
    expect(notes).toEqual([
      {
        id: 'silentSound:playa1',
        kind: 'missing',
        outcome: 'note',
        words: 'A sound played here isn’t in this film, so it’s silent',
        node: 'playa1',
      },
      {
        id: 'silentSound:playb1',
        kind: 'missing',
        outcome: 'note',
        words: 'A sound played here isn’t in this film, so it’s silent',
        node: 'playb1',
      },
    ]);
  });

  it('gives each item a stable id, unique in the frame', () => {
    const ids = compareFrame(matching()).map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('onScreen:k1');
    expect(ids).toContain('line:l1');
  });
});

describe('stand-ins with the same label (format 1.21.0)', () => {
  it('are told apart by their shape, as an Alice world may have its own "Ball"', () => {
    const own: StandIn = { standIn: 'Ball' };
    const ball: StandIn = { standIn: 'Ball', shape: 'ball' };
    // Sketched one each side, and standing so. Taken for the same thing, crossing them over would
    // still have matched.
    const run = (first: number, second: number) =>
      matching({
        frame: frame({ sketches: [sketch('k1', own, 0.25), sketch('k2', ball, 0.75)] }),
        characters: [
          seen('own', own, at(first, 6), { name: 'Own' }),
          seen('ball', ball, at(second, 6), { name: 'Ball', thing: true }),
        ],
        cast: [own, ball],
      });
    expect(flags(run(1, -1))).toEqual([]);
    expect(flags(run(-1, 1)).length).toBeGreaterThan(0);
  });
});
