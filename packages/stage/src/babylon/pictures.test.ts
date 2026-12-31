import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import type { Scene } from '@babylonjs/core/scene.js';
import {
  backstageId,
  IDENTITY,
  micros,
  objectId,
  type SceneObjectSetup,
  type SceneSetup,
} from '@storystage/story-api';
import { resolveBackdrop } from '../backdrops.ts';
import { cmd } from '../testing/conformance.ts';
import { FakeStage } from '../testing/fake-stage.ts';
import { fitted } from './board.ts';
import { headlessEngine } from './headless.ts';
import { drawnSizes, PICTURE_MEMORY } from './pictures.ts';
import { BabylonStage } from './stage.ts';
import { inThisLight } from './stand-in.ts';

const sign = objectId('sign');

/** A PNG's header, and then whether it can be seen through, for the canvas below. */
function png(width: number, height: number, clear = false): Uint8Array {
  const bytes = new Uint8Array(32);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(bytes.buffer).setUint32(16, width);
  new DataView(bytes.buffer).setUint32(20, height);
  bytes[31] = clear ? 1 : 0;
  return bytes;
}

const setup = (...objects: Partial<SceneObjectSetup>[]): SceneSetup => ({
  backdrop: {},
  objects: objects.map((more, i) => ({
    id: i === 0 ? sign : objectId(`sign${i}`),
    model: { standIn: 'Sign', shape: 'billboard', size: { x: 2, y: 1, z: 0.1 } },
    class: 'Billboard',
    transform: IDENTITY,
    ...more,
  })),
  camera: { transform: { ...IDENTITY, position: { x: 0, y: 0.5, z: -5 } } },
  markers: [],
});

/** How big each picture was when its pixels were read, in turn. */
let drawn: string[] = [];
/** The lines of words drawn on an empty board. */
let said: string[] = [];

class Canvas {
  readonly width: number;
  readonly height: number;
  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }
  getContext() {
    const { width, height } = this;
    let clear = false;
    const nothing = () => undefined;
    return {
      canvas: this,
      ...{ beginPath: nothing, moveTo: nothing, lineTo: nothing, stroke: nothing },
      fillRect: nothing,
      measureText: (text: string) => ({ width: 20 * text.length }),
      fillText: (text: string) => said.push(text),
      drawImage: (image: { clear?: boolean }) => (clear ||= !!image.clear),
      getImageData: () => {
        drawn.push(`${width} x ${height}`);
        const data = new Uint8ClampedArray(width * height * 4).fill(255);
        if (clear) data[3] = 0;
        return { data };
      },
    };
  }
}

const picturesOf = (all: Record<string, Uint8Array>) => ({
  find: () => null,
  picture: vi.fn((id: string) => all[id]),
});

describe('pictures on a billboard', () => {
  const stages: BabylonStage[] = [];
  beforeEach(() => {
    drawn = [];
    said = [];
    vi.stubGlobal('OffscreenCanvas', Canvas);
    vi.stubGlobal('createImageBitmap', async (blob: Blob) => {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      if (bytes[31] === 9) throw new DOMException('Not a picture.');
      return { clear: bytes[31] === 1, close: () => undefined };
    });
  });
  afterEach(() => {
    stages.splice(0).forEach((s) => s.dispose());
    vi.unstubAllGlobals();
  });

  async function load(scene: SceneSetup, all: Record<string, Uint8Array>) {
    const source = picturesOf(all);
    const stage = new BabylonStage(headlessEngine(), { models: source });
    stages.push(stage);
    await stage.load(scene);
    stage.seek(micros(0));
    return { stage, source };
  }
  const sceneOf = (stage: BabylonStage) => (stage as unknown as { scene: Scene }).scene;
  const parts = (stage: BabylonStage) =>
    sceneOf(stage)
      .meshes.filter((m) => m.name.startsWith('sign ') && m.isEnabled())
      .map((m) => m.name.slice(5).replace(/ [01]$/, ''))
      .filter((name, i, all) => all.indexOf(name) === i)
      .sort();

  it('goes in the middle, whole, with the board’s colour round it', () => {
    const at = (left: number, right: number, bottom: number, top: number) => ({
      left,
      right,
      bottom,
      top,
    });
    expect(fitted({ x: 2, y: 1 }, 2)).toEqual({ picture: at(-1, 1, -0.5, 0.5), round: [] });
    expect(fitted({ x: 4, y: 1 }, 2)).toEqual({
      picture: at(-1, 1, -0.5, 0.5),
      round: [at(-2, -1, -0.5, 0.5), at(1, 2, -0.5, 0.5)],
    });
    expect(fitted({ x: 2, y: 3 }, 2)).toEqual({
      picture: at(-1, 1, -0.5, 0.5),
      round: [at(-1, 1, -1.5, -0.5), at(-1, 1, 0.5, 1.5)],
    });
  });

  it('shows what each side has', async () => {
    const all = { wide: png(20, 10), square: png(10, 10), tree: png(10, 10, true) };
    const shown = async (more: Partial<SceneObjectSetup>) =>
      parts((await load(setup(more), all)).stage);
    expect(await shown({})).toEqual(['back', 'edges', 'front']);
    expect(await shown({ frontPicture: 'wide' })).toEqual(['back', 'edges', 'front picture']);
    expect(await shown({ backPicture: 'square' })).toEqual([
      'back picture',
      'back round',
      'edges',
      'front',
    ]);
    // Cut out, it has no edges, and the other side has the same outline.
    expect(await shown({ frontPicture: 'tree' })).toEqual(['back outline', 'front picture']);
    expect(await shown({ frontPicture: 'tree', backPicture: 'wide' })).toEqual([
      'back picture',
      'front picture',
    ]);
  });

  it('goes when a block paints its side, at once, and "original" brings it back', async () => {
    const scene = setup({ frontPicture: 'square', paint: 'red', backPicture: 'square' });
    const { stage } = await load(scene, { square: png(10, 10) });
    const fake = new FakeStage();
    await fake.load(scene);
    const commands = [
      cmd(1, 2, { object: sign, kind: 'paint', paint: 'blue' }),
      cmd(5, 2, { object: sign, kind: 'paint', paint: null }),
      cmd(9, 2, { object: sign, kind: 'backPaint', paint: 'blue' }),
      cmd(13, 0, { object: sign, kind: 'backPaint', paint: null }),
    ];
    const at = (seconds: number) => {
      const { value } = fake.answer({ kind: 'look', object: sign, at: micros(seconds) });
      stage.seek(micros(seconds));
      return {
        parts: parts(stage).filter((p) => p !== 'edges'),
        paint: (value as { paint: string | null }).paint,
      };
    };
    for (const s of [stage, fake]) s.schedule(commands);
    const both = ['back picture', 'back round', 'front picture', 'front round'];
    expect(at(0.5)).toEqual({ parts: both, paint: 'red' });
    expect(at(1.1)).toEqual({ parts: ['back picture', 'back round', 'front'], paint: 'blue' });
    // Blue from the start: there's no mixing it with a colour that wasn't seen.
    const front = sceneOf(stage).meshes.find((m) => m.name === 'sign front')!;
    expect((front.material as StandardMaterial).diffuseColor.toHexString()).toBe('#0000FF');
    // With the colour the film started with round it.
    expect(at(5.1)).toEqual({ parts: both, paint: 'red' });
    expect(at(9.1)).toEqual({ parts: ['back', 'front picture', 'front round'], paint: 'red' });
    expect(at(14)).toEqual({ parts: both, paint: 'red' });
    expect(at(1.1).parts).toEqual(['back picture', 'back round', 'front']);
  });

  it('is as bright as its file, casts a shadow, and leaves the board lit', async () => {
    const { stage } = await load(setup({ frontPicture: 'square', backPicture: 'square' }), {
      square: png(10, 10),
    });
    const scene = sceneOf(stage);
    const surface = (name: string) =>
      scene.meshes.find((m) => m.name === `sign ${name}`)!.material as StandardMaterial;
    expect(surface('front picture').disableLighting).toBe(true);
    expect(surface('front picture').emissiveColor.toHexString()).toBe('#FFFFFF');
    expect(surface('front round 0').disableLighting).toBe(false);
    const casting = scene.customRenderTargets.flatMap((t) => t.renderList ?? []);
    const names = casting.map((m) => m.name);
    for (const side of ['front', 'back']) expect(names).toContain(`sign ${side} picture`);
  });

  it('keeps its own proportions when its board is stretched', async () => {
    const stretched = { ...IDENTITY, scale: { x: 3, y: 1, z: 1 } };
    const { stage } = await load(
      setup({ frontPicture: 'wide' }, { frontPicture: 'wide', transform: stretched }),
      { wide: png(20, 10) },
    );
    const size = (name: string) => {
      const { minimumWorld: min, maximumWorld: max } = sceneOf(stage)
        .meshes.find((m) => m.name === name)!
        .getBoundingInfo().boundingBox;
      return [max.x - min.x, max.y - min.y].map((n) => Number(n.toFixed(6)));
    };
    for (const mesh of sceneOf(stage).meshes) mesh.computeWorldMatrix(true);
    expect(size('sign front picture')).toEqual([2, 1]);
    // The board is 6 metres by 1 now. What's over is on both sides of the picture.
    expect(size('sign1 front picture')).toEqual([2, 1]);
    expect(size('sign1 front round 0')).toEqual([2, 1]);
    expect(size('sign1 front round 1')).toEqual([2, 1]);
  });

  it('shows its colour when its picture is lost, damaged or not one', async () => {
    const damaged = png(10, 10);
    damaged[31] = 9;
    const all = { damaged, other: new Uint8Array(40) };
    for (const frontPicture of ['gone', 'damaged', 'other']) {
      const { stage } = await load(setup({ frontPicture }), all);
      expect(parts(stage)).toEqual(['back', 'edges', 'front']);
    }
    const failing = new BabylonStage(headlessEngine(), {
      models: { find: () => null, picture: () => Promise.reject(new Error('No disk.')) },
    });
    stages.push(failing);
    await failing.load(setup({ frontPicture: 'p' }));
    expect(parts(failing)).toEqual(['back', 'edges', 'front']);
  });

  it('is read once however many billboards show it, and given back with the scene', async () => {
    const scene = setup(
      { frontPicture: 'square', backPicture: 'square' },
      { frontPicture: 'square' },
      {},
    );
    const { stage, source } = await load(scene, { square: png(10, 10), unused: png(10, 10) });
    expect(source.picture.mock.calls).toEqual([['square']]);
    expect(drawn).toEqual(['10 x 10']);
    const before = sceneOf(stage);
    const texture = before.textures.find((t) => t.name === 'picture square')!;
    const gone = vi.fn();
    texture.onDisposeObservable.add(gone);
    // Moving a billboard builds nothing again. Changing its picture does.
    const [first, ...rest] = scene.objects;
    const moved = { ...first!, transform: { ...IDENTITY, position: { x: 1, y: 0, z: 0 } } };
    await stage.load({ ...scene, objects: [moved, ...rest] });
    expect(sceneOf(stage)).toBe(before);
    expect(drawn).toHaveLength(1);
    const { frontPicture, ...without } = moved;
    expect(frontPicture).toBe('square');
    await stage.load({ ...scene, objects: [without, ...rest] });
    expect(gone).toHaveBeenCalledOnce();
    expect(parts(stage)).toEqual(['back picture', 'back round', 'edges', 'front']);
  });

  it('is made smaller only when a scene has more than fit, the biggest first', () => {
    const picture = (kind: 'png' | 'jpeg', width: number, height: number) => ({
      kind,
      width,
      height,
    });
    const small = picture('jpeg', 640, 480);
    const big = picture('jpeg', 2048, 2048);
    const size = ({ width, height }: { width: number; height: number }) => ({ width, height });
    expect(drawnSizes([small, big, big])).toEqual([small, big, big].map(size));
    // No longer side is over 2,048, whatever a file says.
    expect(drawnSizes([picture('png', 8192, 100)])).toEqual([{ width: 2048, height: 25 }]);
    const many = [small, ...Array.from({ length: 30 }, () => big), picture('png', 2048, 1024)];
    const sizes = drawnSizes(many);
    expect(sizes[0]).toEqual(size(small));
    expect(sizes[1]!.width).toBeLessThan(900);
    expect(sizes[1]!.width).toBeGreaterThan(850);
    // In their own proportions still.
    expect(sizes[31]!.width / sizes[31]!.height).toBeCloseTo(2, 1);
    const bytes = sizes.map((s, i) => (many[i]!.kind === 'png' ? 2 : 1) * s.width * s.height * 4);
    const taken = (bytes.reduce((a, b) => a + b, 0) * 4) / 3;
    expect(taken).toBeLessThanOrEqual(PICTURE_MEMORY);
    expect(taken).toBeGreaterThan(0.97 * PICTURE_MEMORY);
  });

  it('goes round a simple shape until it’s painted, as bright as its file or lit', async () => {
    for (const shape of ['box', 'ball', 'cylinder', 'cone', 'disc', 'ring'] as const)
      for (const [pictureLayout, pictureLight] of [
        [undefined, undefined],
        ['net', undefined],
        [undefined, 'scene'],
        ['net', 'scene'],
      ] as const) {
        const model = { standIn: 'Shape', shape, size: { x: 1, y: 1, z: 1 } };
        const { stage } = await load(
          setup({
            class: 'Prop',
            model,
            frontPicture: 'square',
            ...(pictureLayout && { pictureLayout }),
            ...(pictureLight && { pictureLight }),
          }),
          {
            square: png(10, 10),
          },
        );
        const shown = () =>
          sceneOf(stage)
            .meshes.filter((m) => m.name.startsWith('sign') && m.isEnabled())
            .map((m) => m.name);
        // A learner's lies on the shape. Alice's is the shape itself.
        const withPicture = [...(pictureLayout ? [] : [`sign ${shape}`]), 'sign picture'];
        const paint = (at: number, colour: string | null) =>
          cmd(at, 1, { object: objectId('sign'), kind: 'paint', paint: colour });
        expect(shown()).toEqual(withPicture);
        const { material } = sceneOf(stage).meshes.find((m) => m.name === 'sign picture')!;
        const surface = material as StandardMaterial;
        const isLit = pictureLight === 'scene';
        expect(surface.disableLighting).toBe(!isLit);
        expect(surface.emissiveColor.toHexString()).toBe(isLit ? '#000000' : '#FFFFFF');
        // A learner's lies on the shape, which casts the same shadow.
        const casting = sceneOf(stage).customRenderTargets.flatMap((t) => t.renderList ?? []);
        expect(casting.map((m) => m.name)).toContain(
          pictureLayout ? 'sign picture' : `sign ${shape}`,
        );
        const own = surface.diffuseColor.r;
        if (isLit) expect(own).toBeGreaterThan(1);
        else expect(own).toBe(1);
        stage.schedule([paint(1, 'red'), paint(3, null)]);
        stage.seek(micros(1.5));
        expect(shown()).toEqual([`sign ${shape}`]);
        stage.seek(micros(3.5));
        expect(shown()).toEqual(withPicture);
        expect(surface.diffuseColor.asArray()).toEqual([own, own, own]);
      }
  });

  it('lit by the scene, has its file’s colours by day under any sky, and is dim at night', () => {
    // How the lights show a white one that faces the camera, 0 to 1.
    const white = (name: string) => {
      const { above } = resolveBackdrop({
        lighting: backstageId(`storystage/Lighting/${name}`),
      }).lighting;
      const { r, g, b } = inThisLight(above);
      return [above.r * r, above.g * g, above.b * b].map((c) => Math.min(1, c * 0.68));
    };
    for (const name of ['clearDay', 'cloudy', 'sunset', 'ice', 'northwestForest', 'amazon'])
      for (const c of white(name)) expect(c, name).toBeGreaterThan(0.97);
    const [r, g, b] = white('night');
    expect(Math.max(r!, g!)).toBeLessThan(0.35);
    expect(b).toBeLessThan(0.6);
    // A strong colour that a learner gives the light still shows on it.
    expect(0.68 * 0.1 * inThisLight({ r: 1, g: 0.5, b: 0.1 }).b).toBeLessThan(0.35);
    // Getting dark, it never gets brighter.
    const grey = Array.from(
      { length: 101 },
      (_, i) => (i / 100) * inThisLight({ r: i / 100, g: i / 100, b: i / 100 }).r,
    );
    for (const [i, c] of grey.entries())
      if (i) expect(c).toBeGreaterThanOrEqual(grey[i - 1]! - 1e-9);
  });

  it('has shadows fall on it on a shape, but not on a billboard', async () => {
    const model = { standIn: 'Shape', shape: 'box', size: { x: 1, y: 1, z: 1 } } as const;
    const shape = { class: 'Prop', model, frontPicture: 'square' } as const;
    const { stage } = await load(setup({ frontPicture: 'square' }, shape), {
      square: png(10, 10),
    });
    const isShaded = (name: string) =>
      !!sceneOf(stage)
        .meshes.find((m) => m.name === name)!
        .material!.pluginManager?.getPlugin('StageShadow');
    expect(isShaded('sign1 picture')).toBe(true);
    expect(isShaded('sign front picture')).toBe(false);
  });

  it('changes its light on a shape as soon as the set-up says so', async () => {
    const model = { standIn: 'Shape', shape: 'box', size: { x: 1, y: 1, z: 1 } } as const;
    const box = (more: object) =>
      setup({ class: 'Prop', model, frontPicture: 'square', ...more } as Partial<SceneObjectSetup>);
    const { stage } = await load(box({}), { square: png(10, 10) });
    const isLit = () => {
      const { material } = sceneOf(stage).meshes.find((m) => m.name === 'sign picture')!;
      return !(material as StandardMaterial).disableLighting;
    };
    expect(isLit()).toBe(false);
    await stage.load(box({ pictureLight: 'scene' }));
    expect(isLit()).toBe(true);
    await stage.load(box({}));
    expect(isLit()).toBe(false);
    // One from a newer film is drawn the usual way.
    await stage.load(box({ pictureLight: 'moon' }));
    expect(isLit()).toBe(false);
  });

  it('is read once for scenes that follow each other, and let go when none shows it', async () => {
    const files = { square: png(10, 10), wide: png(20, 10) };
    const { stage } = await load(setup({ frontPicture: 'square' }), files);
    const first = sceneOf(stage);
    const inner = () =>
      sceneOf(stage)
        .textures.find((t) => t.name === 'picture square')
        ?.getInternalTexture();
    const [was, reads] = [inner(), drawn.length];
    expect(was).toBeTruthy();
    // A board made wider is a new scene, with the same picture on the graphics card.
    const wider = { standIn: 'Sign', shape: 'billboard' as const, size: { x: 3, y: 1, z: 0.1 } };
    await stage.load(setup({ frontPicture: 'square', model: wider }));
    expect(sceneOf(stage)).not.toBe(first);
    expect(drawn).toHaveLength(reads);
    expect(inner()).toBe(was);
    expect(was!._hardwareTexture).toBeTruthy();
    await stage.load(setup({ frontPicture: 'wide' }));
    expect(inner()).toBeUndefined();
    expect(was!._hardwareTexture).toBeNull();
  });

  it('is read ahead of its scene, which then has nothing to read', async () => {
    const files = { square: png(10, 10), wide: png(20, 10) };
    const { stage } = await load(setup({ frontPicture: 'square' }), files);
    const next = setup({ frontPicture: 'wide' });
    await stage.preload(next);
    const reads = drawn.length;
    await stage.load(next);
    expect(drawn).toHaveLength(reads);
    const names = () => sceneOf(stage).textures.map((t) => t.name);
    expect(names()).toContain('picture wide');
    // Another scene comes instead: what was read for the first goes.
    await stage.preload(setup({ frontPicture: 'square' }));
    await stage.load(setup({ backPicture: 'wide' }));
    expect(names()).toContain('picture wide');
    expect(names()).not.toContain('picture square');
  });

  describe('on an empty board', () => {
    const WORDS = 'Best size: about 2,000 pixels on the longer side';
    const crosses = (stage: BabylonStage) =>
      sceneOf(stage)
        .meshes.filter((m) => m.name.endsWith(' empty') && m.isEnabled())
        .map((m) => m.name);

    it('a cross shows only while setting up, and only when it’s asked for', async () => {
      const { stage } = await load(setup({}), {});
      expect(crosses(stage)).toEqual([]);
      stage.editing(true);
      expect(crosses(stage)).toEqual([]);
      stage.emptyBoards(WORDS);
      expect(crosses(stage)).toEqual(['sign empty']);
      expect(said.join(' ')).toBe(WORDS);
      // It casts nothing, isn't there to click, and stays through a load.
      const cross = sceneOf(stage).meshes.find((m) => m.name === 'sign empty')!;
      expect(cross.isPickable).toBe(false);
      expect(sceneOf(stage).customRenderTargets.flatMap((t) => t.renderList ?? [])).not.toContain(
        cross,
      );
      await stage.load(setup({}, {}));
      expect(crosses(stage)).toEqual(['sign empty', 'sign1 empty']);
      stage.editing(false);
      expect(crosses(stage)).toEqual([]);
      stage.editing(true);
      expect(crosses(stage)).toHaveLength(2);
      stage.emptyBoards(null);
      expect(crosses(stage)).toEqual([]);
    });

    it('is no longer there once either side has a colour or a picture', async () => {
      const wide = { wide: png(20, 10) };
      for (const more of [
        { paint: 'white' },
        { backPaint: 'white' },
        { frontPicture: 'wide' },
        { backPicture: 'wide' },
      ]) {
        const { stage } = await load(setup(more), wide);
        stage.editing(true);
        stage.emptyBoards(WORDS);
        expect(crosses(stage)).toEqual([]);
      }
    });

    it('isn’t on a board that can’t be seen', async () => {
      const { stage } = await load(setup({ opacity: 0 }), {});
      stage.editing(true);
      stage.emptyBoards(WORDS);
      expect(crosses(stage)).toEqual([]);
    });

    it('has no words where they’d be too small to read', async () => {
      const thin = { standIn: 'Sign', shape: 'billboard' as const, size: { x: 0.1, y: 2, z: 0.1 } };
      const { stage } = await load(setup({ model: thin }), {});
      stage.editing(true);
      stage.emptyBoards(WORDS);
      expect(crosses(stage)).toEqual(['sign empty']);
      expect(said).toEqual([]);
    });
  });
});
