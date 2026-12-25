/**
 * New artwork for a model that has one picture (the owner, 25 Dec 2026): the four circus posters,
 * repainted whole as one set, as three of the originals show Black performers as a sideshow's acts;
 * and two models with other people's marks painted out. The pictures are in the Backstage
 * repository, `originals/alice/`, named as the converter names the model.
 */
import { createHash } from 'node:crypto';
import { WebIO } from '@gltf-transform/core';

/** The looks whose own picture ships with marks painted out: German crosses, and three logos. */
export const PAINTED_OUT: Readonly<Record<string, string>> = {
  'Aircraft/Biplane/PLANE3': 'Biplane_PLANE3.png',
  'Prop/RedRover/DEFAULT': 'RedRover_DEFAULT.png',
};

/** The looks with new artwork: a gallery key and look, and its picture's file name. */
export const NEW_ART: Readonly<Record<string, string>> = {
  'Prop/CircusPoster/ADELAIDE': 'CircusPoster_ADELAIDE.png',
  'Prop/CircusPoster/ESTHER': 'CircusPoster_ESTHER.png',
  'Prop/CircusPoster/GIDEON': 'CircusPoster_GIDEON.png',
  'Prop/CircusPoster/NICHOLAS': 'CircusPoster_NICHOLAS.png',
  ...PAINTED_OUT,
};

/**
 * The original pictures, by SHA-256, which no model is built with any more: the four posters', then
 * the biplane's and the rover's. All but the first, Adelaide's, must never be published, under any
 * name.
 */
export const OLD_ART: ReadonlySet<string> = new Set([
  '636eaefd9e3641177bc76fdd5236ff36835b4d45c2f5f0f54a707086b530e990',
  'f6a759b4b23d9e5580ca12c6a057c3cff4241ddbdbf515faef95247f2b60df87',
  '1ecdfbcfae66d93642419b653d837b89cbf986212fb4f0f06c2c056b8adb6321',
  '4ea65db2016fa1784b207529fa3c7687a5b6aa7347936905778ef547dea5b4cb',
  '8f460070049c387a6d155d2e4dd9a9bdbeecc3e3c6e9304677c0b94b6d3f238d',
  '13ecd88ae3b873c62377253d26ffc341c87740245faf00affed30688444ed18d',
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
      throw new Error(`${name} has an original picture that has been replaced.`);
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
