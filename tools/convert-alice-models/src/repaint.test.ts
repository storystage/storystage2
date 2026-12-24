import { createHash } from 'node:crypto';
import { Document, WebIO } from '@gltf-transform/core';
import { describe, expect, it } from 'vitest';
import { ALICE_GALLERY } from '@storystage/backstage/alice-gallery';
import { NEW_ART, OLD_ART, refuseOldArt, repaint } from './repaint.ts';
import { heldBack } from './shipped.ts';

/** A model with this many pictures. */
async function model(pictures: number): Promise<Uint8Array> {
  const doc = new Document();
  doc.createBuffer();
  for (let i = 0; i < pictures; i++) {
    const t = doc
      .createTexture()
      .setImage(new Uint8Array([1, 2, 3]))
      .setMimeType('image/png');
    doc.createMaterial().setBaseColorTexture(t);
  }
  return new WebIO().writeBinary(doc);
}

describe('repaint', () => {
  it('puts the new picture in place of the old one', async () => {
    const out = await repaint(await model(1), new Uint8Array([9, 8, 7, 6]));
    const pictures = (await new WebIO().readBinary(out)).getRoot().listTextures();
    expect(pictures.map((t) => [...t.getImage()!])).toEqual([[9, 8, 7, 6]]);
  });

  it('refuses a model with no picture, or with several', async () => {
    for (const n of [0, 2])
      await expect(repaint(await model(n), new Uint8Array([1]))).rejects.toThrow(/one picture/);
  });

  it('refuses an original picture, under any name, and takes the new one', async () => {
    const old = new Set([
      createHash('sha256')
        .update(new Uint8Array([1, 2, 3]))
        .digest('hex'),
    ]);
    const original = await model(1);
    await expect(refuseOldArt('Prop/Anything', original, old)).rejects.toThrow(/original picture/);
    const repainted = await repaint(original, new Uint8Array([9, 8, 7, 6]));
    await expect(refuseOldArt('Prop/Anything', repainted, old)).resolves.toBeUndefined();
    expect(OLD_ART.size).toBe(Object.keys(NEW_ART).length);
  });

  it('has new artwork only for looks that ship', () => {
    for (const look of Object.keys(NEW_ART)) {
      const [folder, model, variant] = look.split('/') as [string, string, string];
      const key = `${folder}/${model}`;
      expect(ALICE_GALLERY.has(key)).toBe(true);
      expect(heldBack({ key, variant })).toBeNull();
    }
  });
});
