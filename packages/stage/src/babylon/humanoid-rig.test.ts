import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Scene } from '@babylonjs/core/scene.js';
import { registerBuiltInLoaders } from '@babylonjs/loaders/dynamic.js';
import {
  backstageId,
  jointName,
  objectId,
  type JointName,
  type Quat,
  type Vec3,
} from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { add, axisTurns, rotate, v } from '../math.ts';
import { Body } from '../humanoid/body.ts';
import { HUMAN_BONES, type HumanPose } from '../humanoid/pose.ts';
import { headlessEngine } from './headless.ts';
import { HumanoidRig } from './humanoid-rig.ts';
import { ModelLibrary } from './models.ts';
import { tinyHumanUrl } from './tiny-model.ts';

registerBuiltInLoaders();

async function human(
  twisted = false,
  arms: 'T' | 'A' = 'T',
  eyes = false,
  rooted?: 'joint' | 'plain',
) {
  const scene = new Scene(headlessEngine());
  scene.useRightHandedSystem = true;
  const container = await LoadAssetContainerAsync(
    tinyHumanUrl({ twisted, arms, eyes, ...(rooted ? { rooted } : {}) }),
    scene,
    {
      pluginExtension: '.glb',
    },
  );
  container.addAllToScene();
  const root = new TransformNode('it', scene);
  root.rotationQuaternion = Quaternion.Identity();
  for (const n of container.rootNodes) n.parent = root;
  const joints = new Map<JointName, TransformNode>();
  for (const { joint } of HUMAN_BONES) {
    const node = scene.getTransformNodeByName(joint);
    if (node) joints.set(joint, node);
  }
  const rig = new HumanoidRig(root, joints);
  const at = (joint: string): Vec3 => {
    for (const n of [root, ...root.getDescendants(false)])
      (n as TransformNode).computeWorldMatrix(true);
    const { x, y, z } = joints.get(jointName(joint))!.getAbsolutePosition();
    return { x, y, z };
  };
  const skirt = scene.getTransformNodeByName('skirt');
  /** Where the skinned picture's first corner is drawn, and where its bone (the spine) takes it. */
  const corner = () => {
    const mesh = scene.meshes.find((m) => m.skeleton)!;
    const first = Vector3.FromArray(mesh.getVerticesData('position')!);
    mesh.computeWorldMatrix(true);
    mesh.skeleton!.prepare(true);
    const drawn = Vector3.FromArray(mesh.getPositionData(true)!);
    const spine = joints.get(jointName('spine'))!.computeWorldMatrix(true);
    return {
      drawn: Vector3.TransformCoordinates(drawn, mesh.getWorldMatrix()),
      held: Vector3.TransformCoordinates(first, spine),
    };
  };
  return { rig, at, root, skirt, corner };
}

const pose = (turns: Record<string, Quat>, hips: Vec3 = v(0, 0, 0)): HumanPose => ({
  turns: new Map(Object.entries(turns).map(([j, q]) => [jointName(j), q])),
  hips,
});

const close = (a: Vec3, b: Vec3, digits = 4) => {
  for (const k of ['x', 'y', 'z'] as const) expect(a[k]).toBeCloseTo(b[k], digits);
};

// The left arm hangs down: a quarter turn about +Z takes +X (its left) to -Y.
const armDown = pose({ leftUpperArm: axisTurns(v(0, 0, 1), -0.25) });

describe('a humanoid rig', () => {
  it('finds the humanoid bones and how high the hips are', async () => {
    const { rig } = await human();
    expect(rig.joints()).toContain('leftHand');
    expect(rig.hipsHeight).toBeCloseTo(1, 6);
  });

  it('reads a model at rest as the T-pose', async () => {
    const { rig } = await human(true);
    const read = rig.read();
    for (const q of read.turns.values()) expect(Math.abs(q.w)).toBeCloseTo(1, 5);
    close(read.hips, v(0, 0, 0));
  });

  for (const twisted of [false, true])
    it(`poses its bones whatever their axes${twisted ? ' (odd axes)' : ''}`, async () => {
      const { rig, at } = await human(twisted);
      rig.apply(armDown);
      close(at('leftLowerArm'), v(0.2, 1.15, 0));
      close(at('leftHand'), v(0.2, 0.9, 0));
      // The rest of the body stays where it was.
      close(at('rightHand'), v(-0.75, 1.45, 0));
      rig.apply(pose({ spine: axisTurns(v(1, 0, 0), 0.25) }));
      // Bending forward a quarter at the spine takes the head out in front.
      close(at('head'), v(0, 1.1, 0.5));
    });

  for (const twisted of [false, true])
    it(`poses a model resting in an A-pose as one resting in a T-pose${twisted ? ' (odd axes)' : ''}`, async () => {
      const { rig, at } = await human(twisted, 'A');
      // At rest its arms hang; posed from the T-pose, they're straight out.
      close(at('leftHand'), v(0.2 + 0.55 * Math.SQRT1_2, 1.45 - 0.55 * Math.SQRT1_2, 0));
      rig.apply({ turns: new Map(), hips: v(0, 0, 0) });
      close(at('leftHand'), v(0.75, 1.45, 0));
      close(at('rightHand'), v(-0.75, 1.45, 0));
      rig.apply(armDown);
      close(at('leftHand'), v(0.2, 0.9, 0));
      // And it reads back as the T-pose it was given.
      rig.apply({ turns: new Map(), hips: v(0, 0, 0) });
      for (const q of rig.read().turns.values()) expect(Math.abs(q.w)).toBeCloseTo(1, 5);
    });

  it('moves the hips by hips’ heights, and goes back to rest', async () => {
    const { rig, at } = await human(true);
    rig.apply(pose({}, v(0, -0.5, 0.25)));
    close(at('hips'), v(0, 0.5, 0.25));
    close(at('head'), v(0, 1.1, 0.25));
    rig.rest();
    close(at('hips'), v(0, 1, 0));
    close(at('leftHand'), v(0.75, 1.45, 0));
  });

  for (const [rooted, twisted] of [
    ['joint', false],
    ['joint', true],
    ['plain', true],
  ] as const)
    it(`carries a spine that's beside the hips, as Alice 3's is (${rooted} root${twisted ? ', odd axes' : ''})`, async () => {
      const { rig, at, skirt, corner } = await human(twisted, 'T', false, rooted);
      const usual = await human(twisted);
      const joints = rig.joints();
      const rest = new Map(joints.map((j) => [j, at(j)]));
      const moved = pose(
        {
          hips: axisTurns(v(0, 0, 1), 0.2),
          spine: axisTurns(v(1, 0, 0), 0.1),
          leftUpperArm: axisTurns(v(0, 0, 1), -0.2),
        },
        v(0.8, -0.5, 0.25),
      );
      rig.apply(moved);
      usual.rig.apply(moved);
      // Every joint is where it is with the spine under the hips, and where the stage works it out.
      const places = Body.of(rest)!.places(moved);
      for (const j of joints) {
        close(at(j), usual.at(j));
        close(at(j), places.get(j)!);
      }
      // What hangs there without being a humanoid bone goes with the hips too, and turns with them.
      const below = rotate(axisTurns(v(0, 0, 1), 0.2), v(0, -0.2, 0));
      close(skirt!.getAbsolutePosition(), add(places.get(jointName('hips'))!, below));
      // The skinned mesh goes with its bones, moved once.
      close(corner().drawn, corner().held);
      rig.rest();
      for (const j of joints) close(at(j), rest.get(j)!);
      close(skirt!.getAbsolutePosition(), v(0, 0.8, 0));
    });

  it('turns a VRM 0.x avatar, which faces -Z, to face +Z like everything else', async () => {
    const scene = new Scene(headlessEngine());
    scene.useRightHandedSystem = true;
    const url = tinyHumanUrl({ facing: 'back' });
    const library = new ModelLibrary(scene, { find: () => ({ url, joints: [] }) });
    await library.place(objectId('it'), backstageId('test/Biped/vrm'), 'Biped');
    const hand = scene.getTransformNodeByName('leftHand')!;
    hand.computeWorldMatrix(true);
    // Its left hand is on +X, as a model facing +Z has it.
    expect(hand.getAbsolutePosition().x).toBeCloseTo(0.75, 5);
  });

  it('reads back the pose it was given', async () => {
    const { rig } = await human(true);
    const given = pose(
      {
        leftUpperArm: axisTurns(v(0, 0, 1), -0.2),
        leftLowerArm: axisTurns(v(0, 1, 0), 0.1),
        head: axisTurns(v(0, 1, 0), 0.05),
      },
      v(0, -0.1, 0),
    );
    rig.apply(given);
    const read = rig.read();
    for (const [joint, q] of given.turns) {
      const r = read.turns.get(joint)!;
      const d = Math.abs(q.x * r.x + q.y * r.y + q.z * r.z + q.w * r.w);
      expect(d).toBeCloseTo(1, 5);
    }
    close(read.hips, given.hips);
  });

  it("turns a model's eyes when it has them (4.6)", async () => {
    const { rig } = await human(true, 'T', true);
    expect(rig.joints()).toContain('leftEye');
    const given = pose({ leftEye: axisTurns(v(0, 1, 0), 0.06) });
    rig.apply(given);
    const r = rig.read().turns.get(jointName('leftEye'))!;
    const q = given.turns.get(jointName('leftEye'))!;
    expect(Math.abs(q.x * r.x + q.y * r.y + q.z * r.z + q.w * r.w)).toBeCloseTo(1, 5);
  });
});
