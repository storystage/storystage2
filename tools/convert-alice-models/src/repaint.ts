/**
 * New artwork for a model that has one picture: the owner's three circus posters (24 Dec 2026),
 * whose originals show Black performers as a sideshow's acts. The pictures are in the Backstage
 * repository, `originals/alice/`, named as the converter names the model.
 */
import { WebIO } from '@gltf-transform/core';

/** The looks with new artwork: a gallery key and look, and its picture's file name. */
export const NEW_ART: Readonly<Record<string, string>> = {
  'Prop/CircusPoster/ESTHER': 'CircusPoster_ESTHER.png',
  'Prop/CircusPoster/GIDEON': 'CircusPoster_GIDEON.png',
  'Prop/CircusPoster/NICHOLAS': 'CircusPoster_NICHOLAS.png',
};

/** The model with `png` in place of its one picture. */
export async function repaint(glb: Uint8Array, png: Uint8Array): Promise<Uint8Array> {
  const io = new WebIO();
  const doc = await io.readBinary(glb);
  const [picture, ...others] = doc.getRoot().listTextures();
  if (!picture || others.length) throw new Error('Only a model with one picture can be repainted.');
  picture.setImage(png).setMimeType('image/png');
  return io.writeBinary(doc);
}
