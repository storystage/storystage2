/**
 * The real stage in a real browser, for what `NullEngine` can't show: pixels. Everything is on
 * `window.stageHarness` for the end-to-end test to call. Each run makes its own stage, so runs
 * can't affect each other.
 */
import {
  CAMERA,
  type Micros,
  EFFECT_LINGERS,
  IDENTITY,
  SCENE,
  backstageId,
  jointName,
  micros,
  objectId,
  type BackstageId,
  type LampLook,
  type LightLook,
  type ObjectId,
  type SceneSetup,
  type Vec3,
  type StageCommand,
  type StageEvent,
  type StageQuery,
  type StandInShape,
} from '@storystage/story-api';
import grassCast from '../../../../tests/scenes/grass-cast.json';
import fadeOut from '../../../../tests/scenes/fade-out.json';
import roomCamera from '../../../../tests/scenes/room-camera.json';
import shots from '../../../../tests/scenes/shots.json';
import snowFog from '../../../../tests/scenes/snow-fog.json';
import { BACKDROP_TEMPLATES, resolveBackdrop } from '../../src/backdrops.ts';
import { createBabylonStage, type ModelSource } from '../../src/babylon/index.ts';
import {
  tinyCutOutUrl,
  tinyGroundTileUrl,
  tinyHumanUrl,
  tinyHairUrl,
  tinySkeletonUrl,
  tinyLayersUrl,
  tinyModelUrl,
  tinySkyDomeUrl,
  tinySunUrl,
} from '../../src/babylon/tiny-model.ts';
import type { ObjectView } from '../../src/babylon/view.ts';
import type { EditEvent, EditTarget, Picked } from '../../src/contract.ts';
import { toView } from '../../src/editing.ts';
import { loadHumanLibrary } from '../../src/humanoid/library.ts';
import { sample as samplePose } from '../../src/humanoid/pose.ts';
import type { ObjectState } from '../../src/timeline.ts';

const W = 640;
const H = 360;
const FRAMES = 20;

interface ReferenceScene {
  readonly name: string;
  readonly seconds: number;
  readonly setup: SceneSetup;
  readonly commands: readonly StageCommand[];
}

const SCENES = {
  'grass-cast': grassCast,
  'snow-fog': snowFog,
  'room-camera': roomCamera,
  'fade-out': fadeOut,
  shots,
} as unknown as Readonly<Record<string, ReferenceScene>>;

const robot = backstageId('test/Biped/robot');
const robotFile = {
  url: tinyModelUrl(['hips', 'spine', 'chest', 'neck', 'head']),
  joints: [jointName('neck'), jointName('head')],
};
const models: ModelSource = { find: (id) => (id === robot ? robotFile : null) };

function offscreenStage() {
  const canvas = document.createElement('canvas'); // never attached to the page
  canvas.width = W;
  canvas.height = H;
  // WebGL2 everywhere, so the pixels checked here are the same on every machine.
  return createBabylonStage({ canvas, models, offscreen: true, renderer: 'webgl2' });
}

/**
 * Three stages disposed while a model is on its way, or (`after`) asked to load once disposed, as a
 * view that closes can. What they went on to make failed, uncaught, once their engine had gone.
 * Says how many of the loads settled without failing.
 */
async function closedEarly(after: boolean) {
  const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
  const late: ModelSource = { find: (id) => pause(30).then(() => models.find(id)) };
  const setup = {
    backdrop: {},
    objects: [{ id: objectId('robot'), model: robot, class: 'Biped', transform: IDENTITY }],
    camera: { transform: { ...IDENTITY, position: { x: 0, y: 1, z: -4 } } },
    markers: [],
  } as SceneSetup;
  let settled = 0;
  for (let i = 0; i < 3; i++) {
    const canvas = document.createElement('canvas');
    const stage = await createBabylonStage({ canvas, models: late, renderer: 'webgl2' });
    if (after) stage.dispose();
    const loading = stage.load(setup).then(
      () => settled++,
      () => {},
    );
    if (!after) stage.dispose();
    await loading;
    await pause(300);
  }
  return settled;
}

function fnv(bytes: Uint8ClampedArray) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i]!;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

async function run(scene: ReferenceScene) {
  const stage = await offscreenStage();
  await stage.load(scene.setup);
  stage.schedule(scene.commands);
  const at = (f: number) => micros((f / (FRAMES - 1)) * scene.seconds);
  const pixels: number[] = [];
  const states: number[] = [];
  for (let f = 0; f < FRAMES; f++) {
    stage.seek(at(f));
    pixels.push(fnv((await stage.renderFrame()).data));
    states.push(stage.stateHash());
  }
  // Back to an earlier frame, after being at the end.
  stage.seek(at(5));
  const rewound = fnv((await stage.renderFrame()).data);
  stage.dispose();
  return { pixels, states, rewound };
}

/** A scene rendered twice at a fixed time step: do the runs match, frame for frame? */
async function determinism(name: string) {
  const scene = SCENES[name]!;
  const a = await run(scene);
  const b = await run(scene);
  return {
    frames: a.pixels.length,
    distinctFrames: new Set(a.pixels).size,
    pixelsIdentical: a.pixels.every((h, i) => h === b.pixels[i]),
    firstDifferentFrame: a.pixels.findIndex((h, i) => h !== b.pixels[i]),
    statesIdentical: a.states.every((h, i) => h === b.states[i]),
    rewindIdentical: a.rewound === a.pixels[5],
  };
}

const cat = objectId('cat');
const redCat: SceneSetup = {
  backdrop: {},
  objects: [
    {
      id: cat,
      model: { standIn: 'cat' },
      class: 'Quadruped',
      paint: 'red',
      transform: { ...IDENTITY, position: { x: 2, y: 0, z: 0 } },
    },
  ],
  camera: { transform: { ...IDENTITY, position: { x: 0, y: 0.5, z: -10 } } },
  markers: [],
};

/** Where a red object at +X lands in the picture, with the camera looking along +Z. */
async function direction() {
  const stage = await offscreenStage();
  await stage.load(redCat);
  const frame = await stage.renderFrame();
  stage.dispose();
  let count = 0;
  let across = 0;
  let down = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 4;
      if (frame.data[p]! > 120 && frame.data[p + 1]! < 60 && frame.data[p + 2]! < 60) {
        count++;
        across += x;
        down += y;
      }
    }
  return { count, meanX: across / count, meanY: down / count, width: W, height: H };
}

/** The top-left pixel of each template, with the sky it should be. */
async function skies() {
  const out = [];
  for (const template of BACKDROP_TEMPLATES) {
    if (template.id === 'room') continue;
    const stage = await offscreenStage();
    await stage.load({
      backdrop: template.backdrop,
      objects: [],
      camera: { transform: { ...IDENTITY, position: { x: 0, y: 1.5, z: -8 } } },
      markers: [],
    });
    const { data } = await stage.renderFrame();
    stage.dispose();
    const { r, g, b } = resolveBackdrop(template.backdrop).sky.atmosphere;
    out.push({
      id: template.id,
      got: [data[0]!, data[1]!, data[2]!],
      want: [r * 255, g * 255, b * 255],
    });
  }
  return out;
}

/** One frame of a reference scene, or of a template with the red cat in it. */
async function frameOf(name: string, seconds: number) {
  const scene = SCENES[name] ?? {
    name,
    seconds: 1,
    commands: [],
    setup: {
      backdrop: BACKDROP_TEMPLATES.find((t) => t.id === name)!.backdrop,
      objects: redCat.objects,
      camera: redCat.camera,
      markers: [],
    },
  };
  const stage = await offscreenStage();
  await stage.load(scene.setup);
  stage.schedule(scene.commands);
  stage.seek(micros(seconds));
  const frame = await stage.renderFrame();
  stage.dispose();
  return frame;
}

/** The same moment as `frameOf`, but taken with `picture` while the scene is at 0 (5.7). */
async function stillOf(name: string, seconds: number) {
  const scene = SCENES[name]!;
  const stage = await offscreenStage();
  await stage.load(scene.setup);
  stage.schedule(scene.commands);
  stage.seek(micros(0));
  const still = await stage.picture(micros(seconds), W, H);
  stage.dispose();
  return still;
}

/** The colour at one point of a frame. */
async function sample(name: string, seconds: number, x: number, y: number) {
  const { data } = await frameOf(name, seconds);
  const p = (y * W + x) * 4;
  return [data[p]!, data[p + 1]!, data[p + 2]!];
}

/** How many pixels of a frame are near black, which only a stand-in's label is. */
async function darkPixels(name: string, seconds: number, still = false) {
  const { data } = still ? await stillOf(name, seconds) : await frameOf(name, seconds);
  let count = 0;
  for (let p = 0; p < data.length; p += 4)
    if (data[p]! < 70 && data[p + 1]! < 70 && data[p + 2]! < 90) count++;
  return count;
}

/**
 * How much of a grass scene's frame is neither sky nor ground: what the camera has framed. The
 * grass template's sky and ground are flat colours (`backdrops.ts`).
 */
async function subjectShare(name: string, seconds: number) {
  const { data } = await frameOf(name, seconds);
  const near = (p: number, r: number, g: number, b: number) =>
    Math.abs(data[p]! - r) < 25 &&
    Math.abs(data[p + 1]! - g) < 25 &&
    Math.abs(data[p + 2]! - b) < 25;
  let count = 0;
  for (let p = 0; p < data.length; p += 4)
    if (!near(p, 150, 226, 252) && !near(p, 0x5f, 0x9e, 0x3a)) count++;
  return count / (W * H);
}

/** A frame as a PNG, for people to look at; or, with `still`, a picture of that moment. */
async function picture(name: string, seconds: number, still = false) {
  const frame = still ? await stillOf(name, seconds) : await frameOf(name, seconds);
  const canvas = document.createElement('canvas');
  canvas.width = frame.width;
  canvas.height = frame.height;
  const image = new ImageData(new Uint8ClampedArray(frame.data), frame.width, frame.height);
  canvas.getContext('2d')!.putImageData(image, 0, 0);
  return canvas.toDataURL('image/png');
}

/**
 * A glTF model part faded, against the same frame with it solid and with it gone: of the pixels
 * it covers, how many there are, the least alpha any was drawn with, and how far (0 to 255, on
 * average) they are from 0.35 of the model over 0.65 of what's behind it.
 */
/** A model drawn solid, gone and part faded; `layers` is two panels, one behind the other. */
async function fadedModel(layers = false) {
  const id = backstageId('test/Prop/panel');
  const url = layers ? tinyLayersUrl() : tinyModelUrl(['hips']);
  const at = (x: number, y: number, z: number, turned = false) => ({
    position: { x, y, z },
    rotation: turned ? { x: 0, y: 1, z: 0, w: 0 } : { x: 0, y: 0, z: 0, w: 1 },
    scale: { x: 1, y: 1, z: 1 },
  });
  const frame = async (opacity: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const stage = await createBabylonStage({
      canvas,
      models: { find: () => ({ url, joints: 'prop-only' }) },
      offscreen: true,
      renderer: 'webgl2',
    });
    await stage.load({
      backdrop: BACKDROP_TEMPLATES.find((b) => b.id === 'grass')!.backdrop,
      objects: [
        { id: objectId('panel'), model: id, class: 'Prop', transform: at(0, 0, 0, true), opacity },
      ],
      camera: { transform: at(0, 1, -4) },
      markers: [],
    });
    stage.seek(micros(0));
    const { data } = await stage.renderFrame();
    const copy = data.slice();
    stage.dispose();
    return copy;
  };
  const solid = await frame(1);
  const gone = await frame(0);
  const faded = await frame(0.35);
  let covered = 0;
  let alpha = 255;
  let off = 0;
  for (let p = 0; p < solid.length; p += 4) {
    const apart = [0, 1, 2].reduce((sum, c) => sum + Math.abs(solid[p + c]! - gone[p + c]!), 0);
    if (apart < 30) continue;
    covered++;
    alpha = Math.min(alpha, faded[p + 3]!);
    for (let c = 0; c < 3; c++)
      off += Math.abs(faded[p + c]! - (0.35 * solid[p + c]! + 0.65 * gone[p + c]!)) / 3;
  }
  return { covered, alpha, off: covered ? off / covered : 0 };
}

/**
 * A cut-out model's first faded draws in the live loop, each against the draw once settled: the
 * pixels more than a little apart. Drawn before its shader compiled, a cut-out showed solid for
 * two or three draws (S4's review of #649: Cool Waffle, the African penguin, the bee).
 */
/**
 * A see-through card (stripes, every other one clear) in front of a blue panel, drawn solid,
 * gone and at 0.5: how many pixels it covers drawn solid, and how many of those show what's
 * behind the whole object as if it weren't there when faded, and how many of the card's stripes
 * the panel behind covers when faded. As hair over a head (S4's reviews of #667).
 */
async function fadedHair() {
  const picture = await png(8, 8, (x) => (x % 2 ? 'rgba(0, 0, 0, 0)' : 'rgb(200, 80, 40)'));
  const url = tinyHairUrl(picture);
  const frame = async (opacity: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const stage = await createBabylonStage({
      canvas,
      models: { find: () => ({ url, joints: 'prop-only' }) },
      offscreen: true,
      renderer: 'webgl2',
    });
    await stage.load({
      backdrop: BACKDROP_TEMPLATES.find((b) => b.id === 'grass')!.backdrop,
      objects: [
        {
          id: objectId('hair'),
          model: backstageId('test/Prop/hair'),
          class: 'Prop',
          transform: { ...IDENTITY, rotation: { x: 0, y: 1, z: 0, w: 0 } },
          opacity,
        },
      ],
      camera: { transform: { ...IDENTITY, position: { x: 0, y: 1, z: -4 } } },
      markers: [],
    });
    stage.seek(micros(0));
    await stage.renderFrame();
    const { data } = await stage.renderFrame();
    const copy = data.slice();
    stage.dispose();
    return copy;
  };
  const solid = await frame(1);
  const gone = await frame(0);
  const faded = await frame(0.5);
  const apart = (a: Uint8ClampedArray, b: Uint8ClampedArray, p: number) =>
    [0, 1, 2].reduce((sum, c) => sum + Math.abs(a[p + c]! - b[p + c]!), 0);
  let covered = 0;
  let holes = 0;
  let under = 0;
  for (let p = 0; p < solid.length; p += 4) {
    if (apart(solid, gone, p) < 30) continue;
    covered++;
    if (apart(faded, gone, p) < 6) holes++;
    // A red stripe of the card: faded to half over the panel, it keeps at least half its red;
    // under the blue panel, it keeps a quarter.
    if (solid[p]! > solid[p + 2]! + 40 && faded[p]! < 0.6 * solid[p]!) under++;
  }
  return { covered, holes, under };
}

/**
 * A two-sided panel leaning back under the light from above, as the top of a shell is, with its
 * front to the camera and then its back, in the same place: the colour in the middle of each.
 */
async function twoSidedPanel(seeThrough: boolean) {
  const url = tinySkeletonUrl([{ name: 'hips' }], { twoSided: true, seeThrough });
  const seen = async (lean: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const stage = await createBabylonStage({
      canvas,
      models: { find: () => ({ url, joints: 'prop-only' }) },
      offscreen: true,
      renderer: 'webgl2',
    });
    await stage.load({
      backdrop: BACKDROP_TEMPLATES.find((b) => b.id === 'grass')!.backdrop,
      shadows: false,
      objects: [
        {
          id: objectId('panel'),
          model: backstageId('test/Prop/panel'),
          class: 'Prop',
          // The panel is 2 m tall from its own origin: its middle stays 1 m up.
          transform: {
            ...IDENTITY,
            position: { x: 0, y: 1 - Math.cos(lean), z: -Math.sin(lean) },
            rotation: { x: Math.sin(lean / 2), y: 0, z: 0, w: Math.cos(lean / 2) },
          },
        },
      ],
      camera: { transform: { ...IDENTITY, position: { x: 0, y: 1, z: -4 } } },
      markers: [],
    });
    stage.seek(micros(0));
    await stage.renderFrame();
    const { data } = await stage.renderFrame();
    const p = 4 * ((H >> 1) * W + (W >> 1));
    const colour = [...data.slice(p, p + 3)];
    stage.dispose();
    return colour;
  };
  return { front: await seen((5 * Math.PI) / 4), back: await seen(Math.PI / 4) };
}

/**
 * A ground as solid as a film has it, seen from above: the colour, as red, green and blue, of the
 * bare ground, of a yellow box under it, and of a half-faded red box on it past the scene's middle.
 */
async function clearGround(renderer: 'webgl2' | 'auto', id: string, groundOpacity?: number) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const stage = await createBabylonStage({ canvas, offscreen: true, renderer });
  const box = (name: string, x: number, y: number, z: number, paint: string, opacity: number) => ({
    id: objectId(name),
    model: { standIn: name, shape: 'box' as const, size: { x: 1, y: 1, z: 1 } },
    class: 'Prop' as const,
    transform: { ...IDENTITY, position: { x, y, z } },
    paint,
    opacity,
  });
  const { backdrop } = BACKDROP_TEMPLATES.find((b) => b.id === id)!;
  await stage.load({
    backdrop: { ...backdrop, ...(groundOpacity === undefined ? {} : { groundOpacity }) },
    objects: [box('under', 0, -2, 0, '#ffff00', 1), box('faded', 2, 0, 2, '#ff0000', 0.5)],
    // Straight down from 8 m, so a place on the ground is a place in the picture.
    camera: {
      transform: {
        ...IDENTITY,
        position: { x: 0, y: 8, z: 0 },
        rotation: { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 },
      },
      fieldOfViewDegrees: 60,
    },
    markers: [],
  });
  stage.seek(micros(0));
  const { data } = await stage.renderFrame();
  stage.dispose();
  const at = (x: number, z: number, height: number) => {
    const metres = (8 - height) * Math.tan(Math.PI / 6) * 2;
    const [px, py] = [W / 2 - (x / metres) * H, H / 2 - (z / metres) * H].map(Math.round);
    return [...data.slice((py! * W + px!) * 4, (py! * W + px!) * 4 + 3)];
  };
  return { ground: at(-2, -2, 0), under: at(0, 0, -1), faded: at(2, 2, 1) };
}

/**
 * Red words in the middle of a blue see-through button, a little nearer than where it stands: how
 * many pixels are redder than they'd be without the words. `beyond` puts them past the scene's middle,
 * on a ground that's see-through too.
 */
async function wordsInButton(renderer: 'webgl2' | 'auto', beyond = false) {
  const { backdrop } = BACKDROP_TEMPLATES.find((b) => b.id === 'grass')!;
  const past = beyond ? 2 : 0;
  const seen = async (text: string) => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const stage = await createBabylonStage({ canvas, models, offscreen: true, renderer });
    const put = (y: number, z: number) => ({
      ...IDENTITY,
      position: { x: 0, y, z: z + past },
      rotation: { x: 0, y: 1, z: 0, w: 0 },
    });
    await stage.load({
      backdrop: { ...backdrop, ...(beyond ? { groundOpacity: 0.3 } : {}) },
      objects: [
        {
          id: objectId('button'),
          model: { standIn: 'Button', shape: 'box', size: { x: 3, y: 1.5, z: 1 } },
          class: 'Prop',
          transform: put(0, 0),
          paint: '#0000ff',
          opacity: 0.4,
        },
        {
          id: objectId('words'),
          model: { standIn: 'Words', size: { x: 1, y: 0.8, z: 0.1 } },
          class: 'Text',
          transform: put(0.4, -0.2),
          paint: '#ff0000',
          text,
        },
      ],
      camera: { transform: { ...IDENTITY, position: { x: 0, y: 0.8, z: -5 } } },
      markers: [],
    });
    stage.seek(micros(0));
    const { data } = await stage.renderFrame();
    stage.dispose();
    return data;
  };
  const [without, words] = [await seen(''), await seen('GO')];
  let redder = 0;
  for (let i = 0; i < words.length; i += 4) if (words[i]! > without[i]! + 40) redder++;
  return redder;
}

/**
 * Where the red of a capital L is, seen from its front and from its back, once it's "set"; and how
 * much shows of its faces and of its sides, a darker red, edge on and at an angle.
 */
async function wordsBothWays(renderer: 'webgl2' | 'auto') {
  const seen = async (turns: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const stage = await createBabylonStage({
      canvas,
      models: { find: () => null },
      offscreen: true,
      renderer,
    });
    const sign = objectId('sign');
    await stage.load({
      backdrop: BACKDROP_TEMPLATES.find((b) => b.id === 'grass')!.backdrop,
      objects: [
        {
          id: sign,
          model: { standIn: 'Sign', size: { x: 1, y: 2, z: 0.1 } },
          class: 'Text',
          transform: {
            ...IDENTITY,
            rotation: { x: 0, y: Math.sin(turns * Math.PI), z: 0, w: Math.cos(turns * Math.PI) },
          },
          paint: '#ff0000',
          text: '',
        },
      ],
      camera: { transform: { ...IDENTITY, position: { x: 0, y: 1, z: -4 } } },
      markers: [],
    });
    let dark = 0;
    const red = async (seconds: number) => {
      stage.seek(micros(seconds));
      const { data } = await stage.renderFrame();
      const at: { x: number; y: number }[] = [];
      dark = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i]! > 70 && data[i]! < 170 && data[i + 1]! < 25 && data[i + 2]! < 25) dark++;
        if (data[i]! > 200 && data[i + 1]! < 60 && data[i + 2]! < 60)
          at.push({ x: (i / 4) % W, y: Math.floor(i / 4 / W) });
      }
      return at;
    };
    stage.schedule([
      {
        seq: 0,
        start: micros(1),
        duration: micros(0),
        style: 'beginAndEndAbruptly',
        object: sign,
        kind: 'text',
        text: 'L',
      },
    ]);
    const before = (await red(0)).length;
    const letter = await red(2);
    stage.dispose();
    const [xs, ys] = [letter.map((p) => p.x), letter.map((p) => p.y)];
    const middle = (all: number[]) => (Math.min(...all) + Math.max(...all)) / 2;
    const share = (all: number[], than: number) => all.filter((n) => n < than).length / all.length;
    return {
      sides: dark,
      faces: letter.length,
      before,
      drawn: letter.length > 100,
      left: share(xs, middle(xs)) > 0.6,
      low: share(ys, middle(ys)) < 0.4,
    };
  };
  const face = async (turns: number) => {
    const { before, drawn, left, low } = await seen(turns);
    return { before, drawn, left, low };
  };
  const both = async (turns: number) => {
    const { sides, faces } = await seen(turns);
    return { sides, faces };
  };
  return {
    front: await face(0.5),
    back: await face(0),
    edges: [await both(0.25), await both(-0.25)],
    angles: [await both(0.1), await both(0.4), await both(0.6), await both(0.9)],
  };
}

/**
 * A board twice as wide as its picture is, painted green: the picture is red on its left and blue on
 * its right, or see-through on its right. The colours across the middle of the board, left to right,
 * from the side that has the picture; and from the other side.
 */
async function picturedBoard(renderer: 'webgl2' | 'auto', side: 'front' | 'back', cutOut: boolean) {
  const picture = await png(32, 32, (x) =>
    x < 16 ? 'rgb(255, 0, 0)' : cutOut ? 'rgba(0, 0, 0, 0)' : 'rgb(0, 0, 255)',
  );
  const seen = async (from: 'front' | 'back') => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const stage = await createBabylonStage({
      canvas,
      models: { find: () => null, picture: (id) => (id === 'p' ? picture : null) },
      offscreen: true,
      renderer,
    });
    // The camera looks along +Z, so it sees the front of a board that's turned round.
    const rotation = from === 'front' ? { x: 0, y: 1, z: 0, w: 0 } : IDENTITY.rotation;
    await stage.load({
      backdrop: BACKDROP_TEMPLATES.find((b) => b.id === 'grass')!.backdrop,
      objects: [
        {
          id: objectId('board'),
          model: { standIn: 'Board', shape: 'billboard', size: { x: 2, y: 1, z: 0.05 } },
          class: 'Billboard',
          transform: { ...IDENTITY, rotation },
          paint: '#00ff00',
          ...(side === 'front' ? { frontPicture: 'p' } : { backPicture: 'p' }),
        },
      ],
      camera: { transform: { ...IDENTITY, position: { x: 0, y: 0.5, z: -3 } } },
      markers: [],
    });
    stage.seek(micros(0));
    const { data } = await stage.renderFrame();
    stage.dispose();
    const across = (start: number, end: number) => {
      const names: string[] = [];
      let last = '';
      for (let x = start; x < end; x++) {
        const at = 4 * ((H / 2 - 20) * W + x);
        const [r, g, b] = [data[at]!, data[at + 1]!, data[at + 2]!];
        const name =
          r > 200 && g < 60 && b < 60
            ? 'red'
            : b > 200 && r < 60 && g < 60
              ? 'blue'
              : g > 120 && r < 60 && b < 60
                ? 'green'
                : 'scenery';
        // Where two colours meet, a pixel can be a mix of them.
        if (name === last && names.at(-1) !== name) names.push(name);
        last = name;
      }
      return names.join(' ');
    };
    return [across(0, W / 2 - 2), across(W / 2 + 2, W)];
  };
  return { its: await seen(side), other: await seen(side === 'front' ? 'back' : 'front') };
}

/**
 * A billboard's picture, all one colour (see-through round its edge if `cutOut`), at noon, at night,
 * and at noon in black and white: the colour in the middle of the board each time.
 */
async function picturesColour(
  renderer: 'webgl2' | 'auto',
  side: 'front' | 'back',
  cutOut: boolean,
  /** On a box instead, and how that's lit. */
  box?: 'file' | 'scene',
) {
  const inside = (at: number) => at >= 8 && at < 24;
  const picture = await png(32, 32, (x, y) =>
    !cutOut || (inside(x) && inside(y)) ? 'rgb(200, 120, 40)' : 'rgba(0, 0, 0, 0)',
  );
  const middle = async (sky: string | null, look: boolean) => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const stage = await createBabylonStage({
      canvas,
      models: { find: () => null, picture: () => picture },
      offscreen: true,
      renderer,
    });
    const { backdrop } = BACKDROP_TEMPLATES.find((b) => b.id === 'grass')!;
    await stage.load({
      backdrop: {
        ...backdrop,
        ...(sky && {
          sky: backstageId(`storystage/Sky/${sky}`),
          lighting: backstageId(`storystage/Lighting/${sky}`),
        }),
      },
      objects: [
        {
          id: objectId('board'),
          model: {
            ...{ standIn: 'Board', shape: box ? 'box' : 'billboard' },
            size: { x: 1, y: 1, z: 0.05 },
          },
          class: box ? 'Prop' : 'Billboard',
          ...(box === 'scene' && { pictureLight: 'scene' }),
          // The camera looks along +Z, so it sees the front of a board that's turned round.
          transform: {
            ...IDENTITY,
            rotation: side === 'front' ? { x: 0, y: 1, z: 0, w: 0 } : IDENTITY.rotation,
          },
          ...(side === 'front' ? { frontPicture: 'p' } : { backPicture: 'p' }),
        },
      ],
      camera: { transform: { ...IDENTITY, position: { x: 0, y: 0.5, z: -3 } } },
      markers: [],
    });
    if (look)
      stage.schedule([
        {
          ...{ seq: 0, start: micros(0), duration: micros(0), style: 'beginAndEndGently' },
          ...{ object: CAMERA, kind: 'colourLook', look: 'blackAndWhite' },
        },
      ]);
    stage.seek(micros(1));
    const { data } = await stage.renderFrame();
    stage.dispose();
    const at = 4 * ((H / 2) * W + W / 2);
    return [...data.slice(at, at + 3)];
  };
  return {
    noon: await middle(null, false),
    clearDay: await middle('clearDay', false),
    night: await middle('night', false),
    blackAndWhite: await middle(null, true),
  };
}

/**
 * A slab with a picture of one colour as bright as its file, from above, with a ball over it or
 * none: how many pixels show the picture as it is in its file, and how many show it darker.
 */
async function shadowOnPicture(renderer: 'webgl2' | 'auto', isNight: boolean, hasBall: boolean) {
  const picture = await png(32, 32, () => 'rgb(200, 120, 40)');
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const stage = await createBabylonStage({
    canvas,
    models: { find: () => null, picture: () => picture },
    offscreen: true,
    renderer,
  });
  const { backdrop } = BACKDROP_TEMPLATES.find((b) => b.id === 'grass')!;
  const shape = (id: string, y: number, size: Vec3, more: object) => ({
    ...{ id: objectId(id), class: 'Prop' as const, ...more },
    model: { standIn: id, shape: id === 'slab' ? ('box' as const) : ('ball' as const), size },
    transform: { ...IDENTITY, position: { x: 0, y, z: 0 } },
  });
  await stage.load({
    backdrop: {
      ...backdrop,
      ...(isNight && {
        sky: backstageId('storystage/Sky/night'),
        lighting: backstageId('storystage/Lighting/night'),
      }),
    },
    objects: [
      shape('slab', 0, { x: 3, y: 0.2, z: 3 }, { frontPicture: 'p' }),
      ...(hasBall ? [shape('ball', 1.2, { x: 0.8, y: 0.8, z: 0.8 }, { paint: '#0000ff' })] : []),
    ],
    camera: {
      transform: {
        ...{ position: { x: 0, y: 4, z: -3 }, scale: IDENTITY.scale },
        rotation: { x: Math.sin(0.46), y: 0, z: 0, w: Math.cos(0.46) },
      },
    },
    markers: [],
  });
  stage.seek(micros(0));
  const { data } = await stage.renderFrame();
  stage.dispose();
  let [bright, dark] = [0, 0];
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
    if (Math.max(Math.abs(r - 200), Math.abs(g - 120), Math.abs(b - 40)) <= 2) bright++;
    // The same colour, but darker by a tenth or more.
    else if (r > 60 && r < 180 && Math.abs(g / r - 0.6) < 0.05 && Math.abs(b / r - 0.2) < 0.05)
      dark++;
  }
  return { bright, dark };
}

/**
 * A blue shape with a learner's red picture, twice as wide as it's high: how many pixels show the
 * picture, and how many the shape's own colour.
 */
async function picturedShape(renderer: 'webgl2' | 'auto', shape: StandInShape) {
  const picture = await png(32, 16, () => 'rgb(255, 0, 0)');
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const stage = await createBabylonStage({
    canvas,
    models: { find: () => null, picture: () => picture },
    offscreen: true,
    renderer,
  });
  await stage.load({
    backdrop: BACKDROP_TEMPLATES.find((b) => b.id === 'grass')!.backdrop,
    objects: [
      {
        id: objectId('shape'),
        model: { standIn: 'Shape', shape, size: { x: 1, y: 1, z: 1 } },
        class: 'Prop',
        // A little turned, so nothing is square on.
        transform: { ...IDENTITY, rotation: { x: 0, y: Math.sin(0.2), z: 0, w: Math.cos(0.2) } },
        paint: '#0000ff',
        frontPicture: 'p',
      },
    ],
    camera: { transform: { ...IDENTITY, position: { x: 0, y: 0.5, z: -3 } } },
    markers: [],
  });
  stage.seek(micros(0));
  const { data } = await stage.renderFrame();
  stage.dispose();
  const seen = { picture: 0, colour: 0 };
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
    if (r > 60 && r > 2 * g && r > 2 * b) seen.picture++;
    if (b > 60 && b > 2 * g && b > 2 * r) seen.colour++;
  }
  return seen;
}

async function firstCutOutFade() {
  // Stripes, every other one cut away.
  const picture = await png(8, 8, (x) => (x % 2 ? 'rgba(0, 0, 0, 0)' : 'rgb(200, 80, 40)'));
  const url = tinyCutOutUrl(picture);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const stage = await createBabylonStage({
    canvas,
    models: { find: () => ({ url, joints: 'prop-only' }) },
    offscreen: true,
    renderer: 'webgl2',
  });
  const panel = objectId('panel');
  const turned = { x: 0, y: 1, z: 0, w: 0 };
  await stage.load({
    backdrop: BACKDROP_TEMPLATES.find((b) => b.id === 'grass')!.backdrop,
    objects: [
      {
        id: panel,
        model: backstageId('test/Prop/panel'),
        class: 'Prop',
        transform: { ...IDENTITY, rotation: turned },
      },
    ],
    camera: { transform: { ...IDENTITY, position: { x: 0, y: 1, z: -4 } } },
    markers: [],
  });
  stage.seek(micros(0));
  await stage.renderFrame();
  stage.schedule([
    {
      seq: 1,
      object: panel,
      start: micros(0),
      duration: micros(1),
      style: 'beginAndEndAbruptly',
      kind: 'opacity',
      to: 0.35,
    },
  ]);
  stage.seek(micros(1.5));
  const inside = stage as unknown as {
    scene: { render(): void };
    engine: {
      readPixels(x: number, y: number, w: number, h: number): Promise<ArrayBufferView>;
    };
  };
  const draw = async () => {
    inside.scene.render();
    const { buffer, byteOffset, byteLength } = await inside.engine.readPixels(0, 0, W, H);
    return new Uint8Array(buffer.slice(byteOffset, byteOffset + byteLength));
  };
  const draws: Uint8Array[] = [];
  for (let i = 0; i < 4; i++) {
    draws.push(await draw());
    await new Promise((r) => setTimeout(r, 20));
  }
  await stage.renderFrame();
  const settled = await draw();
  stage.dispose();
  return draws.map((d) => {
    let n = 0;
    for (let p = 0; p < d.length; p += 4) {
      const apart = [0, 1, 2].reduce((sum, c) => sum + Math.abs(d[p + c]! - settled[p + c]!), 0);
      if (apart > 12) n++;
    }
    return n;
  });
}

/**
 * WP5.7: a picture of a moment, taken while the scene is at another, against the frame drawn at
 * that moment, and a small picture's top and bottom rows: sky above, ground below.
 */
async function pictureCheck() {
  const scene = SCENES['grass-cast']!;
  const stage = await offscreenStage();
  await stage.load(scene.setup);
  stage.schedule(scene.commands);
  stage.seek(micros(0.5));
  const picture = await stage.picture(micros(2), W, H);
  const time = stage.time();
  stage.seek(micros(2));
  const frame = await stage.renderFrame();
  let differ = 0;
  for (let p = 0; p < frame.data.length; p += 4)
    if (
      Math.abs(frame.data[p]! - picture.data[p]!) +
        Math.abs(frame.data[p + 1]! - picture.data[p + 1]!) >
      24
    )
      differ++;
  const small = await stage.picture(micros(2), 160, 90);
  const pixel = (y: number) => Array.from(small.data.slice(y * 160 * 4 + 320, y * 160 * 4 + 323));
  stage.dispose();
  return { time, differ: differ / (W * H), top: pixel(2), bottom: pixel(87) };
}

/**
 * A picture of a moment when a character's joints are turned, against the frames drawn then. A
 * picture drew joints as the last drawn frame left them, not as they are at its moment (found by
 * S1, 22 Dec 2026): `fresh` is a picture before any frame, `after` one drawn after the scene was
 * at the other moment. Each is the share of pixels unlike its frame. With `auto`, WebGPU where
 * the browser has it: it sends the drawing later than WebGL2 does.
 */
async function jointPictureCheck(renderer: 'auto' | 'webgl2') {
  const id = objectId('person');
  const person = backstageId('test/Biped/person');
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const stage = await createBabylonStage({
    canvas,
    models: {
      find: (b) => (b === person ? { url: tinyHumanUrl(), joints: [jointName('hips')] } : null),
    },
    offscreen: true,
    renderer,
  });
  await stage.load({
    backdrop: BACKDROP_TEMPLATES.find((t) => t.id === 'grass')!.backdrop,
    objects: [{ id, model: person, class: 'Biped', transform: IDENTITY }],
    camera: { transform: IDENTITY },
    markers: [],
  });
  const at = micros(1);
  const shot = {
    object: objectId('camera'),
    start: 0,
    duration: 0,
    style: 'beginAndEndAbruptly',
    kind: 'shot',
    shot: 'wide',
    targets: [id],
  } as const;
  const turn = (seq: number, joint: string, turns: number) =>
    ({
      seq,
      object: id,
      start: 0,
      duration: at,
      style: 'beginAndEndAbruptly',
      kind: 'joint',
      joint: jointName(joint),
      axis: { x: 0, y: 0, z: 1 },
      turns,
    }) as const;
  // The small humanoid's skin is all held by its hips, so turning them tilts the whole body.
  stage.schedule([{ seq: 1, ...shot }, turn(2, 'hips', 0.08)]);
  const unlike = (a: Uint8Array | Uint8ClampedArray, b: Uint8Array | Uint8ClampedArray) => {
    let n = 0;
    for (let p = 0; p < a.length; p += 4)
      if (
        Math.abs(a[p]! - b[p]!) +
          Math.abs(a[p + 1]! - b[p + 1]!) +
          Math.abs(a[p + 2]! - b[p + 2]!) >
        24
      )
        n++;
    return n / (a.length / 4);
  };
  const fresh = await stage.picture(at, W, H);
  stage.seek(0);
  const still = await stage.renderFrame();
  const turnedPicture = await stage.picture(at, W, H);
  stage.seek(at);
  const turned = await stage.renderFrame();
  const stillPicture = await stage.picture(0, W, H);
  const used = stage.renderer;
  stage.dispose();
  return {
    renderer: used,
    // The two frames must differ, or the check checks nothing.
    frames: unlike(still.data, turned.data),
    fresh: unlike(fresh.data, turned.data),
    turned: unlike(turnedPicture.data, turned.data),
    still: unlike(stillPicture.data, still.data),
  };
}

/**
 * A stage made as the studio makes one, with the renderer chosen for the device: which it got,
 * how big it draws, and whether anything was drawn.
 */
async function rendering(renderer: 'auto' | 'webgl2', quality: 'low' | 'standard') {
  // On the page, as the studio's is: Babylon.js sizes its drawing from the canvas's size there.
  const canvas = document.createElement('canvas');
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  document.body.append(canvas);
  const stage = await createBabylonStage({ canvas, models, renderer, quality });
  await stage.load(redCat);
  const frame = await stage.renderFrame();
  let lit = 0;
  for (let p = 0; p < frame.data.length; p += 4)
    if (frame.data[p]! + frame.data[p + 1]! > 60) lit++;
  const result = {
    renderer: stage.renderer,
    gpu: 'gpu' in navigator,
    width: frame.width,
    height: frame.height,
    lit: lit / (frame.width * frame.height),
  };
  stage.dispose();
  canvas.remove();
  return result;
}

/**
 * The scene view (07-ux section 7.2) live on the page's canvas: the robot and a stand-in, a
 * marker, edit mode on, and the robot chosen. The test drives it with the real mouse.
 */
async function sceneView(
  given?: SceneSetup,
  files?: Readonly<Record<string, { url: string; joints: readonly string[] }>>,
) {
  const canvas = document.getElementById('stage') as HTMLCanvasElement;
  const found: ModelSource = files
    ? {
        find: (id) => {
          const file = files[id];
          return file ? { url: file.url, joints: file.joints.map(jointName) } : null;
        },
      }
    : models;
  const stage = await createBabylonStage({ canvas, models: found, renderer: 'webgl2' });
  // A camera 6 m back and 2 m up, looking a little down.
  const down = 0.1;
  const setup: SceneSetup = {
    backdrop: { ground: backstageId('storystage/Ground/grass') },
    objects: [
      {
        id: objectId('robot'),
        model: robot,
        class: 'Biped',
        // The test robot is a card that shows from its front only: turned to face the camera.
        transform: {
          ...IDENTITY,
          position: { x: 1, y: 0, z: 0 },
          rotation: { x: 0, y: 1, z: 0, w: 0 },
        },
      },
      {
        id: objectId('box'),
        model: { standIn: 'box' },
        class: 'Prop',
        transform: { ...IDENTITY, position: { x: -1.5, y: 0, z: 1 } },
      },
    ],
    camera: {
      transform: {
        ...IDENTITY,
        position: { x: 0, y: 2, z: -6 },
        rotation: { x: Math.sin(down / 2), y: 0, z: 0, w: Math.cos(down / 2) },
      },
    },
    markers: [{ id: 'door', transform: { ...IDENTITY, position: { x: 0, y: 0.5, z: 2 } } }],
  };
  await stage.load(given ?? setup);
  stage.editing(true);
  stage.choose({ object: (given ?? setup).objects[0]!.id });
  const edits: EditEvent[] = [];
  const taps: Picked[] = [];
  stage.onEdit((e) => edits.push(e));
  stage.onTap((p) => taps.push(p));
  let frames = 0;
  stage.startLive(() => frames++);
  const lens = 0.5 / (2 * Math.PI);
  /** Amber pixels in a frame read back: none, since handles are never in one. */
  const amberInFrame = async () => {
    const frame = await stage.renderFrame();
    let n = 0;
    for (let i = 0; i < frame.data.length; i += 4)
      if (isAmber(frame.data[i]!, frame.data[i + 1]!, frame.data[i + 2]!)) n++;
    return n;
  };
  Object.assign(window, {
    sceneView: {
      frames: () => frames,
      edits: () => edits,
      taps: () => taps,
      choose: (t: EditTarget | null) => stage.choose(t),
      // As Add a marker does: exactly where the view is, turned the same way.
      markerHere: (id: string) => stage.setMarker(id, stage.viewTransform()),
      lookAround: (on: boolean) => stage.lookAround(on),
      editing: (on: boolean) => stage.editing(on),
      view: () => stage.viewTransform(),
      transform: (id: string) => stage.transform(objectId(id)),
      // Where a point of the scene is on the view, in CSS pixels.
      onView: (x: number, y: number, z: number) =>
        toView(stage.viewTransform(), lens, canvas.clientWidth, canvas.clientHeight, { x, y, z }),
      amberInFrame,
      pick: (x: number, y: number) => stage.pick(x, y),
      inShot: () => stage.inShot(),
      stop: () => {
        stage.stopLive();
        stage.dispose();
      },
    },
  });
}

/**
 * An interactive film's scene, live on the page's canvas, with a key and a chest the viewer can
 * move (spec 23), seen from above. The page is made long enough to scroll.
 */
async function viewerMoves() {
  document.body.style.minHeight = '3000px';
  const canvas = document.getElementById('stage') as HTMLCanvasElement;
  const stage = await createBabylonStage({ canvas, models, renderer: 'webgl2' });
  const [key, chest, wall] = [objectId('key'), objectId('chest'), objectId('wall')];
  const down = Math.PI / 5;
  const prop = (id: ObjectId, size: Vec3, x: number, z: number) => ({
    id,
    model: { standIn: id, size },
    class: 'Prop' as const,
    transform: { ...IDENTITY, position: { x, y: 0, z } },
  });
  await stage.load({
    backdrop: { ground: backstageId('storystage/Ground/grass') },
    objects: [
      prop(key, { x: 0.12, y: 0.05, z: 0.05 }, 1.5, 0),
      prop(chest, { x: 1, y: 0.8, z: 0.7 }, -1.5, 0),
      prop(wall, { x: 1, y: 1.5, z: 0.2 }, 0, 2.5),
    ],
    camera: {
      transform: {
        ...IDENTITY,
        position: { x: 0, y: 5, z: -6 },
        rotation: { x: Math.sin(down / 2), y: 0, z: 0, w: Math.cos(down / 2) },
      },
    },
    markers: [],
  });
  const heard: StageEvent[] = [];
  const over: (ObjectId | null)[] = [];
  stage.onEvent((e) => heard.push(e));
  stage.viewer.onHover((object) => over.push(object));
  stage.watch([{ kind: 'viewerMove', objects: [key, chest] }]);
  const start = performance.now();
  let frames = 0;
  stage.startLive(() => {
    stage.seek(((performance.now() - start) * 1000) as Micros);
    frames++;
  });
  Object.assign(window, {
    viewerMoves: {
      frames: () => frames,
      heard: () => heard.filter((e) => ['click', 'key', 'drag', 'dropped'].includes(e.kind)),
      over: () => over,
      place: (id: string) => stage.transform(objectId(id)),
      middle: (id: string) => stage.viewer.middle(objectId(id)),
      allow: (on: boolean) => stage.viewer.allow(on),
      stop: () => {
        stage.stopLive();
        stage.dispose();
      },
    },
  });
}

/** The studio's amber, as drawn. */
function isAmber(r: number, g: number, b: number): boolean {
  return r > 200 && g > 150 && g < 210 && b < 110;
}

/** Live on the page's canvas: the real input path, and frames drawn against the clock. */
async function goLive(quality: 'low' | 'standard' = 'standard') {
  const canvas = document.getElementById('stage') as HTMLCanvasElement;
  // Its size on the page is the page's, as in the apps, however small it's drawn.
  Object.assign(canvas.style, { width: `${W}px`, height: `${H}px` });
  const stage = await createBabylonStage({ canvas, models, renderer: 'webgl2', quality });
  const setup = { ...redCat, objects: [{ ...redCat.objects[0]!, transform: IDENTITY }] };
  await stage.load(setup);
  const heard: StageEvent[] = [];
  stage.onEvent((e) => heard.push(e));
  let frames = 0;
  const start = performance.now();
  const clock = () => micros((performance.now() - start) / 1000);
  stage.startLive(() => {
    stage.seek(clock());
    frames++;
  });
  Object.assign(window, {
    stageLive: {
      heard: () => heard,
      frames: () => frames,
      time: () => stage.time(),
      stop: () => stage.stopLive(),
    },
  });
}

/**
 * One visit there and back, as the studio does it (1 Jan 2027): the Production stage's picture, then
 * the Screening room's, with the hidden stage that measures the film beside it, and `play` seconds
 * of it. Each stage is let go of before the next view's is made, and the hidden one as soon as it has
 * measured. `dropped` counts the times the browser took a picture's WebGL away, even if it came back.
 */
async function visit(
  cast: readonly { url: string; class: 'Biped' | 'Prop' }[],
  play: number,
  renderer: 'auto' | 'webgpu' | 'webgl2' = 'webgl2',
  [width, height]: readonly [number, number] = [W, H],
) {
  const named = cast.map((c, i) => ({ ...c, id: backstageId(`test/${c.class}/visit-${i}`) }));
  const models: ModelSource = {
    find: (id) => {
      const c = named.find((n) => n.id === id);
      return c ? { url: c.url, joints: c.class === 'Biped' ? [] : 'prop-only' } : null;
    },
  };
  const beyond = objectId('beyond');
  const place = (x: number, z: number) => ({ ...IDENTITY, position: { x, y: 0, z } });
  // People in front, things behind them, each in a row.
  const row = (kind: 'Biped' | 'Prop', z: number) =>
    named
      .filter((c) => c.class === kind)
      .map(({ id }, i, all) => ({
        id: objectId(`${kind === 'Biped' ? 'p' : 't'}${i}`),
        model: id,
        class: kind,
        transform: place((i - (all.length - 1) / 2) * 1.5, z),
      }));
  const setup: SceneSetup = {
    backdrop: BACKDROP_TEMPLATES.find((t) => t.id === 'grass')!.backdrop,
    objects: [...row('Biped', 0), ...row('Prop', 4)],
    camera: { transform: { ...IDENTITY, position: { x: 0, y: 2, z: -6 } } },
    markers: [{ id: beyond, transform: place(0, 14) }],
  };
  let dropped = 0;
  const open = async (hidden: boolean) => {
    const canvas = document.createElement('canvas');
    if (hidden) {
      canvas.width = 1280;
      canvas.height = 720;
    } else {
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      document.body.append(canvas);
    }
    const lost = () => void dropped++;
    canvas.addEventListener('webglcontextlost', lost);
    const stage = await createBabylonStage({
      canvas,
      models,
      offscreen: hidden,
      renderer: hidden ? 'webgl2' : renderer,
    });
    if (!hidden) stage.startLive();
    const close = () => {
      canvas.removeEventListener('webglcontextlost', lost);
      stage.dispose();
      canvas.remove();
    };
    return { stage, close };
  };
  const loaded = async ({ stage }: Awaited<ReturnType<typeof open>>, from: number) => {
    await stage.load(setup);
    noneMissing(stage);
    return Math.round(performance.now() - from);
  };
  // A picture that's one colour shows nothing. This fails too if the graphics have gone.
  const shows = async ({ stage }: Awaited<ReturnType<typeof open>>) => {
    const { data } = await stage.renderFrame();
    const colours = new Set<number>();
    for (let i = 0; i < data.length; i += 4 * 997)
      colours.add((data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!);
    return colours.size > 20;
  };

  let start = performance.now();
  const production = await open(false);
  let productionMs: number;
  let productionShows: boolean;
  try {
    productionMs = await loaded(production, start);
    await playLive(production.stage, 0, 1);
    productionShows = await shows(production);
  } finally {
    production.close();
  }

  start = performance.now();
  const screening = await open(false);
  try {
    const hidden = await open(true);
    try {
      await loaded(hidden, start);
    } finally {
      hidden.close();
    }
    const screeningMs = await loaded(screening, start);
    const { stage } = screening;
    const command = commandsFor(stage);
    stage.schedule(
      setup.objects
        .filter((o) => o.class === 'Biped')
        .map(({ id }) => command({ object: id, kind: 'walk', to: beyond, gait: 'walk' }, 0)),
    );
    const live = await playLive(stage, 0, play);
    return {
      renderer: stage.renderer,
      productionMs,
      screeningMs,
      fps: live.fps,
      slowest: live.slowest,
      shows: productionShows && (await shows(screening)),
      dropped,
    };
  } finally {
    screening.close();
  }
}

/**
 * What view and occlusion events would cost each frame, in microseconds, for decision 0051.
 * Alice's tests, on boxes round the objects: view projects each box's eight corners through the
 * camera, and occlusion also compares the picture rectangles of every pair. Nothing is drawn.
 * On a reference device, open this page and call `stageHarness.eventCost(30)` in the console.
 */
function eventCost(objects: number) {
  const scale = H / (2 * Math.tan(0.25));
  const corner = (o: number, i: number) => {
    const x = (o % 6) - 3 + (i & 1 ? 0.25 : -0.25);
    const y = i & 2 ? 1 : 0;
    const z = Math.floor(o / 6) * 2 + (i & 4 ? 0.25 : -0.25) + 8;
    return { x: W / 2 - (x / z) * scale, y: H / 2 - ((y - 1) / z) * scale, inFront: z > 0 };
  };
  const rectangles = () => {
    const out = [];
    for (let o = 0; o < objects; o++) {
      let left = Infinity;
      let right = -Infinity;
      let top = Infinity;
      let bottom = -Infinity;
      for (let i = 0; i < 8; i++) {
        const p = corner(o, i);
        left = Math.min(left, p.x);
        right = Math.max(right, p.x);
        top = Math.min(top, p.y);
        bottom = Math.max(bottom, p.y);
      }
      out.push({ left, right, top, bottom });
    }
    return out;
  };
  const inView = (r: ReturnType<typeof rectangles>[number]) =>
    r.left < W && r.right > 0 && r.top < H && r.bottom > 0;
  const occluding = (list: ReturnType<typeof rectangles>) => {
    let found = 0;
    for (let a = 0; a < list.length; a++)
      for (let b = a + 1; b < list.length; b++) {
        const p = list[a]!;
        const q = list[b]!;
        if (p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom) found++;
      }
    return found;
  };
  const RUNS = 2000;
  const time = (work: () => number) => {
    let sink = 0;
    const start = performance.now();
    for (let i = 0; i < RUNS; i++) sink += work();
    const each = ((performance.now() - start) / RUNS) * 1000;
    return sink >= 0 ? each : 0;
  };
  // The first pass runs before the browser has optimised the code, so it's thrown away.
  const average = (work: () => number) => {
    time(work);
    return time(work);
  };
  return {
    objects,
    pairs: (objects * (objects - 1)) / 2,
    view: average(() => rectangles().filter(inView).length),
    occlusion: average(() => occluding(rectangles())),
  };
}

/**
 * WP4.6: a humanoid in one of the shared clips' poses, `seconds` in, from the front and a
 * little to its left. With no `url`, the small humanoid in `tiny-model.ts`. For looking at
 * how a clip plays on a model it wasn't made on.
 */
async function humanPicture(
  clip: string,
  seconds: readonly number[],
  url: string = tinyHumanUrl(),
  joints: readonly string[] = [],
) {
  const id = objectId('person');
  const person = backstageId('test/Biped/person');
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const stage = await createBabylonStage({
    canvas,
    models: { find: (b) => (b === person ? { url, joints: joints.map(jointName) } : null) },
    offscreen: true,
    renderer: 'webgl2',
  });
  await stage.load({
    backdrop: BACKDROP_TEMPLATES.find((t) => t.id === 'grass')!.backdrop,
    objects: [{ id, model: person, class: 'Biped', transform: IDENTITY }],
    camera: { transform: IDENTITY },
    markers: [],
  });
  stage.schedule([
    {
      seq: 1,
      object: objectId('camera'),
      start: 0,
      duration: 0,
      style: 'beginAndEndAbruptly',
      kind: 'shot',
      shot: 'wide',
      targets: [id],
    },
  ]);
  stage.seek(micros(0.01));
  const inside = stage as unknown as {
    views: Map<string, ObjectView>;
    timeline: { need(o: string): ObjectState; transform(o: string): typeof IDENTITY };
  };
  const view = inside.views.get(id)!;
  const library = await loadHumanLibrary();
  const out = [];
  for (const s of seconds) {
    const human = samplePose(library.get(clip)!, s);
    view.show(inside.timeline.need(id), inside.timeline.transform(id), { human });
    const frame = await stage.renderFrame();
    const c = document.createElement('canvas');
    c.width = frame.width;
    c.height = frame.height;
    c.getContext('2d')!.putImageData(
      new ImageData(new Uint8ClampedArray(frame.data), frame.width, frame.height),
      0,
      0,
    );
    out.push(c.toDataURL('image/png'));
  }
  stage.dispose();
  return out;
}

/**
 * WP4c: any scene, with its models given by address, its commands run, and a picture at each of
 * `seconds`. For looking at the character actions on real models.
 */
async function scenePictures(
  setup: SceneSetup,
  commands: readonly StageCommand[],
  seconds: readonly number[],
  files: Readonly<Record<string, { url: string; joints: readonly string[]; gait?: 'hop' }>>,
  quality: 'low' | 'standard' = 'standard',
) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const stage = await createBabylonStage({
    canvas,
    models: {
      find: (id) => {
        const file = files[id];
        return file
          ? {
              url: file.url,
              joints: file.joints.map(jointName),
              ...(file.gait ? { gait: file.gait } : {}),
            }
          : null;
      },
    },
    offscreen: true,
    renderer: 'webgl2',
    quality,
  });
  // A backdrop may be named by its template.
  const backdrop = setup.backdrop as unknown;
  if (typeof backdrop === 'string')
    setup = { ...setup, backdrop: BACKDROP_TEMPLATES.find((t) => t.id === backdrop)!.backdrop };
  await stage.load(setup);
  // A duration below zero means the action's own, from naturalDuration, as a block asks for it.
  for (const c of commands) {
    const { seq, start, duration, style, ...action } = c;
    void seq;
    void style;
    const own =
      duration < 0
        ? (stage.answer({ kind: 'naturalDuration', action, at: start } as StageQuery)
            .value as number)
        : duration;
    stage.schedule([{ ...c, duration: own }]);
  }
  const out = [];
  for (const s of seconds) {
    stage.seek(micros(s));
    const frame = await stage.renderFrame();
    const c = document.createElement('canvas');
    c.width = frame.width;
    c.height = frame.height;
    c.getContext('2d')!.putImageData(
      new ImageData(new Uint8ClampedArray(frame.data), frame.width, frame.height),
      0,
      0,
    );
    out.push(c.toDataURL('image/png'));
  }
  stage.dispose();
  return out;
}

/**
 * WP8.3: the sky's colour, top left, through a one-second crossfade from the grass template's
 * light blue sky to the moon's near black: at its start, half way and at its end. Then one that
 * `endCrossfade` ends as it starts: the new sky at once, and still after going on and back.
 */
async function crossfadeSky() {
  const stage = await offscreenStage();
  const setup = (template: string): SceneSetup => ({
    backdrop: BACKDROP_TEMPLATES.find((t) => t.id === template)!.backdrop,
    objects: [],
    camera: redCat.camera,
    markers: [],
  });
  await stage.load(setup('grass'));
  const pixel = async () => {
    const frame = await stage.renderFrame();
    const p = (5 * W + 5) * 4;
    return [frame.data[p]!, frame.data[p + 1]!, frame.data[p + 2]!];
  };
  const out: number[][] = [await pixel()];
  await stage.load(setup('moon'), { crossfade: micros(1) });
  for (const t of [0, 0.5, 1]) {
    stage.seek(micros(t));
    out.push(await pixel());
  }
  await stage.load(setup('grass'));
  await stage.load(setup('moon'), { crossfade: micros(1) });
  stage.seek(micros(0));
  stage.endCrossfade();
  for (const t of [0, 0.5, 0]) {
    stage.seek(micros(t));
    out.push(await pixel());
  }
  stage.dispose();
  return out;
}

/**
 * WP26.2: a ball lit by a picture, as the Sun is, at night, marked as glowing and not. What the
 * mark changes is its glow. Each `Spread` is the share of the picture that changed, and how wide
 * and tall that part is, as shares of the picture's height.
 */
/** WP26.3: a crate's shadow on the ground, drawn every way a frame can be. */
async function shadowCheck(renderer: 'auto' | 'webgl2') {
  let used = '';
  let lights = 0;
  const draw = async (
    how: {
      shadows?: boolean;
      low?: boolean;
      opacity?: number;
      picture?: boolean;
      away?: boolean;
      crates?: number;
      up?: number;
      leaving?: boolean;
    } = {},
  ) => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const stage = await createBabylonStage({
      canvas,
      renderer,
      ...(how.low ? { quality: 'low' as const } : { offscreen: true }),
    });
    used = stage.renderer;
    const down = Math.PI / 12;
    const setup: SceneSetup = {
      backdrop: BACKDROP_TEMPLATES.find((t) => t.id === 'grass')!.backdrop,
      objects: Array.from({ length: how.crates ?? 1 }, () => ({
        id: objectId('crate'),
        model: { standIn: 'crate' },
        class: 'Prop' as const,
        transform: { ...IDENTITY, position: { x: 0, y: how.up ?? 0, z: 0 } },
        ...(how.opacity === undefined ? {} : { opacity: how.opacity }),
      })),
      camera: {
        transform: {
          ...IDENTITY,
          position: { x: 0, y: 3.5, z: -5 },
          rotation: { x: Math.sin(down), y: 0, z: 0, w: Math.cos(down) },
        },
      },
      markers: [],
      ...(how.shadows === undefined ? {} : { shadows: how.shadows }),
    };
    await stage.load(setup);
    stage.schedule([
      {
        seq: 1,
        object: objectId('camera'),
        start: 0 as never,
        duration: micros(4),
        style: 'beginAndEndAbruptly',
        kind: 'moveTo',
        target: { x: 1, y: 3.5, z: -5 },
      },
    ]);
    stage.seek(micros(1));
    if (how.away) {
      await stage.renderFrame();
      stage.seek(micros(4));
      await stage.renderFrame();
      stage.seek(micros(1));
    }
    if (how.leaving) {
      // The next scene has only just begun, so the one leaving is all there is to see.
      await stage.load({ ...setup, objects: [] }, { crossfade: micros(1) });
      stage.seek(micros(0));
    }
    const frame =
      how.picture || how.low ? await stage.picture(micros(1), W, H) : await stage.renderFrame();
    lights = (stage as unknown as { scene: { lights: unknown[] } }).scene.lights.length;
    stage.dispose();
    return frame;
  };
  type Frame = Awaited<ReturnType<typeof draw>>;
  /** Pixels darker than the plain frame, and by how much on average; and the most any differs. */
  const against = (a: Frame, plain: Frame) => {
    let [dark, by, most] = [0, 0, 0];
    for (let p = 0; p < a.data.length; p += 4) {
      const drop = plain.data[p + 1]! - a.data[p + 1]!;
      for (const c of [0, 1, 2])
        most = Math.max(most, Math.abs(a.data[p + c]! - plain.data[p + c]!));
      if (drop <= 4) continue;
      dark++;
      by += drop;
    }
    return { dark: dark / (a.data.length / 4), by: dark ? by / dark : 0, most };
  };
  const off = await draw({ shadows: false });
  const on = await draw();
  const lightsOn = lights;
  return {
    used,
    lights: lightsOn,
    on: against(on, off),
    away: against(await draw({ away: true }), on).most,
    picture: against(await draw({ picture: true }), on).most,
    leaving: against(await draw({ leaving: true }), on).most,
    half: against(await draw({ opacity: 0.5 }), await draw({ opacity: 0.5, shadows: false })),
    hidden: against(await draw({ opacity: 0 }), await draw({ opacity: 0, shadows: false })).most,
    empty: against(await draw({ crates: 0 }), await draw({ crates: 0, shadows: false })).most,
    low: against(await draw({ low: true }), await draw({ low: true, shadows: false })),
    lowUp: against(
      await draw({ low: true, up: 3 }),
      await draw({ low: true, up: 3, shadows: false }),
    ),
    lowHigher: against(
      await draw({ low: true, up: 5 }),
      await draw({ low: true, up: 5, shadows: false }),
    ),
  };
}

/** WP26.4: a puff of smoke and rain, or whatever `commands` gives, drawn every way a frame can be. */
async function particleCheck() {
  const DRAWN_AT = micros(0.8);
  const box = objectId('box');
  const line = { start: micros(0), style: 'beginAndEndGently' as const };
  const smoke: StageCommand = {
    ...line,
    seq: 1,
    duration: micros(0.5),
    object: box,
    kind: 'effect',
    effect: 'smoke',
    size: 1.5,
    lingers: EFFECT_LINGERS.smoke,
  };
  const sky = (weather: 'rain' | 'clear', seq = 2): StageCommand => ({
    ...line,
    seq,
    duration: micros(0),
    object: SCENE,
    kind: 'weather',
    weather,
    heaviness: 0.6,
  });
  const draw = async (
    renderer: 'auto' | 'webgl2',
    commands: readonly StageCommand[],
    how: {
      low?: boolean;
      picture?: boolean;
      away?: boolean;
      leaving?: boolean;
      live?: boolean;
      room?: boolean;
    } = {},
  ) => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const stage = await createBabylonStage({
      canvas,
      renderer,
      ...(how.low ? { quality: 'low' as const } : { offscreen: true }),
    });
    const down = Math.PI / 40;
    const setup: SceneSetup = {
      backdrop: BACKDROP_TEMPLATES.find((t) => t.id === (how.room ? 'room' : 'grass'))!.backdrop,
      objects: [{ id: box, model: { standIn: 'box' }, class: 'Prop', transform: IDENTITY }],
      camera: {
        transform: {
          ...IDENTITY,
          position: { x: 0, y: 1.6, z: how.room ? -4.5 : -5 },
          rotation: { x: Math.sin(down), y: 0, z: 0, w: Math.cos(down) },
        },
      },
      markers: [],
    };
    await stage.load(setup);
    if (commands.length > 0) stage.schedule(commands);
    stage.seek(DRAWN_AT);
    if (how.away) {
      await stage.renderFrame();
      stage.seek(micros(2));
      await stage.renderFrame();
      stage.seek(DRAWN_AT);
    }
    if (how.leaving) {
      await stage.load({ ...setup, objects: [] }, { crossfade: micros(1) });
      stage.seek(micros(0));
    }
    const frame =
      how.picture || how.low ? await stage.picture(DRAWN_AT, W, H) : await stage.renderFrame();
    const used = stage.renderer;
    stage.dispose();
    return { data: frame.data, used };
  };
  type Frame = Awaited<ReturnType<typeof draw>>;
  /** The share of the picture that differs, the average difference, and the most. */
  const apart = (a: Frame, b: Frame) => {
    let [many, sum, most] = [0, 0, 0];
    for (let p = 0; p < a.data.length; p += 4) {
      const by = Math.max(...[0, 1, 2].map((c) => Math.abs(a.data[p + c]! - b.data[p + c]!)));
      if (by > 4) many++;
      sum += by;
      most = Math.max(most, by);
    }
    const all = a.data.length / 4;
    return { many: many / all, mean: sum / all, most };
  };
  const both = [smoke, sky('rain')];
  const of = async (renderer: 'auto' | 'webgl2') => {
    const plain = await draw(renderer, []);
    const on = await draw(renderer, both);
    const lowPlain = await draw(renderer, [], { low: true });
    return {
      on,
      report: {
        used: on.used,
        smoke: apart(await draw(renderer, [smoke]), plain),
        rain: apart(await draw(renderer, [sky('rain')]), plain),
        cleared: apart(await draw(renderer, [sky('rain', 2), sky('clear', 3)]), plain).most,
        away: apart(await draw(renderer, both, { away: true }), on).most,
        picture: apart(await draw(renderer, both, { picture: true }), on).most,
        leaving: apart(await draw(renderer, both, { leaving: true }), on).most,
        low: apart(await draw(renderer, both, { low: true }), lowPlain),
        // A room keeps rain out, in the frame, in a picture and at low quality (#1242).
        room: await Promise.all(
          [{}, { picture: true }, { low: true }].map(async (how) => {
            const dry = await draw(renderer, [], { ...how, room: true });
            return apart(await draw(renderer, [sky('rain')], { ...how, room: true }), dry).most;
          }),
        ),
      },
    };
  };
  const auto = await of('auto');
  const webgl2 = await of('webgl2');
  return { all: [auto.report, webgl2.report], agree: apart(auto.on, webgl2.on) };
}

/**
 * A red box in the middle of the Room, from outside each wall, above it and inside it, on one stage
 * that's shut, then opened, then shut again: how much of each picture is red, and whether the last
 * ones are the first ones again.
 */
async function openRoom(renderer: 'auto' | 'webgl2') {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const stage = await createBabylonStage({ canvas, renderer, offscreen: true });
  const { backdrop } = BACKDROP_TEMPLATES.find((t) => t.id === 'room')!;
  const look = (x: number, y: number, z: number, turn: number, down = 0) => {
    const [s, c, t, d] = [
      Math.sin(turn * Math.PI),
      Math.cos(turn * Math.PI),
      Math.sin(down * Math.PI),
      Math.cos(down * Math.PI),
    ];
    return {
      ...IDENTITY,
      position: { x, y, z },
      rotation: { x: c * t, y: s * d, z: -s * t, w: c * d },
    };
  };
  const from = {
    front: look(0, 1, -8, 0),
    behind: look(0, 1, 8, 0.5),
    right: look(8, 1, 0, -0.25),
    left: look(-8, 1, 0, 0.25),
    above: look(0, 6, -8, 0, 0.09),
    // A new scene's camera, exactly on the line of the front wall.
    line: look(0, 1.6, -5, 0),
  };
  const draw = async (roomOpen: boolean | undefined) => {
    const drawn: Record<string, Uint8ClampedArray> = {};
    for (const [name, transform] of Object.entries(from)) {
      await stage.load({
        backdrop: { ...backdrop, ...(roomOpen === undefined ? {} : { roomOpen }) },
        objects: [
          {
            id: objectId('box'),
            model: { standIn: 'box', shape: 'box', size: { x: 1, y: 1.6, z: 1 } },
            class: 'Prop',
            paint: '#ff0000',
            transform: IDENTITY,
          },
        ],
        camera: { transform },
        markers: [],
      });
      stage.seek(micros(0));
      drawn[name] = new Uint8ClampedArray((await stage.renderFrame()).data);
    }
    return drawn;
  };
  const red = (data: Uint8ClampedArray) => {
    let n = 0;
    for (let p = 0; p < data.length; p += 4)
      if (data[p]! > 90 && data[p + 1]! < 40 && data[p + 2]! < 40) n++;
    return n / (data.length / 4);
  };
  const same = (a: Uint8ClampedArray, b: Uint8ClampedArray) => a.every((v, i) => v === b[i]);
  const shut = await draw(undefined);
  const opened = await draw(true);
  const again = await draw(false);
  const used = stage.renderer;
  stage.dispose();
  return {
    used,
    shut: Object.fromEntries(Object.entries(shut).map(([k, d]) => [k, red(d)])),
    opened: Object.fromEntries(Object.entries(opened).map(([k, d]) => [k, red(d)])),
    again: Object.entries(shut).every(([k, d]) => same(d, again[k]!)),
    line: same(shut.line!, opened.line!),
  };
}

/**
 * #1242: heavy rain, seen from under a flat roof 8 m square, with rain and snow stopping at roofs
 * and not. The roof slides away between 1 and 2 seconds.
 */
async function roofCheck() {
  const roof = objectId('roof');
  const line = { style: 'beginAndEndGently' as const };
  const rain: StageCommand = {
    ...line,
    seq: 0,
    start: micros(0),
    duration: micros(0),
    object: SCENE,
    kind: 'weather',
    weather: 'rain',
    heaviness: 1,
  };
  const slide: StageCommand = {
    ...line,
    seq: 1,
    start: micros(1),
    duration: micros(1),
    object: roof,
    kind: 'moveTo',
    target: { x: 60, y: 3, z: 0 },
  };
  const draw = async (
    renderer: 'auto' | 'webgl2',
    seconds: number,
    how: { roofs?: boolean; dry?: boolean; low?: boolean; picture?: boolean; away?: boolean } = {},
  ) => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const stage = await createBabylonStage({
      canvas,
      renderer,
      roofs: how.roofs ?? true,
      ...(how.low ? { quality: 'low' as const } : { offscreen: true }),
    });
    await stage.load({
      backdrop: BACKDROP_TEMPLATES.find((t) => t.id === 'grass')!.backdrop,
      objects: [
        {
          id: roof,
          model: { standIn: 'roof', size: { x: 8, y: 0.2, z: 8 } },
          class: 'Prop',
          transform: { ...IDENTITY, position: { x: 0, y: 3, z: 0 } },
        },
      ],
      camera: { transform: { ...IDENTITY, position: { x: 0, y: 1.5, z: -3.5 } } },
      markers: [],
      shadows: false,
    });
    stage.schedule(how.dry ? [slide] : [rain, slide]);
    const at = micros(seconds);
    if (how.away) {
      stage.seek(micros(3 - seconds));
      await stage.renderFrame();
    }
    stage.seek(at);
    const frame =
      how.picture || how.low ? await stage.picture(at, W, H) : await stage.renderFrame();
    const used = stage.renderer;
    stage.dispose();
    return { data: frame.data, used };
  };
  type Frame = Awaited<ReturnType<typeof draw>>;
  /** How many pixels differ by more than a little, and the most any differs. */
  const apart = (a: Frame, b: Frame) => {
    let [many, most] = [0, 0];
    for (let p = 0; p < a.data.length; p += 4) {
      const by = Math.max(...[0, 1, 2].map((c) => Math.abs(a.data[p + c]! - b.data[p + c]!)));
      if (by > 4) many++;
      most = Math.max(most, by);
    }
    return { many, most };
  };
  const of = async (renderer: 'auto' | 'webgl2') => {
    const on = await draw(renderer, 0.5);
    const dry = await draw(renderer, 0.5, { dry: true });
    const gone = await draw(renderer, 2.5);
    return {
      on,
      report: {
        used: on.used,
        through: apart(await draw(renderer, 0.5, { roofs: false }), dry).many,
        stopped: apart(on, dry).many,
        gone: apart(gone, await draw(renderer, 2.5, { roofs: false })).most,
        away: apart(await draw(renderer, 0.5, { away: true }), on).most,
        picture: apart(await draw(renderer, 0.5, { picture: true }), on).most,
        low: {
          through: apart(
            await draw(renderer, 0.5, { roofs: false, low: true }),
            await draw(renderer, 0.5, { dry: true, low: true }),
          ).many,
          stopped: apart(
            await draw(renderer, 0.5, { low: true }),
            await draw(renderer, 0.5, { dry: true, low: true }),
          ).many,
        },
      },
    };
  };
  const auto = await of('auto');
  const webgl2 = await of('webgl2');
  return { all: [auto.report, webgl2.report], agree: apart(auto.on, webgl2.on).many };
}

/** WP26.4: what `streams` splashes and the weather cost a frame, against none, in milliseconds. */
async function particleCost(frames: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const stage = await createBabylonStage({ canvas });
  const id = (i: number) => objectId(`o${i}`);
  const setup: SceneSetup = {
    backdrop: BACKDROP_TEMPLATES.find((t) => t.id === 'grass')!.backdrop,
    objects: Array.from({ length: 5 }, (_, i) => ({
      id: id(i),
      model: { standIn: 'box' },
      class: 'Prop' as const,
      transform: { ...IDENTITY, position: { x: i - 2, y: 0, z: 0 } },
    })),
    camera: { transform: { ...IDENTITY, position: { x: 0, y: 1.6, z: -8 } } },
    markers: [],
  };
  const measure = async (streams: number, heaviness: number) => {
    await stage.load(setup);
    stage.reset();
    const line = { start: micros(0), style: 'beginAndEndGently' as const };
    stage.schedule([
      ...Array.from({ length: streams }, (_, i): StageCommand => ({
        ...line,
        seq: i,
        duration: micros(60),
        object: id(i % 5),
        kind: 'effect',
        effect: 'splash',
        size: 1,
        repeat: true,
        lingers: EFFECT_LINGERS.splash,
      })),
      ...(heaviness > 0
        ? [
            {
              ...line,
              seq: 99,
              duration: micros(0),
              object: SCENE,
              kind: 'weather',
              weather: 'snow',
              heaviness,
            } as StageCommand,
          ]
        : []),
    ]);
    stage.seek(micros(2));
    await stage.renderFrame();
    const began = performance.now();
    for (let i = 0; i < frames; i++) {
      stage.seek(micros(2 + i / 60));
      await stage.renderFrame();
    }
    return (performance.now() - began) / frames;
  };
  const none = await measure(0, 0);
  const some = await measure(3, 0);
  const full = await measure(3, 1);
  const again = await measure(0, 0);
  stage.dispose();
  return { renderer: stage.renderer, none, some, full, again };
}

/**
 * Placed lights (26.5): a spotlight, a lamp and a fourth light that gives none, over a crate at
 * night, compared with the same scene without them, with itself in a picture, after going away
 * and back, and as a crossfade begins, and on both renderers.
 */
async function lampCheck() {
  const DRAWN_AT = micros(1);
  const ids = ['spot', 'lamp', 'other', 'fourth'] as const;
  const LIGHTS: Record<(typeof ids)[number], LightLook> = {
    spot: { kind: 'spot', colour: '#ffffff', brightness: 1, reach: 12 },
    lamp: { kind: 'point', colour: '#ff8a3c', brightness: 1, reach: 5 },
    other: { kind: 'point', colour: '#4080ff', brightness: 1, reach: 4 },
    fourth: { kind: 'point', colour: '#ff0000', brightness: 1, reach: 30 },
  };
  const models: ModelSource = {
    find: (id) => {
      const light = LIGHTS[id.split('/').pop() as (typeof ids)[number]];
      // A light's file is never read.
      return light ? { url: 'no-such-file.glb', joints: 'prop-only', light } : null;
    },
  };
  const down = (degrees: number) => {
    const half = (degrees * Math.PI) / 360;
    return { x: Math.sin(half), y: 0, z: 0, w: Math.cos(half) };
  };
  const draw = async (
    renderer: 'auto' | 'webgl2',
    count: number,
    how: {
      low?: boolean;
      picture?: boolean;
      away?: boolean;
      leaving?: boolean;
      off?: boolean;
    } = {},
  ) => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const stage = await createBabylonStage({
      canvas,
      renderer,
      models,
      ...(how.low ? { quality: 'low' as const } : { offscreen: true }),
    });
    const places = { spot: [0, 4, -1], lamp: [-2, 1, -1], other: [2, 1, -1], fourth: [0, 2, 3] };
    const setup: SceneSetup = {
      backdrop: BACKDROP_TEMPLATES.find((t) => t.id === 'grass')!.backdrop,
      objects: [
        {
          id: objectId('crate'),
          model: { standIn: 'crate' },
          class: 'Prop',
          transform: IDENTITY,
        },
        ...ids.slice(0, count).map((id) => ({
          id: objectId(id),
          model: backstageId(`test/Prop/${id}`),
          class: 'Prop' as const,
          transform: {
            ...IDENTITY,
            position: { x: places[id][0]!, y: places[id][1]!, z: places[id][2]! },
            rotation: down(id === 'spot' ? 80 : 0),
          },
        })),
      ],
      camera: {
        transform: { ...IDENTITY, position: { x: 0, y: 3, z: -6 }, rotation: down(20) },
      },
      markers: [],
    };
    await stage.load(setup);
    const line = { start: micros(0), duration: micros(0), style: 'beginAndEndAbruptly' as const };
    stage.schedule([
      { ...line, seq: 1, object: SCENE, kind: 'light', from: 'above', colour: '#202840' },
      { ...line, seq: 2, object: SCENE, kind: 'light', from: 'below', colour: '#101420' },
      ...ids.slice(0, count).map((id, i): StageCommand => ({
        ...line,
        seq: 3 + i,
        start: micros(how.off ? 0.5 : 2),
        object: objectId(id),
        kind: 'lamp',
        brightness: 0,
      })),
    ]);
    stage.seek(DRAWN_AT);
    if (how.away) {
      await stage.renderFrame();
      stage.seek(micros(3));
      await stage.renderFrame();
      stage.seek(DRAWN_AT);
    }
    if (how.leaving) {
      await stage.load({ ...setup, objects: [] }, { crossfade: micros(1) });
      stage.seek(micros(0));
    }
    const frame =
      how.picture || how.low ? await stage.picture(DRAWN_AT, W, H) : await stage.renderFrame();
    const again = how.low ? await stage.picture(DRAWN_AT, W, H) : frame;
    const used = stage.renderer;
    const missing = stage.missing().length;
    stage.dispose();
    return { ...frame, again, used, missing };
  };
  type Frame = Awaited<ReturnType<typeof draw>>;
  const most = (a: { data: Uint8ClampedArray }, b: { data: Uint8ClampedArray }) => {
    let n = 0;
    for (let i = 0; i < a.data.length; i++) n = Math.max(n, Math.abs(a.data[i]! - b.data[i]!));
    return n;
  };
  /** How much of the picture is brighter for its lights. */
  const lit = (a: Frame, b: Frame) => {
    let n = 0;
    for (let p = 0; p < a.data.length; p += 4)
      if ([0, 1, 2].some((c) => a.data[p + c]! - b.data[p + c]! > 8)) n++;
    return (4 * n) / a.data.length;
  };
  const shots: Record<string, Frame> = {};
  for (const renderer of ['webgl2', 'auto'] as const) {
    shots[`${renderer} none`] = await draw(renderer, 0);
    shots[`${renderer} three`] = await draw(renderer, 3);
    shots[`${renderer} four`] = await draw(renderer, 4);
    shots[`${renderer} off`] = await draw(renderer, 3, { off: true });
    shots[`${renderer} picture`] = await draw(renderer, 3, { picture: true });
    shots[`${renderer} away`] = await draw(renderer, 3, { away: true });
    shots[`${renderer} leaving`] = await draw(renderer, 3, { leaving: true });
    shots[`${renderer} low`] = await draw(renderer, 3, { low: true });
    shots[`${renderer} low none`] = await draw(renderer, 0, { low: true });
  }
  const of = (renderer: string) => {
    const on = shots[`${renderer} three`]!;
    const to = (name: string) => most(on, shots[`${renderer} ${name}`]!);
    const low = shots[`${renderer} low`]!;
    return {
      used: on.used,
      missing: on.missing,
      lit: lit(on, shots[`${renderer} none`]!),
      low: lit(low, shots[`${renderer} low none`]!),
      // At low quality, the first picture after a load is the same as the next.
      first: most(low, low.again),
      off: most(shots[`${renderer} off`]!, shots[`${renderer} none`]!),
      fourth: to('four'),
      picture: to('picture'),
      away: to('away'),
      leaving: to('leaving'),
    };
  };
  return {
    webgl2: of('webgl2'),
    auto: of('auto'),
    apart: most(shots['webgl2 three']!, shots['auto three']!),
  };
}

/**
 * Camera looks (26.6): each look on its own, then all of them at once in a picture, after going
 * away and back and as a crossfade begins; a crossfade in which each scene keeps its own look;
 * and all of it on both renderers. A crate near the camera is on the left, and one further off is on the right.
 */
async function lookCheck() {
  const DRAWN_AT = micros(1);
  const crate = (name: string, x: number, z: number) => ({
    id: objectId(name),
    model: { standIn: 'crate' },
    class: 'Prop' as const,
    transform: { ...IDENTITY, position: { x, y: 0, z } },
  });
  const setup: SceneSetup = {
    backdrop: BACKDROP_TEMPLATES.find((t) => t.id === 'grass')!.backdrop,
    objects: [crate('near', 1, 0), crate('far', -3, 8)],
    camera: { transform: { ...IDENTITY, position: { x: 0, y: 1, z: -4 } } },
    markers: [],
  };
  const other: SceneSetup = { ...setup, objects: [crate('near', -1, 0)] };
  type Look = { kind: StageCommand['kind'] } & Record<string, unknown>;
  const grey: Look = { kind: 'colourLook', look: 'blackAndWhite' };
  const corners: Look = { kind: 'darkCorners', amount: 1 };
  const flare: Look = { kind: 'sunFlare', amount: 1 };
  const focus: Look = { kind: 'focus', target: objectId('far'), blur: 1 };
  const every = [{ ...grey, look: 'sepia' }, corners, flare, focus];
  const commands = (looks: readonly Look[], start: Micros) =>
    looks.map(
      (look, seq) =>
        ({
          seq,
          object: CAMERA,
          start,
          duration: micros(0),
          style: 'beginAndEndAbruptly',
          ...look,
        }) as unknown as StageCommand,
    );
  const draw = async (
    renderer: 'auto' | 'webgl2',
    looks: readonly Look[],
    how: {
      low?: boolean;
      picture?: boolean;
      away?: boolean;
      ended?: boolean;
      /** Crossfades to the other scene, with these looks, and draws this far into it. */
      to?: { looks: readonly Look[]; at: number };
      only?: boolean;
      faded?: boolean;
    } = {},
  ) => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const stage = await createBabylonStage({
      canvas,
      renderer,
      models: { find: () => null },
      ...(how.low ? { quality: 'low' as const } : { offscreen: true }),
    });
    await stage.load(how.only ? other : setup);
    stage.schedule(commands(looks, micros(0)));
    if (how.ended)
      stage.schedule(
        commands(
          [
            { ...grey, look: 'natural' },
            { ...corners, amount: 0 },
            { ...flare, amount: 0 },
            { ...focus, target: null },
          ],
          micros(0.5),
        ).map((c) => ({ ...c, seq: c.seq + 10 })),
      );
    if (how.faded)
      stage.schedule(commands([{ kind: 'fade', object: SCENE, to: 1, seq: 20 }], micros(0.2)));
    stage.seek(DRAWN_AT);
    if (how.away) {
      await stage.renderFrame();
      stage.seek(micros(3));
      await stage.renderFrame();
      stage.seek(DRAWN_AT);
    }
    if (how.to) {
      await stage.load(other, { crossfade: micros(1) });
      stage.schedule(commands(how.to.looks, micros(0)));
      stage.seek(micros(how.to.at));
    }
    const frame =
      how.picture || how.low ? await stage.picture(DRAWN_AT, W, H) : await stage.renderFrame();
    const used = stage.renderer;
    stage.dispose();
    return { ...frame, used };
  };
  type Frame = Awaited<ReturnType<typeof draw>>;
  const most = (a: { data: Uint8ClampedArray }, b: { data: Uint8ClampedArray }) => {
    let n = 0;
    for (let i = 0; i < a.data.length; i++) n = Math.max(n, Math.abs(a.data[i]! - b.data[i]!));
    return n;
  };
  /** How bright a tenth of the picture is on average, from its top left at these shares. */
  const bright = ({ data }: Frame, x: number, y: number) => {
    let [sum, count] = [0, 0];
    for (let row = Math.floor(y * H); row < Math.floor((y + 0.1) * H); row++)
      for (let col = Math.floor(x * W); col < Math.floor((x + 0.1) * W); col++) {
        const at = 4 * (row * W + col);
        sum += (data[at]! + data[at + 1]! + data[at + 2]!) / 3;
        count++;
      }
    return sum / count;
  };
  /** How crisp a side of the picture is: the most two neighbours differ by, in its sharpest row. */
  const crisp = ({ data }: Frame, side: 'left' | 'right') => {
    const [from, to] = side === 'left' ? [0, W / 2 - 1] : [W / 2, W - 1];
    let n = 0;
    for (let y = 0; y < H; y++)
      for (let x = from; x < to; x++) {
        const at = 4 * (y * W + x);
        n = Math.max(n, Math.abs(data[at]! - data[at + 4]!));
      }
    return n;
  };
  const brightest = ({ data }: Frame) =>
    data.reduce((n, x, i) => (i % 4 < 3 ? Math.max(n, x) : n), 0);
  const colourful = ({ data }: Frame) => {
    let n = 0;
    for (let i = 0; i < data.length; i += 4)
      n = Math.max(n, Math.abs(data[i]! - data[i + 1]!), Math.abs(data[i + 1]! - data[i + 2]!));
    return n;
  };
  const all: Partial<Record<'webgl2' | 'auto', Frame>> = {};
  const of = async (renderer: 'webgl2' | 'auto') => {
    const none = await draw(renderer, []);
    const everything = (all[renderer] = await draw(renderer, every));
    const cornered = await draw(renderer, [corners]);
    const flared = await draw(renderer, [flare]);
    const focused = await draw(renderer, [focus]);
    // Half way from a grey scene to one in its own colours, against each drawn alone and mixed.
    const mixed = await draw(renderer, [grey], { to: { looks: [], at: 0.5 } });
    const [before, after] = [
      await draw(renderer, [grey]),
      await draw(renderer, [], { only: true }),
    ];
    const byHand = {
      data: before.data.map((x, i) => (x + after.data[i]!) / 2),
    };
    const lowNone = await draw(renderer, [], { low: true });
    return {
      used: none.used,
      colours: { none: colourful(none), grey: colourful(before) },
      corners: {
        corner: bright(cornered, 0.9, 0.9) / bright(none, 0.9, 0.9),
        middle: bright(cornered, 0.45, 0.45) / bright(none, 0.45, 0.45),
      },
      flare: bright(flared, 0.05, 0) - bright(none, 0.05, 0),
      focus: {
        near: crisp(focused, 'left') / crisp(none, 'left'),
        far: crisp(focused, 'right') / crisp(none, 'right'),
      },
      black: brightest(await draw(renderer, every, { faded: true })),
      ended: most(none, await draw(renderer, every, { ended: true })),
      picture: most(everything, await draw(renderer, every, { picture: true })),
      away: most(everything, await draw(renderer, every, { away: true })),
      leaving: most(everything, await draw(renderer, every, { to: { looks: [], at: 0 } })),
      mixed: most(mixed, byHand),
      low: {
        flare: most(lowNone, await draw(renderer, [flare], { low: true })),
        grey: colourful(await draw(renderer, [grey], { low: true })),
        near: crisp(await draw(renderer, [focus], { low: true }), 'left') / crisp(lowNone, 'left'),
      },
    };
  };
  const [webgl2, auto] = [await of('webgl2'), await of('auto')];
  return { webgl2, auto, apart: most(all.webgl2!, all.auto!) };
}

/**
 * Focus blur in a picture as tall as a 4K export's (26.6), a narrow strip of one: how much the
 * light of a thin bright bar, out of focus, changes as it moves down a drawn pixel at a time.
 */
async function tallBlurCheck(renderer: 'auto' | 'webgl2') {
  // An unlit ball 200 m in radius, squashed to a bar: a stand-in would bring a label.
  const url = tinySunUrl(await png(8, 4, () => 'rgb(255, 255, 255)'));
  const canvas = document.createElement('canvas');
  canvas.width = 48;
  canvas.height = 2160;
  const stage = await createBabylonStage({
    canvas,
    renderer,
    models: { find: () => ({ url, joints: 'prop-only' }) },
    offscreen: true,
  });
  const away = 12;
  const turns = 0.1;
  // How many metres one drawn pixel is, that far away: two pixels are drawn for each of the frame's.
  const pixel = (2 * away * Math.tan(turns * Math.PI)) / (2 * canvas.height);
  // Two drawn pixels high, its edges between pixels' middles, so it's always two rows.
  const off = 0.25 * pixel;
  await stage.load({
    backdrop: {},
    shadows: false,
    objects: [
      {
        id: objectId('bar'),
        model: backstageId('test/Prop/ball'),
        class: 'Prop',
        transform: {
          ...IDENTITY,
          position: { x: 0, y: off, z: away },
          scale: { x: 3 / 200, y: (2 * pixel) / 200, z: 0.01 / 200 },
        },
      },
      // What's in focus: near, and out of the picture.
      {
        id: objectId('near'),
        model: { standIn: 'crate' },
        class: 'Prop',
        transform: { ...IDENTITY, position: { x: 0, y: 5, z: 2 } },
      },
    ],
    camera: { transform: IDENTITY },
    markers: [],
  });
  const now = { start: micros(0), duration: micros(0), style: 'beginAndEndAbruptly' };
  stage.schedule([
    { seq: 1, object: SCENE, kind: 'atmosphere', colour: '#000000', ...now },
    { seq: 2, object: CAMERA, kind: 'lens', verticalAngle: turns, ...now },
    { seq: 3, object: CAMERA, kind: 'focus', target: objectId('near'), blur: 0.3, ...now },
    {
      ...{ ...now, seq: 4, object: objectId('bar'), kind: 'moveTo', duration: micros(1) },
      target: { x: 0, y: off - 8 * pixel, z: away },
    },
    // Then out of the picture, to see how much of the light isn't its own.
    {
      ...{ ...now, seq: 5, object: objectId('bar'), kind: 'moveTo', start: micros(1.5) },
      target: { x: 50, y: 0, z: away },
    },
  ] as unknown as StageCommand[]);
  const lightAt = async (seconds: number) => {
    stage.seek(micros(seconds));
    const { data } = await stage.renderFrame();
    return data.reduce((sum, x, i) => (i % 4 < 3 ? sum + x : sum), 0);
  };
  const without = await lightAt(2);
  const light: number[] = [];
  for (let step = 0; step < 8; step++) light.push((await lightAt(step / 8)) - without);
  const used = stage.renderer;
  stage.dispose();
  const mean = light.reduce((a, b) => a + b, 0) / light.length;
  return { used, mean, changes: (Math.max(...light) - Math.min(...light)) / mean };
}

async function glowCheck(renderer: 'auto' | 'webgl2') {
  const url = tinySunUrl(await png(8, 4, () => 'rgb(255, 120, 20)'));
  const wall = { id: objectId('wall'), model: { standIn: 'wall', size: { x: 6, y: 6, z: 0.2 } } };
  let used = '';
  const draw = async (
    glows: boolean,
    {
      hidden = false,
      fade = 0,
      size,
    }: { hidden?: boolean; fade?: number; size?: [number, number] } = {},
  ) => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const models: ModelSource = {
      find: () => ({ url, joints: 'prop-only', ...(glows ? { glows } : {}) }),
    };
    const stage = await createBabylonStage({ canvas, offscreen: true, renderer, models });
    used = stage.renderer;
    await stage.load({
      backdrop: BACKDROP_TEMPLATES.find((t) => t.id === 'moon')!.backdrop,
      objects: [
        {
          id: objectId('ball'),
          model: backstageId('test/Prop/ball'),
          class: 'Prop',
          transform: {
            ...IDENTITY,
            position: { x: 0, y: 2, z: 0 },
            scale: { x: 0.002, y: 0.002, z: 0.002 },
          },
        },
        ...(hidden
          ? [
              {
                ...wall,
                class: 'Prop' as const,
                transform: { ...IDENTITY, position: { x: 0, y: -1, z: -1 } },
              },
            ]
          : []),
      ],
      camera: { transform: { ...IDENTITY, position: { x: 0, y: 2, z: -5 } } },
      markers: [],
    });
    if (fade)
      stage.schedule([
        {
          seq: 1,
          object: objectId('scene'),
          start: 0 as never,
          duration: 0 as never,
          style: 'beginAndEndAbruptly',
          kind: 'fade',
          to: fade,
        },
      ]);
    stage.seek(micros(0.1));
    const frame = size ? await stage.picture(micros(0.1), ...size) : await stage.renderFrame();
    stage.dispose();
    return frame;
  };
  type Frame = Awaited<ReturnType<typeof draw>>;
  const spread = (a: Frame, b: Frame) => {
    let n = 0;
    let [left, right, top, bottom] = [a.width, 0, a.height, 0];
    for (let p = 0; p < a.data.length; p += 4) {
      const apart = [0, 1, 2].reduce(
        (sum, c) => sum + Math.abs(a.data[p + c]! - b.data[p + c]!),
        0,
      );
      if (apart <= 24) continue;
      n++;
      const x = (p / 4) % a.width;
      const y = Math.floor(p / 4 / a.width);
      [left, right] = [Math.min(left, x), Math.max(right, x + 1)];
      [top, bottom] = [Math.min(top, y), Math.max(bottom, y + 1)];
    }
    return {
      share: n / (a.width * a.height),
      wide: Math.max(0, right - left) / a.height,
      tall: Math.max(0, bottom - top) / a.height,
    };
  };
  const shapes: Record<string, [number, number]> = { small: [W / 4, H / 4], long: [W, W / 4] };
  const glowing = await draw(true);
  const at = async (size: [number, number]) =>
    spread(await draw(true, { size }), await draw(false, { size }));
  return {
    renderer: used,
    frame: spread(glowing, await draw(false)),
    picture: spread(glowing, await draw(true, { size: [W, H] })).share,
    small: await at(shapes.small!),
    long: await at(shapes.long!),
    hidden: spread(await draw(true, { hidden: true }), await draw(false, { hidden: true })).share,
    black: (await draw(true, { fade: 1 })).data.reduce(
      (most, v, i) => (i % 4 === 3 ? most : Math.max(most, v)),
      0,
    ),
  };
}

/** A PNG `width` by `height` pixels, each the CSS colour `colour(x, y)` gives. */
async function png(width: number, height: number, colour: (x: number, y: number) => string) {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d')!;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      context.fillStyle = colour(x, y);
      context.fillRect(x, y, 1, 1);
    }
  const blob = await canvas.convertToBlob({ type: 'image/png' });
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * One frame of an empty scene with `backdrop`, on a stage whose Backstage has only `items` (id
 * to glTF address), seen from 2 m up looking along +Z; and what the stage couldn't find.
 */
async function backdropFrame(
  backdrop: SceneSetup['backdrop'],
  items: ReadonlyMap<BackstageId, string>,
  commands: readonly StageCommand[] = [],
) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const stage = await createBabylonStage({
    canvas,
    models: { find: (id) => (items.has(id) ? { url: items.get(id)!, joints: [] } : null) },
    offscreen: true,
    renderer: 'webgl2',
  });
  await stage.load({
    backdrop,
    objects: [],
    camera: { transform: { ...IDENTITY, position: { x: 0, y: 2, z: 0 } } },
    markers: [],
  });
  stage.schedule(commands);
  stage.seek(micros(0));
  const { data } = await stage.renderFrame();
  const missing = stage.missing();
  stage.dispose();
  return { data, missing };
}

/** The mean colour of a frame's rows `from` to `to`, and how far its brightness ranges. */
function rows(data: Uint8ClampedArray, from: number, to: number) {
  const sum = [0, 0, 0];
  let low = 255;
  let high = 0;
  for (let y = from; y < to; y++)
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) sum[c]! += data[p + c]!;
      const light = (data[p]! + data[p + 1]! + data[p + 2]!) / 3;
      low = Math.min(low, light);
      high = Math.max(high, light);
    }
  const n = (to - from) * W;
  return { mean: sum.map((s) => Math.round(s / n)), range: Math.round(high - low) };
}

/**
 * Spec 17 section 2: the grass template's ground, near the camera, drawn flat (no item), with a
 * texture of its own colour, with a black and white check, and with an item that can't be read.
 */
async function groundTextures() {
  const backdrop = BACKDROP_TEMPLATES.find((t) => t.id === 'grass')!.backdrop;
  const grass = backdrop.ground!;
  const tile = async (colour: (x: number, y: number) => string) =>
    new Map([[grass, tinyGroundTileUrl(2, await png(8, 8, colour))]]);
  const near = async (items: ReadonlyMap<BackstageId, string>) => {
    const { data, missing } = await backdropFrame(backdrop, items);
    return { ...rows(data, 300, H), missing };
  };
  return {
    plain: await near(new Map()),
    own: await near(await tile(() => '#5f9e3a')),
    check: await near(await tile((x, y) => (((x >> 2) + (y >> 2)) % 2 ? '#ffffff' : '#000000'))),
    broken: await near(new Map([[grass, 'data:model/gltf-binary;base64,AAAA']])),
  };
}

/** The colour at (x, y). */
const at = (data: Uint8ClampedArray, x: number, y: number) => {
  const p = (y * W + x) * 4;
  return [data[p]!, data[p + 1]!, data[p + 2]!];
};

/**
 * Spec 17 section 2: a picture sky. Its picture is red where it faces +Z (u 0.47 to 0.53), blue
 * towards +X, green towards -X, bright above the horizon and dim below. Seen as it is, tinted by
 * an atmosphere colour half its own, and with no item.
 */
async function pictureSky() {
  const sky = backstageId('storystage/Sky/clearDay');
  const backdrop = { sky, lighting: backstageId('storystage/Lighting/clearDay') };
  const picture = await png(64, 32, (x, y) => {
    const level = y < 16 ? 'ff' : '66';
    if (x >= 30 && x < 34) return `#${level}0000`;
    return x < 30 ? `#0000${level}` : `#00${level}00`;
  });
  const items = new Map([[sky, tinySkyDomeUrl(picture)]]);
  const seen = await backdropFrame(backdrop, items);
  const half = await backdropFrame(backdrop, items, [
    {
      seq: 1,
      object: objectId('scene'),
      start: micros(0),
      duration: micros(0),
      style: 'beginAndEndAbruptly',
      kind: 'atmosphere',
      colour: '#576068',
    },
  ]);
  const none = await backdropFrame(backdrop, new Map());
  return {
    middleAbove: at(seen.data, W / 2, 60),
    middleBelow: at(seen.data, W / 2, H - 20),
    left: at(seen.data, 10, 60),
    right: at(seen.data, W - 10, 60),
    tinted: at(half.data, W / 2, 60),
    missing: seen.missing,
    without: { colour: at(none.data, W / 2, 60), missing: none.missing },
  };
}

/** A frame's pixels as a PNG `data:` address. */
function pngOf(data: Uint8ClampedArray) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(data), W, H), 0, 0);
  return canvas.toDataURL('image/png');
}

/**
 * For people to look at (spec 17 section 2): the grass template with a 2 m tile of a check over
 * its colour, and a picture sky whose picture is a grid with its middle marked.
 */
async function backdropPictures() {
  const grass = BACKDROP_TEMPLATES.find((t) => t.id === 'grass')!.backdrop;
  const check = await png(16, 16, (x, y) => (((x >> 3) + (y >> 3)) % 2 ? '#7bbd52' : '#447f26'));
  const ground = await backdropFrame(
    grass,
    new Map([[grass.ground!, tinyGroundTileUrl(2, check)]]),
  );
  const sky = backstageId('storystage/Sky/sunset');
  const grid = await png(128, 64, (x, y) => {
    if (x === 63 || x === 64) return '#ffffff';
    if (x % 8 === 0 || y % 4 === 0) return '#30204a';
    return y < 32 ? `rgb(${200 + y}, ${90 + y * 3}, 70)` : '#2a3a2a';
  });
  const picture = await backdropFrame(
    { ground: grass.ground, sky, lighting: backstageId('storystage/Lighting/sunset') },
    new Map([[sky, tinySkyDomeUrl(grid)]]),
  );
  return { ground: pngOf(ground.data), sky: pngOf(picture.data) };
}

/**
 * Plays the scene live from `from` for `seconds`, as the studio does, and counts the frames the
 * browser shows: frames a second, and the slowest frames (95th percentile), in milliseconds.
 */
async function playLive(
  stage: Awaited<ReturnType<typeof createBabylonStage>>,
  from: number,
  seconds: number,
) {
  const shown: number[] = [];
  let start = 0;
  stage.startLive(() => {
    const now = performance.now();
    if (!start) start = now;
    shown.push(now);
    stage.seek(micros(from + (now - start) / 1000));
  });
  await new Promise((done) => setTimeout(done, seconds * 1000));
  stage.stopLive();
  const gaps = shown.slice(1).map((t, i) => t - shown[i]!);
  const span = (shown.at(-1)! - shown[0]!) / 1000;
  return {
    fps: Math.round((gaps.length / Math.max(span, 0.001)) * 10) / 10,
    slowest: spread(gaps).p95,
  };
}

/** Stops a timing whose models didn't load: stand-ins cost next to nothing to draw. */
function noneMissing(stage: Awaited<ReturnType<typeof createBabylonStage>>) {
  const missing = stage.missing();
  if (missing.length > 0) throw new Error(`These didn't load: ${JSON.stringify(missing)}`);
}

/**
 * What a frame costs, for `frames` of them from `from`, 30 to a second, drawn one after another
 * as the studio draws them live: the same drawing, between the engine's own start and end of a
 * frame. Milliseconds, with `frame` the whole of it, the GPU's work included. Checked on
 * 23 Dec 2026 against live play too slow to reach 60: within 2%, on both renderers. Calling
 * `scene.render()` in a loop, as this did before, came out at up to 1.7 times that on WebGPU.
 */
async function timeFrames(
  stage: Awaited<ReturnType<typeof createBabylonStage>>,
  from: number,
  frames: number,
) {
  const inside = stage as unknown as {
    drawing: () => void;
    engine: {
      beginFrame(): void;
      endFrame(): void;
      readPixels(x: number, y: number, w: number, h: number): Promise<unknown>;
    };
  };
  // Camera looks get ready first: until then a live frame draws nothing, and would time as nothing.
  stage.seek(micros(from));
  await stage.renderFrame();
  const seek: number[] = [];
  const whole: number[] = [];
  let at = from;
  stage.startLive(() => {
    const start = performance.now();
    stage.seek(micros(at));
    seek.push(performance.now() - start);
  });
  const { drawing, engine } = inside;
  stage.stopLive();
  const draw = async (count: number) => {
    seek.length = whole.length = 0;
    const start = performance.now();
    for (let f = 0; f < count; f++) {
      at = from + f / 30;
      const began = performance.now();
      engine.beginFrame();
      drawing();
      engine.endFrame();
      whole.push(performance.now() - began);
    }
    // Waits for the GPU to finish what it was given.
    await engine.readPixels(0, 0, 1, 1);
    return (performance.now() - start) / count;
  };
  // Some first that aren't counted: they compile shaders, and make the buffers the rest use again.
  await draw(15);
  const frame = await draw(frames);
  return {
    seek: spread(seek),
    render: spread(whole.map((ms, i) => ms - seek[i]!)),
    frame: Math.round(frame * 100) / 100,
  };
}

/** Milliseconds: the mean, and the slowest but one in twenty. */
function spread(times: readonly number[]) {
  const sorted = [...times].sort((a, b) => a - b);
  const mean = times.reduce((s, t) => s + t, 0) / Math.max(1, times.length);
  const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0;
  return { mean: Math.round(mean * 100) / 100, p95: Math.round(p95 * 100) / 100 };
}

/** Makes commands that take as long as their actions do by themselves, as a block asks for it. */
function commandsFor(stage: Awaited<ReturnType<typeof createBabylonStage>>) {
  let seq = 0;
  return (c: object, start: number): StageCommand => {
    const timed = {
      seq: seq++,
      start: micros(start),
      duration: 0,
      style: 'beginAndEndGently',
      ...c,
    } as StageCommand;
    const { seq: _s, start: at, duration: _d, style: _st, ...action } = timed;
    void _s;
    void _d;
    void _st;
    const own = stage.answer({ kind: 'naturalDuration', action, at } as StageQuery).value as number;
    return { ...timed, duration: Math.max(own, micros(1)) };
  };
}

/**
 * WP4c and WP8.3: what characters cost each frame. `count` humanoids (the small one in
 * `tiny-model.ts`, or the model at `url`) stand, then walk round a wall looking at the first
 * of them, every third one waving, then crossfade into a second scene of the same. For each, at
 * 30 frames a second for `seconds`:
 * - `seek`: the stage's own work (timeline, poses, views), in milliseconds;
 * - `render`: handing the frame to the GPU;
 * - `frame`: the whole frame, the GPU's drawing included.
 *
 * Also how long the scene took to load, and to work out every walk (its walkable area included).
 * With `live` seconds, it also plays the walk live, as the studio does, and counts the frames the
 * browser shows (`liveFps`), at the `quality` asked for. On a reference device, `device.html`
 * runs it with Backstage's own people (#6).
 */
async function characterCost(
  count = 10,
  seconds = 2,
  url: string = tinyHumanUrl(),
  renderer: 'auto' | 'webgpu' | 'webgl2' = 'webgl2',
  quality: 'low' | 'standard' = 'standard',
  live = 0,
  [width, height]: readonly [number, number] = [W, H],
) {
  const canvas = document.createElement('canvas');
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  document.body.append(canvas);
  const person = backstageId('test/Biped/person');
  const stage = await createBabylonStage({
    canvas,
    models: { find: (id) => (id === person ? { url, joints: [] } : null) },
    renderer,
    quality,
  });
  const ids = Array.from({ length: count }, (_, i) => objectId(`p${i}`));
  const setup: SceneSetup = {
    backdrop: BACKDROP_TEMPLATES.find((t) => t.id === 'grass')!.backdrop,
    objects: [
      ...ids.map((id, i) => ({
        id,
        model: person,
        class: 'Biped' as const,
        transform: {
          ...IDENTITY,
          position: { x: ((i % 5) - 2) * 1.5, y: 0, z: Math.floor(i / 5) * 1.5 },
        },
      })),
      {
        id: objectId('wall'),
        model: { standIn: 'wall', size: { x: 6, y: 2, z: 0.3 } },
        class: 'Prop' as const,
        transform: { ...IDENTITY, position: { x: 0, y: 0, z: 9 } },
      },
    ],
    camera: { transform: { ...IDENTITY, position: { x: 0, y: 2, z: -8 } } },
    markers: [
      { id: objectId('beyond'), transform: { ...IDENTITY, position: { x: 0, y: 0, z: 14 } } },
    ],
  };
  const run = (from: number) => timeFrames(stage, from, Math.round(seconds * 30));
  const command = commandsFor(stage);

  const loadStart = performance.now();
  await stage.load(setup);
  noneMissing(stage);
  const loadMs = Math.round(performance.now() - loadStart);
  const standing = await run(0);

  const planning = performance.now();
  const acting: StageCommand[] = [];
  ids.forEach((id, i) => {
    acting.push(command({ object: id, kind: 'walk', to: objectId('beyond'), gait: 'walk' }, 3));
    if (i > 0) acting.push(command({ object: id, kind: 'lookAt', target: ids[0]! }, 3));
    if (i % 3 === 0) acting.push(command({ object: id, kind: 'gesture', gesture: 'wave' }, 3));
  });
  stage.schedule(acting);
  // Working out every walk's way round the wall, its walkable area included, and scheduling it.
  const planMs = Math.round(performance.now() - planning);
  const walking = await run(3.6);
  const liveFps = live > 0 ? await playLive(stage, 3.6, live) : null;

  await stage.load(setup, { crossfade: micros(seconds + 1) });
  const crossfade = await run(0);

  // Which GPU drew it: software (SwiftShader) in CI, the device's own otherwise.
  const { engine } = stage as unknown as {
    engine: { getGlInfo?(): { renderer: string } };
  };
  const gpu = engine.getGlInfo?.().renderer ?? '';
  stage.dispose();
  canvas.remove();
  return {
    count,
    renderer: stage.renderer,
    quality,
    size: `${width}x${height}`,
    gpu,
    loadMs,
    planMs,
    standing,
    walking,
    crossfade,
    ...(liveFps ? { liveFps } : {}),
  };
}

/** A scene for `effectCost`: people walking, and what's on. */
interface EffectScene {
  readonly people?: number;
  /** One item in the middle, by its model's address, glowing or not. */
  readonly item?: { readonly url: string; readonly glows: boolean };
  readonly shadows?: boolean;
  /** Lights placed in front of the people, up to three: a spotlight, then two that shine all round. */
  readonly lights?: number;
  /** Splashes that keep going, one to a person or a box, and how heavily it snows, 0 to 1. */
  readonly splashes?: number;
  readonly snow?: number;
  /** Camera looks: a colour look with dark corners, or those with focus blur too. */
  readonly looks?: 'colours' | 'focus';
  /** A set of this many things, by one model's address, and whether snow stops at them (#1242). */
  readonly set?: { readonly url: string; readonly count: number };
  readonly roofs?: boolean;
}

/**
 * WP26: what the stage's effects cost a frame, and the frames a second a scene with them plays
 * at live. Run with an effect and without, the difference is what it costs. `device.html` runs
 * it on the reference devices (spec 21, section 9).
 */
async function effectCost(
  {
    people = 0,
    item,
    shadows = false,
    lights = 0,
    splashes = 0,
    snow = 0,
    looks,
    set,
    roofs = true,
  }: EffectScene,
  quality: 'low' | 'standard' = 'standard',
  [width, height]: readonly [number, number] = [W, H],
  frames = 30,
  live = 0,
  url: string = tinyHumanUrl(),
  renderer: 'auto' | 'webgl2' = 'auto',
) {
  const canvas = document.createElement('canvas');
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  document.body.append(canvas);
  const person = backstageId('test/Biped/person');
  const thing = backstageId('test/Prop/item');
  const scenery = backstageId('test/Prop/scenery');
  const spot = backstageId('test/Prop/spot');
  const lamp = backstageId('test/Prop/lamp');
  const LIGHT = { colour: '#ffd9a0', brightness: 1, reach: 10 };
  const models: ModelSource = {
    find: (id) => {
      if (id === person) return { url, joints: [] };
      // A light's file is never read.
      if (id === spot || id === lamp)
        return {
          url: 'no-such-file.glb',
          joints: 'prop-only',
          light: { ...LIGHT, kind: id === spot ? 'spot' : 'point' },
        };
      if (id === scenery && set) return { url: set.url, joints: 'prop-only' };
      if (id !== thing || !item) return null;
      return { url: item.url, joints: 'prop-only', ...(item.glows ? { glows: true } : {}) };
    },
  };
  const stage = await createBabylonStage({ canvas, models, renderer, quality, roofs });
  try {
    const ids = Array.from({ length: people }, (_, i) => objectId(`p${i}`));
    const beyond = objectId('beyond');
    await stage.load({
      backdrop: BACKDROP_TEMPLATES.find((t) => t.id === 'grass')!.backdrop,
      objects: [
        ...ids.map((id, i) => ({
          id,
          model: person,
          class: 'Biped' as const,
          transform: {
            ...IDENTITY,
            position: {
              x: ((i % 5) - Math.min(people - 1, 4) / 2) * 1.5,
              y: 0,
              z: Math.floor(i / 5) * 1.5,
            },
          },
        })),
        ...(item
          ? [
              {
                id: objectId('item'),
                model: thing,
                class: 'Prop' as const,
                transform: { ...IDENTITY, position: { x: 0, y: 0, z: 4 } },
              },
            ]
          : []),
        ...Array.from({ length: set?.count ?? 0 }, (_, i) => ({
          id: objectId(`set${i}`),
          model: scenery,
          class: 'Prop' as const,
          transform: {
            ...IDENTITY,
            position: { x: ((i % 5) - 2) * 3, y: 0, z: 5 + Math.floor(i / 5) * 3 },
          },
        })),
        ...Array.from({ length: lights }, (_, i) => ({
          id: objectId(`light${i}`),
          model: i === 0 ? spot : lamp,
          class: 'Prop' as const,
          transform: { ...IDENTITY, position: { x: [0, -3, 3][i]!, y: 2.5, z: -3 } },
        })),
      ],
      camera: { transform: { ...IDENTITY, position: { x: 0, y: 2, z: -8 } } },
      markers: [{ id: beyond, transform: { ...IDENTITY, position: { x: 0, y: 0, z: 14 } } }],
      shadows,
    });
    const line = { start: micros(0), style: 'beginAndEndGently' as const };
    stage.schedule([
      ...ids.map((object, i): StageCommand => ({
        ...line,
        seq: i,
        duration: micros(8),
        object,
        kind: 'walk',
        to: beyond,
        gait: 'walk',
      })),
      ...Array.from({ length: splashes }, (_, i): StageCommand => ({
        ...line,
        seq: 100 + i,
        duration: micros(60),
        object: ids[i % ids.length]!,
        kind: 'effect',
        effect: 'splash',
        size: 1,
        repeat: true,
        lingers: EFFECT_LINGERS.splash,
      })),
      ...(snow > 0
        ? [
            {
              ...line,
              seq: 200,
              duration: micros(0),
              object: SCENE,
              kind: 'weather',
              weather: 'snow',
              heaviness: snow,
            } as StageCommand,
          ]
        : []),
      ...[
        ...(looks
          ? [
              { kind: 'colourLook', look: 'sepia' },
              { kind: 'darkCorners', amount: 1 },
            ]
          : []),
        ...(looks === 'focus' ? [{ kind: 'focus', target: ids[0], blur: 1 }] : []),
      ].map(
        (look, i) =>
          ({
            ...line,
            seq: 300 + i,
            duration: micros(0),
            object: CAMERA,
            ...look,
          }) as StageCommand,
      ),
    ]);
    noneMissing(stage);
    // From when a splash has all its drops in the air.
    const { frame, render, seek } = await timeFrames(stage, 1, frames);
    const { particles } = stage as unknown as { particles: { found: { count: number } } | null };
    const drawn = particles?.found.count ?? 0;
    const shining = Array.from({ length: lights }, (_, i) => {
      const { value } = stage.answer({
        kind: 'lamp',
        object: objectId(`light${i}`),
        at: micros(1),
      });
      return (value as LampLook).brightness > 0;
    }).filter(Boolean).length;
    const played = live > 0 ? await playLive(stage, 1, live) : null;
    return {
      frame,
      cpu: Math.round((render.mean + seek.mean) * 100) / 100,
      ...(played ? { fps: played.fps, slowest: played.slowest } : {}),
      ...(drawn > 0 ? { particles: drawn } : {}),
      ...(lights > 0 ? { lights: shining } : {}),
      renderer: stage.renderer,
    };
  } finally {
    stage.dispose();
    canvas.remove();
  }
}

/**
 * The same scene drawn by the renderer `auto` picks (WebGPU where the device has it) and by
 * WebGL2, read back by `renderFrame` and by `picture`: how far apart they are, on average,
 * in each colour (0 to 255), and the top and bottom rows' colours. Where there's no WebGPU,
 * `auto` is WebGL2, so they're the same.
 */
async function renderersAgree() {
  const frames = async (renderer: 'auto' | 'webgl2') => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const stage = await createBabylonStage({ canvas, models, offscreen: true, renderer });
    // Sky above and grass below, so a picture upside down can't pass.
    const grass = BACKDROP_TEMPLATES.find((t) => t.id === 'grass')!.backdrop;
    await stage.load({ ...redCat, backdrop: grass });
    const frame = await stage.renderFrame();
    const picture = await stage.picture(0, W, H);
    const used = stage.renderer;
    stage.dispose();
    return { used, frame: frame.data, picture: picture.data };
  };
  const a = await frames('auto');
  const b = await frames('webgl2');
  const apart = (x: Uint8ClampedArray, y: Uint8ClampedArray) => {
    let sum = 0;
    for (let p = 0; p < x.length; p += 4)
      sum +=
        Math.abs(x[p]! - y[p]!) + Math.abs(x[p + 1]! - y[p + 1]!) + Math.abs(x[p + 2]! - y[p + 2]!);
    return sum / ((x.length / 4) * 3);
  };
  const at = (data: Uint8ClampedArray, row: number) => {
    const p = (row * W + Math.floor(W / 2)) * 4;
    return [data[p]!, data[p + 1]!, data[p + 2]!];
  };
  return {
    renderer: a.used,
    frame: apart(a.frame, b.frame),
    picture: apart(a.picture, b.picture),
    top: { auto: at(a.frame, 2), webgl2: at(b.frame, 2) },
    bottom: { auto: at(a.frame, H - 3), webgl2: at(b.frame, H - 3) },
  };
}

/** What the page loaded, in bytes before compression, in order. */
function scripts() {
  return performance
    .getEntriesByType('resource')
    .filter((r) => r.name.endsWith('.js'))
    .map((r) => ({
      name: r.name.split('/').pop(),
      bytes: (r as PerformanceResourceTiming).decodedBodySize,
    }));
}

Object.assign(window, {
  stageHarness: {
    closedEarly,
    determinism,
    direction,
    skies,
    sample,
    darkPixels,
    groundTextures,
    backdropPictures,
    pictureSky,
    subjectShare,
    rendering,
    pictureCheck,
    glowCheck,
    shadowCheck,
    particleCheck,
    roofCheck,
    lampCheck,
    particleCost,
    jointPictureCheck,
    eventCost,
    characterCost,
    visit,
    effectCost,
    lookCheck,
    tallBlurCheck,
    renderersAgree,
    picture,
    humanPicture,
    scenePictures,
    fadedModel,
    fadedHair,
    firstCutOutFade,
    twoSidedPanel,
    openRoom,
    wordsInButton,
    clearGround,
    wordsBothWays,
    picturedBoard,
    picturesColour,
    shadowOnPicture,
    picturedShape,
    crossfadeSky,
    goLive,
    sceneView,
    viewerMoves,
    scripts,
  },
});
document.title = 'Stage harness ready';
