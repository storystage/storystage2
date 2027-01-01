import type { AnimationGroup } from '@babylonjs/core/Animations/animationGroup.js';
import { Material } from '@babylonjs/core/Materials/material.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import type { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { MorphTargetManager } from '@babylonjs/core/Morph/morphTargetManager.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Node } from '@babylonjs/core/node.js';
import type { JointName, Quat, Transform, Vec3 } from '@storystage/story-api';
import type { Colour } from '../backdrops.ts';
import type { Box } from '../hull.ts';
import type { HumanClip, HumanPose } from '../humanoid/pose.ts';
import type { Moved } from '../moved-joints.ts';
import { localAfter, lookTurn, reachTurns } from '../ik.ts';
import { conjugate, mul, rotate, v } from '../math.ts';
import { paintColour, shaded } from '../paint.ts';
import type { Rod } from '../rods.ts';
import type { Blend, ObjectState } from '../timeline.ts';
import type { FaceTarget, FaceTexture } from './faces.ts';
import { HumanoidRig } from './humanoid-rig.ts';
import { color3 } from './materials.ts';
import type { HipsOff, TurnedBox } from './in-view.ts';
import type { ModelRods } from './rods.ts';

/** Metres between the top of an object and its label. */
const LABEL_GAP = 0.2;
/** How many times a second a humanoid's own clip is read, as the shared ones were. */
const OWN_CLIP_FPS = 30;

/**
 * How fast the foot that's down goes back, in metres a second: the middle of what the lower of
 * two feet does from each key to the next, `step` seconds apart. 0 if it doesn't go back.
 */
function plantedSpeed([left, right]: readonly (readonly Vector3[])[], step: number): number {
  if (!left || !right) return 0;
  const speeds = left.slice(1).map((_, i) => {
    const down = left[i]!.y + left[i + 1]!.y < right[i]!.y + right[i + 1]!.y ? left : right;
    return (down[i]!.z - down[i + 1]!.z) / step;
  });
  speeds.sort((a, b) => a - b);
  return Math.max(0, speeds[Math.floor(speeds.length / 2)] ?? 0);
}

export function setRotation(node: { rotationQuaternion: Quaternion | null }, q: Quat) {
  (node.rotationQuaternion ??= Quaternion.Identity()).set(q.x, q.y, q.z, q.w);
}

export interface ViewParts {
  readonly root: TransformNode;
  readonly meshes: readonly AbstractMesh[];
  /** Its box at scale 1, for collisions and proximity. */
  readonly box: Box;
  /** The surfaces a paint changes. */
  readonly paintable: readonly StandardMaterial[];
  /** How light its main colour is, if it has plain colours to tell apart (`modelLightness`). */
  readonly mainLightness?: number | null;
  /** The model's nodes for its joints. */
  readonly joints?: ReadonlyMap<JointName, TransformNode>;
  /** Its body as rods, one for each joint. */
  readonly rods?: ModelRods;
  /**
   * A label over the object, `above` metres up at scale 1. It isn't part of the object, so it
   * stays upright and keeps its shape however the object is turned or resized.
   */
  readonly label?: { readonly mesh: AbstractMesh; readonly above: number } | undefined;
  /** The model's own clips. The stage plays them itself (`Motion`); the scene never does. */
  readonly animations?: readonly AnimationGroup[];
  /** A VRM's expressions, and the morph targets that make each (`faces.ts`). */
  readonly faces?: ReadonlyMap<string, readonly FaceTarget[]>;
  /** A VRM's expressions that shift a picture, as Seed-san's robot screen does (`faces.ts`). */
  readonly faceTextures?: ReadonlyMap<string, readonly FaceTexture[]>;
  /** A VRM's expressions that are all or nothing. */
  readonly binaryFaces?: ReadonlySet<string>;
  /** Its file faces away, and was turned round (`isTurnedRound`). Not, if left out. */
  readonly turnedRound?: boolean;
}

/** One of a model's clips, `time` seconds in, counting for `weight` of the pose. */
export interface ClipPose {
  readonly name: string;
  readonly time: number;
  readonly weight: number;
  /** Starts again at its end, as a walk does (the default); or else stops at its last pose. */
  readonly loop?: boolean;
}

/** Bends a limb, from `root` through `middle` to `end`, so that its end is at `target`. */
export interface ReachPose {
  readonly root: JointName;
  readonly middle: JointName;
  readonly end: JointName;
  /** Where, in the scene's axes. */
  readonly target: Vec3;
  /** The middle joint bends towards it: an elbow's outside, a knee's front. */
  readonly pole: Vec3;
}

/** Turns a joint, most often the head, to face `target`, by at most `limit` turns. */
export interface LookPose {
  readonly joint: JointName;
  readonly target: Vec3;
  readonly limit?: number;
}

/**
 * How an object moves besides its joints' turns, applied in this order: the model's own clips,
 * blended; a humanoid pose; the joints' turns on top of them; reaching; then looking.
 */
export interface Motion {
  /** A humanoid pose, from the shared clips (WP4.6), on top of the model's own clips. */
  readonly human?: HumanPose;
  /** An expression, `amount` of the way there (0 to 1), and how far the eyes are shut. */
  readonly face?: { readonly expression: string; readonly amount: number } | null;
  /** The face before, part way gone, while a new one comes in. */
  readonly fading?: { readonly expression: string; readonly amount: number } | null;
  readonly blink?: number;
  readonly clips?: readonly ClipPose[];
  /** An animal's walk in code: each joint's turn in the model's own axes, on top of its clips. */
  readonly turns?: ReadonlyMap<JointName, Quat>;
  /** Its joints' own turns, in place of its state's, while a bird flies (`Shown.joints`). */
  readonly joints?: ReadonlyMap<JointName, Quat>;
  readonly reach?: readonly ReachPose[];
  readonly look?: readonly LookPose[];
}

/** How far a joint turns to look, unless told otherwise: a fifth of a turn, 72 degrees. */
export const LOOK_LIMIT = 0.2;

const NO_MOTION: Motion = {};
const NO_TURN: Quat = { x: 0, y: 0, z: 0, w: 1 };

type Property = 'position' | 'rotationQuaternion' | 'scaling';

interface NodeRest {
  readonly position: Vector3;
  readonly rotation: Quaternion;
  readonly scaling: Vector3;
}

interface Track {
  readonly node: TransformNode;
  readonly property: Property;
  readonly evaluate: (frame: number) => unknown;
  readonly fps: number;
}

interface Clip {
  readonly from: number;
  readonly to: number;
  readonly tracks: readonly Track[];
}

const quat = (q: Quaternion): Quat => ({ x: q.x, y: q.y, z: q.z, w: q.w });
const vec = (p: Vector3): Vec3 => ({ x: p.x, y: p.y, z: p.z });

/** A turn made exactly one long, and with w not below 0, as a set-up keeps it. */
function unitQuat(q: Quat): Quat {
  const n = Math.hypot(q.x, q.y, q.z, q.w) * (q.w < 0 ? -1 : 1);
  return { x: q.x / n, y: q.y / n, z: q.z / n, w: q.w / n };
}

/** Sets one of a node's properties to a clip's value. */
function setTo(node: TransformNode, property: Property, value: unknown): void {
  if (property === 'rotationQuaternion')
    (node.rotationQuaternion ??= Quaternion.Identity()).copyFrom(value as Quaternion);
  else node[property].copyFrom(value as Vector3);
}

/** Brings a node's place in the scene up to date, its parents' first. */
function refresh(node: TransformNode): void {
  const chain: { computeWorldMatrix(force?: boolean): unknown }[] = [];
  for (let n: TransformNode['parent'] = node; n; n = n.parent) chain.unshift(n);
  for (const n of chain) n.computeWorldMatrix(true);
}

/** A node's turn in the scene, once `refresh`ed. */
const worldTurn = (node: TransformNode): Quat => quat(node.absoluteRotationQuaternion);

function parentTurn(node: TransformNode): Quat {
  const parent = node.parent;
  return parent && 'absoluteRotationQuaternion' in parent
    ? worldTurn(parent as TransformNode)
    : NO_TURN;
}

/** The frame of a clip `seconds` in. */
function frameOf(clip: Clip, track: Track, pose: ClipPose): number {
  const length = clip.to - clip.from;
  if (length <= 0) return clip.from;
  const into = pose.time * track.fps;
  if (pose.loop === false) return clip.from + Math.min(Math.max(into, 0), length);
  return clip.from + (((into % length) + length) % length);
}

/** How one object appears in a scene. The timeline says what it's like; this makes it so. */
/** A clip's frame for a flyer's wings: the span across them, and their joints' turns from rest. */
export interface WingFrame {
  readonly span: number;
  readonly turns: ReadonlyMap<JointName, Quat>;
}

/** A clip's frames that matter for a flyer's wings, and the span across them at rest. */
export interface WingFrames {
  readonly rest: number;
  readonly widest: WingFrame;
  readonly narrowest: WingFrame;
  readonly furthest: WingFrame;
}

const HIPS = 'hips' as JointName;

/** Asks where nodes are in the scene now, each worked out afresh, with all it hangs from, once. */
function placer(): (node: TransformNode) => Matrix {
  const fresh = new Set<Node>();
  const placed = (node: TransformNode): Matrix => {
    if (!fresh.has(node)) {
      if (node.parent) placed(node.parent as TransformNode);
      node.computeWorldMatrix(true);
      fresh.add(node);
    }
    return node.getWorldMatrix();
  };
  return placed;
}

/** Half a turn about Y. */
const HALF_TURN: Quat = { x: 0, y: 1, z: 0, w: 0 };

export class ObjectView {
  readonly box: Box;
  readonly meshes: readonly AbstractMesh[];
  private readonly root: TransformNode;
  private readonly label: ViewParts['label'];
  private readonly surfaces: readonly {
    material: StandardMaterial;
    colour: Color3;
    mode: number | null;
  }[];
  private readonly mainLightness: number | null;
  private readonly bones: readonly { joint: JointName; node: TransformNode; rest: Quat }[];
  private readonly jointNodes: ReadonlyMap<JointName, TransformNode>;
  /** The way each joint faces, in its own axes: the way the model faces (+Z), at rest. */
  private readonly facings: ReadonlyMap<JointName, Vec3>;
  /** How each joint is turned in the model at rest, to turn it in the model's own axes. */
  /** Which way each joint faces at rest, in the model's axes. */
  readonly restTurns: ReadonlyMap<JointName, Quat>;
  /** Where each joint rests under what it hangs from, and where that is in the model. */
  private readonly atRest = new Map<JointName, { position: Vector3; above: Matrix }>();
  /** The nodes of the joints that are out of their usual place, and where each rests. */
  private readonly outOfPlace = new Map<TransformNode, Vector3>();
  private readonly clipsByName: ReadonlyMap<string, Clip>;
  /** The rest of every node a clip moves, to blend with and to go back to. */
  private readonly rests: ReadonlyMap<TransformNode, NodeRest>;
  /** It was turned round to face the front (`isTurnedRound`). */
  private readonly turnedRound: boolean;
  /** Its humanoid bones, if it has them. */
  private readonly rig: HumanoidRig | null;
  private readonly modelRods: ModelRods | null;
  private hipsRest: Vector3 | null = null;
  private humanPosed = false;
  private readonly faces: ReadonlyMap<string, readonly FaceTarget[]>;
  /** The shape sets its faces are in. */
  private readonly faceManagers: ReadonlySet<MorphTargetManager>;
  private readonly faceTextures: ReadonlyMap<string, readonly FaceTexture[]>;
  private readonly binaryFaces: ReadonlySet<string>;
  /** Each shifted picture's own scale and offset, which shifts add to. */
  private readonly textureRests: ReadonlyMap<
    Texture,
    { u: number; v: number; uScale: number; vScale: number }
  >;
  /** The face last shown, so an unchanged one costs nothing. */
  private faceShown = '';
  /** Its nodes were moved last time: by a clip, a turn, reaching or looking. */
  private posed = false;
  /** Each joint's turn under its parent before the set-up's own turn, as last posed. */
  private readonly bases = new Map<JointName, Quat>();
  private opacity = 1;
  /** The paint and blend last shown, so an unchanged paint costs nothing. */
  private painted = '';

  constructor({
    root,
    meshes,
    box,
    paintable,
    mainLightness = null,
    joints,
    rods,
    label,
    animations = [],
    faces = new Map(),
    faceTextures = new Map(),
    binaryFaces = new Set(),
    turnedRound = false,
  }: ViewParts) {
    this.turnedRound = turnedRound;
    this.root = root;
    this.meshes = meshes;
    // Babylon.js leaves out a mesh that isn't in the picture, but goes by where a skinned one is at
    // rest. Somebody who sat or knelt lost their hair and wings as the camera moved in, as those
    // would have been out of the picture if they were standing up.
    for (const mesh of meshes) if (mesh.skeleton) mesh.alwaysSelectAsActiveMesh = true;
    this.box = box;
    this.label = label;
    this.surfaces = paintable.map((material) => ({
      material,
      colour: material.diffuseColor,
      mode: material.transparencyMode,
    }));
    this.mainLightness = mainLightness;
    this.bones = [...(joints ?? [])].map(([joint, node]) => {
      // A copy: `setRotation` writes to the node's own quaternion.
      const { x, y, z, w } = node.rotationQuaternion ?? Quaternion.FromEulerVector(node.rotation);
      return { joint, node, rest: { x, y, z, w } };
    });
    this.jointNodes = joints ?? new Map();
    this.modelRods = rods ?? null;
    // The model is still where it was made, so a joint's turn in the scene is its turn in it.
    this.restTurns = new Map(
      this.bones.map(({ joint, node }) => {
        refresh(node);
        const above = node.parent as TransformNode | null;
        this.atRest.set(joint, {
          position: node.position.clone(),
          above: above ? above.getWorldMatrix().clone() : Matrix.Identity(),
        });
        return [joint, worldTurn(node)] as const;
      }),
    );
    this.facings = new Map(
      [...this.restTurns].map(([joint, turn]) => [joint, rotate(conjugate(turn), v(0, 0, 1))]),
    );
    const rests = new Map<TransformNode, NodeRest>();
    const clips = new Map<string, Clip>();
    for (const group of animations) {
      // The stage plays clips itself, so a film is posed the same way at the same moment.
      group.stop();
      const tracks: Track[] = [];
      for (const { animation, target } of group.targetedAnimations) {
        const property = animation.targetProperty;
        if (property !== 'position' && property !== 'rotationQuaternion' && property !== 'scaling')
          continue;
        const node = target as TransformNode;
        if (!rests.has(node))
          rests.set(node, {
            position: node.position.clone(),
            rotation: node.rotationQuaternion?.clone() ?? Quaternion.FromEulerVector(node.rotation),
            scaling: node.scaling.clone(),
          });
        const evaluate = (frame: number): unknown => animation.evaluate(frame);
        tracks.push({ node, property, evaluate, fps: animation.framePerSecond });
      }
      clips.set(group.name, { from: group.from, to: group.to, tracks });
    }
    this.rests = rests;
    this.clipsByName = clips;
    this.rig = joints?.has(HIPS) ? new HumanoidRig(root, joints) : null;
    this.faces = faces;
    this.faceManagers = new Set(
      faces.size === 0
        ? []
        : meshes.flatMap((m) => (m.morphTargetManager ? [m.morphTargetManager] : [])),
    );
    this.faceTextures = faceTextures;
    this.binaryFaces = binaryFaces;
    this.textureRests = new Map(
      [...faceTextures.values()]
        .flat()
        .map(({ texture: t }) => [
          t,
          { u: t.uOffset, v: t.vOffset, uScale: t.uScale, vScale: t.vScale },
        ]),
    );
  }

  /** Whether any of it can be seen: it, or what it rides on, hasn't faded out. */
  shows(): boolean {
    return this.root.isEnabled();
  }

  /** How its hips are, next to where standing has them. Null for anything but a person. */
  hipsOff(): HipsOff | null {
    const node = this.jointNodes.get(HIPS);
    const rods = this.modelRods;
    const from = node && rods?.toJoint.get(HIPS);
    if (!from) return null;
    const placed = placer();
    const now = from.multiply(placed(node));
    const root = this.root.getWorldMatrix();
    this.hipsRest ??= rods!.placeOf(HIPS);
    const at = Vector3.TransformCoordinates(this.hipsRest, now);
    const by = at.subtract(Vector3.TransformCoordinates(this.hipsRest, root));
    // Which way is up, for the hips and for the whole model, and how tall 1 m of it is now.
    const [up, own] = [root, now].map((m) => Vector3.TransformNormal(Vector3.UpReadOnly, m));
    const size = up!.length();
    const tall = this.hipsRest.y * size;
    const rise = Vector3.Dot(by, up!) / size;
    const lean = Math.acos(
      Math.max(-1, Math.min(1, Vector3.Dot(own!, up!) / (own!.length() * size))),
    );
    return {
      along: tall > 0 ? Math.sqrt(Math.max(0, by.lengthSquared() - rise * rise)) / tall : 0,
      lean: lean / (2 * Math.PI),
      tall,
      within: () => {
        // The most it's stretched, any one way: somebody made only taller has longer legs.
        const grown = Math.max(
          ...[Vector3.Right(), Vector3.Up(), Vector3.Forward()].map((axis) =>
            Vector3.TransformNormal(axis, root).length(),
          ),
        );
        const far = [...rods!.reaches()].map(([joint, reach]) => {
          const top = joint === null ? this.root : this.jointNodes.get(joint)!;
          return Vector3.Distance(at, placed(top).getTranslation()) + reach * grown;
        });
        return { middle: at, radius: Math.max(...far) };
      },
    };
  }

  /**
   * A box round all that each joint carries, where it is in the scene now, the hips' first. Each is
   * worked out as it's asked for. The very first reads the model's points: about 5 ms.
   */
  *jointBoxes(): Generator<TurnedBox> {
    const placed = placer();
    for (const [joint, { min, max }] of this.modelRods?.boxes() ?? []) {
      const now =
        joint === null
          ? placed(this.root)
          : this.modelRods!.toJoint.get(joint)!.multiply(placed(this.jointNodes.get(joint)!));
      const turned = (x: number, y: number, z: number) =>
        vec(Vector3.TransformNormalFromFloatsToRef(x, y, z, now, new Vector3()));
      const middle = Vector3.TransformCoordinatesFromFloatsToRef(
        (min.x + max.x) / 2,
        (min.y + max.y) / 2,
        (min.z + max.z) / 2,
        now,
        new Vector3(),
      );
      const [x, y, z] = [(max.x - min.x) / 2, (max.y - min.y) / 2, (max.z - min.z) / 2];
      yield { middle: vec(middle), halves: [turned(x, 0, 0), turned(0, y, 0), turned(0, 0, z)] };
    }
  }

  /** Its body as rods, where they are in the scene as it's posed now. None if it has no joints. */
  rods(): Rod[] {
    const placed = placer();
    return (this.modelRods?.rods() ?? []).map((rod) => {
      const { joint } = rod;
      const node = joint === null ? this.root : this.jointNodes.get(joint)!;
      const now = placed(node);
      const moved = joint === null ? now : this.modelRods!.toJoint.get(joint)!.multiply(now);
      const place = (p: Vec3) => {
        const to = new Vector3();
        Vector3.TransformCoordinatesFromFloatsToRef(p.x, p.y, p.z, moved, to);
        return { x: to.x, y: to.y, z: to.z };
      };
      const size = Math.cbrt(Math.abs(moved.determinant()));
      const { thick, skin } = rod;
      return {
        ...{ joint, from: place(rod.from), to: place(rod.to) },
        ...{ thick: thick * size, skin: skin * size },
      };
    });
  }

  /** The names of the model's clips. */
  clips(): string[] {
    return [...this.clipsByName.keys()];
  }

  /**
   * How far each of `feet` (a node, or a point `reach` in a node's own axes) sweeps front to back
   * over one cycle of a clip, in the model's own
   * metres (its root's axes, before its place and size): for how fast the clip carries it
   * (`strideSpeed`). Call it while the model is at rest, before it's shown; it's left at rest.
   */
  sweeps(
    name: string,
    feet: readonly { readonly node: TransformNode; readonly reach?: Vector3 }[],
    samples = 24,
  ): number[] {
    const clip = this.clipsByName.get(name);
    if (!clip || feet.length === 0) return [];
    const ranges = feet.map(() => ({ least: Infinity, most: -Infinity }));
    const back = new Matrix();
    // The ends included: a clip that doesn't loop reaches its furthest at its last frame.
    for (let i = 0; i <= samples; i++) {
      const frame = clip.from + ((clip.to - clip.from) * i) / samples;
      for (const track of clip.tracks) setTo(track.node, track.property, track.evaluate(frame));
      refresh(this.root);
      this.root.getWorldMatrix().invertToRef(back);
      feet.forEach(({ node, reach }, k) => {
        refresh(node);
        // A foot reckoned from its knee is a point the knee carries: `reach` in its own axes.
        const at = reach
          ? Vector3.TransformCoordinates(reach, node.getWorldMatrix())
          : node.getAbsolutePosition();
        const z = Vector3.TransformCoordinates(at, back).z;
        ranges[k]!.least = Math.min(ranges[k]!.least, z);
        ranges[k]!.most = Math.max(ranges[k]!.most, z);
      });
    }
    for (const [node, rest] of this.rests) {
      node.position.copyFrom(rest.position);
      (node.rotationQuaternion ??= Quaternion.Identity()).copyFrom(rest.rotation);
      node.scaling.copyFrom(rest.scaling);
    }
    return ranges.map((r) => r.most - r.least);
  }

  /**
   * One of the model's own clips as a humanoid's, called `as`, so that it plays like the shared
   * ones, with reaching, holding and looking on top. It loops. Null if the model has no such clip,
   * or isn't a humanoid. Call it while the model is at rest, before it's shown; it's left at rest.
   *
   * A walk always has a foot down, so its speed is how fast that foot goes back, and the foot then
   * stays put on the ground. A run is in the air between steps, so it's reckoned from the feet's
   * whole swing, as the shared clips are (`scripts/make-clips.ts`).
   */
  humanClip(gait: 'walk' | 'run', as: string): HumanClip | null {
    const clip = this.clipsByName.get(gait);
    const rig = this.rig;
    if (!clip || !rig || clip.tracks.length === 0) return null;
    const duration = (clip.to - clip.from) / clip.tracks[0]!.fps;
    if (!(duration > 0)) return null;
    const steps = Math.max(1, Math.round(duration * OWN_CLIP_FPS));
    const feet = this.bones.filter((b) => /^(left|right)Foot$/.test(b.joint));
    const paths = feet.map((): Vector3[] => []);
    const back = new Matrix();
    const keys = Array.from({ length: steps + 1 }, (_, i) => {
      const frame = clip.from + ((clip.to - clip.from) * i) / steps;
      for (const track of clip.tracks) setTo(track.node, track.property, track.evaluate(frame));
      const pose = rig.read();
      this.root.getWorldMatrix().invertToRef(back);
      feet.forEach(({ node }, k) =>
        paths[k]!.push(Vector3.TransformCoordinates(node.getAbsolutePosition(), back)),
      );
      return { time: (duration * i) / steps, pose };
    });
    for (const [node, rest] of this.rests) {
      node.position.copyFrom(rest.position);
      (node.rotationQuaternion ??= Quaternion.Identity()).copyFrom(rest.rotation);
      node.scaling.copyFrom(rest.scaling);
    }
    const planted = gait === 'walk' ? plantedSpeed(paths, duration / steps) : 0;
    // Otherwise, a foot is down for about half of each cycle, and goes back its whole swing.
    const swings = paths.map(
      (p) => Math.max(...p.map((at) => at.z)) - Math.min(...p.map((at) => at.z)),
    );
    const swing = swings.reduce((sum, s) => sum + s, 0) / (swings.length || 1);
    const speed = (planted > 0 ? planted : (2 * swing) / duration) / (rig.hipsHeight || 1);
    return { name: as, duration, keys, loop: true, ...(speed > 1e-3 ? { speed } : {}) };
  }

  /**
   * A clip's frames that matter for a flyer's wings (`wingsOf`), sampled `samples` times: its
   * widest and its narrowest, measured across the model between the two wings' `ends`, and the
   * frame where the ends are furthest from rest, each with its wing joints' turns from rest.
   * Null if the clip doesn't move the wings. Leaves the model at rest.
   */
  wingFrames(
    name: string,
    wings: readonly JointName[],
    ends: readonly { readonly node: TransformNode; readonly reach?: Vector3 }[],
    samples = 24,
  ): WingFrames | null {
    const clip = this.clipsByName.get(name);
    const bones = this.bones.filter((b) => wings.includes(b.joint));
    if (!clip || ends.length !== 2 || bones.length === 0) return null;
    if (!clip.tracks.some((t) => bones.some((b) => b.node === t.node))) return null;
    const back = new Matrix();
    // Where each wing's end is, in the model's own axes.
    const reached = () => {
      refresh(this.root);
      this.root.getWorldMatrix().invertToRef(back);
      return ends.map(({ node, reach }) => {
        refresh(node);
        const at = reach
          ? Vector3.TransformCoordinates(reach, node.getWorldMatrix())
          : node.getAbsolutePosition();
        return Vector3.TransformCoordinates(at, back);
      });
    };
    // Across the model: a wing's tip held high or low doesn't make it wider.
    const across = ([a, b]: Vector3[]) => Math.hypot(a!.x - b!.x, a!.z - b!.z);
    const start = reached();
    const rest = across(start);
    const turns = () =>
      new Map(
        bones.map(({ joint, node, rest: still }) => {
          const q = node.rotationQuaternion ?? Quaternion.FromEulerVector(node.rotation);
          return [joint, mul(conjugate(still), quat(q))] as const;
        }),
      );
    let widest: WingFrame | null = null;
    let narrowest: WingFrame | null = null;
    let furthest: (WingFrame & { moved: number }) | null = null;
    for (let i = 0; i <= samples; i++) {
      const frame = clip.from + ((clip.to - clip.from) * i) / samples;
      for (const track of clip.tracks) setTo(track.node, track.property, track.evaluate(frame));
      const at = reached();
      const span = across(at);
      const moved = Vector3.Distance(at[0]!, start[0]!) + Vector3.Distance(at[1]!, start[1]!);
      if (!widest || span > widest.span) widest = { span, turns: turns() };
      if (!narrowest || span < narrowest.span) narrowest = { span, turns: turns() };
      if (!furthest || moved > furthest.moved) furthest = { span, moved, turns: turns() };
    }
    for (const [node, still] of this.rests) {
      node.position.copyFrom(still.position);
      (node.rotationQuaternion ??= Quaternion.Identity()).copyFrom(still.rotation);
      node.scaling.copyFrom(still.scaling);
    }
    return { rest, widest: widest!, narrowest: narrowest!, furthest: furthest! };
  }

  show(state: ObjectState, where: Transform, motion: Motion = NO_MOTION): void {
    const { position, rotation, scale } = where;
    this.root.position.set(position.x, position.y, position.z);
    setRotation(this.root, rotation);
    this.root.scaling.set(scale.x, scale.y, scale.z);
    if (this.label) {
      const height = position.y + this.label.above * scale.y + LABEL_GAP;
      this.label.mesh.position.set(position.x, height, position.z);
    }
    const moving = !!(
      motion.human ||
      motion.clips?.length ||
      motion.turns?.size ||
      motion.reach?.length ||
      motion.look?.length
    );
    if (state.joints.size > 0 || state.moved || moving || this.posed)
      this.pose(state, motion, moving);
    if (state.opacity !== this.opacity) this.fade(state.opacity);
    this.showFace(motion.face ?? null, motion.fading ?? null, motion.blink ?? 0);
    const blend = state.paintBlend;
    const painted = `${state.paint}|${blend ? `${blend.from}|${blend.amount}` : ''}`;
    if (painted !== this.painted) {
      this.painted = painted;
      this.repaint(state.paint, blend);
    }
  }

  /**
   * The clips blended, each joint's turn on top of that, then reaching and looking. With no
   * clips, a joint's turn is on top of the pose it has in the model.
   */
  private pose(state: ObjectState, motion: Motion, moving: boolean): void {
    // Each frame starts from rest: clips, turns, reaching and looking leave their nodes wherever
    // they last put them, and a clip fading in is blended with its node as it is (`blend`).
    if (this.posed) this.restore();
    for (const [node, rest] of this.outOfPlace) node.position.copyFrom(rest);
    this.outOfPlace.clear();
    if (this.humanPosed && !motion.human) this.rig!.rest();
    const animated = new Map<TransformNode, Quat>();
    this.humanPosed = !!(motion.human && this.rig);
    if (motion.human && this.rig)
      for (const [node, turn] of this.rig.apply(motion.human)) animated.set(node, turn);
    // The model's own clips over that, by their weights.
    for (const [node, turn] of this.blend(motion.clips ?? [])) animated.set(node, turn);
    for (const { joint, node, rest } of this.bones) {
      let base = animated.get(node) ?? rest;
      // A turn in the model's axes, as one in the joint's own: R⁻¹ q R, with R its turn at rest.
      const coded = motion.turns?.get(joint);
      if (coded) {
        const r = this.restTurns.get(joint)!;
        base = mul(base, mul(conjugate(r), mul(coded, r)));
      }
      const turn = (motion.joints ?? state.joints).get(joint);
      // What the set-up's turn goes on top of, for drag posing (`reachingTurns`).
      this.bases.set(joint, base);
      setRotation(node, turn ? mul(base, this.inOwnAxes(turn)) : base);
    }
    if (state.moved) this.move(state.moved);
    for (const r of motion.reach ?? []) this.reach(r);
    for (const l of motion.look ?? []) this.look(l);
    this.posed = state.joints.size > 0 || !!state.moved || moving;
  }

  /**
   * Puts the joints that have moved where they are now (spec 25): each on from where the pose has it,
   * along the axes it has at rest, carried by what it hangs from.
   */
  private move(moved: Moved): void {
    for (const [joint, by] of moved) {
      const node = this.jointNodes.get(joint);
      const rest = this.atRest.get(joint);
      if (!node || !rest) continue;
      this.outOfPlace.set(node, rest.position);
      const { x, y, z } = rotate(this.restTurns.get(joint)!, this.inOwnAxesPlace(by));
      // Some makers' bones have a size of their own, so it's worked out from the model's axes.
      const under = Matrix.Invert(rest.above);
      node.position.addInPlace(Vector3.TransformNormal(new Vector3(x, y, z), under));
    }
  }

  /**
   * Each joint's turn from where the stage's own pose has it back to its rest, as
   * `SceneObjectSetup.joints` has a turn; null for a model the stage isn't posing as a person.
   */
  turnsToRest(): ReadonlyMap<JointName, Quat> | null {
    if (!this.humanPosed) return null;
    return new Map(
      this.bones.flatMap(({ joint, rest }) => {
        const base = this.bases.get(joint);
        return base ? [[joint, this.inOwnAxes(mul(conjugate(base), rest))] as const] : [];
      }),
    );
  }

  /**
   * Each joint's turn from where the stage's own pose has it back to its rest, as
   * `SceneObjectSetup.joints` has a turn; null for a model the stage isn't posing as a person.
   */
  turnsToRest(): ReadonlyMap<JointName, Quat> | null {
    if (!this.humanPosed) return null;
    return new Map(
      this.bones.flatMap(({ joint, rest }) => {
        const base = this.bases.get(joint);
        return base ? [[joint, this.inOwnAxes(mul(conjugate(base), rest))] as const] : [];
      }),
    );
  }

  /**
   * A learner's turn of a joint, in the axes its bone has, and the other way: it's its own undoing.
   * They're the same, but for a model that was turned round to face the front (issue 1441): there,
   * half a turn about Y apart, so that forwards is forwards on everybody.
   */
  private inOwnAxes(turn: Quat): Quat {
    return this.turnedRound ? { x: -turn.x, y: turn.y, z: -turn.z, w: turn.w } : turn;
  }

  /** The same for how far a joint has moved. */
  private inOwnAxesPlace({ x, y, z }: Vec3): Vec3 {
    return this.turnedRound ? { x: -x, y, z: -z } : { x, y, z };
  }

  /** Each joint's axes at rest, in the model's: those a learner's turns go by. */
  jointTurns(): ReadonlyMap<JointName, Quat> {
    if (!this.turnedRound) return this.restTurns;
    return new Map([...this.restTurns].map(([joint, turn]) => [joint, mul(turn, HALF_TURN)]));
  }

  /** Puts every node a clip moves back where it rests. */
  private restore(): void {
    for (const [node, rest] of this.rests) {
      node.position.copyFrom(rest.position);
      node.scaling.copyFrom(rest.scaling);
      setRotation(node, quat(rest.rotation));
    }
  }

  /**
   * Sets every node a clip moves to the clips' blend, and gives the turns it set. Each clip counts
   * for its weight. If the weights come to less than 1, the node as it is (at rest, or as the
   * humanoid pose put it) makes up the rest; if to more, they're scaled down to 1.
   */
  private blend(poses: readonly ClipPose[]): Map<TransformNode, Quat> {
    const turns = new Map<TransformNode, Quat>();
    if (this.rests.size === 0) return turns;
    const playing = poses.flatMap((pose) => {
      const clip = this.clipsByName.get(pose.name);
      return clip && pose.weight > 0 ? [{ clip, pose }] : [];
    });
    if (playing.length === 0) return turns;
    const total = Math.max(
      1,
      playing.reduce((sum, p) => sum + p.pose.weight, 0),
    );
    const sums = new Map(
      [...this.rests.keys()].map((node) => [
        node,
        {
          position: Vector3.Zero(),
          rotation: new Quaternion(0, 0, 0, 0),
          scaling: Vector3.Zero(),
          weights: { position: 0, rotationQuaternion: 0, scaling: 0 } as Record<Property, number>,
        },
      ]),
    );
    for (const { clip, pose } of playing) {
      const w = pose.weight / total;
      for (const track of clip.tracks) {
        const value = track.evaluate(frameOf(clip, track, pose));
        const sum = sums.get(track.node)!;
        sum.weights[track.property] += w;
        if (track.property === 'rotationQuaternion') {
          const q = value as Quaternion;
          // A turn and its negative are the same turn; add them all the same way round.
          const rest = this.rests.get(track.node)!.rotation;
          sum.rotation.addInPlace(q.scale(Quaternion.Dot(q, rest) < 0 ? -w : w));
        } else sum[track.property].addInPlace((value as Vector3).scale(w));
      }
    }
    for (const node of this.rests.keys()) {
      const { position, rotation, scaling, weights } = sums.get(node)!;
      const now = node.rotationQuaternion ?? Quaternion.FromEulerVector(node.rotation);
      node.position.copyFrom(position.addInPlace(node.position.scale(1 - weights.position)));
      node.scaling.copyFrom(scaling.addInPlace(node.scaling.scale(1 - weights.scaling)));
      const k = Quaternion.Dot(now, rotation) < 0 ? -1 : 1;
      rotation.addInPlace(now.scale(k * (1 - weights.rotationQuaternion))).normalize();
      setRotation(node, quat(rotation));
      turns.set(node, quat(rotation));
    }
    return turns;
  }

  /** Where a joint is in the scene now, or null if the model hasn't got it. */
  jointPlace(joint: JointName): Vec3 | null {
    const node = this.jointNodes.get(joint);
    if (!node) return null;
    refresh(node);
    return vec(node.getAbsolutePosition());
  }

  /**
   * Drag posing (5.9, decision 0073): the set-up turns for a limb's root and middle joints, each
   * from rest under its parent as `SceneObjectSetup.joints` has it, that bend the limb as it is
   * now so its end reaches `target` (or points at it, out of reach), its middle bending towards
   * `pole`. It changes nothing; null if the model hasn't got all three joints.
   */
  reachingTurns(
    limb: { readonly root: JointName; readonly middle: JointName; readonly end: JointName },
    target: Vec3,
    pole: Vec3,
  ): Map<JointName, Quat> | null {
    const a = this.jointNodes.get(limb.root);
    const b = this.jointNodes.get(limb.middle);
    const c = this.jointNodes.get(limb.end);
    if (!a || !b || !c) return null;
    refresh(c);
    const places = {
      root: vec(a.getAbsolutePosition()),
      middle: vec(b.getAbsolutePosition()),
      end: vec(c.getAbsolutePosition()),
    };
    const turns = reachTurns(places, target, pole);
    // The root's turn carries the middle with it, as in the scene once it's set.
    const rootLocal = localAfter(turns.root, worldTurn(a), parentTurn(a));
    const middleLocal = localAfter(
      turns.middle,
      mul(turns.root, worldTurn(b)),
      mul(turns.root, parentTurn(b)),
    );
    const fromBase = (joint: JointName, node: TransformNode, local: Quat) => {
      const base = this.bases.get(joint) ?? this.restOf(node);
      return this.inOwnAxes(unitQuat(mul(conjugate(base), local)));
    };
    return new Map([
      [limb.root, fromBase(limb.root, a, rootLocal)],
      [limb.middle, fromBase(limb.middle, b, middleLocal)],
    ]);
  }

  /** A joint's node's own turn at rest. */
  private restOf(node: TransformNode): Quat {
    return this.bones.find((b) => b.node === node)?.rest ?? NO_TURN;
  }

  /** Bends a limb to reach a point, if the model has all three joints. */
  private reach({ root, middle, end, target, pole }: ReachPose): void {
    const a = this.jointNodes.get(root);
    const b = this.jointNodes.get(middle);
    const c = this.jointNodes.get(end);
    if (!a || !b || !c) return;
    refresh(c);
    const limb = {
      root: vec(a.getAbsolutePosition()),
      middle: vec(b.getAbsolutePosition()),
      end: vec(c.getAbsolutePosition()),
    };
    const turns = reachTurns(limb, target, pole);
    setRotation(a, localAfter(turns.root, worldTurn(a), parentTurn(a)));
    refresh(b);
    setRotation(b, localAfter(turns.middle, worldTurn(b), parentTurn(b)));
  }

  /** Turns a joint to face a point, as far as its limit. */
  private look({ joint, target, limit = LOOK_LIMIT }: LookPose): void {
    const node = this.jointNodes.get(joint);
    const facing = this.facings.get(joint);
    if (!node || !facing) return;
    refresh(node);
    const world = worldTurn(node);
    const turn = lookTurn(vec(node.getAbsolutePosition()), rotate(world, facing), target, limit);
    setRotation(node, localAfter(turn, world, parentTurn(node)));
  }

  /** Where it stands, to draw it see-through before the objects in front of it. */
  get origin(): Vector3 {
    return this.root.getAbsolutePosition();
  }

  /** The middle of the room it takes up, by its box at rest. */
  get middle(): Vector3 {
    const { min, max } = this.box;
    const middle = new Vector3((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2);
    return Vector3.TransformCoordinates(middle, this.root.getWorldMatrix());
  }

  /** How much room that is, in cubic metres. */
  get bulk(): number {
    const { min, max } = this.box;
    const own = (max.x - min.x) * (max.y - min.y) * (max.z - min.z);
    return own * Math.abs(this.root.getWorldMatrix().determinant());
  }

  get isPartFaded(): boolean {
    return this.opacity > 0 && this.opacity < 1 && this.shows();
  }

  /** Whether a place in the scene is inside its box, however it's turned and stretched. */
  holds(place: Vector3): boolean {
    const own = Vector3.TransformCoordinates(place, this.root.getWorldMatrix().clone().invert());
    const { min, max } = this.box;
    return (['x', 'y', 'z'] as const).every((k) => own[k] > min[k] && own[k] < max[k]);
  }

  /** Whether it has faces to show. */
  get hasFaces(): boolean {
    return this.faces.size > 0 || this.faceTextures.size > 0;
  }

  /**
   * Whether part faded it's drawn with shaders it isn't drawn with solid: a cut-out surface's.
   * The live loop draws a surface the old way while its new shader compiles, so a cut-out's
   * first two or three faded draws had hard edges (S4's review of #649).
   */
  get fadesCutOut(): boolean {
    return this.surfaces.some(
      ({ mode }) => mode !== null && blending(mode) === Material.MATERIAL_ALPHATESTANDBLEND,
    );
  }

  /**
   * Whether part faded it's drawn with a depth pre-pass, which has a shader of its own to compile:
   * until it had, a model's first faded draw was wrong (S4's review of #667).
   */
  get fadesWithDepth(): boolean {
    return this.surfaces.some(({ mode, material }) => solidOrCutOut(mode, material));
  }

  /** What's seen of it: what "in view" goes by. */
  get seen(): readonly AbstractMesh[] {
    return this.meshes.filter((m) => m.isEnabled() && m.visibility > 0);
  }

  /** The colour of the light from above, before each `show`: a shape's picture may go by it. */
  lightFrom(_above: Colour): void {}

  /** What of it has shadows fall on it though no light does: a shape's picture. */
  get unlitShaded(): readonly AbstractMesh[] {
    return [];
  }

  /** What of it casts a shadow though no light falls on it: a billboard's pictures. */
  get unlitCasters(): readonly AbstractMesh[] {
    return [];
  }

  /** Whether loading draws it unseen first (`warm`). */
  get needsWarming(): boolean {
    return this.hasFaces || this.fadesCutOut || this.fadesWithDepth;
  }

  /**
   * Shows every face shape a very little (`true`), or none (`false`), and the model part faded,
   * for the stage to draw unseen as a scene loads (`BabylonStage.warm`); then (`null`) as it was.
   * An unseen drawing leaves out a model that's switched off, as one hidden until it enters is, so
   * it's switched on meanwhile (S4's review). The next `show` puts its own face back.
   */
  warm(warm: boolean | null): void {
    if (warm === null) {
      this.fade(this.opacity);
      return;
    }
    this.root.setEnabled(true);
    if (this.fadesCutOut || this.fadesWithDepth) {
      for (const mesh of this.meshes) mesh.visibility = 0.5;
      for (const { material, mode } of this.surfaces) {
        if (mode !== null) material.transparencyMode = blending(mode);
        material.needDepthPrePass = solidOrCutOut(mode, material);
      }
    }
    for (const list of this.faces.values())
      for (const { target } of list) target.influence = warm ? 1e-3 : 0;
    for (const manager of this.faceManagers) void manager.numInfluencers;
    this.faceShown = '';
  }

  /** Sets the morph targets of the expression shown and the blink; the rest go back to none. */
  private showFace(face: Motion['face'], fading: Motion['fading'], blink: number): void {
    if (this.faces.size === 0 && this.faceTextures.size === 0) return;
    const key = `${face?.expression ?? ''}|${face?.amount ?? 0}|${fading?.expression ?? ''}|${fading?.amount ?? 0}|${blink}`;
    if (key === this.faceShown) return;
    this.faceShown = key;
    for (const list of this.faces.values()) for (const { target } of list) target.influence = 0;
    const shifts = new Map([...this.textureRests].map(([t, r]) => [t, { ...r }]));
    const set = (expression: string, shown: number) => {
      const amount = this.binaryFaces.has(expression) ? (shown > 0.5 ? 1 : 0) : shown;
      for (const { target, weight } of this.faces.get(expression) ?? [])
        target.influence = Math.min(1, target.influence + weight * amount);
      for (const { texture, scale, offset } of this.faceTextures.get(expression) ?? []) {
        const s = shifts.get(texture)!;
        s.u += offset[0] * amount;
        s.v += offset[1] * amount;
        s.uScale *= 1 + (scale[0] - 1) * amount;
        s.vScale *= 1 + (scale[1] - 1) * amount;
      }
    };
    if (fading) set(fading.expression, fading.amount);
    if (face) set(face.expression, face.amount);
    if (blink > 0) set('blink', blink);
    for (const [texture, s] of shifts) {
      texture.uOffset = s.u;
      texture.vOffset = s.v;
      texture.uScale = s.uScale;
      texture.vScale = s.vScale;
    }
  }

  private fade(opacity: number): void {
    this.opacity = opacity;
    this.root.setEnabled(opacity > 0);
    this.label?.mesh.setEnabled(opacity > 0);
    for (const mesh of this.meshes) mesh.visibility = opacity;
    // Babylon.js takes a surface's transparency mode over its meshes' visibility, and glTF gives
    // every surface one (nearly always opaque), so part faded it must be told to blend.
    for (const { material, mode } of this.surfaces) {
      if (mode !== null) material.transparencyMode = opacity < 1 ? blending(mode) : mode;
      // Its nearer parts hide its farther ones, so it fades as one shape (`drawObjectsWhole`).
      // Not a surface that blends anyway, as hair cards do: its clear parts would hide what's
      // behind them (S4's review of #667).
      material.needDepthPrePass = opacity < 1 && solidOrCutOut(mode, material);
    }
  }

  /** Paints each surface (`paint.ts`); part-way through a blend, the old and the new are mixed. */
  private repaint(paint: string | null, blend: Blend | null): void {
    const main = this.mainLightness;
    for (const { material, colour: own } of this.surfaces) {
      const painted = (name: string | null) => {
        const colour = name === null ? null : paintColour(name);
        if (!colour) return own;
        const plain = main !== null && !material.diffuseTexture;
        return color3(plain ? shaded(colour, own, main) : colour);
      };
      material.diffuseColor = blend
        ? Color3.Lerp(painted(blend.from), painted(paint), blend.amount)
        : painted(paint);
    }
  }
}

/** Whether a surface is drawn solid or cut out, rather than blended, when its object is solid. */
function solidOrCutOut(mode: number | null, material: StandardMaterial): boolean {
  if (mode === Material.MATERIAL_OPAQUE || mode === Material.MATERIAL_ALPHATEST) return true;
  // Without a mode of its own, Babylon.js blends it if its colour or picture is see-through.
  return mode === null && material.alpha >= 1 && !material.useAlphaFromDiffuseTexture;
}

/** A surface's transparency mode while it's part faded: a cut-out stays cut out. */
export function blending(mode: number): number {
  return mode === Material.MATERIAL_ALPHATEST || mode === Material.MATERIAL_ALPHATESTANDBLEND
    ? Material.MATERIAL_ALPHATESTANDBLEND
    : Material.MATERIAL_ALPHABLEND;
}
