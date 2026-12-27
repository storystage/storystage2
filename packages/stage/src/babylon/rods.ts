/**
 * Reads a model for its rods (`rods.ts`): what each joint carries, as the model rests. Placing a
 * model only notes where its bones are, as they move later. Its points are read and fitted the first
 * time somebody asks, which most scenes never do, and once for all its copies.
 */
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { Geometry } from '@babylonjs/core/Meshes/geometry.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Node } from '@babylonjs/core/node.js';
import type { JointName, Vec3 } from '@storystage/story-api';
import type { Box } from '../hull.ts';
import { fitRods, type Rod } from '../rods.ts';

/** Parts of the face: they move with the head and are fitted with it. */
const FACE = /(Eye|Eyelid)$|^(jaw|lowerLip)$/;
/** At most this many of a model's points are read, evenly through its file. */
const MOST_READ = 24_000;
/** And at most this many are fitted for a joint. */
const MOST_FITTED = 400;
/** A joint with this many points of its own goes by them alone. */
const ENOUGH = 24;
/** No rod is thinner than this share of the model's longest side. */
const LEAST = 0.01;
/**
 * The most rods side by side for something flat, such as a chest. Only for people: an animal's
 * fins, or the tops of its legs, look flat to the sums, and would get fat rods in empty space.
 */
const MOST_ACROSS = 4;

interface Carrier {
  readonly joint: JointName | null;
  /** The point is on the joint's own bone, not on one that hangs off it. */
  readonly own: boolean;
  /** From the points, as the file has them, to the model at rest. */
  readonly toModel: Matrix;
}

interface Part {
  readonly geometry: Geometry;
  readonly carriers: ReadonlyMap<number, Carrier>;
  readonly whole: Carrier;
}

export class ModelRods {
  /** Where each joint rests, undone: from the model at rest to the joint. */
  readonly toJoint: ReadonlyMap<JointName, Matrix>;
  private readonly parts: readonly Part[];
  private readonly least: number;
  private readonly across: number;
  private fitted: readonly Rod[] | null = null;
  private around: ReadonlyMap<JointName | null, Box> | null = null;

  /** The model must be at rest, with its root at the origin, unturned, as it's just been placed. */
  constructor(
    root: TransformNode,
    meshes: readonly AbstractMesh[],
    joints: ReadonlyMap<JointName, TransformNode>,
    box: Box,
  ) {
    // Parents first, so that each is worked out from where its own parent is.
    for (const n of [root, ...root.getDescendants(false)])
      (n as TransformNode).computeWorldMatrix?.(true);
    const { min, max } = box;
    this.least = LEAST * Math.max(max.x - min.x, max.y - min.y, max.z - min.z);
    this.across = joints.has('hips' as JointName) ? MOST_ACROSS : 1;
    this.toJoint = new Map(
      [...joints].map(([j, node]) => [j, Matrix.Invert(node.getWorldMatrix())]),
    );
    const jointOf = new Map<Node, JointName>([...joints].map(([j, n]) => [n, j]));
    const carrier = (node: Node | null, toModel: Matrix): Carrier => {
      const joint = (from: Node | null) => {
        for (let n = from; n; n = n.parent) {
          const j = jointOf.get(n);
          if (j && !(FACE.test(j) && joints.has('head' as JointName))) return j;
          if (j) return 'head' as JointName;
        }
        return null;
      };
      const own = !!node && jointOf.has(node);
      return { joint: joint(node), own, toModel };
    };
    this.parts =
      joints.size === 0
        ? []
        : meshes.flatMap((mesh) => {
            const { geometry } = mesh as Mesh;
            if (!geometry) return [];
            const world = mesh.getWorldMatrix();
            const carriers = new Map(
              (mesh.skeleton?.bones ?? []).map((bone) => {
                const node = bone.getTransformNode();
                const now = node ? node.getWorldMatrix() : world;
                const toModel = bone.getAbsoluteInverseBindMatrix().multiply(now);
                return [bone.getIndex(), carrier(node, toModel)] as const;
              }),
            );
            // A mesh of several surfaces is a mesh for each, all on its node.
            const on = jointOf.has(mesh) ? mesh : mesh.parent;
            return [{ geometry, carriers, whole: carrier(on, world.clone()) }];
          });
  }

  /** The model's rods, as it rests, at scale 1. None if it has no joints. */
  rods(): readonly Rod[] {
    this.fitted ??= this.fit();
    return this.fitted;
  }

  /**
   * A box round everything each joint carries, as the model rests. Unlike a rod, it leaves nothing
   * out, such as loose hair. None if it has no joints.
   */
  boxes(): ReadonlyMap<JointName | null, Box> {
    this.around ??= new Map([...this.points().all].map(([j, points]) => [j, boxOf(points)]));
    return this.around;
  }

  /** The model's points, as it rests, by the joint that moves each most: all, and its own only. */
  private points() {
    const own = new Map<JointName | null, Vec3[]>();
    const all = new Map<JointName | null, Vec3[]>();
    const put = (to: typeof all, joint: JointName | null, p: Vec3) => {
      const points = to.get(joint);
      if (points) points.push(p);
      else to.set(joint, [p]);
    };
    const total = this.parts.reduce((sum, { geometry }) => sum + geometry.getTotalVertices(), 0);
    const step = Math.max(1, Math.ceil(total / MOST_READ));
    const p = new Vector3();
    for (const { geometry, carriers, whole } of this.parts) {
      const at = geometry.getVerticesData(VertexBuffer.PositionKind);
      if (!at) continue;
      const skinned = carriers.size > 0;
      const bones = skinned ? geometry.getVerticesData(VertexBuffer.MatricesIndicesKind) : null;
      const weights = skinned ? geometry.getVerticesData(VertexBuffer.MatricesWeightsKind) : null;
      for (let i = 0; i * 3 + 2 < at.length; i += step) {
        let by = whole;
        if (bones && weights) {
          // The bone that moves it most.
          let most = 0;
          for (let k = i * 4; k < i * 4 + 4; k++)
            if (weights[k]! > most) {
              most = weights[k]!;
              by = carriers.get(bones[k]!) ?? whole;
            }
        }
        const [x, y, z] = [at[i * 3]!, at[i * 3 + 1]!, at[i * 3 + 2]!];
        Vector3.TransformCoordinatesFromFloatsToRef(x, y, z, by.toModel, p);
        const point = { x: p.x, y: p.y, z: p.z };
        put(all, by.joint, point);
        if (by.own) put(own, by.joint, point);
      }
    }
    return { own, all };
  }

  private fit(): Rod[] {
    const { own, all } = this.points();
    return [...all].flatMap(([joint, points]) => {
      // What hangs off a joint by bones of its own isn't the joint: a robot arm on somebody's back.
      const mine = own.get(joint) ?? [];
      const { least, across } = this;
      return fitRods(joint, thinned(mine.length >= ENOUGH ? mine : points), { least, across });
    });
  }
}

function boxOf(points: readonly Vec3[]): Box {
  const min = { x: Infinity, y: Infinity, z: Infinity };
  const max = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const p of points)
    for (const k of ['x', 'y', 'z'] as const) {
      min[k] = Math.min(min[k], p[k]);
      max[k] = Math.max(max[k], p[k]);
    }
  return { min, max };
}

/** Some of them, evenly, if there are too many. */
function thinned(points: readonly Vec3[]): readonly Vec3[] {
  const step = Math.ceil(points.length / MOST_FITTED);
  return step > 1 ? points.filter((_, i) => i % step === 0) : points;
}
