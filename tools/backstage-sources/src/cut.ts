/**
 * Slices the bottom off a model (`cut` in a source list): an iceberg at its waterline, since the
 * stage's sea can't be seen through and its rounded underside stood on top of it; a cave at its
 * floor, since its own rough one hid people to the waist, and now they stand on the scene's ground
 * (the owner's models of 23 Dec 2026). Triangles across the cut are trimmed to it. Nothing closes
 * the hole: it lies on the ground. For a model with no bones, before it is reduced.
 */
import { getBounds, type Accessor, type Document, type Primitive } from '@gltf-transform/core';
import { clearNodeTransform, flatten } from '@gltf-transform/functions';

/** Cuts away the lowest `share` (0 to 1) of the model's height. */
export async function cutBottom(doc: Document, share: number): Promise<void> {
  const root = doc.getRoot();
  if (root.listSkins().length > 0) throw new Error('A model with bones can’t be cut.');
  // Every mesh in the scene's own frame, so one height cuts them all.
  await doc.transform(flatten());
  for (const node of root.listNodes()) if (node.getMesh()) clearNodeTransform(node);
  const { min, max } = getBounds(root.listScenes()[0]!);
  const level = min[1]! + (max[1]! - min[1]!) * share;
  for (const mesh of root.listMeshes())
    for (const prim of mesh.listPrimitives()) {
      if (!cutPrimitive(doc, prim, level)) prim.dispose();
    }
  for (const mesh of root.listMeshes()) if (mesh.listPrimitives().length === 0) mesh.dispose();
  if (root.listMeshes().length === 0) throw new Error('Nothing is left above the cut.');
}

/** Cuts one primitive at height `level`; false if nothing of it is above. */
function cutPrimitive(doc: Document, prim: Primitive, level: number): boolean {
  if (prim.getMode() !== 4) throw new Error('Only triangles can be cut.');
  const names = prim.listSemantics();
  const from = names.map((n) => prim.getAttribute(n)!);
  const place = from[names.indexOf('POSITION')]!;
  const sizes = from.map((a) => a.getElementSize());
  const corners =
    prim.getIndices()?.getArray() ?? Uint32Array.from({ length: place.getCount() }, (_, i) => i);
  const out: number[][] = from.map(() => []);
  const indices: number[] = [];
  const kept = new Map<string, number>();
  const read = (a: Accessor, i: number) => a.getElement(i, []);
  const height = (i: number) => read(place, i)[1]!;
  /** The point `t` of the way from corner `a` to corner `b`, made once. */
  const point = (a: number, b: number, t: number): number => {
    const key = t === 0 ? `${a}` : `${a},${b}`;
    const had = kept.get(key);
    if (had !== undefined) return had;
    from.forEach((acc, k) => {
      const [p, q] = [read(acc, a), read(acc, b)];
      let v = p.map((x, i) => x + (q[i]! - x) * t);
      if (names[k] === 'NORMAL') {
        const long = Math.hypot(...v) || 1;
        v = v.map((x) => x / long);
      }
      if (names[k] === 'POSITION' && t !== 0) v[1] = level;
      out[k]!.push(...v);
    });
    const i = out[0]!.length / sizes[0]! - 1;
    kept.set(key, i);
    return i;
  };
  for (let i = 0; i + 2 < corners.length; i += 3) {
    const tri = [corners[i]!, corners[i + 1]!, corners[i + 2]!];
    // Round the triangle, keeping what is above and adding where an edge crosses the cut. An edge
    // is always crossed from its upper end, so its two triangles share the one new point.
    const shape: number[] = [];
    tri.forEach((a, k) => {
      const b = tri[(k + 1) % 3]!;
      const [ha, hb] = [height(a), height(b)];
      if (ha >= level) shape.push(point(a, a, 0));
      if (ha >= level !== hb >= level)
        shape.push(
          ha >= level
            ? point(a, b, (ha - level) / (ha - hb))
            : point(b, a, (hb - level) / (hb - ha)),
        );
    });
    for (let k = 1; k + 1 < shape.length; k++) indices.push(shape[0]!, shape[k]!, shape[k + 1]!);
  }
  if (indices.length === 0) return false;
  const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer();
  names.forEach((name, k) =>
    prim.setAttribute(
      name,
      doc
        .createAccessor()
        .setType(from[k]!.getType())
        .setArray(new Float32Array(out[k]!))
        .setBuffer(buffer),
    ),
  );
  prim.setIndices(
    doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(indices)).setBuffer(buffer),
  );
  return true;
}
