import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import { lightness, mainLightness } from '../paint.ts';

/** How much surface each mesh has, in square metres where it stands. */
function areaOf(mesh: AbstractMesh): number {
  const at = mesh.getVerticesData('position');
  const corners = mesh.getIndices();
  if (!at || !corners) return 0;
  const world = mesh.computeWorldMatrix(true);
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  const read = (corner: number, into: Vector3) =>
    Vector3.TransformCoordinatesFromFloatsToRef(
      at[corner * 3]!,
      at[corner * 3 + 1]!,
      at[corner * 3 + 2]!,
      world,
      into,
    );
  let twice = 0;
  for (let i = 0; i + 2 < corners.length; i += 3) {
    read(corners[i]!, a);
    read(corners[i + 1]!, b);
    read(corners[i + 2]!, c);
    twice += Vector3.Cross(b.subtractInPlace(a), c.subtractInPlace(a)).length();
  }
  return twice / 2;
}

/**
 * How light a model's main colour is (`mainLightness`), or null if it has no plain colours to
 * tell apart. Asked once, while the model is at rest and unscaled, so every paint, at any moment
 * of any film, is worked out from the same number.
 */
export function modelLightness(meshes: readonly AbstractMesh[]): number | null {
  const patches = new Map<string, { lightness: number; meshes: AbstractMesh[] }>();
  let plain = 0;
  for (const mesh of meshes) {
    const material = mesh.material as StandardMaterial | null;
    if (!material) continue;
    // A picture shows its own colours, so it counts as white: a paint tints it.
    const pictured = !!material.diffuseTexture;
    const name = pictured ? 'picture' : material.diffuseColor.toHexString();
    const patch = patches.get(name);
    if (patch) patch.meshes.push(mesh);
    else {
      if (!pictured) plain++;
      const light = pictured ? 1 : lightness(material.diffuseColor);
      patches.set(name, { lightness: light, meshes: [mesh] });
    }
  }
  if (plain === 0 || patches.size < 2) return null;
  return mainLightness(
    [...patches.values()].map((p) => ({
      lightness: p.lightness,
      area: p.meshes.reduce((sum, mesh) => sum + areaOf(mesh), 0),
    })),
  );
}
