/** `settleSeeThrough` for a `.glb`: the shared rule is in `@storystage/backstage/see-through`. */
import { WebIO } from '@gltf-transform/core';
import { settleSeeThrough as settle } from '@storystage/backstage/see-through';
import type { ImageDecoder } from '@storystage/sketches';

/** The file itself when nothing changes. */
export async function settleSeeThrough(glb: Uint8Array, decode: ImageDecoder): Promise<Uint8Array> {
  const io = new WebIO();
  const doc = await io.readBinary(glb);
  return (await settle(doc, decode)) ? io.writeBinary(doc) : glb;
}
