import { describe, expect, it } from 'vitest';
import { Document } from '@gltf-transform/core';
import { coverHiddenSkin, coverUnused, type PictureCoder } from './hidden-skin.ts';

const SIZE = 64;
/** Red on the left half and blue on the right. */
const picture = () => {
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++)
    data.set(i % SIZE < SIZE / 2 ? [200, 0, 0, 255] : [0, 0, 200, 255], i * 4);
  return { width: SIZE, height: SIZE, data };
};
/** A square over the picture's top left quarter. */
const quarter = { uv: [0, 0, 0.25, 0, 0.25, 0.25, 0, 0.25], index: [0, 1, 2, 0, 2, 3] };
const at = (p: { data: ArrayLike<number> }, x: number, y: number) =>
  Array.from(p.data).slice((y * SIZE + x) * 4, (y * SIZE + x) * 4 + 4);

describe('skin hidden under clothes (25 Dec 2026)', () => {
  it('is painted in the colour of the skin that shows', () => {
    const got = coverUnused(picture(), [quarter])!;
    expect(at(got, 5, 5)).toEqual([200, 0, 0, 255]);
    expect(at(got, 50, 5)).toEqual([200, 0, 0, 255]);
    expect(at(got, 50, 50)).toEqual([200, 0, 0, 255]);
  });

  it("isn't painted again, so a rebuild doesn't save the picture over and over", () => {
    const covered = coverUnused(picture(), [quarter])!;
    expect(coverUnused(covered, [quarter])).toBeNull();
    // WebP takes a plain colour a little way off, and rather more in a pixel here and there.
    const saved = {
      ...covered,
      data: Uint8Array.from(covered.data, (v, i) => (i % 4 ? v : v - 9)),
    };
    saved.data[(50 * SIZE + 50) * 4] = 90;
    expect(coverUnused(saved, [quarter])).toBeNull();
  });

  it('is left alone where a triangle uses it, however thin', () => {
    const line = { uv: [0.75, 0.5, 0.75, 0.9, 0.7501, 0.7], index: [0, 1, 2] };
    const got = coverUnused(picture(), [quarter, line])!;
    expect(at(got, 48, 40)).toEqual([0, 0, 200, 255]);
    expect(at(got, 60, 10)).not.toEqual([0, 0, 200, 255]);
  });

  it("isn't guessed at when the picture repeats", () => {
    const past = { uv: [0, 0, 2, 0, 2, 2], index: [0, 1, 2] };
    expect(() => coverUnused(picture(), [past])).toThrow(/may repeat/);
  });

  it("is covered only in MakeHuman's people, once for each picture", async () => {
    const saved: number[][] = [];
    const coder: PictureCoder = {
      decode: async () => picture(),
      encode: async (p) => {
        saved.push(at(p, 50, 50));
        return { image: new Uint8Array([1]), mimeType: 'image/webp' };
      },
    };
    const model = (name: string) => {
      const doc = new Document();
      const buffer = doc.createBuffer();
      const texture = doc
        .createTexture()
        .setImage(new Uint8Array([9]))
        .setMimeType('image/png');
      const material = doc.createMaterial(name).setBaseColorTexture(texture);
      const mesh = doc.createMesh();
      for (let i = 0; i < 2; i++)
        mesh.addPrimitive(
          doc
            .createPrimitive()
            .setMaterial(material)
            .setIndices(
              doc.createAccessor().setBuffer(buffer).setArray(new Uint16Array(quarter.index)),
            )
            .setAttribute(
              'TEXCOORD_0',
              doc
                .createAccessor()
                .setBuffer(buffer)
                .setType('VEC2')
                .setArray(new Float32Array(quarter.uv)),
            ),
        );
      return { doc, texture };
    };
    const person = model('p02.body');
    expect(await coverHiddenSkin(person.doc, coder)).toBe(1);
    expect(saved).toEqual([[200, 0, 0, 255]]);
    expect(person.texture.getMimeType()).toBe('image/webp');
    for (const other of ['p02.shoes02', 'body', 'somebody'])
      expect(await coverHiddenSkin(model(other).doc, coder)).toBe(0);
  });
});
