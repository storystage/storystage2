/**
 * Makes the stage's shared humanoid clips (WP4.6) from KayKit's (CC0): a KayKit character's own,
 * by the owner's decision of 8 Nov 2026, and the 50 the owner picked on 17 Dec 2026 from KayKit
 * Character Animations 1.1, whose files each carry the same rig. Each frame is read as a humanoid
 * pose (`HumanoidRig.read`), so the clips play on any humanoid.
 *
 *   node packages/stage/scripts/make-clips.ts [--character <a KayKit .glb>] [--pack <folder>]
 *
 * `--character` writes `src/humanoid/kaykit-clips.ts` from a KayKit character in Backstage (they
 * share one rig and one set of clips, so any of them gives the same result). `--pack` writes
 * `src/humanoid/kaykit-more-clips.ts` from `Animations/gltf/Rig_Medium` in KayKit Character
 * Animations 1.1, from Kay Lousberg's itch.io page. Each file is made only when its source is
 * given, so making one never changes the other.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Quaternion } from '@babylonjs/core/Maths/math.vector.js';
import { Scene } from '@babylonjs/core/scene.js';
import { registerBuiltInLoaders } from '@babylonjs/loaders/dynamic.js';
import { mapSkeleton } from '@storystage/backstage';
import type { JointName } from '@storystage/story-api';
import { headlessEngine } from '../src/babylon/headless.ts';
import { HumanoidRig } from '../src/babylon/humanoid-rig.ts';
import { pack, type PackedClip } from '../src/humanoid/packed.ts';
import type { HumanPose } from '../src/humanoid/pose.ts';

const FPS = 30;
/** The looping clips that carry a character along, whose speed is measured. */
const TRAVELS = /^(walk|run|crawl|sneak)/;

/**
 * KayKit's clip, our name, whether it starts again at its end, and the pack's file it's in
 * (`Rig_Medium_<set>.glb`), or none for the character's own.
 */
const CLIPS: readonly (readonly [string, string, boolean, string?])[] = [
  ['Idle', 'idle', true],
  ['Walking_A', 'walk', true],
  ['Running_A', 'run', true],
  ['Sit_Chair_Down', 'sitDown', false],
  ['Sit_Chair_Idle', 'sitting', true],
  ['Sit_Chair_StandUp', 'standUpFromSitting', false],
  ['Sit_Floor_Down', 'sitDownOnFloor', false],
  ['Sit_Floor_Idle', 'sittingOnFloor', true],
  ['Sit_Floor_StandUp', 'standUpFromFloor', false],
  ['Lie_Down', 'lieDown', false],
  ['Lie_Idle', 'lying', true],
  ['Lie_StandUp', 'standUpFromLying', false],
  ['PickUp', 'pickUp', false],
  ['Interact', 'interact', false],
  ['Cheer', 'cheer', false],
  // The owner's 50 of 17 Dec 2026, from KayKit Character Animations 1.1.
  ['Jump_Full_Long', 'jumpLong', false, 'MovementBasic'],
  ['Jump_Full_Short', 'jump', false, 'MovementBasic'],
  ['Jump_Start', 'jumpStart', false, 'MovementBasic'],
  ['Jump_Idle', 'jumpInAir', true, 'MovementBasic'],
  ['Jump_Land', 'jumpLand', false, 'MovementBasic'],
  ['Walking_B', 'walkB', true, 'MovementBasic'],
  ['Walking_C', 'walkC', true, 'MovementBasic'],
  ['Running_B', 'runB', true, 'MovementBasic'],
  ['Crawling', 'crawl', true, 'MovementAdvanced'],
  ['Sneaking', 'sneak', true, 'MovementAdvanced'],
  ['Walking_Backwards', 'walkBackwards', true, 'MovementAdvanced'],
  ['Running_Strafe_Left', 'runSidewaysLeft', true, 'MovementAdvanced'],
  ['Running_Strafe_Right', 'runSidewaysRight', true, 'MovementAdvanced'],
  ['Dodge_Forward', 'dodgeForward', false, 'MovementAdvanced'],
  ['Dodge_Backward', 'dodgeBackward', false, 'MovementAdvanced'],
  ['Dodge_Left', 'dodgeLeft', false, 'MovementAdvanced'],
  ['Dodge_Right', 'dodgeRight', false, 'MovementAdvanced'],
  ['Push_Ups', 'pushUps', true, 'Simulation'],
  ['Sit_Ups', 'sitUps', true, 'Simulation'],
  ['Idle_B', 'idleB', true, 'General'],
  ['Spawn_Air', 'appearFromAir', false, 'General'],
  ['Spawn_Ground', 'appearFromGround', false, 'General'],
  ['Throw', 'throw', false, 'General'],
  ['Use_Item', 'useItem', false, 'General'],
  ['Chop', 'chop', false, 'Tools'],
  ['Chopping', 'chopping', true, 'Tools'],
  ['Dig', 'dig', false, 'Tools'],
  ['Digging', 'digging', true, 'Tools'],
  ['Hammer', 'hammer', false, 'Tools'],
  ['Hammering', 'hammering', true, 'Tools'],
  ['Pickaxe', 'pickaxe', false, 'Tools'],
  ['Pickaxing', 'pickaxing', true, 'Tools'],
  ['Saw', 'saw', false, 'Tools'],
  ['Sawing', 'sawing', true, 'Tools'],
  ['Work_A', 'workA', false, 'Tools'],
  ['Working_A', 'workingA', true, 'Tools'],
  ['Work_B', 'workB', false, 'Tools'],
  ['Working_B', 'workingB', true, 'Tools'],
  ['Work_C', 'workC', false, 'Tools'],
  ['Working_C', 'workingC', true, 'Tools'],
  ['Holding_A', 'holdA', true, 'Tools'],
  ['Holding_B', 'holdB', true, 'Tools'],
  ['Holding_C', 'holdC', true, 'Tools'],
  ['Fishing_Cast', 'fishingCast', false, 'Tools'],
  ['Fishing_Idle', 'fishingWait', true, 'Tools'],
  ['Fishing_Bite', 'fishingBite', false, 'Tools'],
  ['Fishing_Tug', 'fishingTug', false, 'Tools'],
  ['Fishing_Reeling', 'fishingReel', true, 'Tools'],
  ['Fishing_Struggling', 'fishingStruggle', true, 'Tools'],
  ['Fishing_Catch', 'fishingCatch', false, 'Tools'],
];

registerBuiltInLoaders();

const arg = (flag: string) => {
  const at = process.argv.indexOf(flag);
  return at > 0 ? process.argv[at + 1] : undefined;
};
const character = arg('--character');
const packFolder = arg('--pack');
if (!character && !packFolder)
  throw new Error(
    "Give --character with a KayKit character, such as knight.glb, or --pack with the pack's Rig_Medium folder.",
  );
const engine = headlessEngine();

/** A glb's clips, the rig they move, and every node as it rests. */
async function load(file: string) {
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  const url = `data:model/gltf-binary;base64,${readFileSync(file).toString('base64')}`;
  const container = await LoadAssetContainerAsync(url, scene, { pluginExtension: '.glb' });
  container.addAllToScene();
  for (const group of container.animationGroups) group.stop();
  const root = new TransformNode('model', scene);
  root.rotationQuaternion = Quaternion.Identity();
  for (const n of container.rootNodes) n.parent = root;
  const nodes = new Map(scene.transformNodes.map((n) => [n.name, n]));
  const { bones } = mapSkeleton([...nodes.keys()], 'biped');
  const joints = new Map(
    Object.entries(bones).map(([joint, bone]) => [joint as JointName, nodes.get(bone)!]),
  );
  /** Every node a clip moves, as it rests, to go back to between clips. */
  const rest = scene.transformNodes.map((n) => ({
    n,
    position: n.position.clone(),
    rotation: n.rotationQuaternion?.clone() ?? null,
    scaling: n.scaling.clone(),
  }));
  return { groups: container.animationGroups, joints, rig: new HumanoidRig(root, joints), rest };
}

const files = new Map<string, Awaited<ReturnType<typeof load>>>();
const out: PackedClip[] = [];
const more: PackedClip[] = [];
for (const [source, name, loop, set] of CLIPS) {
  const file = set ? packFolder && join(packFolder, `Rig_Medium_${set}.glb`) : character;
  if (!file) continue;
  if (!files.has(file)) files.set(file, await load(file));
  const { groups, joints, rig, rest } = files.get(file)!;
  const group = groups.find((g) => g.name === source);
  if (!group) throw new Error(`${file} has no clip called ${source}.`);
  for (const r of rest) {
    r.n.position.copyFrom(r.position);
    if (r.rotation) r.n.rotationQuaternion!.copyFrom(r.rotation);
    r.n.scaling.copyFrom(r.scaling);
  }
  const seconds = (group.to - group.from) / 60;
  const frames = Math.round(seconds * FPS) + 1;
  const poses: HumanPose[] = [];
  const feet: { left: Vector3; right: Vector3 }[] = [];
  for (let f = 0; f < frames; f++) {
    for (const { animation, target } of group.targetedAnimations) {
      const frame = group.from + (f / FPS) * animation.framePerSecond;
      const value = animation.evaluate(Math.min(frame, group.to));
      const node = target as TransformNode;
      if (animation.targetProperty === 'position') node.position.copyFrom(value);
      else if (animation.targetProperty === 'rotationQuaternion')
        (node.rotationQuaternion ??= Quaternion.Identity()).copyFrom(value);
      else if (animation.targetProperty === 'scaling') node.scaling.copyFrom(value);
    }
    poses.push(rig.read());
    const foot = (j: string) =>
      joints
        .get(j as JointName)!
        .getAbsolutePosition()
        .clone();
    feet.push({ left: foot('leftFoot'), right: foot('rightFoot') });
  }
  (set ? more : out).push(
    pack(name, FPS, poses, {
      loop,
      ...(loop && TRAVELS.test(name) ? { speed: speedOf(feet, rig.hipsHeight) } : {}),
    }),
  );
}

/**
 * How fast a walk's feet carry it, in hips' heights a second. A foot is on the ground for about
 * half of each step and slides back its whole swing while it is, so the body goes twice the
 * swing in each cycle. (Timing each foot only while it's down undercounts a run's short steps.)
 */
function speedOf(feet: readonly { left: Vector3; right: Vector3 }[], hipsHeight: number): number {
  // Along whichever way the feet swing furthest: forward and back, or sideways for a strafe.
  const range = (ns: readonly number[]) => Math.max(...ns) - Math.min(...ns);
  const swing = (['left', 'right'] as const).map((side) =>
    Math.max(range(feet.map((f) => f[side].z)), range(feet.map((f) => f[side].x))),
  );
  const cycle = (feet.length - 1) / FPS;
  const mean = (swing[0]! + swing[1]!) / 2;
  return Math.round(((2 * mean) / cycle / hipsHeight) * 1000) / 1000;
}

const header = (from: string) => `/**
 * Made by \`scripts/make-clips.ts\` from ${from}, by Kay Lousberg (CC0).
 * Don't edit it; make it again.
 */
import type { PackedClip } from './packed.ts';
`;
const write = (file: string, text: string) =>
  writeFileSync(fileURLToPath(new URL(`../src/humanoid/${file}`, import.meta.url)), text);
if (character)
  write(
    'kaykit-clips.ts',
    `${header("the clips of KayKit's Character Pack: Adventurers 1.0")}
export const KAYKIT_CREDIT = 'Animations from KayKit Character Pack: Adventurers, by Kay Lousberg (CC0)';

export const KAYKIT_CLIPS: readonly PackedClip[] = ${JSON.stringify(out, null, 2)};
`,
  );
if (packFolder)
  write(
    'kaykit-more-clips.ts',
    `${header("the owner's 50 of 17 Dec 2026 in KayKit Character Animations 1.1")}
export const KAYKIT_MORE_CREDIT = 'Animations from KayKit Character Animations, by Kay Lousberg (CC0)';

export const KAYKIT_MORE_CLIPS: readonly PackedClip[] = ${JSON.stringify(more, null, 2)};
`,
  );
console.log(
  [...out, ...more]
    .map((c) => `${c.name}: ${c.frames} frames${c.speed ? `, ${c.speed} hips a second` : ''}`)
    .join('\n'),
);
