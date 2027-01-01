import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js';
import { Ray } from '@babylonjs/core/Culling/ray.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { Scene } from '@babylonjs/core/scene.js';
import {
  IDENTITY,
  STARTING_SIZE,
  TEXT_LETTERS,
  micros,
  objectId,
  type SceneObjectSetup,
  type SceneSetup,
  type StandIn,
} from '@storystage/story-api';
import { cmd } from '../testing/conformance.ts';
import { FakeStage } from '../testing/fake-stage.ts';
import { headlessEngine } from './headless.ts';
import { BabylonStage } from './stage.ts';

const score = objectId('score');

const setup = (more: Partial<SceneObjectSetup>): SceneSetup => ({
  backdrop: {},
  objects: [
    {
      id: score,
      model: { standIn: 'Score', size: { x: 3, y: 0.5, z: 0.1 } },
      class: 'Text',
      transform: IDENTITY,
      ...more,
    },
  ],
  camera: {
    transform: { ...IDENTITY, position: { x: 0, y: 0.5, z: -5 } },
  },
  markers: [],
});

/** Says each picture's words, and how big it is. Every letter is 50 across. */
const pictures: { words: string[]; width: number; height: number }[] = [];
/** Where there's ink in a picture, in its pixels. A canvas has none until a test asks for some. */
let ink: ((x: number, y: number) => boolean) | null = null;

class Canvas {
  readonly width: number;
  readonly height: number;
  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }
  getContext() {
    const { width, height } = this;
    const words: string[] = [];
    return {
      measureText: (text: string) => ({ width: text.length * 50 }),
      scale: () => undefined,
      fillText: (text: string) => words.push(text),
      getImageData: () => {
        pictures.push({ words, width, height });
        const data = new Uint8ClampedArray(width * height * 4);
        if (ink)
          for (let i = 0; i < width * height; i++)
            data[i * 4 + 3] = ink(i % width, Math.floor(i / width)) ? 255 : 0;
        return { data };
      },
    };
  }
}

const parts = (stage: BabylonStage) => {
  const { meshes } = (stage as unknown as { scene: Scene }).scene;
  const named = (name: string) => meshes.find((m) => m.name === name)!;
  return { words: named('score words'), sides: named('score sides'), body: named('score body') };
};
const size = (mesh: AbstractMesh) => {
  const { minimum, maximum } = mesh.getBoundingInfo();
  return { width: maximum.x - minimum.x, bottom: minimum.y, top: maximum.y };
};

const open: BabylonStage[] = [];
async function shown(more: Partial<SceneObjectSetup>, commands: Parameters<typeof cmd>[2][] = []) {
  const stage = new BabylonStage(headlessEngine());
  open.push(stage);
  await stage.load(setup(more));
  stage.schedule(commands.map((c) => cmd(1, 0, c)));
  return stage;
}
afterEach(() => {
  for (const stage of open.splice(0)) stage.dispose();
});

describe('3D text', () => {
  beforeEach(() => {
    pictures.length = 0;
    vi.stubGlobal('OffscreenCanvas', Canvas);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('says what its set-up gives it, then what it’s set to, one picture for each', async () => {
    const stage = await shown({ text: 'Score: 0' }, [
      { object: score, kind: 'text', text: 'Score: 10' },
    ]);
    const { words, body } = parts(stage);
    expect(words.isEnabled()).toBe(true);
    expect(body.isEnabled()).toBe(false);
    for (const t of [0.2, 0.5, 1.5, 2]) stage.seek(micros(t));
    expect(pictures.map((p) => p.words)).toEqual([['Score: 0'], ['Score: 10']]);
    stage.seek(micros(0.5));
    expect(pictures).toHaveLength(3);
  });

  it('stands on its origin, a line as tall as its box, and as wide as it comes', async () => {
    // What hangs below a line, as a “g” does: 28 of a line's 128.
    const below = (28 / 128) * 0.5;
    const one = size(parts(await shown({ text: 'Cat' })).words);
    expect(one.bottom).toBeCloseTo(-below);
    expect(one.top).toBeCloseTo(0.5 - below);
    expect(one.width).toBeCloseTo(((3 * 50 + 16) / 128) * 0.5);
    const two = size(parts(await shown({ text: 'Cat\nowl' })).words);
    expect(two.bottom).toBeCloseTo(-below);
    expect(two.top).toBeCloseTo(1 - below);
    expect(pictures.at(-1)!.words).toEqual(['Cat', 'owl']);
  });

  it('changes as a learner types its first words, without building the scene again', async () => {
    const stage = await shown({ text: 'C' });
    const before = parts(stage);
    for (const text of ['Ca', 'Cat', '', 'Cow']) {
      await stage.load(setup({ text }));
      expect(parts(stage).words).toBe(before.words);
      expect(before.words.isEnabled()).toBe(text !== '');
    }
    expect(pictures.map((p) => p.words[0])).toEqual(['C', 'Ca', 'Cat', 'Cow']);
  });

  it('is drawn the same from Backstage, where its shape says what it is', async () => {
    const model = { standIn: 'Hi', shape: 'text', size: STARTING_SIZE.text };
    const { words, body } = parts(await shown({ model, text: 'Hi' }));
    expect([words.isEnabled(), body.isEnabled()]).toEqual([true, false]);
    expect(size(words).top - size(words).bottom).toBeCloseTo(1);
  });

  it('keeps a very long text in a picture that every device can hold', async () => {
    const { words } = parts(await shown({ text: 'x'.repeat(1000) }));
    expect(pictures.at(-1)!.width).toBe(4096);
    expect(size(words).width).toBeCloseTo((50_016 / 128) * 0.5);
  });

  it('draws the first 1,000 characters of a text that a block made longer', async () => {
    const text = `${'🐱'.repeat(999)}ab`;
    await shown({}, [{ object: score, kind: 'text', text }]).then((s) => s.seek(micros(2)));
    expect(pictures.at(-1)!.words).toEqual([`${'🐱'.repeat(999)}a`]);
  });

  it('is in its paint, white without any, and fades', async () => {
    const colour = (stage: BabylonStage) =>
      (parts(stage).words.material as StandardMaterial).emissiveColor.toHexString();
    expect(colour(await shown({ text: 'Hi' }))).toBe('#FFFFFF');
    const stage = await shown({ text: 'Hi', paint: '#ff0000' }, [
      { object: score, kind: 'paint', paint: '#00ff00' },
      { object: score, kind: 'opacity', to: 0.25 },
    ]);
    expect(colour(stage)).toBe('#FF0000');
    stage.seek(micros(2));
    expect(colour(stage)).toBe('#00FF00');
    expect(parts(stage).words.visibility).toBe(0.25);
  });

  it('shows nothing for no words, and its stand-in until it has been given any', async () => {
    const none = parts(await shown({ text: '' }));
    expect([none.words.isEnabled(), none.body.isEnabled()]).toEqual([false, false]);
    const stage = await shown({}, [{ object: score, kind: 'text', text: 'Go!' }]);
    const { words, body } = parts(stage);
    expect([words.isEnabled(), body.isEnabled()]).toEqual([false, true]);
    stage.seek(micros(2));
    expect([words.isEnabled(), body.isEnabled()]).toEqual([true, false]);
    stage.seek(micros(0));
    expect([words.isEnabled(), body.isEnabled()]).toEqual([false, true]);
  });

  it('changes its first words without building the scene again', async () => {
    const stage = await shown({ text: 'One' });
    const { words } = parts(stage);
    await stage.load(setup({ text: 'Two' }));
    expect(parts(stage).words).toBe(words);
    expect(pictures.at(-1)!.words).toEqual(['Two']);
  });
});

describe('the sides of 3D text', () => {
  beforeEach(() => {
    pictures.length = 0;
    // One upright bar in the left half: 20 across, 60 down.
    ink = (x, y) => x >= 20 && x < 40 && y >= 30 && y < 90;
    vi.stubGlobal('OffscreenCanvas', Canvas);
  });
  afterEach(() => {
    ink = null;
    vi.unstubAllGlobals();
  });
  const cornersOf = (mesh: AbstractMesh) => {
    const all = mesh.getVerticesData('position')!;
    return Array.from({ length: all.length / 3 }, (_, i) => ({
      ...{ x: all[i * 3]!, y: all[i * 3 + 1]!, z: all[i * 3 + 2]! },
    }));
  };
  const most = (all: readonly number[]) => [Math.min(...all), Math.max(...all)];
  /** Shows a frame as seen from `z` metres along its depth. */
  const seenFrom = (stage: BabylonStage, z: number) => {
    const { scene } = stage as unknown as { scene: Scene };
    const camera = scene.activeCamera as TargetCamera;
    camera.position.set(0, 0.5, z);
    camera.computeWorldMatrix();
    scene.onBeforeCameraRenderObservable.notifyObservers(camera);
  };

  it('go round its ink, from one face to the other, as thick as its box', async () => {
    const { words, sides } = parts(await shown({ text: 'I' }));
    const corners = cornersOf(sides);
    const [back, front] = most(corners.map((c) => c.z)) as [number, number];
    expect(back).toBeCloseTo(-0.05);
    expect(front).toBeCloseTo(0.05);
    for (const { z } of cornersOf(words)) expect(Math.abs(z)).toBeCloseTo(0.05);
    // A line's 128 pixels are half a metre, and the picture is 66 across, with its middle at 0.
    const [left, right] = most(corners.map((c) => c.x)) as [number, number];
    expect(Math.abs(left - ((20 - 33) / 128) * 0.5)).toBeLessThan(0.005);
    expect(Math.abs(right - ((40 - 33) / 128) * 0.5)).toBeLessThan(0.005);
    const [low, high] = most(corners.map((c) => c.y)) as [number, number];
    expect(Math.abs(high - low - (60 / 128) * 0.5)).toBeLessThan(0.005);
  });

  it('are 8% as thick as its letters are tall, new or from a film that gives it no size', async () => {
    // Each has lines of 1 metre.
    const thick = async (model: StandIn) => {
      const { words } = parts(await shown({ model, text: 'I' }));
      const [back, front] = most(cornersOf(words).map((c) => c.z)) as [number, number];
      return (front - back) / TEXT_LETTERS;
    };
    expect(await thick({ standIn: 'I', shape: 'text', size: STARTING_SIZE.text })).toBeCloseTo(
      0.08,
    );
    expect(await thick({ standIn: 'I', shape: 'text' })).toBeCloseTo(0.08);
    expect(await thick({ standIn: 'I' })).toBeCloseTo(0.08);
  });

  it('are the letters of the face that’s seen, so both faces read from their own left', async () => {
    const stage = await shown({ text: 'I' });
    const { sides } = parts(stage);
    seenFrom(stage, 5);
    expect(sides.rotation.y).toBe(0);
    seenFrom(stage, -5);
    expect(sides.rotation.y).toBe(Math.PI);
    seenFrom(stage, 5);
    expect(sides.rotation.y).toBe(0);
  });

  it('are worked out once for each change of words, and not for a move', async () => {
    const stage = await shown({ text: 'One' }, [
      { object: score, kind: 'text', text: 'Two' },
      { object: score, kind: 'moveTo', target: { x: 3, y: 0, z: 0 } },
    ]);
    for (const t of [0.2, 0.6, 1.5, 1.6, 1.7, 2]) {
      stage.seek(micros(t));
      seenFrom(stage, t - 1);
    }
    expect(pictures.map((p) => p.words)).toEqual([['One'], ['Two']]);
  });

  it('are there when its words are, in a shade of its paint, and fade with it', async () => {
    const stage = await shown({ paint: '#ff0000' }, [
      { object: score, kind: 'text', text: 'Go!' },
      { object: score, kind: 'opacity', to: 0.25 },
    ]);
    const { words, sides } = parts(stage);
    expect(sides.isEnabled()).toBe(false);
    stage.seek(micros(2));
    expect(sides.isEnabled()).toBe(true);
    expect(sides.visibility).toBe(0.25);
    const { r, g, b } = (sides.material as StandardMaterial).emissiveColor;
    expect([r, g, b]).toEqual([expect.closeTo(0.6), expect.closeTo(0), expect.closeTo(0)]);
    // Its faces hide the sides behind them, or it would show its own insides.
    expect((words.material as StandardMaterial).needDepthPrePass).toBe(true);
    stage.seek(micros(0));
    expect(sides.isEnabled()).toBe(false);
  });

  it('are hidden by its faces on a see-through ground, and as ever on a solid one', async () => {
    const faces = async (groundOpacity: number) => {
      const stage = new BabylonStage(headlessEngine());
      open.push(stage);
      const backdrop = { ground: 'storystage/Ground/grass', groundOpacity } as never;
      await stage.load({ ...setup({ text: 'Hi' }), backdrop });
      stage.seek(micros(1));
      return (parts(stage).words.material as StandardMaterial).needDepthPrePass;
    };
    expect(await faces(0.5)).toBe(true);
    expect(await faces(1)).toBe(false);
  });

  it('show on black words too', async () => {
    const { sides } = parts(await shown({ text: 'Go!', paint: '#000000' }));
    expect((sides.material as StandardMaterial).emissiveColor.r).toBeCloseTo(0.22);
  });

  it('take a click where the faces are too thin to be hit', async () => {
    const stage = await shown({ text: 'I' });
    const hits = stage as unknown as { objectHit(ray: Ray): { object: string } | null };
    // From its right, level with the bar, and across where no letter is.
    const from = (y: number) =>
      hits.objectHit(new Ray(new Vector3(5, y, 0), new Vector3(-1, 0, 0)))?.object ?? null;
    expect(from(0.2)).toBe('score');
    expect(from(0.45)).toBeNull();
  });

  it('stop following the camera once the text is gone', async () => {
    const stage = await shown({ text: 'I' });
    const { scene } = stage as unknown as { scene: Scene };
    const { sides } = parts(stage);
    const before = scene.onBeforeCameraRenderObservable.observers.length;
    sides.dispose();
    await new Promise((done) => setTimeout(done, 5));
    expect(scene.onBeforeCameraRenderObservable.observers).toHaveLength(before - 1);
  });
});

describe('3D text, wherever it’s played', () => {
  it('is in view where its box is, with a canvas or without, unless it says nothing', async () => {
    const inView = async (more: Partial<SceneObjectSetup>) => {
      const stage = await shown(more);
      return (stage as unknown as { visible(o: Set<string>): Set<string> })
        .visible(new Set([score]))
        .has(score);
    };
    const all = async () => [
      await inView({}),
      await inView({ text: 'Hi' }),
      await inView({ text: '' }),
      await inView({ text: 'Hi', opacity: 0 }),
    ];
    const without = await all();
    vi.stubGlobal('OffscreenCanvas', Canvas);
    const withOne = await all();
    vi.unstubAllGlobals();
    expect(without).toEqual([true, true, false, false]);
    expect(withOne).toEqual(without);
  });

  it('starts the same on every stage, and only 3D text starts with words', async () => {
    const hash = async (stage: BabylonStage | FakeStage, more: Partial<SceneObjectSetup>) => {
      await stage.load(setup(more));
      return stage.stateHash();
    };
    const fake = new FakeStage();
    const real = new BabylonStage(headlessEngine());
    open.push(real);
    const plain = await hash(fake, {});
    const said = await hash(fake, { text: 'Hi' });
    expect(said).not.toBe(plain);
    expect(await hash(real, { text: 'Hi' })).toBe(said);
    expect(await hash(fake, { class: 'Prop', text: 'Hi' })).toBe(
      await hash(fake, { class: 'Prop' }),
    );
  });
});
