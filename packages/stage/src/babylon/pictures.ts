/**
 * The pictures a film holds (spec 03 section 1.9), as a scene shows them: read from their bytes as
 * the scene loads, each once however many things show it, and given back when the scene goes.
 */
import { Constants } from '@babylonjs/core/Engines/constants.js';
import { Material } from '@babylonjs/core/Materials/material.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { pictureSize, type PictureSize } from '@storystage/backstage';
import type { SceneObjectSetup } from '@storystage/story-api';
import { canvas2d } from './canvas.ts';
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
  readonly texture: Texture;
  /** How wide it is for each 1 of its height. */
  readonly across: number;
  /**
   * If parts of it can be seen through, the same outline in white, for a side of something that has
   * no picture of its own. Null if it's solid all over.
   */
  readonly outline: Texture | null;
}
export type ScenePictures = ReadonlyMap<string, ScenePicture>;

/** Every picture that something in a scene can show. */
const pictureIds = (objects: readonly SceneObjectSetup[]): string[] => [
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
    image = await createImageBitmap(new Blob([bytes.slice()], { type: `image/${kind}` }));
    const g = canvas2d(width, height);
    if (!g) return null;
    g.imageSmoothingQuality = 'high';
    g.drawImage(image, 0, 0, width, height);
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
  const filled = canvas2d(width, height);
  if (!filled) return;
  filled.imageSmoothingQuality = 'high';
  filled.drawImage(image, 0, 0, width, height);
  filled.globalCompositeOperation = 'destination-over';
  // Smaller and smaller copies, each stretched out again under what's there already.
  for (let k = 2; k < 2 * Math.max(width, height); k *= 2) {
    const [w, h] = [Math.max(1, Math.round(width / k)), Math.max(1, Math.round(height / k))];
    const small = canvas2d(w, h);
    if (!small) return;
    small.imageSmoothingQuality = 'high';
    small.drawImage(image, 0, 0, w, h);
    filled.drawImage(small.canvas, 0, 0, width, height);
  }
  const { data } = filled.getImageData(0, 0, width, height);
  for (let i = 0; i < pixels.length; i += 4)
    if (pixels[i + 3]! < SOLID && data[i + 3]! > 0) pixels.set(data.subarray(i, i + 3), i);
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

/**
 * Reads the pictures a scene shows, one at a time, as each takes 16 MB while it's read. One that
 * can't be had or read isn't among them: what it's on shows its colour.
 */
export async function scenePictures(
  objects: readonly SceneObjectSetup[],
  find: (id: string) => Uint8Array | null | undefined | Promise<Uint8Array | null | undefined>,
  scene: Scene,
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
  for (const [i, { id, bytes, size }] of found.entries()) {
    const drawn = await read(bytes, size, sizes[i]!);
    // A newer load may have dropped this scene meanwhile.
    if (scene.isDisposed) break;
    if (!drawn) continue;
    const texture = textureOf(`picture ${id}`, drawn, scene);
    texture.hasAlpha = drawn.seeThrough;
    const outline = drawn.seeThrough ? textureOf(`outline ${id}`, outlineOf(drawn), scene) : null;
    if (outline) outline.hasAlpha = true;
    pictures.set(id, { texture, outline, across: size.width / size.height });
  }
  return pictures;
}

/** A surface with a picture on it, cut out where that can be seen through. */
export function pictured(name: string, texture: Texture, scene: Scene): StandardMaterial {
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
