/**
 * Covers the hidden skin (`hidden-skin.ts`) in models already built, which the build does for new
 * ones. MakeHuman's people are made by a workflow in the assets repository, so they can't be built
 * again here:
 *
 *   node tools/backstage-sources/src/hidden-skin-cli.ts <model.glb> ...
 *
 * Nothing but the picture changes, and a model already covered is left as it is.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { WebIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { coverHiddenSkin } from './hidden-skin.ts';
import { sharpPictureCoder } from './sharp-encoder.ts';

const files = process.argv.slice(2);
if (!files.length) {
  console.error('Usage: hidden-skin-cli.ts <model.glb> ...');
  process.exit(2);
}
const io = new WebIO().registerExtensions(ALL_EXTENSIONS);
for (const file of files) {
  const before = new Uint8Array(await readFile(file));
  const doc = await io.readBinary(before);
  const pictures = await coverHiddenSkin(doc, sharpPictureCoder);
  if (!pictures) {
    console.log(`${file}: nothing to cover`);
    continue;
  }
  const after = await io.writeBinary(doc);
  await writeFile(file, after);
  console.log(`${file}: ${before.length} to ${after.length} bytes`);
}
