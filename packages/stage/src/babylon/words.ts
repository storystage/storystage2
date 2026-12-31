/**
 * 3D text (Alice's `STextModel`): solid words that turn with their object, and read the right way
 * round from both sides. They're as tall and as thick as its stand-in's box and as wide as they come,
 * in the middle of it, in its paint. Their faces are a picture of them, and their sides go round the
 * edges of its ink (`outline.ts`).
 * What it's measured by stays the box, whatever it says. Until it has been given something to say,
 * it's the stand-in.
 *
 * The words shine by themselves, as a caption does, so a score can be read at night and from behind. Their
 * sides are a darker shade, or a lighter one of a dark paint, and lightest on top, so they show.
 */
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import { Material } from '@babylonjs/core/Materials/material.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { TEXT_LETTERS, TEXT_MODEL_LENGTH, type Transform } from '@storystage/story-api';
import type { Box } from '../hull.ts';
import { outlines } from '../outline.ts';
import type { ObjectState } from '../timeline.ts';
import { canvas2d } from './canvas.ts';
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

/** Where the words' picture is: as wide as this, round the middle, and as thick as this. */
interface Room {
  readonly width: number;
  readonly bottom: number;
  readonly top: number;
  readonly thick: number;
}

/** Two faces, each read from its own left. */
function faces({ width, bottom, top, thick }: Room): VertexData {
  const [x, z] = [width / 2, thick / 2];
  const face = (z: number) => [-x, bottom, z, x, bottom, z, x, top, z, -x, top, z];
  const data = new VertexData();
  data.positions = [...face(z), ...face(-z)];
  data.normals = [
    ...[0, 0, 0, 0].flatMap(() => [0, 0, 1]),
    ...[0, 0, 0, 0].flatMap(() => [0, 0, -1]),
  ];
  data.uvs = [0, 1, 1, 1, 1, 0, 0, 0, 1, 1, 0, 1, 0, 0, 1, 0];
  data.indices = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7];
  return data;
}

/** Two edges that turn less than this into each other are one curve: the cosine, about 37 degrees. */
const CURVE = 0.8;
/** How light a side is that faces up, to each side and down, as a share of the first. */
const lightOf = (up: number) => 0.8 + 0.2 * up;

/** The sides, as they are behind the front face: from its ink's edges to the back. */
function sidesOf({ pixels, width, height }: Drawn, room: Room): VertexData {
  const all = outlines(pixels, width, height);
  const edges = all.reduce((n, line) => n + line.length / 2, 0);
  const positions = new Float32Array(edges * 12);
  const colors = new Float32Array(edges * 16).fill(1);
  const indices = new Uint32Array(edges * 6);
  const [z, wide, tall] = [room.thick / 2, room.width / width, (room.top - room.bottom) / height];
  let e = 0;
  for (const line of all) {
    const count = line.length / 2;
    // Which way each edge faces, out from the ink; a picture's y goes down.
    const out = new Float32Array(line.length);
    for (let i = 0; i < count; i++) {
      const to = (i + 1) % count;
      const dx = line[2 * to]! - line[2 * i]!;
      const dy = line[2 * to + 1]! - line[2 * i + 1]!;
      const long = Math.hypot(dx, dy) || 1;
      out[2 * i] = -dy / long;
      out[2 * i + 1] = -dx / long;
    }
    /** How far up edge `i` faces, where it meets edge `other`: between the two on a curve. */
    const light = (i: number, other: number) => {
      const [ax, ay, bx, by] = [out[2 * i]!, out[2 * i + 1]!, out[2 * other]!, out[2 * other + 1]!];
      return lightOf(ax * bx + ay * by > CURVE ? (ay + by) / Math.hypot(ax + bx, ay + by) : ay);
    };
    for (let i = 0; i < count; i++, e++) {
      const to = (i + 1) % count;
      for (let k = 0; k < 2; k++) {
        const at = 2 * (k ? to : i);
        const lit = light(i, k ? to : (i || count) - 1);
        for (let back = 0; back < 2; back++) {
          const corner = e * 4 + back * 2 + k;
          positions[corner * 3] = line[at]! * wide - room.width / 2;
          positions[corner * 3 + 1] = room.top - line[at + 1]! * tall;
          positions[corner * 3 + 2] = back ? -z : z;
          colors.fill(lit, corner * 4, corner * 4 + 3);
        }
      }
      const v = e * 4;
      indices.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], e * 6);
    }
  }
  const data = new VertexData();
  data.positions = positions;
  data.colors = colors;
  data.indices = indices;
  return data;
}

/** The sides' colour: darker than the faces, but never as dark as black faces. */
function sideColour({ r, g, b }: Color3): Color3 {
  const lift = 0.22 * (1 - Math.max(r, g, b));
  return new Color3(0.6 * r + lift, 0.6 * g + lift, 0.6 * b + lift);
}

/** The least ink there is in a face where it's part faded. Less hid the sides behind a soft edge. */
const FAINT = 0.5;
/** The sides are turned by this to go with the back face, which reads from its own left. */
const HALF_TURN = Math.PI;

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
  private readonly sides: Mesh;
  private readonly sideSurface: StandardMaterial;
  private readonly thick: number;
  private clearGround = false;
  /** What the picture says. */
  private said: string | null = null;
  private readonly block: readonly AbstractMesh[];
  private readonly blockLabel: AbstractMesh | undefined;
  private readonly all: readonly AbstractMesh[];

  constructor(
    parts: ViewParts,
    [words, surface]: readonly [Mesh, StandardMaterial],
    [sides, sideSurface]: readonly [Mesh, StandardMaterial],
    thick: number,
  ) {
    super({
      ...parts,
      meshes: [...parts.meshes, words, sides],
      paintable: [...parts.paintable, surface, sideSurface],
    });
    this.words = words;
    this.thick = thick;
    this.surface = surface;
    this.sides = sides;
    this.sideSurface = sideSurface;
    this.all = parts.meshes;
    this.blockLabel = parts.label?.mesh;
    this.block = parts.meshes.filter((m) => m !== this.blockLabel);
    const scene = words.getScene();
    const looking = scene.onBeforeCameraRenderObservable;
    const facing = looking.add((camera) => this.faceTo(camera.globalPosition));
    sides.onDisposeObservable.addOnce(() => looking.remove(facing));
  }

  /** So that the ground covers just as much of its faces as of its sides, where it goes through it. */
  override onClearGround(): void {
    this.clearGround = true;
  }

  /** The sides are those of the face that's seen, as the other's letters are the other way round. */
  private faceTo(eye: Vector3): void {
    if (!this.sides.isEnabled()) return;
    const at = Vector3.TransformCoordinates(eye, this.words.getWorldMatrix().clone().invert());
    this.sides.rotation.y = at.z < 0 ? HALF_TURN : 0;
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
    this.sideSurface.emissiveColor = sideColour(this.sideSurface.diffuseColor);
    if (state.opacity < 1 || this.clearGround) this.fadeWhole();
    if (state.text !== this.said) this.say(state.text);
    if (this.said !== null) this.blockLabel?.setEnabled(false);
  }

  override warm(warm: boolean | null): void {
    super.warm(warm);
    if (warm !== null) this.fadeWhole();
  }

  /** Part faded, its faces hide the sides behind them, so that it fades as one solid shape. */
  private fadeWhole(): void {
    this.surface.transparencyMode = Material.MATERIAL_ALPHATESTANDBLEND;
    this.surface.needDepthPrePass = true;
  }

  private say(given: string | null): void {
    this.said = given;
    const text = given === null ? null : drawable(given);
    for (const mesh of this.all) mesh.setEnabled(text === null);
    const drawn = text === null ? null : drawWords(text);
    this.words.setEnabled(drawn !== null);
    this.sides.setEnabled(drawn !== null);
    if (!drawn) return;
    this.surface.diffuseTexture?.dispose();
    this.surface.diffuseTexture = pictureOf(this.words.name, drawn, this.words.getScene());
    // The last line's letters stand on the origin, and the lines before it are above.
    const { min, max } = this.box;
    const line = max.y - min.y;
    const bottom = min.y - (1 - TEXT_LETTERS) * line;
    const top = bottom + linesOf(text!).length * line;
    const room = { width: drawn.across * line, bottom, top, thick: this.thick };
    faces(room).applyToMesh(this.words);
    sidesOf(drawn, room).applyToMesh(this.sides);
    // As far away as the faces, which come first in the scene, so they're drawn first (`draw-order.ts`).
    this.sides.setBoundingInfo(this.words.getBoundingInfo());
  }
}

/**
 * 3D text, standing on its origin. It's as thick as its box, or `share` of a line's height for one
 * from an older film, with no size of its own: that box is a labelled outline's.
 */
export function buildWords(
  name: string,
  label: string,
  scene: Scene,
  box: Box,
  share: number | null = null,
): ObjectView {
  const parts = standInParts(name, label, scene, box);
  const words = new Mesh(`${name} words`, scene);
  words.parent = parts.root;
  const none = { width: 1, bottom: box.min.y, top: box.max.y, thick: 0 };
  faces(none).applyToMesh(words);
  const surface = plainMaterial(words.name, PLAIN, scene);
  surface.diffuseTexture = pictureOf(words.name, null, scene);
  surface.useAlphaFromDiffuseTexture = true;
  surface.transparencyMode = Material.MATERIAL_ALPHABLEND;
  surface.alphaCutOff = FAINT;
  surface.disableLighting = true;
  words.material = surface;
  words.setEnabled(false);
  const sides = new Mesh(`${name} sides`, scene);
  sides.parent = parts.root;
  const sideSurface = plainMaterial(sides.name, PLAIN, scene);
  sideSurface.disableLighting = true;
  sides.material = sideSurface;
  sides.setEnabled(false);
  const thick = share === null ? box.max.z - box.min.z : share * (box.max.y - box.min.y);
  return new WordsView(parts, [words, surface], [sides, sideSurface], thick);
}
