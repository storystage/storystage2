/**
 * A stand-in: a plain block with a label, for something that isn't in Backstage yet (WP10.9). It
 * has a nose, so you can see which way it faces, and it keeps its code when the real model
 * replaces it. Or one of Alice's simple shapes, which is drawn as itself.
 */
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import { Matrix, Quaternion } from '@babylonjs/core/Maths/math.vector.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { StandInShape, Transform, Vec3 } from '@storystage/story-api';
import type { Box } from '../hull.ts';
import { STAND_IN_BOX, type ObjectState } from '../timeline.ts';
import { plainMaterial } from './materials.ts';
import { pictured, type ScenePicture } from './pictures.ts';
import { ObjectView, type Motion, type ViewParts } from './view.ts';
import { wrappedBall, wrappedBox, wrappedCylinder } from './wrapped.ts';

const PALE = { r: 0.82, g: 0.84, b: 0.88 };
const DARK = { r: 0.32, g: 0.36, b: 0.44 };

const LABEL = { width: 512, height: 96 };

/**
 * The label's words, drawn on a 2D canvas and handed to the GPU as pixels. Handing over the canvas
 * itself, as a DynamicTexture does, has WebGPU copy it (`copyExternalImageToTexture`), which
 * WebGPU in software (SwiftShader, as in CI) sometimes refuses, failing the scene's load.
 */
function labelTexture(text: string, name: string, scene: Scene): RawTexture | null {
  const canvas = document.createElement('canvas');
  canvas.width = LABEL.width;
  canvas.height = LABEL.height;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  g.fillStyle = '#ffffffd9';
  g.fillRect(0, 0, LABEL.width, LABEL.height);
  g.font = 'bold 56px sans-serif';
  g.fillStyle = '#1f2733';
  g.fillText(text, (LABEL.width - g.measureText(text).width) / 2, 68);
  const { data } = g.getImageData(0, 0, LABEL.width, LABEL.height);
  const pixels = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  const texture = RawTexture.CreateRGBATexture(
    pixels,
    LABEL.width,
    LABEL.height,
    scene,
    false,
    true,
  );
  texture.name = `${name} label`;
  texture.hasAlpha = true;
  texture.wrapU = Texture.CLAMP_ADDRESSMODE;
  texture.wrapV = Texture.CLAMP_ADDRESSMODE;
  return texture;
}

/** The label needs a 2D canvas, which a headless stage doesn't have. */
function addLabel(text: string, name: string, scene: Scene): AbstractMesh | null {
  if (typeof document === 'undefined') return null;
  const texture = labelTexture(text, name, scene);
  if (!texture) return null;
  const label = CreatePlane(
    `${name} label`,
    { width: 1, height: LABEL.height / LABEL.width },
    scene,
  );
  label.isPickable = false;
  label.billboardMode = AbstractMesh.BILLBOARDMODE_Y;
  const material = plainMaterial(`${name} label`, PALE, scene);
  material.diffuseTexture = texture;
  material.useAlphaFromDiffuseTexture = true;
  material.backFaceCulling = false;
  material.disableLighting = true;
  material.emissiveColor = material.diffuseColor;
  material.fogEnabled = false;
  label.material = material;
  return label;
}

/** Round things have this many sides: a ball a metre across shows no corners a few steps away. */
const SIDES = 48;

/** 3D text has its words drawn (`words.ts`), and a billboard has two sides (`board.ts`). */
type DrawnShape = Exclude<StandInShape, 'text' | 'billboard'>;

/** Alice's shapes are white until they're painted. */
const WHITE = { r: 1, g: 1, b: 1 };

/** The mesh of a simple shape, centred, filling `size`: the box the timeline measures. */
function shapeMesh(shape: DrawnShape, name: string, { x, y, z }: Vec3, scene: Scene): Mesh {
  if (shape === 'box') return CreateBox(name, { width: x, height: y, depth: z }, scene);
  if (shape === 'ball')
    return CreateSphere(
      name,
      { diameterX: x, diameterY: y, diameterZ: z, segments: SIDES / 2 },
      scene,
    );
  // The rest are made round, and then as wide and as deep as they are.
  if (shape === 'ring') {
    // A tube no thicker than fits, stretched to its height, so a fat ring closes its hole.
    const tube = Math.min(y, x / 2);
    const ring = CreateTorus(
      name,
      { diameter: x - tube, thickness: tube, tessellation: SIDES },
      scene,
    );
    ring.bakeTransformIntoVertices(Matrix.Scaling(1, y / tube, z / x));
    return ring;
  }
  const mesh = CreateCylinder(
    name,
    { height: y, diameter: x, tessellation: SIDES, ...(shape === 'cone' && { diameterTop: 0 }) },
    scene,
  );
  if (x !== z) mesh.bakeTransformIntoVertices(Matrix.Scaling(1, 1, z / x));
  return mesh;
}

/** The same shape, with room for a picture as Alice puts it there. */
function wrappedShape(shape: DrawnShape, size: Vec3): VertexData | null {
  switch (shape) {
    case 'box':
      return wrappedBox(size);
    case 'ball':
      return wrappedBall(size, SIDES);
    case 'cylinder':
    case 'disc':
      return wrappedCylinder(size, SIDES);
    case 'cone':
      return wrappedCylinder(size, SIDES, 'point');
    case 'ring':
      return null;
  }
}

/** A simple shape with a picture over the whole of it, or its colour once it's painted. */
class PicturedShape extends ObjectView {
  private readonly plain: Mesh;
  private readonly picture: Mesh;
  private readonly surface: StandardMaterial;

  constructor(parts: ViewParts, plain: Mesh, picture: Mesh, surface: StandardMaterial) {
    super({
      ...parts,
      meshes: [...parts.meshes, picture],
      paintable: [...parts.paintable, surface],
    });
    this.plain = plain;
    this.picture = picture;
    this.surface = surface;
    this.turnTo(true);
  }

  override show(state: ObjectState, where: Transform, motion?: Motion): void {
    super.show(state, where, motion);
    // A picture has its own colours, whatever the shape was painted before.
    this.surface.diffuseColor = Color3.White();
    this.turnTo(state.picture !== null);
  }

  private turnTo(picture: boolean): void {
    this.picture.setEnabled(picture);
    this.plain.setEnabled(!picture);
  }
}

/**
 * A simple shape (`STAND_IN_SHAPES`): it has no nose and no label, as it's what it's meant to be. An
 * Alice world may give it a picture (`wrapped.ts`).
 */
export function buildShape(
  name: string,
  shape: DrawnShape,
  scene: Scene,
  box: Box,
  picture?: ScenePicture,
): ObjectView {
  const { min, max } = box;
  const root = new TransformNode(name, scene);
  root.rotationQuaternion = Quaternion.Identity();
  const size = { x: max.x - min.x, y: max.y - min.y, z: max.z - min.z };
  const mesh = shapeMesh(shape, `${name} ${shape}`, size, scene);
  mesh.parent = root;
  mesh.position.y = (min.y + max.y) / 2;
  const surface = plainMaterial(`${name} ${shape}`, WHITE, scene);
  mesh.material = surface;
  const parts = { root, meshes: [mesh], box, paintable: [surface] };
  const around = picture && wrappedShape(shape, size);
  if (!around) return new ObjectView(parts);
  const shown = new Mesh(`${name} picture`, scene);
  around.applyToMesh(shown);
  shown.parent = root;
  shown.position.y = mesh.position.y;
  const paper = pictured(shown.name, picture.texture, scene);
  // Where it's cut out, its far side shows through from inside.
  paper.backFaceCulling = picture.outline === null;
  shown.material = paper;
  return new PicturedShape(parts, mesh, shown, paper);
}

/** The block drawn is the box the timeline measures (`standInBox`), standing on its origin. */
export function buildStandIn(
  name: string,
  label: string,
  scene: Scene,
  box: Box = STAND_IN_BOX,
): ObjectView {
  return new ObjectView(standInParts(name, label, scene, box));
}

export function standInParts(name: string, label: string, scene: Scene, box: Box): ViewParts {
  const BODY = {
    width: box.max.x - box.min.x,
    height: box.max.y - box.min.y,
    depth: box.max.z - box.min.z,
  };
  // The nose shows which way it faces, in proportion: 15 cm on the usual half-metre block, no
  // more than 30 cm, and no taller than the block. Alice's flat terrain (49 m by 1 cm by 61 m)
  // would otherwise have a nose 15 m across.
  const NOSE = Math.min(0.3 * Math.min(BODY.width, BODY.depth), 0.6 * BODY.height, 0.3);
  const root = new TransformNode(name, scene);
  root.rotationQuaternion = Quaternion.Identity();
  const body = CreateBox(`${name} body`, BODY, scene);
  body.parent = root;
  body.position.y = BODY.height / 2;
  const surface = plainMaterial(`${name} body`, PALE, scene);
  body.material = surface;
  const nose = CreateBox(`${name} nose`, { size: NOSE }, scene);
  nose.parent = root;
  nose.position.set(0, BODY.height * 0.75, BODY.depth / 2 + NOSE / 2);
  nose.material = plainMaterial(`${name} nose`, DARK, scene);
  const words = addLabel(label, name, scene);
  return {
    root,
    meshes: words ? [body, nose, words] : [body, nose],
    box,
    paintable: [surface],
    label: words ? { mesh: words, above: BODY.height } : undefined,
  };
}
