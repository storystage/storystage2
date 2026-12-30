import type { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';

/**
 * The shaders each mesh would be drawn into `target` with, as names: its depth pass's and its
 * colour's. Asking for them starts them compiling, and draws nothing.
 */
export function shadersOf(
  meshes: readonly AbstractMesh[],
  target: RenderTargetTexture,
): Map<AbstractMesh, string> {
  const scene = target.getScene();
  const names = new Map<AbstractMesh, string>();
  if (!scene) return names;
  const engine = scene.getEngine();
  const pass = engine.currentRenderPassId;
  engine.currentRenderPassId = target.renderPassId;
  try {
    for (const colour of [false, true]) {
      engine.setColorWrite(colour);
      // A material checks its shader once for each drawing.
      scene.incrementRenderId();
      for (const mesh of meshes) {
        const used = (mesh.subMeshes ?? []).map((part) => {
          const material = part.getMaterial();
          if (!material || (!colour && !material.needDepthPrePass)) return '';
          material.isReadyForSubMesh(mesh, part, false);
          return part.effect?.uniqueId ?? `mesh ${mesh.uniqueId}`;
        });
        names.set(mesh, `${names.get(mesh) ?? ''}|${used.join()}`);
      }
    }
  } finally {
    engine.setColorWrite(true);
    engine.currentRenderPassId = pass;
  }
  return names;
}

/** One mesh for each set of shaders that `meshes` are drawn into `target` with. */
export function oneOfEach(
  meshes: readonly AbstractMesh[],
  target: RenderTargetTexture,
): AbstractMesh[] {
  const first = new Map<string, AbstractMesh>();
  for (const [mesh, shaders] of shadersOf(meshes, target))
    if (!first.has(shaders)) first.set(shaders, mesh);
  return [...first.values()];
}
