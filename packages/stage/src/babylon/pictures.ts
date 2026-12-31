/**
 * The pictures a film holds (spec 03 section 1.9), as a scene shows them: read from their bytes as
 * the scene loads, each once however many things show it, and given back when the scene goes.
 */
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Constants } from '@babylonjs/core/Engines/constants.js';
import { Material } from '@babylonjs/core/Materials/material.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture.js';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { pictureSize, type PictureSize } from '@storystage/backstage';
import type { SceneObjectSetup } from '@storystage/story-api';
import { canvas2d, type Canvas2D } from './canvas.ts';
import { plainMaterial } from './materials.ts';

/** What a scene's pictures may take on the graphics card, on every device, so a film looks the same. */
export const PICTURE_MEMORY = 128 * 1024 * 1024;
/** The longest side of a film's picture (`FILM_PICTURE_LIMITS`). */
const LONGEST = 2048;
/** Four bytes a pixel, and a third more for its smaller copies. */
const PIXEL_BYTES = 4 * (4 / 3);
/** A pixel at least this solid is all there: a PNG made afresh can be a shade off. */
const SOLID = 250;

export interface ScenePicture {
  readonly texture: BaseTexture;
  /** How wide it is for each 1 of its height. */
  readonly across: number;
  /**
   * If parts of it can be seen through, the same outline in white, for a side of something that has
   * no picture of its own. Null if it's solid all over.
   */
  readonly outline: BaseTexture | null;
}
export type ScenePictures = ReadonlyMap<string, ScenePicture>;

/** Every picture that something in a scene can show. */
export const pictureIds = (objects: readonly SceneObjectSetup[]): string[] => [
  ...new Set(
    objects.flatMap((o) => [o.frontPicture, o.backPicture]).filter((id) => id !== undefined),
  ),
];

/**
 * How big each picture is drawn: whole, but in a scene with more than fit in `memory` the biggest are
 * made smaller, all to the same number of pixels. None is left out.
 */
export function drawnSizes(
  sizes: readonly PictureSize[],
  memory = PICTURE_MEMORY,
): { readonly width: number; readonly height: number }[] {
  // A PNG in a film can be seen through in places, so it may need its outline too.
  const each = sizes.map(({ kind, width, height }) => {
    const whole = Math.min(1, LONGEST / Math.max(width, height));
    return { pixels: width * height * whole * whole, copies: kind === 'jpeg' ? 1 : 2 };
  });
  let left = memory / PIXEL_BYTES;
  let copies = each.reduce((sum, e) => sum + e.copies, 0);
  let most = Infinity;
  for (const e of [...each].sort((a, b) => a.pixels - b.pixels)) {
    if (e.pixels * copies > left) {
      most = left / copies;
      break;
    }
    left -= e.pixels * e.copies;
    copies -= e.copies;
  }
  return sizes.map(({ width, height }, i) => {
    const scale = Math.sqrt(Math.min(each[i]!.pixels, most) / (width * height));
    const side = (n: number) => Math.max(1, Math.floor(n * scale + 1e-6));
    return { width: side(width), height: side(height) };
  });
}

/** Lets the page draw a frame between one picture's work and the next's, as a film may be playing. */
let last: Promise<void> = Promise.resolve();
function turn(): Promise<void> {
  // Not a timer, which a page out of sight holds back.
  last = last.then(
    () =>
      new Promise((ok) => {
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = () => {
          port1.close();
          ok();
        };
        port2.postMessage(null);
      }),
  );
  return last;
}

interface Pixels {
  readonly pixels: Uint8Array;
  readonly width: number;
  readonly height: number;
  readonly seeThrough: boolean;
}

/**
 * A picture's pixels, or null if it can't be read, or there's nowhere to draw it, as in the film
 * checker. It's read from the bytes themselves: the app's security policy refuses a `blob:` address.
 */
async function read(
  bytes: Uint8Array,
  { kind }: PictureSize,
  { width, height }: { readonly width: number; readonly height: number },
): Promise<Pixels | null> {
  if (typeof createImageBitmap === 'undefined') return null;
  let image: ImageBitmap | null = null;
  try {
    // Read, and made smaller, away from the page, so that a film playing meanwhile goes on.
    image = await createImageBitmap(new Blob([bytes.slice()], { type: `image/${kind}` }), {
      resizeWidth: width,
      resizeHeight: height,
      resizeQuality: 'high',
    });
    await turn();
    const g = canvas2d(width, height);
    if (!g) return null;
    g.drawImage(image, 0, 0);
    const { data } = g.getImageData(0, 0, width, height);
    const pixels = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    if (kind === 'jpeg') return { pixels, width, height, seeThrough: false };
    let seeThrough = false;
    for (let i = 3; i < pixels.length && !seeThrough; i += 4) seeThrough = pixels[i]! < SOLID;
    if (seeThrough) fillClear(pixels, image, width, height);
    return { pixels, width, height, seeThrough };
  } catch {
    return null;
  } finally {
    image?.close();
  }
}

/**
 * Gives the clear parts of a picture the colours beside them. They'd be black, and make a dark line
 * round what's cut out, as an edge is drawn from the pixels on both sides of it.
 */
function fillClear(pixels: Uint8Array, image: ImageBitmap, width: number, height: number): void {
  // Each half the size of the one before, so its colours reach twice as far into what's clear.
  const sizes = [{ w: width, h: height }];
  for (let k = 2; k < 2 * Math.max(width, height); k *= 2)
    sizes.push({ w: Math.max(1, Math.round(width / k)), h: Math.max(1, Math.round(height / k)) });
  const copies: Canvas2D[] = [];
  for (const { w, h } of sizes) {
    const copy = canvas2d(w, h);
    if (!copy) return;
    copy.drawImage(copies.at(-1)?.canvas ?? image, 0, 0, w, h);
    copies.push(copy);
  }
  // Then each is put under the one before, from the smallest up.
  for (let i = copies.length - 2; i >= 0; i--) {
    copies[i]!.globalCompositeOperation = 'destination-over';
    copies[i]!.drawImage(copies[i + 1]!.canvas, 0, 0, sizes[i]!.w, sizes[i]!.h);
  }
  const { data } = copies[0]!.getImageData(0, 0, width, height);
  for (let i = 0; i < pixels.length; i += 4)
    if (pixels[i + 3]! < SOLID && data[i + 3]! > 0) {
      pixels[i] = data[i]!;
      pixels[i + 1] = data[i + 1]!;
      pixels[i + 2] = data[i + 2]!;
    }
}

function textureOf(name: string, { pixels, width, height }: Pixels, scene: Scene): RawTexture {
  const texture = RawTexture.CreateRGBATexture(
    pixels,
    width,
    height,
    scene,
    true,
    false,
    Constants.TEXTURE_TRILINEAR_SAMPLINGMODE,
  );
  return edged(texture, name);
}

/** No edge of a picture runs into the other side, and it stays sharp seen from the side. */
function edged<T extends BaseTexture>(texture: T, name: string): T {
  texture.name = name;
  texture.wrapU = Texture.CLAMP_ADDRESSMODE;
  texture.wrapV = Texture.CLAMP_ADDRESSMODE;
  texture.anisotropicFilteringLevel = 8;
  return texture;
}

/** The same outline, in white. */
function outlineOf({ pixels, ...size }: Pixels): Pixels {
  const white = new Uint8Array(pixels.length).fill(255);
  for (let i = 3; i < white.length; i += 4) white[i] = pixels[i]!;
  return { ...size, pixels: white };
}

/** The same picture for another scene: only the first one is read, and the last to go lets it go. */
function shared(texture: BaseTexture, scene: Scene): BaseTexture | null {
  const inner = texture.getInternalTexture();
  if (!inner) return null;
  inner.incrementReferences();
  const same = edged(new BaseTexture(scene, inner), texture.name);
  // A scene lets go only of those it knows.
  if (!scene.textures.includes(same)) scene.addTexture(same);
  same.hasAlpha = texture.hasAlpha;
  return same;
}

/** A picture that a scene still on the stage shows, if it's the size wanted. */
function takenFrom(
  shown: ScenePictures,
  id: string,
  { width, height }: { readonly width: number; readonly height: number },
  scene: Scene,
): ScenePicture | null {
  const was = shown.get(id);
  const size = was?.texture.getInternalTexture() && was.texture.getSize();
  if (!was || !size || size.width !== width || size.height !== height) return null;
  const texture = shared(was.texture, scene);
  const outline = was.outline && shared(was.outline, scene);
  return texture && { texture, outline, across: was.across };
}

/** How many pictures are read at a time: each takes up to 16 MB while it is. */
const AT_ONCE = 3;

/**
 * Reads the pictures a scene shows, or takes them from the scene before it (`shown`). One that can't
 * be had or read isn't among them: what it's on shows its colour.
 */
export async function scenePictures(
  objects: readonly SceneObjectSetup[],
  find: (id: string) => Uint8Array | null | undefined | Promise<Uint8Array | null | undefined>,
  scene: Scene,
  shown: ScenePictures = new Map(),
): Promise<ScenePictures> {
  const pictures = new Map<string, ScenePicture>();
  const found: { id: string; bytes: Uint8Array; size: PictureSize }[] = [];
  for (const id of pictureIds(objects)) {
    const bytes = await Promise.resolve()
      .then(() => find(id))
      .catch(() => null);
    const size = bytes && pictureSize(bytes);
    if (size && size.width > 0 && size.height > 0) found.push({ id, bytes, size });
  }
  const sizes = drawnSizes(found.map((f) => f.size));
  const waiting = [...found.entries()];
  const readSome = async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      const [i, { id, bytes, size }] = next;
      // A newer load may have dropped this scene meanwhile.
      if (scene.isDisposed) return;
      const same = takenFrom(shown, id, sizes[i]!, scene);
      if (same) {
        pictures.set(id, same);
        continue;
      }
      const drawn = await read(bytes, size, sizes[i]!);
      if (scene.isDisposed) return;
      if (!drawn) continue;
      const texture = textureOf(`picture ${id}`, drawn, scene);
      texture.hasAlpha = drawn.seeThrough;
      const outline = drawn.seeThrough ? textureOf(`outline ${id}`, outlineOf(drawn), scene) : null;
      if (outline) outline.hasAlpha = true;
      pictures.set(id, { texture, outline, across: size.width / size.height });
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, readSome));
  return pictures;
}

/** A surface with a picture on it, cut out where that can be seen through. */
export function pictured(name: string, texture: BaseTexture, scene: Scene): StandardMaterial {
  const surface = plainMaterial(name, { r: 1, g: 1, b: 1 }, scene);
  surface.diffuseTexture = texture;
  if (texture.hasAlpha) {
    surface.transparencyMode = Material.MATERIAL_ALPHATEST;
    // Without this, Babylon.js never tells the shader where to cut.
    surface.useAlphaFromDiffuseTexture = true;
    surface.alphaCutOff = 0.5;
  }
  return surface;
}

/** As bright as its file, whatever the light, and whatever shadow falls on it. */
export function shine(surface: StandardMaterial): void {
  surface.disableLighting = true;
  surface.emissiveColor = Color3.White();
}

/** Lets go of pictures that a scene won't show after all. */
export function dropPictures(pictures: ScenePictures): void {
  for (const { texture, outline } of pictures.values()) {
    texture.dispose();
    outline?.dispose();
  }
}
