import { Bone } from '@babylonjs/core/Bones/bone.js';
import { Skeleton } from '@babylonjs/core/Bones/skeleton.js';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { Matrix } from '@babylonjs/core/Maths/math.vector.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Scene } from '@babylonjs/core/scene.js';
import { jointName, type JointName, type Vec3 } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { ARMS_HELD } from '../humanoid/body.ts';
import { armHang } from './arm-room.ts';
import { headlessEngine } from './headless.ts';

/**
 * A body as a model rests: a trunk `wide` metres across on the spine, and an upper arm
 * 0.1 m thick on each side, straight out from shoulders 0.2 m either side of the middle.
 */
function body(wide: number) {
  const scene = new Scene(headlessEngine());
  const at: Record<string, Vec3> = {
    hips: { x: 0, y: 1, z: 0 },
    spine: { x: 0, y: 1.1, z: 0 },
    leftUpperArm: { x: 0.2, y: 1.45, z: 0 },
    leftLowerArm: { x: 0.5, y: 1.45, z: 0 },
    leftHand: { x: 0.75, y: 1.45, z: 0 },
    rightUpperArm: { x: -0.2, y: 1.45, z: 0 },
    rightLowerArm: { x: -0.5, y: 1.45, z: 0 },
    rightHand: { x: -0.75, y: 1.45, z: 0 },
  };
  const joints = new Map<JointName, TransformNode>();
  for (const [name, p] of Object.entries(at)) {
    const node = new TransformNode(name, scene);
    node.position.set(p.x, p.y, p.z);
    joints.set(jointName(name), node);
  }
  // Many rings, as a real trunk's mesh is dense.
  const trunk = CreateCylinder(
    'trunk',
    { diameter: wide, height: 0.5, subdivisions: 25, tessellation: 24 },
    scene,
  );
  trunk.parent = joints.get(jointName('spine'))!;
  trunk.position.y = 0.1;
  const meshes = [trunk];
  for (const side of ['left', 'right']) {
    const arm = CreateBox(`${side}Arm`, { width: 0.3, height: 0.1, depth: 0.1 }, scene);
    arm.parent = joints.get(jointName(`${side}UpperArm`))!;
    arm.position.x = side === 'left' ? 0.15 : -0.15;
    meshes.push(arm);
  }
  const places = new Map([...Object.entries(at)].map(([n, p]) => [jointName(n), p]));
  return { meshes, joints, places };
}

/**
 * The same body as one skinned mesh, its trunk held by the spine's bone and each arm by its upper
 * arm's, with the skin listing them in another order than the skeleton's bones are in (as
 * Babylon has them when a skin lists a child before its parent).
 */
function skinnedBody(wide: number) {
  const { meshes, joints, places } = body(wide);
  const counts = meshes.map((m) => m.getTotalVertices());
  const scene = meshes[0]!.getScene();
  const one = Mesh.MergeMeshes(meshes as Mesh[], true)!;
  const skeleton = new Skeleton('skin', 'skin', scene);
  // Each bone's place in the skin, which its vertices name it by.
  const skin = { spine: 2, leftUpperArm: 0, rightUpperArm: 1 };
  for (const [name, index] of Object.entries(skin)) {
    const node = joints.get(jointName(name))!;
    // Bound where it rests, so skinning leaves the mesh where it is.
    const at = Matrix.Translation(node.position.x, node.position.y, node.position.z);
    new Bone(name, skeleton, null, at, at, at, index).linkTransformNode(node);
  }
  const held = counts.flatMap((n, m) => Array<number>(n).fill([2, 0, 1][m]!));
  one.setVerticesData(
    VertexBuffer.MatricesIndicesKind,
    held.flatMap((i) => [i, 0, 0, 0]),
  );
  one.setVerticesData(
    VertexBuffer.MatricesWeightsKind,
    held.flatMap(() => [1, 0, 0, 0]),
  );
  one.skeleton = skeleton;
  return { meshes: [one], joints, places };
}

const degrees = (r: number | undefined) => ((r ?? NaN) * 180) / Math.PI;

describe("how low a humanoid's arms can hang beside its body (owner's choice, 24 Nov)", () => {
  it('nearly straight down beside a slim body', () => {
    const { meshes, joints, places } = body(0.3);
    expect(degrees(armHang(meshes, joints, places))).toBeGreaterThan(70);
  });

  it('less far beside a wide one, but at least as low as KayKit holds them', () => {
    const slim = body(0.3);
    const wide = body(0.6);
    const hang = armHang(wide.meshes, wide.joints, wide.places)!;
    expect(hang).toBeLessThan(armHang(slim.meshes, slim.joints, slim.places)! - 0.2);
    expect(hang).toBeGreaterThanOrEqual(ARMS_HELD);
  });

  it('as KayKit holds them, beside a body wider than the arms reach', () => {
    const { meshes, joints, places } = body(1.6);
    expect(armHang(meshes, joints, places)).toBeCloseTo(ARMS_HELD, 9);
  });

  it("as the same body skinned, finding each vertex's bone by its place in the skin", () => {
    const plain = body(0.6);
    const skinned = skinnedBody(0.6);
    expect(armHang(skinned.meshes, skinned.joints, skinned.places)).toBeCloseTo(
      armHang(plain.meshes, plain.joints, plain.places)!,
      6,
    );
  });

  it('as if its wings were not there, on a person with wings on the back', () => {
    const plain = body(0.3);
    const hang = armHang(plain.meshes, plain.joints, plain.places)!;
    const winged = (name: string) => {
      const { meshes, joints, places } = body(0.3);
      const scene = meshes[0]!.getScene();
      const wing = new TransformNode(name, scene);
      wing.parent = joints.get(jointName('spine'))!;
      // Many rings, as a real wing's mesh is dense: a box's corners alone would miss the arms.
      const feathers = CreateCylinder(
        'feathers',
        { diameter: 0.9, height: 0.6, subdivisions: 30, tessellation: 24 },
        scene,
      );
      feathers.parent = wing;
      return armHang([...meshes, feathers], joints, places)!;
    };
    expect(winged('leftWingShoulder')).toBeCloseTo(hang, 9);
    expect(winged('bn_bot_wings_L_01')).toBeCloseTo(hang, 9);
    // Anything else as wide is body, whose arms stay out of it.
    expect(winged('cape_swing')).toBeLessThan(hang - 0.2);
  });

  it('by its arms still, on a creature whose wings are its arms', () => {
    const plain = body(0.3);
    const bat = body(0.3);
    bat.joints.get(jointName('leftUpperArm'))!.name = 'LEFT_WING';
    bat.joints.get(jointName('rightUpperArm'))!.name = 'RIGHT_WING';
    expect(armHang(bat.meshes, bat.joints, bat.places)).toBeCloseTo(
      armHang(plain.meshes, plain.joints, plain.places)!,
      9,
    );
  });

  it("can't say for a model with no trunk", () => {
    const { meshes, joints, places } = body(0.3);
    expect(armHang(meshes.slice(1), joints, places)).toBeUndefined();
  });
});
