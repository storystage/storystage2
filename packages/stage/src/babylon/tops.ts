/**
 * What's on top of a model, looking straight down on it: how high its seat is (`sitting.ts`). A
 * model only notes where its parts are as it's placed. Its triangles are read the first time
 * somebody sits on it, which most models never have, and once for all its copies.
 */
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { type Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { Geometry } from '@babylonjs/core/Meshes/geometry.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { Vec3 } from '@storystage/story-api';

interface Part {
  readonly geometry: Geometry;
  readonly whole: Matrix;
  /** From the points, as the file has them, to the model at rest, for each bone. */
  readonly bones: ReadonlyMap<number, Matrix>;
}

export class ModelTops {
  private readonly parts: readonly Part[];
  private readonly places: readonly Vec3[];
  private tops: readonly (number | null)[] | null = null;

  /** The model must be at rest, with its root at the origin, unturned, as it's just been placed. */
  constructor(meshes: readonly AbstractMesh[], places: readonly Vec3[]) {
    this.places = places;
    this.parts = meshes.flatMap((mesh) => {
      const { geometry } = mesh as Mesh;
      if (!geometry) return [];
      const whole = mesh.computeWorldMatrix(true).clone();
      const bones = new Map(
        (mesh.skeleton?.bones ?? []).map((bone) => {
          const now = bone.getTransformNode()?.computeWorldMatrix(true) ?? whole;
          return [bone.getIndex(), bone.getAbsoluteInverseBindMatrix().multiply(now)] as const;
        }),
      );
      return [{ geometry, whole, bones }];
    });
  }

  /** The height of the highest surface at each place, at scale 1, or null where there's a gap. */
  heights(): readonly (number | null)[] {
    this.tops ??= this.read();
    return this.tops;
  }

  private read(): (number | null)[] {
    const { places } = this;
    const tops = places.map((): number | null => null);
    const [xs, zs] = [places.map((p) => p.x), places.map((p) => p.z)];
    const [left, right] = [Math.min(...xs), Math.max(...xs)];
    const [back, front] = [Math.min(...zs), Math.max(...zs)];
    for (const part of this.parts) {
      const points = restPoints(part);
      if (!points) continue;
      const order = part.geometry.getIndices();
      const count = order ? order.length : points.length / 3;
      for (let i = 0; i + 2 < count; i += 3) {
        const a = 3 * (order ? order[i]! : i);
        const b = 3 * (order ? order[i + 1]! : i + 1);
        const c = 3 * (order ? order[i + 2]! : i + 2);
        // Most of a big model's triangles aren't over any of them.
        const [ax, bx, cx] = [points[a]!, points[b]!, points[c]!];
        if (Math.max(ax, bx, cx) < left || Math.min(ax, bx, cx) > right) continue;
        const [az, bz, cz] = [points[a + 2]!, points[b + 2]!, points[c + 2]!];
        if (Math.max(az, bz, cz) < back || Math.min(az, bz, cz) > front) continue;
        for (let k = 0; k < places.length; k++) {
          const y = heightAt(points, a, b, c, places[k]!);
          if (y !== null && y > (tops[k] ?? -Infinity)) tops[k] = y;
        }
      }
    }
    return tops;
  }
}

/** A part's points as the model rests, each moved by the bone that moves it most. */
function restPoints({ geometry, whole, bones }: Part): Float32Array | null {
  const from = geometry.getVerticesData(VertexBuffer.PositionKind);
  if (!from) return null;
  const by = bones.size > 0 ? geometry.getVerticesData(VertexBuffer.MatricesIndicesKind) : null;
  const weights = by ? geometry.getVerticesData(VertexBuffer.MatricesWeightsKind) : null;
  const out = new Float32Array(from.length);
  const p = new Vector3();
  for (let i = 0; i * 3 + 2 < from.length; i++) {
    let matrix = whole;
    if (by && weights) {
      let most = 0;
      for (let k = i * 4; k < i * 4 + 4; k++)
        if (weights[k]! > most) {
          most = weights[k]!;
          matrix = bones.get(by[k]!) ?? whole;
        }
    }
    const [x, y, z] = [from[i * 3]!, from[i * 3 + 1]!, from[i * 3 + 2]!];
    Vector3.TransformCoordinatesFromFloatsToRef(x, y, z, matrix, p);
    out[i * 3] = p.x;
    out[i * 3 + 1] = p.y;
    out[i * 3 + 2] = p.z;
  }
  return out;
}

/** How high a triangle is over a place, or null if it isn't over it. `a`, `b` and `c` are offsets. */
function heightAt(points: Float32Array, a: number, b: number, c: number, at: Vec3): number | null {
  const ax = points[a]! - at.x;
  const az = points[a + 2]! - at.z;
  const bx = points[b]! - at.x;
  const bz = points[b + 2]! - at.z;
  const cx = points[c]! - at.x;
  const cz = points[c + 2]! - at.z;
  const u = bx * cz - bz * cx;
  const w = cx * az - cz * ax;
  const t = ax * bz - az * bx;
  const all = u + w + t;
  if (all === 0 || (Math.min(u, w, t) < 0 && Math.max(u, w, t) > 0)) return null;
  return (u * points[a + 1]! + w * points[b + 1]! + t * points[c + 1]!) / all;
}
