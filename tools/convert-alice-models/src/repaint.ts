/**
 * New artwork for a model that has one picture: the four circus posters, repainted whole as one set
 * (the owner, 25 Dec 2026). Three of the originals show Black performers as a sideshow's acts. The
 * pictures are in the Backstage repository, `originals/alice/`, named as the converter names the model.
 */
import { createHash } from 'node:crypto';
import { WebIO } from '@gltf-transform/core';

/** The looks with new artwork: a gallery key and look, and its picture's file name. */
export const NEW_ART: Readonly<Record<string, string>> = {
  'Prop/CircusPoster/ADELAIDE': 'CircusPoster_ADELAIDE.png',
  'Prop/CircusPoster/ESTHER': 'CircusPoster_ESTHER.png',
  'Prop/CircusPoster/GIDEON': 'CircusPoster_GIDEON.png',
  'Prop/CircusPoster/NICHOLAS': 'CircusPoster_NICHOLAS.png',
};

/**
 * The four original pictures, by SHA-256, which no model is built with any more. All but the first,
 * Adelaide's, must never be published, under any name.
 */
export const OLD_ART: ReadonlySet<string> = new Set([
  '636eaefd9e3641177bc76fdd5236ff36835b4d45c2f5f0f54a707086b530e990',
  'f6a759b4b23d9e5580ca12c6a057c3cff4241ddbdbf515faef95247f2b60df87',
  '1ecdfbcfae66d93642419b653d837b89cbf986212fb4f0f06c2c056b8adb6321',
  '4ea65db2016fa1784b207529fa3c7687a5b6aa7347936905778ef547dea5b4cb',
]);

/** Stops the list being made if a model still has one of the original pictures. */
export async function refuseOldArt(
  name: string,
  glb: Uint8Array,
  old: ReadonlySet<string> = OLD_ART,
): Promise<void> {
  const doc = await new WebIO().readBinary(glb);
  for (const t of doc.getRoot().listTextures())
    if (old.has(createHash('sha256').update(t.getImage()!).digest('hex')))
      throw new Error(`${name} has a circus poster's original picture, which has been replaced.`);
}

/** The model with `png` in place of its one picture. */
export async function repaint(glb: Uint8Array, png: Uint8Array): Promise<Uint8Array> {
  const io = new WebIO();
  const doc = await io.readBinary(glb);
  const [picture, ...others] = doc.getRoot().listTextures();
  if (!picture || others.length) throw new Error('Only a model with one picture can be repainted.');
  picture.setImage(png).setMimeType('image/png');
  return io.writeBinary(doc);
}
