/**
 * A model's humanoid bones, posed from a `HumanPose` (WP4.6's retargeting). Each bone's place in
 * the model is its pose's turn on top of where it rests, so a pose made on one humanoid plays on
 * another whatever the axes of its bones, as long as both rest in a T-pose and face +Z.
 */
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { JointName, Quat, Vec3 } from '@storystage/story-api';
import { conjugate, IDENTITY_Q, mul, rotate, v } from '../math.ts';
import { fromModelTurns, HUMAN_BONES, modelTurns, type HumanPose } from '../humanoid/pose.ts';
import { restCorrections } from '../humanoid/rest.ts';
import { setRotation } from './view.ts';

const HIPS = 'hips' as JointName;

const quat = (q: Quaternion): Quat => ({ x: q.x, y: q.y, z: q.z, w: q.w });
const vec = (p: Vector3): Vec3 => ({ x: p.x, y: p.y, z: p.z });

interface Bone {
  readonly joint: JointName;
  readonly node: TransformNode;
  /** Its turn in the model, at rest. */
  readonly rest: Quat;
}

export class HumanoidRig {
  /** How high the hips rest above the model's feet, in the model's units. */
  readonly hipsHeight: number;
  private readonly root: TransformNode;
  private readonly bones: readonly Bone[];
  private readonly mapped: ReadonlyMap<TransformNode, Bone>;
  /** Every node's own turn at rest, for those between the bones. */
  private readonly restLocal = new Map<TransformNode, Quat>();
  private readonly hips: TransformNode | null;
  private readonly hipsRest: Vector3;
  /**
   * What moves when the hips do: the hips, or a root the spine shares with them. In Alice 3's
   * skeletons the spine is beside the pelvis, both under a root (some have a skirt or a tail there
   * too), so moving the pelvis alone would leave the chest behind.
   */
  private readonly mover: TransformNode | null;
  /** Where the mover rests from the hips, in the model's axes. */
  private readonly moverFrom: Vector3;
  private readonly moverRestLocal: Vector3;
  /** From the model's axes to those of the mover's parent. */
  private readonly toMoverParent: Matrix;

  /** `root` is the object's own node; the model must be at rest, as it's loaded. */
  constructor(root: TransformNode, joints: ReadonlyMap<JointName, TransformNode>) {
    this.root = root;
    for (const n of [root, ...root.getDescendants(false)])
      (n as TransformNode).computeWorldMatrix?.(true);
    // A model resting in an A-pose is posed as if it rested in a T-pose (`rest.ts`).
    const places = new Map<JointName, Vec3>();
    for (const [joint, node] of joints) places.set(joint, vec(this.modelPosition(node)));
    const corrections = restCorrections(places);
    const bones: Bone[] = [];
    for (const { joint } of HUMAN_BONES) {
      const node = joints.get(joint);
      if (!node) continue;
      const turn = corrections.get(joint);
      const rest = this.modelTurn(node);
      bones.push({ joint, node, rest: turn ? mul(turn, rest) : rest });
    }
    // Parents first, so a bone's parent is posed before it.
    const depth = (n: TransformNode) => {
      let d = 0;
      for (let p = n.parent; p; p = p.parent) d++;
      return d;
    };
    this.bones = bones.sort((a, b) => depth(a.node) - depth(b.node));
    this.mapped = new Map(bones.map((b) => [b.node, b]));
    for (const b of bones)
      for (let n: TransformNode | null = b.node; n && n !== root; n = n.parent as TransformNode)
        if (!this.restLocal.has(n))
          this.restLocal.set(
            n,
            quat(n.rotationQuaternion ?? Quaternion.FromEulerVector(n.rotation)),
          );
    this.hips = joints.get(HIPS) ?? null;
    this.hipsRest = this.hips ? this.modelPosition(this.hips) : Vector3.Zero();
    this.hipsHeight = this.hipsRest.y;
    this.mover = this.sharedRoot() ?? this.hips;
    this.moverFrom = this.mover
      ? this.modelPosition(this.mover).subtract(this.hipsRest)
      : Vector3.Zero();
    this.moverRestLocal = this.mover ? this.mover.position.clone() : Vector3.Zero();
    const parent = this.mover?.parent as TransformNode | null | undefined;
    this.toMoverParent = parent ? this.modelMatrix(parent).invert() : Matrix.Identity();
  }

  /** The nearest node above the hips that other bones hang from too, or null when they're all under the hips. */
  private sharedRoot(): TransformNode | null {
    const hips = this.hips;
    if (!hips) return null;
    const others = this.bones.filter((b) => b.node !== hips && !b.node.isDescendantOf(hips));
    let n = hips.parent as TransformNode | null;
    while (n && n !== this.root && !others.some((b) => b.node.isDescendantOf(n!)))
      n = n.parent as TransformNode | null;
    // The skinned mesh may hang from it too, when it isn't one of the skin's own joints. Its bones are
    // then worked out from there, so it all still moves once.
    return !n || n === this.root || this.mapped.has(n) ? null : n;
  }

  /** The joints it poses. */
  joints(): JointName[] {
    return this.bones.map((b) => b.joint);
  }

  private modelMatrix(node: TransformNode): Matrix {
    const rootInverse = this.root.getWorldMatrix().clone().invert();
    return node.getWorldMatrix().multiply(rootInverse);
  }

  private modelTurn(node: TransformNode): Quat {
    const q = new Quaternion();
    this.modelMatrix(node).decompose(undefined, q);
    return quat(q);
  }

  private modelPosition(node: TransformNode): Vector3 {
    return Vector3.TransformCoordinates(Vector3.Zero(), this.modelMatrix(node));
  }

  /** The pose the model is in now: for making clips from a model's own (`scripts/make-clips.ts`). */
  read(): HumanPose {
    for (const n of [this.root, ...this.root.getDescendants(false)])
      (n as TransformNode).computeWorldMatrix?.(true);
    const world = new Map<JointName, Quat>();
    for (const b of this.bones) world.set(b.joint, mul(this.modelTurn(b.node), conjugate(b.rest)));
    const at = this.hips ? this.modelPosition(this.hips) : this.hipsRest;
    const h = this.hipsHeight || 1;
    const hips = v(
      (at.x - this.hipsRest.x) / h,
      (at.y - this.hipsRest.y) / h,
      (at.z - this.hipsRest.z) / h,
    );
    return fromModelTurns(world, hips);
  }

  /** Poses the bones, and gives each bone's own turn as it set it. */
  apply(pose: HumanPose): Map<TransformNode, Quat> {
    const turns = modelTurns(pose);
    const placed = new Map<TransformNode, Quat>();
    const inModel = (n: TransformNode | null): Quat => {
      if (!n || n === this.root) return IDENTITY_Q;
      const known = placed.get(n);
      if (known) return known;
      const bone = this.mapped.get(n);
      const above = () =>
        mul(inModel(n.parent as TransformNode | null), this.restLocal.get(n) ?? IDENTITY_Q);
      const q = bone
        ? mul(turns.get(bone.joint)!, bone.rest)
        : n === this.mover
          ? mul(turns.get(HIPS)!, above())
          : above();
      placed.set(n, q);
      return q;
    };
    const set = new Map<TransformNode, Quat>();
    const turn = (node: TransformNode) => {
      const local = mul(conjugate(inModel(node.parent as TransformNode | null)), inModel(node));
      setRotation(node, local);
      set.set(node, local);
    };
    if (this.mover && this.mover !== this.hips) turn(this.mover);
    for (const b of this.bones) turn(b.node);
    if (this.mover) {
      const h = this.hipsHeight;
      const at = new Vector3(
        this.hipsRest.x + pose.hips.x * h,
        this.hipsRest.y + pose.hips.y * h,
        this.hipsRest.z + pose.hips.z * h,
      );
      const from = rotate(turns.get(HIPS)!, vec(this.moverFrom));
      at.addInPlaceFromFloats(from.x, from.y, from.z);
      this.mover.position.copyFrom(Vector3.TransformCoordinates(at, this.toMoverParent));
    }
    return set;
  }

  /** Puts every bone back where it rests. */
  rest(): void {
    for (const b of this.bones) setRotation(b.node, this.restLocal.get(b.node)!);
    if (!this.mover) return;
    setRotation(this.mover, this.restLocal.get(this.mover)!);
    this.mover.position.copyFrom(this.moverRestLocal);
  }
}
