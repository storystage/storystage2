import { Document, WebIO } from '@gltf-transform/core';
import { expect, it } from 'vitest';
import type { Picture } from '@storystage/sketches';
import { settleSeeThrough } from './see-through.ts';

const io = new WebIO();

/** A triangle marked `BLEND`, as Alice's exporter marks it. */
async function triangle(): Promise<Uint8Array> {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const vec = (type: 'VEC2' | 'VEC3', array: number[]) =>
    doc.createAccessor().setType(type).setArray(new Float32Array(array)).setBuffer(buffer);
  const picture = doc
    .createTexture()
    .setImage(new Uint8Array([1]))
    .setMimeType('image/png');
  const prim = doc
    .createPrimitive()
    .setAttribute('POSITION', vec('VEC3', [0, 0, 0, 1, 0, 0, 1, 1, 0]))
    .setAttribute('TEXCOORD_0', vec('VEC2', [0.1, 0.1, 0.9, 0.1, 0.9, 0.9]))
    .setMaterial(doc.createMaterial().setAlphaMode('BLEND').setBaseColorTexture(picture));
  doc.createScene().addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(prim)));
  return io.writeBinary(doc);
}

const picture = (alpha: number) => async (): Promise<Picture> => ({
  width: 20,
  height: 20,
  data: new Uint8Array(1600).fill(alpha),
});

// The rule itself is tested in `packages/backstage/src/see-through.test.ts`.
it('settles a file’s see-through surfaces, and gives back the file itself when nothing changes', async () => {
  const glb = await triangle();
  const solid = await io.readBinary(await settleSeeThrough(glb, picture(255)));
  expect(solid.getRoot().listMaterials()[0]!.getAlphaMode()).toBe('OPAQUE');
  expect(await settleSeeThrough(glb, picture(120))).toBe(glb);
});
