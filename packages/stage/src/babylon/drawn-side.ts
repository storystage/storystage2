import { Material } from '@babylonjs/core/Materials/material.js';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import { InstancedMesh } from '@babylonjs/core/Meshes/instancedMesh.js';

/**
 * Whether a triangle of a mesh is drawn, seen along a ray. Most surfaces are drawn from outside
 * only, so what's inside one looks straight through it, and a click there has to go through too
 * (S6, from Alice's first-person worlds, 31 Dec 2026).
 *
 * The corners and the way of the ray are the mesh's own, as Babylon.js gives them to a pick, so a
 * mirrored model needs nothing more.
 */
export function drawnFrom(
  mesh: AbstractMesh,
): (a: Vector3, b: Vector3, c: Vector3, along: Vector3) => boolean {
  const { material } = mesh;
  // One with several materials counts from both sides, as before: none of ours has.
  if (!material?.backFaceCulling || material.getClassName() === 'MultiMaterial') return () => true;
  // An instance is drawn as its source is, and says nothing of its own.
  const { sideOrientation } = (mesh instanceof InstancedMesh ? mesh.sourceMesh : mesh) as {
    sideOrientation?: number;
  };
  const way = material.sideOrientation ?? sideOrientation;
  const front = way === Material.CounterClockWiseSideOrientation ? -1 : 1;
  return (a, b, c, along) => {
    // Asked for every triangle of a model, so nothing is made here.
    const ux = b.x - a.x;
    const uy = b.y - a.y;
    const uz = b.z - a.z;
    const vx = c.x - a.x;
    const vy = c.y - a.y;
    const vz = c.z - a.z;
    const facing =
      (uy * vz - uz * vy) * along.x + (uz * vx - ux * vz) * along.y + (ux * vy - uy * vx) * along.z;
    return front * facing > 0;
  };
}
