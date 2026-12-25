import { Document } from '@gltf-transform/core';
import { describe, expect, it } from 'vitest';
import { settleSeeThrough, type DecodedPicture } from './see-through.ts';

/** The left half of the picture, corner by corner. */
const LEFT = [0.02, 0.02, 0.48, 0.02, 0.48, 0.98, 0.02, 0.98];

/** A square that uses part of its picture, marked `BLEND` as Alice's exporter marks it. */
function square({ factor = 1, uv = LEFT, copies = 1 } = {}): Document {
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
    .setBaseColorFactor([1, 1, 1, factor]);
  const corners = Array.from({ length: copies }, () => [0, 1, 2, 0, 2, 3]).flat();
  const prim = doc
    .createPrimitive()
    .setAttribute('POSITION', vec('VEC3', [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]))
    .setAttribute('TEXCOORD_0', vec('VEC2', uv))
    .setIndices(
      doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(corners)).setBuffer(buffer),
    )
    .setMaterial(material);
  doc.createScene().addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(prim)));
  return doc;
}

/** A square picture whose alpha is this at each pixel. */
const picture =
  (alpha: (x: number, y: number) => number, size = 20) =>
  async (): Promise<DecodedPicture> => {
    const data = new Uint8Array(size * size * 4).fill(200);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) data[(y * size + x) * 4 + 3] = alpha(x, y);
    return { width: size, height: size, data };
  };

/** The surface after settling it, which says whether it changed. */
async function settled(doc: Document, decode: () => Promise<DecodedPicture>) {
  const changed = await settleSeeThrough(doc, decode);
  const mode = doc.getRoot().listMaterials()[0]!.getAlphaMode();
  expect(changed).toBe(mode !== 'BLEND');
  return mode;
}

/** Solid in the left half, clear in the right. */
const halfClear = picture((x) => (x < 10 ? 255 : 0));

describe('settleSeeThrough', () => {
  it('makes a surface solid when nothing it uses is clear, whatever the rest of its picture is', async () => {
    expect(await settled(square(), halfClear)).toBe('OPAQUE');
  });

  it('cuts out hard edges, such as a leaf’s', async () => {
    const leaf = picture((x) => (x === 4 ? 128 : x < 4 ? 255 : 0));
    expect(await settled(square(), leaf)).toBe('MASK');
  });

  it('leaves thin strands as they are, as cut out they’d vanish in the distance', async () => {
    const strands = picture((x) => (x % 5 === 2 ? 255 : 0));
    expect(await settled(square(), strands)).toBe('BLEND');
  });

  it('leaves a soft surface, or one that’s faint all over, as it is', async () => {
    const smoke = picture(() => 120);
    expect(await settled(square(), smoke)).toBe('BLEND');
    const solid = picture(() => 255);
    expect(await settled(square({ factor: 0.5 }), solid)).toBe('BLEND');
  });

  it('reads a picture that repeats from any repeat of it', async () => {
    const along = LEFT.map((v, i) => (i % 2 ? v - 3 : v + 7));
    expect(await settled(square({ uv: along }), halfClear)).toBe('OPAQUE');
    const across = [0, 0, 3, 0, 3, 3, 0, 3];
    expect(await settled(square({ uv: across }), halfClear)).toBe('MASK');
  });
});

describe('settleSeeThrough: a file that isn’t trusted', () => {
  it('leaves a surface whose picture can’t be read, and never throws', async () => {
    const broken = () => Promise.reject(new Error('damaged'));
    expect(await settled(square(), broken)).toBe('BLEND');
  });

  it('finishes whatever the corners say, however far along the picture or not numbers at all', async () => {
    const { MAX_VALUE } = Number;
    for (const far of [1e30, -1e30, 3e38, MAX_VALUE, NaN, Infinity]) {
      const uv = [far, far, 0.4, 0.1, far, 0.9, 0.1, far];
      expect(['OPAQUE', 'MASK', 'BLEND']).toContain(await settled(square({ uv }), halfClear));
    }
  });

  it('stops looking after a while, and then counts the whole picture as used', async () => {
    // 20,000 triangles, each nearly half a million pixels: far more than it may look at.
    const doc = square({ copies: 10_000 });
    const begun = performance.now();
    // Solid where the square is, but the half it never uses is clear.
    expect(
      await settled(
        doc,
        picture((x) => (x < 512 ? 255 : 0), 1024),
      ),
    ).toBe('MASK');
    expect(performance.now() - begun).toBeLessThan(20_000);
  });
});
