/**
 * Turns round the closed parts of a model that its maker left inside out (`turnInsideOut` in a
 * source list; S1's review of backstage-assets #68, 25 Dec 2026). The stage draws a face only from
 * the side it's wound for, so an ear that's inside out shows its back from the front.
 *
 * Only for a model that's been looked at: the inside of a hollow cup is a closed part wound this
 * way too, and is right as it is.
 */
import { Primitive, type Document } from '@gltf-transform/core';

type V = [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** How many parts it turned: none, the second time it's run. */
export function turnInsideOut(doc: Document): number {
  const done = new Set<unknown>();
  let turned = 0;
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) {
      const [position, indices] = [prim.getAttribute('POSITION'), prim.getIndices()];
      if (!position || !indices || prim.getMode() !== Primitive.Mode.TRIANGLES) continue;
      if (done.has(indices)) continue;
      done.add(indices);
      const points = Array.from({ length: position.getCount() }, (_, i) =>
        position.getElement(i, [0, 0, 0] as V),
      );
      const index = [...indices.getArray()!];
      const normal = prim.getAttribute('NORMAL');
      for (const part of partsOf(points, index)) {
        if (!part.closed || volume(points, index, part.faces) >= 0) continue;
        turned++;
        const corners = new Set<number>();
        for (const f of part.faces) {
          for (const c of [0, 1, 2]) corners.add(index[f + c]!);
          [index[f + 1], index[f + 2]] = [index[f + 2]!, index[f + 1]!];
        }
        // Its normals point in, as its faces did.
        for (const v of corners)
          normal?.setElement(
            v,
            normal.getElement(v, []).map((n) => -n || 0),
          );
      }
      indices.setArray(new (indices.getArray()!.constructor as Uint32ArrayConstructor)(index));
    }
  return turned;
}

/** Six times the room inside, or less than 0 if the faces are wound inwards. */
function volume(points: readonly V[], index: readonly number[], faces: readonly number[]): number {
  const middle = points[index[faces[0]!]!]!;
  return faces.reduce((sum, f) => {
    const [a, b, c] = [0, 1, 2].map((k) => sub(points[index[f + k]!]!, middle)) as [V, V, V];
    return sum + dot(a, cross(b, c));
  }, 0);
}

/** The faces that touch each other, by where their corners are, and whether they close a room. */
function partsOf(points: readonly V[], index: readonly number[]) {
  const size = Math.max(
    ...[0, 1, 2].map((k) => {
      const all = points.map((p) => p[k]!);
      return all.reduce((a, b) => Math.max(a, b)) - all.reduce((a, b) => Math.min(a, b));
    }),
  );
  const places = new Map<string, number>();
  const at = points.map((p) => {
    const key = p.map((x) => Math.round((x / (size || 1)) * 1e5)).join();
    if (!places.has(key)) places.set(key, places.size);
    return places.get(key)!;
  });
  const joined = Array.from({ length: places.size }, (_, i) => i);
  const first = (i: number): number => {
    let at = i;
    while (joined[at] !== at) at = joined[at] = joined[joined[at]!]!;
    return at;
  };
  for (let f = 0; f < index.length; f += 3)
    for (const c of [1, 2]) joined[first(at[index[f + c]!]!)] = first(at[index[f]!]!);
  const parts = new Map<number, { faces: number[]; edges: Map<string, number> }>();
  for (let f = 0; f < index.length; f += 3) {
    const corners = [0, 1, 2].map((c) => at[index[f + c]!]!);
    const key = first(corners[0]!);
    const part = parts.get(key) ?? { faces: [], edges: new Map<string, number>() };
    parts.set(key, part);
    part.faces.push(f);
    // Each edge is walked once each way round a closed part, so its walks cancel out.
    for (const c of [0, 1, 2]) {
      const [a, b] = [corners[c]!, corners[(c + 1) % 3]!];
      if (a === b) continue;
      const edge = a < b ? `${a},${b}` : `${b},${a}`;
      part.edges.set(edge, (part.edges.get(edge) ?? 0) + (a < b ? 1 : -1));
    }
  }
  return [...parts.values()].map(({ faces, edges }) => ({
    faces,
    closed: [...edges.values()].every((n) => n === 0),
  }));
}
