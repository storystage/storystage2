import { Bone } from '@babylonjs/core/Bones/bone.js';
import { Skeleton } from '@babylonjs/core/Bones/skeleton.js';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Scene } from '@babylonjs/core/scene.js';
import { jointName, type JointName } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { headlessEngine } from './headless.ts';
import { ModelRods } from './rods.ts';
import { ObjectView } from './view.ts';

const box = { min: { x: -1, y: 0, z: -1 }, max: { x: 1, y: 2, z: 1 } };
const TALL = { height: 0.6, diameter: 0.2, subdivisions: 20, tessellation: 16 };

/**
 * A chest, 1 m up and turned over as many files have it, with a head above that. On the chest's
 * back is a bone that's no joint, with a pole on it, as Seed-san has a robot arm. The jaw is the
 * head's. One mesh with a skin, or a mesh on each node.
 */
function character(skinned: boolean) {
  const scene = new Scene(headlessEngine());
  const root = new TransformNode('it', scene);
  root.rotationQuaternion = Quaternion.Identity();
  const node = (name: string, parent: TransformNode, at: Vector3, turn = 0) => {
    const n = new TransformNode(name, scene);
    n.parent = parent;
    n.position = at;
    n.rotationQuaternion = Quaternion.RotationAxis(Vector3.Right(), turn);
    return n;
  };
  const chest = node('chest', root, new Vector3(0, 1, 0), Math.PI / 2);
  const head = node('head', chest, new Vector3(0, 0, -0.6), -Math.PI / 2);
  const jaw = node('jaw', head, new Vector3(0, 0, 0.1));
  const pole = node('pole', chest, new Vector3(0, -0.5, 0), 0.3);
  const joints = new Map<JointName, TransformNode>([
    [jointName('chest'), chest],
    [jointName('head'), head],
    [jointName('jaw'), jaw],
  ]);
  const parts = [chest, head, jaw, pole].map((n) => {
    const mesh = CreateCylinder(`${n.name} mesh`, TALL, scene);
    // Upright where it rests, at its node.
    n.computeWorldMatrix(true);
    const at = n.getAbsolutePosition();
    mesh.position.copyFrom(at);
    mesh.bakeCurrentTransformIntoVertices();
    return { n, mesh };
  });
  let meshes: Mesh[];
  if (skinned) {
    const counts = parts.map(({ mesh }) => mesh.getTotalVertices());
    const one = Mesh.MergeMeshes(
      parts.map(({ mesh }) => mesh),
      true,
    )!;
    const skeleton = new Skeleton('skin', 'skin', scene);
    parts.forEach(({ n }, i) => {
      const at = n.computeWorldMatrix(true).clone();
      // Its place in the skin isn't its place among the bones.
      new Bone(n.name, skeleton, null, at, at, at, 3 - i).linkTransformNode(n);
    });
    one.skeleton = skeleton;
    const of = counts.flatMap((count, i) => Array.from({ length: count }, () => 3 - i));
    one.setVerticesData(
      VertexBuffer.MatricesIndicesKind,
      of.flatMap((i) => [i, 0, 0, 0]),
    );
    one.setVerticesData(
      VertexBuffer.MatricesWeightsKind,
      of.flatMap(() => [1, 0, 0, 0]),
    );
    one.parent = root;
    meshes = [one];
  } else {
    meshes = parts.map(({ n, mesh }) => {
      mesh.bakeTransformIntoVertices(Matrix.Invert(n.computeWorldMatrix(true)));
      mesh.parent = n;
      return mesh;
    });
  }
  const rods = new ModelRods(root, meshes, joints, box);
  const view = new ObjectView({ root, meshes, box, paintable: [], joints, rods });
  return { root, chest, head, pole, rods, view };
}

describe('a model’s rods', () => {
  for (const skinned of [true, false])
    describe(skinned ? 'with a skin' : 'with a mesh on each node', () => {
      it('are one for each joint, the jaw with the head, without what hangs off it', () => {
        const { rods } = character(skinned);
        expect(rods.rods().map((r) => r.joint)).toEqual(['chest', 'head']);
        const chest = rods.rods()[0]!;
        expect(chest.thick).toBeCloseTo(0.1, 2);
        // The pole is half a metre behind.
        expect(chest.from.z).toBeCloseTo(0, 6);
        const [low, high] = [chest.from.y, chest.to.y].sort((a, b) => a - b) as [number, number];
        expect(low).toBeGreaterThan(0.7);
        expect(high).toBeLessThan(1.3);
      });

      it('go where the joints go, and grow with the object', () => {
        const { root, chest, view } = character(skinned);
        const still = view.rods()[1]!;
        expect(still.from.y).toBeGreaterThan(1.4);
        // Bent right over at the chest: the head is in front, or behind, as high as the chest.
        chest.rotationQuaternion = Quaternion.RotationAxis(Vector3.Right(), Math.PI);
        const bent = view.rods()[1]!;
        expect((bent.from.y + bent.to.y) / 2).toBeCloseTo(1, 1);
        expect(Math.abs(bent.from.z + bent.to.z) / 2).toBeCloseTo(0.6, 1);
        root.scaling.setAll(2);
        root.position.x = 5;
        const big = view.rods()[1]!;
        expect(big.from.x).toBeCloseTo(5, 1);
        expect(big.thick).toBeCloseTo(2 * still.thick, 6);
        expect(big.skin).toBeCloseTo(2 * still.skin, 6);
      });

      it('are the same if they are first asked for once it has moved', () => {
        const early = character(skinned);
        const late = character(skinned);
        for (const { root, head, pole } of [late]) {
          root.position.x = 3;
          for (const n of [head, pole])
            n.rotationQuaternion = Quaternion.RotationAxis(Vector3.Up(), 1);
        }
        late.view.rods();
        expect(late.rods.rods()).toEqual(early.rods.rods());
      });
    });

  for (const skinned of [true, false])
    it(`have boxes that leave nothing out, ${skinned ? 'with' : 'without'} a skin`, () => {
      const { head, rods, view } = character(skinned);
      const boxes = rods.boxes();
      expect([...boxes.keys()].sort()).toEqual(['chest', 'head']);
      // The pole on its back, half a metre behind it, is the chest's.
      expect(boxes.get(jointName('chest'))!.min.z).toBeLessThan(-0.5);
      const middle = (i: number) => {
        const corners = view.jointBoxes()[i]!;
        return corners.reduce((sum, p) => sum + p.y, 0) / corners.length;
      };
      const i = [...boxes.keys()].indexOf(jointName('head'));
      const before = middle(i);
      head.position.z -= 0.4;
      expect(middle(i) - before).toBeCloseTo(0.4, 5);
    });

  it('are none for a model with no joints', () => {
    const scene = new Scene(headlessEngine());
    const root = new TransformNode('crate', scene);
    const mesh = CreateCylinder('crate mesh', TALL, scene);
    mesh.parent = root;
    expect(new ModelRods(root, [mesh], new Map(), box).rods()).toEqual([]);
  });
});
