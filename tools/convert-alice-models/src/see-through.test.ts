import { Document, WebIO } from '@gltf-transform/core';
import { describe, expect, it } from 'vitest';
import type { Picture } from '@storystage/sketches';
import { settleSeeThrough } from './see-through.ts';

const io = new WebIO();

/** A square that uses the left half of its picture, marked `BLEND` as Alice's exporter marks it. */
async function square(over: { factor?: number } = {}): Promise<Uint8Array> {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const vec = (type: 'VEC2' | 'VEC3', array: number[]) =>
    doc.createAccessor().setType(type).setArray(new Float32Array(array)).setBuffer(buffer);
  const picture = doc
    .createTexture()
    .setImage(new Uint8Array([1]))
    .setMimeType('image/png');
  const material = doc
    .createMaterial()
    .setAlphaMode('BLEND')
    .setBaseColorTexture(picture)
    .setBaseColorFactor([1, 1, 1, over.factor ?? 1]);
  const prim = doc
    .createPrimitive()
    .setAttribute('POSITION', vec('VEC3', [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]))
    .setAttribute('TEXCOORD_0', vec('VEC2', [0.02, 0.02, 0.48, 0.02, 0.48, 0.98, 0.02, 0.98]))
    .setIndices(
      doc
        .createAccessor()
        .setType('SCALAR')
        .setArray(new Uint16Array([0, 1, 2, 0, 2, 3]))
        .setBuffer(buffer),
    )
    .setMaterial(material);
  doc.createScene().addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(prim)));
  return io.writeBinary(doc);
}

/** A 20 x 20 picture whose alpha is this at each pixel. */
const picture = (alpha: (x: number, y: number) => number) => async (): Promise<Picture> => ({
  width: 20,
  height: 20,
  data: new Uint8Array(1600).map((_, i) =>
    i % 4 === 3 ? alpha((i >> 2) % 20, Math.floor((i >> 2) / 20)) : 200,
  ),
});

const modeOf = async (glb: Uint8Array) =>
  (await io.readBinary(glb)).getRoot().listMaterials()[0]!.getAlphaMode();

describe('settleSeeThrough', () => {
  it('makes a surface solid when nothing it uses is clear, whatever the rest of its picture is', async () => {
    const out = await settleSeeThrough(
      await square(),
      picture((x) => (x < 10 ? 255 : 0)),
    );
    expect(await modeOf(out)).toBe('OPAQUE');
  });

  it('cuts out hard edges, such as a leaf’s', async () => {
    const leaf = picture((x) => (x === 4 ? 128 : x < 4 ? 255 : 0));
    expect(await modeOf(await settleSeeThrough(await square(), leaf))).toBe('MASK');
  });

  it('leaves thin strands as they are, as cut out they’d vanish in the distance', async () => {
    const grass = await square();
    expect(
      await settleSeeThrough(
        grass,
        picture((x) => (x % 5 === 2 ? 255 : 0)),
      ),
    ).toBe(grass);
  });

  it('leaves a soft surface, or one that’s faint all over, as it is', async () => {
    const smoke = await square();
    expect(
      await settleSeeThrough(
        smoke,
        picture(() => 120),
      ),
    ).toBe(smoke);
    const faint = await square({ factor: 0.5 });
    expect(
      await settleSeeThrough(
        faint,
        picture(() => 255),
      ),
    ).toBe(faint);
  });
});
