/**
 * Turns a converted model about Y, for one Alice has facing sideways (`TURNS`, `shipped.ts`). It's
 * done here, once, and not by the source list's `turn`: a build without the converted files starts
 * from the model it shipped, and would turn it again.
 */
import { WebIO } from '@gltf-transform/core';

export async function turnGlb(glb: Uint8Array, degrees: number): Promise<Uint8Array> {
  const io = new WebIO();
  const doc = await io.readBinary(glb);
  const half = (degrees * Math.PI) / 360;
  for (const scene of doc.getRoot().listScenes()) {
    const nodes = scene.listChildren();
    const turn = doc
      .createNode('storystage-turn')
      .setRotation([0, Math.sin(half), 0, Math.cos(half)]);
    for (const node of nodes) {
      scene.removeChild(node);
      turn.addChild(node);
    }
    scene.addChild(turn);
  }
  return io.writeBinary(doc);
}
