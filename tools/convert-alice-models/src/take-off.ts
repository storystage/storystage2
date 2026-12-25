/**
 * Parts taken off a model before it ships. The snowman loses his pipe (the owner, 25 Dec 2026), as
 * app stores count any sign of tobacco in an app's age rating.
 */
import { type Property, PropertyType, WebIO } from '@gltf-transform/core';

/** A part as the converter names it, and its triangles, so that a different part is never taken. */
export interface Part {
  readonly mesh: string;
  readonly triangles: number;
}

/** The looks that lose a part: a gallery key and look, and the part. */
export const TAKEN_OFF: Readonly<Record<string, Part>> = {
  'Biped/SnowMan/DEFAULT': { mesh: 'mesh4', triangles: 268 },
};

/** The model without `part`. Its joints all stay. Refuses a model that hasn't exactly that part. */
export async function takeOff(glb: Uint8Array, part: Part): Promise<Uint8Array> {
  const io = new WebIO();
  const doc = await io.readBinary(glb);
  const named = doc
    .getRoot()
    .listMeshes()
    .filter((m) => m.getName() === part.mesh);
  const triangles = named
    .flatMap((m) => m.listPrimitives())
    .reduce((sum, p) => sum + (p.getIndices()?.getCount() ?? 0) / 3, 0);
  if (named.length !== 1 || triangles !== part.triangles)
    throw new Error(`The part to take off, ${part.mesh}, isn't the one expected.`);
  // Its own points and skin go too, so nothing of it is left in the file.
  const alone = (x: Property) => x.listParents().every((p) => p.propertyType === PropertyType.ROOT);
  const own: Property[] = named[0]!
    .listPrimitives()
    .flatMap((p) => [p, ...p.listAttributes(), p.getIndices()!]);
  for (const node of doc.getRoot().listNodes()) {
    if (node.getMesh() !== named[0]) continue;
    const skin = node.getSkin();
    const binds = skin?.getInverseBindMatrices();
    node.setMesh(null).setSkin(null);
    if (skin) own.push(skin, ...(binds ? [binds] : []));
  }
  named[0]!.dispose();
  for (const x of own) if (!x.isDisposed() && alone(x)) x.dispose();
  return io.writeBinary(doc);
}
