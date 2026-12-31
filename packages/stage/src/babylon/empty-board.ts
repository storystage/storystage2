/**
 * What an empty billboard shows while a scene is set up (the owner's choice of 30 Dec 2026): a cross
 * from corner to corner on both sides, with a few words over it on what fits. It's only for the person
 * setting up. It's never in a frame or a picture, it casts nothing, and a click goes to the board.
 */
import { Constants } from '@babylonjs/core/Engines/constants.js';
import { Material } from '@babylonjs/core/Materials/material.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Vec3 } from '@storystage/story-api';
import { canvas2d } from './canvas.ts';
import { plainMaterial } from './materials.ts';

/** The longer side of what's drawn, in pixels. */
const LONGER = 1024;
const LINE = 6;
const INK = '#161412';
/** The smallest letters that can be read from where a board's usually seen, and the biggest wanted. */
const SMALLEST = 32;
const BIGGEST = 48;
const SPACING = 1.25;
const font = (size: number) =>
  `700 ${size}px "Atkinson Hyperlegible", "Noto Sans", system-ui, sans-serif`;

/** `words` in lines no wider than `most`, as `width` measures them. A word is never split. */
function wrapped(words: string, most: number, width: (line: string) => number): string[] | null {
  const lines: string[] = [];
  for (const word of words.split(/\s+/)) {
    if (width(word) > most) return null;
    const longer = lines.length > 0 ? `${lines.at(-1)!} ${word}` : word;
    if (lines.length > 0 && width(longer) <= most) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines;
}

/** The cross, with the words over its middle if there's room to read them. */
function drawn(words: string, width: number, height: number): Uint8Array | null {
  const g = canvas2d(width, height);
  if (!g) return null;
  g.strokeStyle = INK;
  g.lineWidth = LINE;
  g.beginPath();
  for (const [from, to] of [
    [0, height],
    [height, 0],
  ] as const) {
    g.moveTo(0, from);
    g.lineTo(width, to);
  }
  g.stroke();
  for (let size = BIGGEST; size >= SMALLEST; size -= 4) {
    g.font = font(size);
    const lines = wrapped(words, 0.8 * width, (line) => g.measureText(line).width);
    const tall = (lines?.length ?? 0) * size * SPACING;
    if (!lines || tall > 0.6 * height) continue;
    const across = Math.max(...lines.map((line) => g.measureText(line).width)) + size;
    const top = (height - tall) / 2;
    g.fillStyle = '#ffffff';
    g.fillRect((width - across) / 2, top - size * 0.3, across, tall + size * 0.6);
    g.fillStyle = INK;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    lines.forEach((line, i) => g.fillText(line, width / 2, top + (i + 0.5) * size * SPACING));
    break;
  }
  const { data } = g.getImageData(0, 0, width, height);
  return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
}

/** Two sides, each read from its own left, the size of the board and just off it. */
function sides({ x, y, z }: Vec3): VertexData {
  const data = new VertexData();
  const [w, h, d] = [x / 2, y / 2, z / 2 + 0.001];
  const side = (way: number) => [-w, -h, way, w, -h, way, w, h, way, -w, h, way];
  data.positions = [...side(d), ...side(-d)];
  data.normals = [1, -1].flatMap((way) => [0, 0, 0, 0].flatMap(() => [0, 0, way]));
  data.uvs = [0, 1, 1, 1, 1, 0, 0, 0, 1, 1, 0, 1, 0, 0, 1, 0];
  data.indices = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7];
  return data;
}

export class EmptyBoard {
  private readonly root: TransformNode;
  private readonly size: Vec3;
  /** The middle of the board, above its origin. */
  private readonly middle: number;
  private words: string | null = null;
  private isEmpty = false;
  private scale = { x: 1, y: 1 };
  private mesh: Mesh | null = null;
  /** What's on it: the words, and the picture's size. */
  private made = '';

  constructor(root: TransformNode, size: Vec3, middle: number) {
    this.root = root;
    this.size = size;
    this.middle = middle;
  }

  /** The words, or null for no cross at all. */
  say(words: string | null): void {
    if (words === this.words) return;
    this.words = words;
    this.draw();
  }

  /** Whether the board is empty now, and how it's stretched. */
  show(isEmpty: boolean, scale: { readonly x: number; readonly y: number }): void {
    this.isEmpty = isEmpty;
    this.scale = scale;
    this.draw();
  }

  private draw(): void {
    const { words } = this;
    if (words === null || !this.isEmpty) return void this.mesh?.setEnabled(false);
    const [x, y] = [this.size.x * Math.abs(this.scale.x), this.size.y * Math.abs(this.scale.y)];
    const pixels = LONGER / Math.max(x, y);
    if (!Number.isFinite(pixels)) return void this.mesh?.setEnabled(false);
    const [width, height] = [x, y].map((side) => Math.max(1, Math.round(side * pixels))) as [
      number,
      number,
    ];
    const wanted = `${width} x ${height} ${words}`;
    if (wanted !== this.made) {
      this.made = wanted;
      const picture = drawn(words, width, height);
      this.mesh ??= picture && this.build();
      if (this.mesh && picture) this.paint(picture, width, height);
    }
    this.mesh?.setEnabled(true);
  }

  private build(): Mesh {
    const scene = this.root.getScene();
    const mesh = new Mesh(`${this.root.name} empty`, scene);
    sides(this.size).applyToMesh(mesh);
    mesh.parent = this.root;
    mesh.position.y = this.middle;
    mesh.isPickable = false;
    const surface = plainMaterial(mesh.name, { r: 1, g: 1, b: 1 }, scene);
    surface.disableLighting = true;
    surface.emissiveColor = Color3.White();
    surface.useAlphaFromDiffuseTexture = true;
    surface.transparencyMode = Material.MATERIAL_ALPHABLEND;
    surface.fogEnabled = false;
    // Over the board, however far away.
    surface.zOffset = -2;
    mesh.material = surface;
    return mesh;
  }

  private paint(picture: Uint8Array, width: number, height: number): void {
    const surface = this.mesh!.material as StandardMaterial;
    surface.diffuseTexture?.dispose();
    const texture = RawTexture.CreateRGBATexture(
      picture,
      width,
      height,
      this.mesh!.getScene(),
      true,
      false,
      Constants.TEXTURE_TRILINEAR_SAMPLINGMODE,
    );
    texture.name = this.mesh!.name;
    texture.hasAlpha = true;
    texture.wrapU = Texture.CLAMP_ADDRESSMODE;
    texture.wrapV = Texture.CLAMP_ADDRESSMODE;
    texture.anisotropicFilteringLevel = 8;
    surface.diffuseTexture = texture;
  }
}
