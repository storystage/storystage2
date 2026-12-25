/**
 * Alice's exporter marks a surface as see-through (`BLEND`) whenever its picture has a transparency
 * channel, whether or not any of it is clear: the dragon, the cow and the ground among them. The
 * stage then draws a solid model as if it were glass, in no sure order. This looks at the part of
 * the picture the model uses: with nothing clear in it the surface is solid (`OPAQUE`), and with
 * hard edges, such as leaves and nets, it's cut out (`MASK`). Anything softer stays as it is, and so
 * do thin strands, such as grass and lightning: cut out, they'd vanish in the distance.
 */
import { WebIO, type Primitive } from '@gltf-transform/core';
import type { ImageDecoder, Picture } from '@storystage/sketches';

/** Alpha from 0 to 255: below the first is clear, above the second is solid. */
const CLEAR = 26;
const SOLID = 229;
/** Of the picture used: more than this isn't solid makes it cut out, as a stray pixel doesn't. */
const STRAY = 0.001;
/** Of the picture used: more than this half clear is soft, such as smoke or glass. */
const SOFT = 0.25;
/**
 * Far away, a model is drawn from a smaller copy of its picture, where a strand is averaged with the
 * clear around it and falls below the cut. Of what can be seen, more than this lost at a copy
 * `SMALLER` times smaller is thin. Alice's fall well either side: grasses, tumbleweeds, the acacia
 * and lightning lose 29% or more, and bushes, nets and other trees 21% or less.
 */
const THIN = 0.25;
const SMALLER = 8;

export async function settleSeeThrough(glb: Uint8Array, decode: ImageDecoder): Promise<Uint8Array> {
  const io = new WebIO();
  const doc = await io.readBinary(glb);
  const prims = doc
    .getRoot()
    .listMeshes()
    .flatMap((m) => m.listPrimitives());
  let changed = false;
  for (const material of doc.getRoot().listMaterials()) {
    const picture = material.getBaseColorTexture();
    if (material.getAlphaMode() !== 'BLEND' || material.getBaseColorFactor()[3] < 1) continue;
    const own = prims.filter((p) => p.getMaterial() === material);
    if (!picture || own.length === 0 || own.some((p) => p.getAttribute('COLOR_0'))) continue;
    const set = material.getBaseColorTextureInfo()!.getTexCoord();
    const decoded = await decode(picture.getImage()!, picture.getMimeType());
    const used = new Uint8Array(decoded.width * decoded.height);
    for (const p of own) markUsed(p, set, decoded, used);
    let [clear, half, all] = [0, 0, 0];
    used.forEach((u, i) => {
      if (!u) return;
      const alpha = decoded.data[i * 4 + 3]!;
      all++;
      if (alpha < CLEAR) clear++;
      else if (alpha <= SOLID) half++;
    });
    if (all === 0 || half > all * SOFT) continue;
    const cut = clear + half > all * STRAY;
    if (cut && lostFarAway(decoded, used) > THIN) continue;
    material.setAlphaMode(cut ? 'MASK' : 'OPAQUE');
    changed = true;
  }
  return changed ? io.writeBinary(doc) : glb;
}

/** How much of what can be seen would be cut away in a copy of the picture `SMALLER` times smaller. */
function lostFarAway({ width, height, data }: Picture, used: Uint8Array): number {
  let [lost, all] = [0, 0];
  for (let top = 0; top < height; top += SMALLER)
    for (let left = 0; left < width; left += SMALLER) {
      let [sum, pixels, seen] = [0, 0, 0];
      for (let y = top; y < Math.min(height, top + SMALLER); y++)
        for (let x = left; x < Math.min(width, left + SMALLER); x++) {
          const alpha = data[(y * width + x) * 4 + 3]!;
          sum += alpha;
          pixels++;
          if (used[y * width + x]) seen += alpha;
        }
      all += seen;
      if (sum / pixels < 128) lost += seen;
    }
  return all > 0 ? lost / all : 0;
}

/** Marks the pixels whose centres are inside the primitive's triangles, and those at the corners. */
function markUsed(prim: Primitive, set: number, picture: Picture, used: Uint8Array): void {
  const uv = prim.getAttribute(`TEXCOORD_${set}`);
  if (!uv) return;
  const { width, height } = picture;
  const wrap = (i: number, n: number) => ((i % n) + n) % n;
  const mark = (x: number, y: number) => (used[wrap(y, height) * width + wrap(x, width)] = 1);
  const indices = prim.getIndices();
  const count = indices ? indices.getCount() : uv.getCount();
  const at = (i: number) => {
    const [u, v] = uv.getElement(indices ? indices.getScalar(i) : i, [0, 0]);
    return [u * width, v * height] as const;
  };
  for (let i = 0; i + 2 < count; i += 3) {
    const [a, b, c] = [at(i), at(i + 1), at(i + 2)];
    for (const [x, y] of [a, b, c]) mark(Math.floor(x), Math.floor(y));
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (area === 0) continue;
    // A triangle whose picture repeats uses all of it; once across each way is enough to look at.
    const from = (k: 0 | 1) => Math.floor(Math.min(a[k], b[k], c[k]));
    const to = (k: 0 | 1, n: number) =>
      Math.min(Math.ceil(Math.max(a[k], b[k], c[k])), from(k) + 2 * n);
    for (let y = from(1); y <= to(1, height); y++)
      for (let x = from(0); x <= to(0, width); x++) {
        const [px, py] = [x + 0.5, y + 0.5];
        const wa = ((b[0] - px) * (c[1] - py) - (c[0] - px) * (b[1] - py)) / area;
        const wb = ((c[0] - px) * (a[1] - py) - (a[0] - px) * (c[1] - py)) / area;
        if (wa >= 0 && wb >= 0 && wa + wb <= 1) mark(x, y);
      }
  }
}
