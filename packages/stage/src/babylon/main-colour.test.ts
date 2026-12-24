import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Scene } from '@babylonjs/core/scene.js';
import { describe, expect, it } from 'vitest';
import { lightness } from '../paint.ts';
import type { ObjectState } from '../timeline.ts';
import { headlessEngine } from './headless.ts';
import { modelLightness } from './main-colour.ts';
import { ObjectView } from './view.ts';

const scene = new Scene(headlessEngine());
const RED = new Color3(0.96, 0.26, 0.21);
/** A box of one colour, or with a picture, `size` metres across. */
const part = (name: string, colour: Color3, size: number, pictured = false) => {
  const mesh = CreateBox(name, { size }, scene);
  const material = new StandardMaterial(name, scene);
  material.diffuseColor = colour;
  if (pictured) material.diffuseTexture = new Texture(null, scene);
  mesh.material = material;
  return mesh;
};
const barn = () => [
  part('walls', RED, 4),
  part('trim', Color3.White(), 1),
  part('windows', new Color3(0.1, 0.1, 0.1), 0.5),
];

describe("a model's main colour", () => {
  it('is its largest, however many meshes share it and however they are placed', () => {
    expect(modelLightness(barn())).toBeCloseTo(lightness(RED), 5);
    // Four small white parts, made large by the node they're on.
    const node = new TransformNode('node', scene);
    node.scaling.setAll(8);
    const small = Array.from({ length: 4 }, () => part('snow', Color3.White(), 1));
    for (const mesh of small) mesh.parent = node;
    expect(modelLightness([...barn(), ...small])).toBeCloseTo(1, 5);
  });

  it('is nothing to work out with one colour, or pictures alone', () => {
    expect(modelLightness([part('a', RED, 1), part('b', RED, 2)])).toBeNull();
    const pictures = [part('a', Color3.White(), 1, true), part('b', RED, 2, true)];
    expect(modelLightness(pictures)).toBeNull();
    const bare = CreateBox('bare', { size: 1 }, scene);
    expect(modelLightness([bare])).toBeNull();
  });
});

describe('a painted model', () => {
  const view = (meshes: ReturnType<typeof barn>) =>
    new ObjectView({
      root: new TransformNode('root', scene),
      meshes,
      box: { min: { x: 0, y: 0, z: 0 }, max: { x: 1, y: 1, z: 1 } },
      paintable: meshes.map((m) => m.material as StandardMaterial),
      mainLightness: modelLightness(meshes),
    });
  const where = {
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0, w: 1 },
    scale: { x: 1, y: 1, z: 1 },
  };
  const show = (
    object: ObjectView,
    paint: string | null,
    paintBlend: { from: string | null; amount: number } | null = null,
  ) =>
    object.show(
      { joints: new Map(), opacity: 1, paint, paintBlend } as unknown as ObjectState,
      where,
      {},
    );
  const colour = (mesh: { material: unknown }) => (mesh.material as StandardMaterial).diffuseColor;

  it('keeps its trim and its windows, and goes back to how it was made', () => {
    const meshes = barn();
    const [walls, trim, windows] = meshes as [
      (typeof meshes)[0],
      (typeof meshes)[0],
      (typeof meshes)[0],
    ];
    const object = view(meshes);
    show(object, 'blue');
    expect(colour(walls).asArray()).toEqual([0, 0, 1]);
    expect(colour(trim).asArray()).toEqual([1, 1, 1]);
    expect(colour(windows).b).toBeGreaterThan(0);
    expect(colour(windows).b).toBeLessThan(0.5);
    // Half way from its own colours to the paint.
    show(object, 'blue', { from: null, amount: 0.5 });
    expect(colour(walls).r).toBeCloseTo(RED.r / 2, 5);
    show(object, null);
    expect(colour(walls).equals(RED)).toBe(true);
    expect(colour(windows).r).toBeCloseTo(0.1, 5);
  });

  it('is tinted where it has a picture, as before', () => {
    const meshes = [part('coat', Color3.White(), 4, true), part('eyes', Color3.Black(), 1)];
    const object = view(meshes);
    show(object, 'red');
    expect(colour(meshes[0]!).asArray()).toEqual([1, 0, 0]);
    expect(colour(meshes[1]!).asArray()).toEqual([0, 0, 0]);
  });
});
