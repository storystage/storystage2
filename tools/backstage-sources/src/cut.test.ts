import { describe, expect, it } from 'vitest';
import { Document, getBounds } from '@gltf-transform/core';
import { cutBottom } from './cut.ts';

/** A square wall two metres high in two triangles, its picture running up it, on a moved node. */
function wall(name: string, raise: number) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const list = (type: 'VEC2' | 'VEC3', array: number[]) =>
    doc.createAccessor().setType(type).setArray(new Float32Array(array)).setBuffer(buffer);
  const prim = doc
    .createPrimitive()
    .setAttribute('POSITION', list('VEC3', [0, 0, 0, 2, 0, 0, 2, 2, 0, 0, 2, 0]))
    .setAttribute('NORMAL', list('VEC3', [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]))
    .setAttribute('TEXCOORD_0', list('VEC2', [0, 1, 1, 1, 1, 0, 0, 0]))
    .setIndices(
      doc
        .createAccessor()
        .setType('SCALAR')
        .setArray(new Uint16Array([0, 1, 2, 0, 2, 3]))
        .setBuffer(buffer),
    );
  const node = doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim));
  doc.createScene().addChild(doc.createNode('moved').setTranslation([5, raise, 0]).addChild(node));
  return { doc, prim };
}

const area = (doc: Document) => {
  let sum = 0;
  for (const prim of doc
    .getRoot()
    .listMeshes()
    .flatMap((m) => m.listPrimitives())) {
    const [p, i] = [prim.getAttribute('POSITION')!, prim.getIndices()!.getArray()!];
    for (let t = 0; t < i.length; t += 3) {
      const at = (k: number): number[] => p.getElement(i[t + k]!, []);
      const [a, b, c] = [at(0), at(1), at(2)];
      sum += ((b[0]! - a[0]!) * (c[1]! - a[1]!) - (c[0]! - a[0]!) * (b[1]! - a[1]!)) / 2;
    }
  }
  return sum;
};

describe('cutBottom (icebergs and the cave, 23 Dec 2026)', () => {
  it('trims to the cut, keeping what is above and the way it faces', async () => {
    const { doc, prim } = wall('wall', 3);
    await cutBottom(doc, 0.25);
    const { min, max } = getBounds(doc.getRoot().listScenes()[0]!);
    expect([min[0], min[1], max[0], max[1]]).toEqual([5, 3.5, 7, 5]);
    // 2 m by 1.5 m, every triangle still turned the same way.
    expect(area(doc)).toBeCloseTo(3, 5);
    const [p, uv, n] = ['POSITION', 'TEXCOORD_0', 'NORMAL'].map((k) => prim.getAttribute(k)!);
    for (let i = 0; i < p!.getCount(); i++) {
      // Its picture stays where it was on the wall.
      expect(uv!.getElement(i, [])[1]).toBeCloseTo(1 - (p!.getElement(i, [])[1]! - 3) / 2, 5);
      expect(n!.getElement(i, [])).toEqual([0, 0, 1]);
    }
  });

  it('drops a part wholly below, and refuses one with bones', async () => {
    const { doc } = wall('wall', 0);
    const buffer = doc.getRoot().listBuffers()[0]!;
    const small = doc.createPrimitive().setAttribute(
      'POSITION',
      doc
        .createAccessor()
        .setType('VEC3')
        .setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 0.1, 0]))
        .setBuffer(buffer),
    );
    doc
      .getRoot()
      .listScenes()[0]!
      .addChild(doc.createNode('low').setMesh(doc.createMesh('low').addPrimitive(small)));
    await cutBottom(doc, 0.5);
    expect(
      doc
        .getRoot()
        .listMeshes()
        .map((m) => m.getName()),
    ).toEqual(['wall']);
    doc.createSkin('bones');
    await expect(cutBottom(doc, 0.5)).rejects.toThrow('bones');
  });
});
