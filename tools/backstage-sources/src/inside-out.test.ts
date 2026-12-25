import { describe, expect, it } from 'vitest';
import { Document } from '@gltf-transform/core';
import { turnInsideOut } from './inside-out.ts';

/** Boxes in one mesh, each at `x` and wound outwards or not; `open` leaves out a side. */
function boxes(...list: readonly { x: number; inwards?: boolean; open?: boolean }[]): Document {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const [pos, nor, idx]: number[][] = [[], [], []];
  for (const { x, inwards = false, open = false } of list)
    for (let side = 0; side < (open ? 5 : 6); side++) {
      const [axis, way] = [side % 3, side < 3 ? 1 : -1];
      const start = pos!.length / 3;
      for (const [u, v] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const) {
        const p = [0, 0, 0];
        p[axis] = way;
        p[(axis + 1) % 3] = u * way;
        p[(axis + 2) % 3] = v;
        pos!.push(p[0]! + x, p[1]!, p[2]!);
        const n = [0, 0, 0];
        n[axis] = inwards ? -way : way;
        nor!.push(...n);
      }
      for (const [a, b, c] of [
        [0, 1, 2],
        [0, 2, 3],
      ] as const)
        idx!.push(...(inwards ? [a, c, b] : [a, b, c]).map((i) => i + start));
    }
  const attribute = (a: number[]) =>
    doc.createAccessor().setType('VEC3').setArray(new Float32Array(a)).setBuffer(buffer);
  const prim = doc
    .createPrimitive()
    .setAttribute('POSITION', attribute(pos!))
    .setAttribute('NORMAL', attribute(nor!))
    .setIndices(
      doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(idx!)).setBuffer(buffer),
    );
  doc.createScene().addChild(doc.createNode().setMesh(doc.createMesh('boxes').addPrimitive(prim)));
  return doc;
}
const shape = (doc: Document) => {
  const prim = doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
  const all = (name: string) => [...prim.getAttribute(name)!.getArray()!].map((n) => n || 0);
  // Which corner a face starts from makes no difference to it.
  const index = [...prim.getIndices()!.getArray()!];
  const faces = Array.from({ length: index.length / 3 }, (_, f) => {
    const t = index.slice(f * 3, f * 3 + 3);
    const low = t.indexOf(Math.min(...t));
    return [...t.slice(low), ...t.slice(0, low)].join();
  });
  return { faces, positions: all('POSITION'), normals: all('NORMAL') };
};

describe('a closed part left inside out (S1’s review, 25 Dec 2026)', () => {
  it('is turned round, normals too, and the parts that were right are left', () => {
    const doc = boxes({ x: 0 }, { x: 5, inwards: true });
    expect(turnInsideOut(doc)).toBe(1);
    expect(shape(doc)).toEqual(shape(boxes({ x: 0 }, { x: 5 })));
  });

  it('is turned only once, however often it’s built', () => {
    const doc = boxes({ x: 0, inwards: true });
    turnInsideOut(doc);
    const once = shape(doc);
    expect(turnInsideOut(doc)).toBe(0);
    expect(shape(doc)).toEqual(once);
  });

  it('leaves an open part, which may be seen from either side', () => {
    const doc = boxes({ x: 0, inwards: true, open: true });
    expect(turnInsideOut(doc)).toBe(0);
    expect(shape(doc)).toEqual(shape(boxes({ x: 0, inwards: true, open: true })));
  });
});
