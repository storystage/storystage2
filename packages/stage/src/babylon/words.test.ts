import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { Scene } from '@babylonjs/core/scene.js';
import {
  IDENTITY,
  STARTING_SIZE,
  micros,
  objectId,
  type SceneObjectSetup,
  type SceneSetup,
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
        return { data: new Uint8ClampedArray(width * height * 4) };
      },
    };
  }
}

const parts = (stage: BabylonStage) => {
  const { meshes } = (stage as unknown as { scene: Scene }).scene;
  const named = (name: string) => meshes.find((m) => m.name === name)!;
  return { words: named('score words'), body: named('score body') };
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
