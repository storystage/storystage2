/**
 * 3D text (Alice's `STextModel`): flat words that turn with their object, the same from both sides.
 * They're as tall as its stand-in's box and as wide as they come, in the middle of it, in its paint.
 * What it's measured by stays the box, whatever it says. Until it has been given something to say,
 * it's the stand-in.
 *
 * The words shine by themselves, as a caption does, so a score can be read at night and from behind.
 */
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import { Material } from '@babylonjs/core/Materials/material.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { TEXT_LETTERS, TEXT_MODEL_LENGTH, type Transform } from '@storystage/story-api';
import type { Box } from '../hull.ts';
import type { ObjectState } from '../timeline.ts';
import { plainMaterial } from './materials.ts';
import { standInParts } from './stand-in.ts';
import { ObjectView, type Motion, type ViewParts } from './view.ts';

/** Alice's text is white until it's painted. */
const PLAIN = { r: 1, g: 1, b: 1 };

/** How many pixels tall a line is drawn, and its letters. */
const LINE = 128;
const LETTERS = LINE * TEXT_LETTERS;
/** Round the words, so that nothing's cut off a letter that leans out, and no edge smears. */
const EDGE = 8;
/** The most a picture is across or down, which every device can hold. Longer words get fewer pixels. */
const MOST = 4096;
/** The app's own (decision 0031). Letters it hasn't got come from the device's. */
const FONT = `700 ${LETTERS}px "Atkinson Hyperlegible", "Noto Sans", system-ui, sans-serif`;
/** Letters written from the right: Hebrew's and Arabic's. */
const FROM_THE_RIGHT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;

const linesOf = (text: string) => text.split(/\r\n|\r|\n/);

/** As much of a text as is drawn. A block's can be far longer. */
const drawable = (text: string) =>
  text.length > TEXT_MODEL_LENGTH ? [...text].slice(0, TEXT_MODEL_LENGTH).join('') : text;

type Canvas2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** A headless stage has no canvas. */
function canvas2d(width: number, height: number): Canvas2D | null {
  const settings: CanvasRenderingContext2DSettings = { willReadFrequently: true };
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas.getContext('2d', settings) as Canvas2D | null;
  }
  return typeof OffscreenCanvas === 'undefined'
    ? null
    : new OffscreenCanvas(width, height).getContext('2d', settings);
}

interface Drawn {
  readonly pixels: Uint8Array;
  readonly width: number;
  readonly height: number;
  /** How wide the picture is for each line's height. */
  readonly across: number;
}

/** The words in white on nothing; null if there's nothing to see, or nowhere to draw. */
function drawWords(text: string): Drawn | null {
  const lines = linesOf(text);
  if (!text.trim()) return null;
  const measure = canvas2d(1, 1);
  if (!measure) return null;
  measure.font = FONT;
  const widest = Math.max(...lines.map((line) => measure.measureText(line).width));
  const full = { width: Math.ceil(widest) + 2 * EDGE, height: lines.length * LINE };
  const squeeze = Math.min(1, MOST / full.width, MOST / full.height);
  const width = Math.max(1, Math.round(full.width * squeeze));
  const height = Math.max(1, Math.round(full.height * squeeze));
  const g = canvas2d(width, height);
  if (!g) return null;
  g.scale(width / full.width, height / full.height);
  g.font = FONT;
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  lines.forEach((line, i) => {
    g.direction = FROM_THE_RIGHT.test(line) ? 'rtl' : 'ltr';
    g.fillText(line, full.width / 2, i * LINE + LETTERS);
  });
  const { data } = g.getImageData(0, 0, width, height);
  // Only how much of each letter there is counts, so an edge is never darker than its middle.
  const pixels = new Uint8Array(data.length).fill(255);
  for (let i = 3; i < data.length; i += 4) pixels[i] = data[i]!;
  return { pixels, width, height, across: full.width / LINE };
}

/** Gets the app's font ready for 3D text: a canvas doesn't wait for it, and would draw another. */
export async function wordsReady(): Promise<void> {
  const scope = globalThis as { document?: { fonts?: FontFaceSet }; fonts?: FontFaceSet };
  const fonts = scope.document?.fonts ?? scope.fonts;
  await fonts?.load(FONT).catch(() => undefined);
}

/** Two sides, each read from its own left. */
function sheet(width: number, bottom: number, top: number): VertexData {
  const x = width / 2;
  const side = [-x, bottom, 0, x, bottom, 0, x, top, 0, -x, top, 0];
  const data = new VertexData();
  data.positions = [...side, ...side];
  data.normals = [
    ...[0, 0, 0, 0].flatMap(() => [0, 0, 1]),
    ...[0, 0, 0, 0].flatMap(() => [0, 0, -1]),
  ];
  data.uvs = [0, 1, 1, 1, 1, 0, 0, 0, 1, 1, 0, 1, 0, 0, 1, 0];
  data.indices = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7];
  return data;
}

/** A picture of words, or of none, so that the first ones have their shaders ready. */
function pictureOf(name: string, drawn: Drawn | null, scene: Scene): RawTexture {
  const { pixels, width, height } = drawn ?? { pixels: new Uint8Array(4), width: 1, height: 1 };
  const texture = RawTexture.CreateRGBATexture(pixels, width, height, scene, true, false);
  texture.name = name;
  texture.hasAlpha = true;
  texture.wrapU = Texture.CLAMP_ADDRESSMODE;
  texture.wrapV = Texture.CLAMP_ADDRESSMODE;
  texture.anisotropicFilteringLevel = 8;
  return texture;
}

class WordsView extends ObjectView {
  private readonly words: Mesh;
  private readonly surface: StandardMaterial;
  /** What the picture says. */
  private said: string | null = null;
  private readonly block: readonly AbstractMesh[];
  private readonly blockLabel: AbstractMesh | undefined;
  private readonly all: readonly AbstractMesh[];

  constructor(parts: ViewParts, words: Mesh, surface: StandardMaterial) {
    super({
      ...parts,
      meshes: [...parts.meshes, words],
      paintable: [...parts.paintable, surface],
    });
    this.words = words;
    this.surface = surface;
    this.all = parts.meshes;
    this.blockLabel = parts.label?.mesh;
    this.block = parts.meshes.filter((m) => m !== this.blockLabel);
  }

  /** It's in view where its box is, however wide its words came out on this device. */
  override get seen(): readonly AbstractMesh[] {
    if (this.said === null) return super.seen;
    return this.said.trim() && this.words.visibility > 0 ? this.block : [];
  }

  override show(state: ObjectState, where: Transform, motion?: Motion): void {
    super.show(state, where, motion);
    // It shines in its paint, part-way through a blend too.
    this.surface.emissiveColor = this.surface.diffuseColor;
    if (state.text !== this.said) this.say(state.text);
    if (this.said !== null) this.blockLabel?.setEnabled(false);
  }

  private say(given: string | null): void {
    this.said = given;
    const text = given === null ? null : drawable(given);
    for (const mesh of this.all) mesh.setEnabled(text === null);
    const drawn = text === null ? null : drawWords(text);
    this.words.setEnabled(drawn !== null);
    if (!drawn) return;
    this.surface.diffuseTexture?.dispose();
    this.surface.diffuseTexture = pictureOf(this.words.name, drawn, this.words.getScene());
    // The last line's letters stand on the origin, and the lines before it are above.
    const { min, max } = this.box;
    const line = max.y - min.y;
    const bottom = min.y - (1 - TEXT_LETTERS) * line;
    const top = bottom + linesOf(text!).length * line;
    sheet(drawn.across * line, bottom, top).applyToMesh(this.words);
  }
}

/** 3D text, standing on its origin. */
export function buildWords(name: string, label: string, scene: Scene, box: Box): ObjectView {
  const parts = standInParts(name, label, scene, box);
  const words = new Mesh(`${name} words`, scene);
  words.parent = parts.root;
  sheet(1, box.min.y, box.max.y).applyToMesh(words);
  const surface = plainMaterial(words.name, PLAIN, scene);
  surface.diffuseTexture = pictureOf(words.name, null, scene);
  surface.useAlphaFromDiffuseTexture = true;
  surface.transparencyMode = Material.MATERIAL_ALPHABLEND;
  surface.disableLighting = true;
  words.material = surface;
  words.setEnabled(false);
  return new WordsView(parts, words, surface);
}
