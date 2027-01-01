import { describe, expect, it } from 'vitest';
import {
  STAND_IN_SHAPES,
  STARTING_SIZE,
  TEXT_MODEL_LENGTH,
  classOfShape,
  shapeOf,
} from '@storystage/story-api';
import { exampleProduction } from './example.ts';
import {
  checkFrameShape,
  checkManifestShape,
  checkSceneShape,
  checkStoryboardShape,
} from './validate.ts';

const p = exampleProduction();
/** As it comes out of a file: plain JSON, no `undefined` fields. */
const json = <T>(v: T): T => JSON.parse(JSON.stringify(v));

describe('the shape checks', () => {
  it('pass every part of the example production', () => {
    expect(checkManifestShape(json(p.manifest))).toEqual([]);
    for (const s of p.scenes) expect(checkSceneShape(json(s), `scenes/${s.id}.json`)).toEqual([]);
    expect(checkStoryboardShape(json(p.storyboard))).toEqual([]);
    for (const f of p.frames) expect(checkFrameShape(json(f), `frames/${f.id}.json`)).toEqual([]);
  });

  it('name the file and the path of each problem', () => {
    const frame = { ...json(p.frames[0]!), lengthSeconds: -1 };
    expect(checkFrameShape(frame, 'frames/f1.json')).toEqual([
      'frames/f1.json: lengthSeconds: should be a number from 0',
    ]);
  });

  it("refuse fields this version doesn't know, unless the file is newer", () => {
    const manifest = { ...json(p.manifest), extra: 1 };
    expect(checkManifestShape(manifest)).toEqual([
      'manifest.json: (top): has an unknown field extra',
    ]);
    expect(checkManifestShape(manifest, { allowExtra: true })).toEqual([]);
  });

  it("check a packed model's record by Backstage's own rules", () => {
    const manifest = {
      ...json(p.manifest),
      models: [{ folder: 'class-cat', item: { id: 'class/Quadruped/cat' } }],
    };
    expect(checkManifestShape(manifest).join('\n')).toMatch(/models\[0\]\.item: .*section/);
  });

  it('check numbers are finite and in range', () => {
    const scene = json(p.scenes[0]!);
    const odd = {
      ...scene,
      setup: { ...scene.setup, backdrop: { ...scene.setup.backdrop, fog: 2 } },
    };
    expect(checkSceneShape(odd, 'scenes/s1.json')).toEqual([
      'scenes/s1.json: setup.backdrop.fog: should be a number from 0 to 1',
    ]);
  });

  it('a ground can be see-through, from 0 to 1, and only where there is one (format 1.21.0)', () => {
    const scene = json(p.scenes[0]!);
    const problems = (backdrop: object) =>
      checkSceneShape({ ...scene, setup: { ...scene.setup, backdrop } }, 'scenes/s1.json');
    const ground = 'storystage/Ground/grass';
    for (const groundOpacity of [0, 0.35, 1])
      expect(problems({ ground, groundOpacity })).toEqual([]);
    for (const groundOpacity of [-0.1, 1.5])
      expect(problems({ ground, groundOpacity })).toEqual([
        'scenes/s1.json: setup.backdrop.groundOpacity: should be a number from 0 to 1',
      ]);
    expect(problems({ ground, groundOpacity: 'half' })).toHaveLength(1);
    expect(problems({ groundOpacity: 0.5 })).toEqual([
      'scenes/s1.json: setup.backdrop.groundOpacity: should be only beside a ground',
    ]);
  });

  it('a room can be seen into or not, and only where there is a ground (format 1.21.0)', () => {
    const scene = json(p.scenes[0]!);
    const problems = (backdrop: object) =>
      checkSceneShape({ ...scene, setup: { ...scene.setup, backdrop } }, 'scenes/s1.json');
    const ground = 'storystage/Ground/room';
    for (const roomOpen of [true, false]) expect(problems({ ground, roomOpen })).toEqual([]);
    expect(problems({ ground, roomOpen: 'yes' })).toHaveLength(1);
    // Not the format's to judge: the stage takes no notice of it on grass.
    expect(problems({ ground: 'storystage/Ground/grass', roomOpen: true })).toEqual([]);
    expect(problems({ roomOpen: true })).toEqual([
      'scenes/s1.json: setup.backdrop.roomOpen: should be only beside a ground',
    ]);
  });

  it('a scene’s shadows are on or off (format 1.12.0)', () => {
    const scene = json(p.scenes[0]!);
    const withShadows = (shadows: unknown) =>
      checkSceneShape({ ...scene, setup: { ...scene.setup, shadows } }, 'scenes/s1.json');
    expect(withShadows(false)).toEqual([]);
    expect(withShadows(true)).toEqual([]);
    expect(withShadows('off')).toEqual([expect.stringMatching(/setup\.shadows/)]);
  });

  it('a light’s own values are in range, and only on a light (format 1.14.0)', () => {
    const scene = json(p.scenes[0]!);
    const [first] = scene.setup.objects;
    const withLight = (light: unknown, cls = 'Light') =>
      checkSceneShape(
        { ...scene, setup: { ...scene.setup, objects: [{ ...first, class: cls, light }] } },
        'scenes/s1.json',
      );
    expect(withLight(undefined)).toEqual([]);
    expect(withLight({})).toEqual([]);
    expect(withLight({ colour: 'red', brightness: 0, reach: 0.1, coneDegrees: 160 })).toEqual([]);
    for (const [light, why] of [
      [{ brightness: 1.1 }, /light\.brightness: should be a number from 0 to 1/],
      [{ reach: 0 }, /light\.reach: should be more than 0/],
      [{ reach: -1 }, /light\.reach/],
      [{ coneDegrees: 0 }, /light\.coneDegrees: should be a number from 1 to 160/],
      [{ colour: 7 }, /light\.colour/],
      // Its kind is its item's.
      [{ kind: 'spot' }, /light/],
      ['bright', /light/],
    ] as const)
      expect(withLight(light), JSON.stringify(light)).toEqual([expect.stringMatching(why)]);
    expect(withLight({ brightness: 1 }, 'Prop')).toEqual([
      expect.stringMatching(/light: should be only on a light/),
    ]);
  });

  /** What's wrong with scene 1 when its one object is changed so. */
  const withObject = (change: object, options = {}) => {
    const scene = json(p.scenes[0]!);
    const objects = [{ ...scene.setup.objects[0], ...change }];
    const changed = { ...scene, setup: { ...scene.setup, objects } };
    return checkSceneShape(json(changed), 'scenes/s1.json', options);
  };

  it('the words 3D text starts with are short, and only on 3D text (format 1.21.0)', () => {
    const long = '🦉'.repeat(TEXT_MODEL_LENGTH);
    for (const text of [undefined, '', 'The end', 'Two\nlines', long])
      expect(withObject({ class: 'Text', text })).toEqual([]);
    expect(withObject({ class: 'Text', text: `${long}!` })).toEqual([
      expect.stringMatching(/objects\[0\]\.text: should be at most 1000 characters/),
    ]);
    // A newer StoryStage's film keeps to it as well, as the stage has to draw them.
    expect(withObject({ class: 'Text', text: `${long}!` }, { allowExtra: true })).toHaveLength(1);
    expect(withObject({ class: 'Text', text: 7 })).toEqual([expect.stringMatching(/\.text/)]);
    expect(withObject({ class: 'Prop', text: 'The end' })).toEqual([
      expect.stringMatching(/\.text: should be only on 3D text/),
    ]);
  });

  it('a stand-in’s shape is a known one, on the class it goes with (format 1.21.0)', () => {
    const shaped = (shape: unknown, cls: string, options = {}) =>
      withObject({ class: cls, model: { standIn: 'Box', shape } }, options);
    for (const shape of STAND_IN_SHAPES) {
      const right = classOfShape(shape);
      const wrong = right === 'Prop' ? 'Billboard' : 'Prop';
      expect(shaped(shape, right), shape).toEqual([]);
      expect(shaped(shape, wrong), shape).toEqual([
        expect.stringMatching(/model\.shape: should be only on a /),
      ]);
      expect(shaped(shape, 'Biped'), shape).toHaveLength(1);
      const model = { standIn: 'New', shape, size: STARTING_SIZE[shape] };
      expect(withObject({ class: right, model }), shape).toEqual([]);
    }
    expect(shaped(undefined, 'Biped')).toEqual([]);
    expect(shaped('Box', 'Prop')).toEqual([expect.stringMatching(/should be one of box, ball/)]);
    expect(shaped(3, 'Prop')).toEqual([expect.stringMatching(/model\.shape: should be text/)]);
  });

  it('a back colour is only on a billboard (format 1.21.0)', () => {
    expect(withObject({ class: 'Billboard', backPaint: 'black' })).toEqual([]);
    expect(withObject({ class: 'Billboard', backPaint: 3 })).toHaveLength(1);
    expect(withObject({ class: 'Prop', backPaint: 'black' })).toEqual([
      expect.stringMatching(/\.backPaint: should be only on a billboard/),
    ]);
  });

  it('a picture is only on a billboard or a simple shape, which has just one (format 1.21.0)', () => {
    const shaped = (shape: unknown, cls: string, more: object, options = {}) =>
      withObject({ class: cls, model: { standIn: 'Thing', shape }, ...more }, options);
    const [front, back] = [{ frontPicture: 'p1' }, { backPicture: 'p1' }];
    for (const shape of STAND_IN_SHAPES) {
      const cls = classOfShape(shape);
      const faults = (more: object) => shaped(shape, cls, more).length;
      expect([faults(front), faults(back)], shape).toEqual(
        cls === 'Billboard' ? [0, 0] : cls === 'Prop' ? [0, 1] : [1, 1],
      );
    }
    // A billboard from before shapes; a labelled outline; a model of Backstage's; and nonsense.
    expect(shaped(undefined, 'Billboard', front)).toEqual([]);
    expect(shaped(undefined, 'Prop', front)).toEqual([
      expect.stringMatching(/\.frontPicture: should be only on a billboard or a shape/),
    ]);
    expect(withObject({ class: 'Prop', model: 'chair', ...front })).toHaveLength(1);
    expect(withObject({ class: 'Prop', model: null, ...front }).length).toBeGreaterThan(0);
    expect(shaped('pyramid', 'Prop', front, { allowExtra: true })).toEqual([]);
  });

  it('a picture’s layout is only beside the picture on a simple shape (format 1.21.0)', () => {
    const shaped = (shape: string, cls: string, more: object, options = {}) =>
      withObject({ class: cls, model: { standIn: 'Thing', shape }, ...more }, options);
    const net = { frontPicture: 'p1', pictureLayout: 'net' };
    for (const shape of STAND_IN_SHAPES)
      if (classOfShape(shape) === 'Prop') expect(shaped(shape, 'Prop', net), shape).toEqual([]);
    const only = [expect.stringMatching(/\.pictureLayout: should be only on a shape with a/)];
    expect(shaped('box', 'Prop', { pictureLayout: 'net' })).toEqual(only);
    expect(shaped('billboard', 'Billboard', net)).toEqual(only);
    expect(shaped('box', 'Prop', { ...net, pictureLayout: 3 })).toHaveLength(1);
    // One this version doesn't know is let in only from a newer film.
    const tiled = { ...net, pictureLayout: 'tiled' };
    expect(shaped('box', 'Prop', tiled)).toHaveLength(1);
    expect(shaped('box', 'Prop', tiled, { allowExtra: true })).toEqual([]);
  });

  it('how a picture is lit is only beside the picture on a simple shape (format 1.21.0)', () => {
    const shaped = (shape: string, cls: string, more: object, options = {}) =>
      withObject({ class: cls, model: { standIn: 'Thing', shape }, ...more }, options);
    const lit = { frontPicture: 'p1', pictureLight: 'scene' };
    for (const shape of STAND_IN_SHAPES)
      if (classOfShape(shape) === 'Prop') expect(shaped(shape, 'Prop', lit), shape).toEqual([]);
    const only = [expect.stringMatching(/\.pictureLight: should be only on a shape with a/)];
    expect(shaped('ball', 'Prop', { pictureLight: 'scene' })).toEqual(only);
    expect(shaped('text', 'Text', { pictureLight: 'scene' })).toEqual(only);
    expect(shaped('billboard', 'Billboard', lit)).toEqual(only);
    expect(withObject({ class: 'Prop', model: 'chair', pictureLight: 'scene' })).toEqual(only);
    const glow = { ...lit, pictureLight: 'glow' };
    expect(shaped('ball', 'Prop', glow)).toHaveLength(1);
    expect(shaped('ball', 'Prop', glow, { allowExtra: true })).toEqual([]);
  });

  it('whose axes an object’s joints go by is Alice’s or left out (format 1.21.0)', () => {
    const owl = { class: 'Flyer', model: 'owl' };
    expect(withObject(owl)).toEqual([]);
    expect(withObject({ ...owl, jointAxes: 'alice' })).toEqual([]);
    for (const jointAxes of ['own', '', null, true, { alice: true }])
      expect(withObject({ ...owl, jointAxes }), String(jointAxes)).toHaveLength(1);
    // One this version doesn't know is let in only from a newer film.
    expect(withObject({ ...owl, jointAxes: 'sims' }, { allowExtra: true })).toEqual([]);
  });

  it('lets in a shape from a newer StoryStage, to draw as a labelled outline', () => {
    const model = { standIn: 'Pyramid', shape: 'pyramid' };
    expect(withObject({ class: 'Prop', model })).toHaveLength(1);
    expect(withObject({ class: 'Prop', model }, { allowExtra: true })).toEqual([]);
    expect(shapeOf(model)).toBeNull();
    // The label says nothing of the shape: a learner may call a stand-in "box".
    expect(shapeOf({ standIn: 'box' })).toBeNull();
    expect(shapeOf({ standIn: 'Pyramid', shape: 'ball' })).toBe('ball');
  });
});
