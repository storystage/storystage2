/**
 * MakeHuman's people are dressed, and the body under their clothes is left out of the model. But the
 * picture their skin is painted from still shows the whole body, unclothed, children's too. Nobody
 * sees it on the stage, though anyone who opens the file could. This paints everything the model
 * doesn't use in the skin's average colour (S4, 25 Dec 2026).
 *
 * A person's skin is the material MakeHuman's build names `<person>.body` (`p02.body`). A model
 * made from one, such as the Pirate, keeps that name, so it's covered too.
 */
import type { Document, Texture } from '@gltf-transform/core';
import type { Picture } from '@storystage/sketches';

const SKIN = /^p\d+\.body$/;

/** How far round the skin in use the picture is kept, for each 1,024 pixels: a small, distant
 * person is drawn from the picture shrunk, which mixes in what's beside it. */
const KEPT = 8;

/** How far from the plain colour WebP may take a pixel, of 255, and how many may be further. */
const PLAIN = 12;
const STRAY = 0.01;

/** Reads and writes a texture's picture. */
export interface PictureCoder {
  decode(image: Uint8Array): Promise<Picture>;
  encode(picture: Picture): Promise<{ image: Uint8Array; mimeType: string }>;
}

/**
 * Paints the skin no triangle uses, in every MakeHuman person in the model. Says how many pictures
 * it painted: one already plain is left as it is, as saving it again would only lose detail.
 */
export async function coverHiddenSkin(doc: Document, coder: PictureCoder): Promise<number> {
  const uses = new Map<Texture, { uv: ArrayLike<number>; index: ArrayLike<number> }[]>();
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) {
      const material = prim.getMaterial();
      const texture = material?.getBaseColorTexture();
      if (!material || !texture || !SKIN.test(material.getName())) continue;
      const set = material.getBaseColorTextureInfo()!.getTexCoord();
      const uv = prim.getAttribute(`TEXCOORD_${set}`);
      const index = prim.getIndices();
      if (!uv || !index || prim.getMode() !== 4)
        throw new Error(`${material.getName()}: the skin isn't made of indexed triangles.`);
      // Whole numbers, if the file keeps its coordinates so, are read as the 0 to 1 they stand for.
      const at = new Float32Array(uv.getCount() * 2);
      for (let i = 0; i < uv.getCount(); i++) at.set(uv.getElement(i, []).slice(0, 2), i * 2);
      uses.set(texture, [...(uses.get(texture) ?? []), { uv: at, index: index.getArray()! }]);
    }
  let painted = 0;
  for (const [texture, parts] of uses) {
    const picture = await coder.decode(texture.getImage()!);
    const covered = coverUnused(picture, parts);
    if (!covered) continue;
    const { image, mimeType } = await coder.encode(covered);
    texture.setImage(image).setMimeType(mimeType);
    painted++;
  }
  return painted;
}

/**
 * The picture with every pixel no triangle comes near in the average colour of those that are used,
 * or null if they're that colour already, near enough for a picture saved as WebP.
 */
export function coverUnused(
  picture: Picture,
  parts: readonly { uv: ArrayLike<number>; index: ArrayLike<number> }[],
): Picture | null {
  const { width: W, height: H } = picture;
  const used = new Uint8Array(W * H);
  for (const { uv, index } of parts)
    for (let t = 0; t < index.length; t += 3) {
      const [ax, ay, bx, by, cx, cy] = [0, 1, 2].flatMap((k) => [
        uv[index[t + k]! * 2]! * W,
        uv[index[t + k]! * 2 + 1]! * H,
      ]) as [number, number, number, number, number, number];
      const x0 = Math.floor(Math.min(ax, bx, cx));
      const x1 = Math.ceil(Math.max(ax, bx, cx));
      const y0 = Math.floor(Math.min(ay, by, cy));
      const y1 = Math.ceil(Math.max(ay, by, cy));
      if (x0 < -1 || y0 < -1 || x1 > W + 1 || y1 > H + 1)
        throw new Error('The skin goes past the edge of its picture, so it may repeat.');
      const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      for (let y = Math.max(0, y0); y < Math.min(H, y1); y++)
        for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) {
          // A sliver counts as its whole box: keeping a few pixels more does no harm.
          if (Math.abs(area) > 1) {
            const [px, py] = [x + 0.5, y + 0.5];
            const b = ((px - ax) * (cy - ay) - (cx - ax) * (py - ay)) / area;
            const c = ((bx - ax) * (py - ay) - (px - ax) * (by - ay)) / area;
            if (b < -0.5 || c < -0.5 || b + c > 1.5) continue;
          }
          used[y * W + x] = 1;
        }
    }
  const near = grow(used, W, H, Math.ceil((KEPT * Math.max(W, H)) / 1024));
  const sum = [0, 0, 0];
  let count = 0;
  for (let i = 0; i < used.length; i++)
    if (used[i]) {
      for (let c = 0; c < 3; c++) sum[c]! += picture.data[i * 4 + c]!;
      count++;
    }
  if (!count) throw new Error('No triangle uses the skin picture.');
  const plain = sum.map((s) => Math.round(s / count));
  const data = new Uint8Array(picture.data);
  let [unused, off] = [0, 0];
  for (let i = 0; i < near.length; i++)
    if (!near[i]) {
      unused++;
      if (plain.some((p, c) => Math.abs(p - data[i * 4 + c]!) > PLAIN)) off++;
      for (let c = 0; c < 3; c++) data[i * 4 + c] = plain[c]!;
    }
  if (off <= unused * STRAY) return null;
  return { width: W, height: H, data };
}

/** Every marked pixel, and those within `by` of one, across and then down. */
function grow(marked: Uint8Array, W: number, H: number, by: number): Uint8Array {
  const spread = (from: Uint8Array, across: boolean) => {
    const to = new Uint8Array(from.length);
    const [lines, length] = across ? [H, W] : [W, H];
    for (let line = 0; line < lines; line++) {
      const at = (k: number) => (across ? line * W + k : k * W + line);
      let last = -Infinity;
      for (let k = 0; k < length; k++) {
        if (from[at(k)]) last = k;
        if (k - last <= by) to[at(k)] = 1;
      }
      last = Infinity;
      for (let k = length - 1; k >= 0; k--) {
        if (from[at(k)]) last = k;
        if (last - k <= by) to[at(k)] = 1;
      }
    }
    return to;
  };
  return spread(spread(marked, true), false);
}
