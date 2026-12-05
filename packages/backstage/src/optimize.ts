/**
 * WP3.9: reduces a model to its device budget (`budget.ts`; `docs/spec/17-backstage.md`,
 * section 4). The same code runs in the build tools and, in a Web Worker, for imports (3.11).
 *
 * With glTF Transform (MIT) and meshoptimizer (MIT): drop what nothing uses, join duplicate
 * corners, then simplify meshes only as far as the budget needs, gently first, having joined a
 * model's pieces that share a material where nothing hangs on its nodes. Simplifying keeps
 * a subset of the original corners, so a character's joints and weights carry over unchanged.
 *
 * Textures are shrunk to the budget and made WebP (owner, 7 Nov 2026) by an encoder the caller
 * passes: sharp in the build tools (build-only, its libvips is LGPL), the browser's own canvas in
 * the app. Safari's canvas can't make WebP, so an encoder may say it made PNG instead (spec 17,
 * section 5). Without one, textures are left as they are and the report says the model doesn't fit.
 */
import { getBounds, type Document } from '@gltf-transform/core';
import { EXTTextureWebP, type PBRSpecularGlossiness } from '@gltf-transform/extensions';
import { dedup, flatten, join, prune, simplify, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import type { Budget } from './budget.ts';

// Teaches glTF Transform to read a WebP's size. Creating the extension doesn't, and without it
// a WebP texture measures 0 pixels, so every reduced model would seem to fit.
EXTTextureWebP.register();

/** A picture an encoder made, and which kind it is. */
export interface EncodedTexture {
  readonly bytes: Uint8Array;
  readonly mimeType: 'image/webp' | 'image/png';
}

/**
 * Encodes one image no larger than `maxPx` on its longer side: as WebP (bytes alone), or, where
 * WebP can't be made, as whichever kind it says.
 */
export type TextureEncoder = (
  image: Uint8Array,
  mimeType: string,
  maxPx: number,
  size: readonly [number, number],
) => Promise<Uint8Array | EncodedTexture>;

export interface ReduceReport {
  readonly before: Budget;
  readonly after: Budget;
  /** Whether any mesh was simplified. */
  readonly simplified: boolean;
  /** Whether the model now fits its budget. */
  readonly fits: boolean;
}

const TRIANGLES = 4;

export function countTriangles(doc: Document): number {
  let n = 0;
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== TRIANGLES) continue;
      const count = prim.getIndices()?.getCount() ?? prim.getAttribute('POSITION')?.getCount() ?? 0;
      n += Math.floor(count / 3);
    }
  return n;
}

/** The longer side of the largest texture, in pixels; 0 with no textures. */
export function largestTexture(doc: Document): number {
  return Math.max(
    0,
    ...doc
      .getRoot()
      .listTextures()
      .map((t) => Math.max(...(t.getSize() ?? [0, 0]))),
  );
}

/**
 * Removes a mesh placed twice in the same place: two nodes with the same world transform whose
 * meshes have the same primitives (after `dedup`, the same accessors and materials), in any
 * order. Some converted models carry such a copy. It costs triangles, and the sketch renderer
 * sees two coincident surfaces and draws nothing clean. Gives how many it removed.
 */
export function dropDuplicateInstances(doc: Document): number {
  const root = doc.getRoot();
  const accessors = root.listAccessors();
  const materials = root.listMaterials();
  const seen = new Set<string>();
  let dropped = 0;
  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const parts = mesh
      .listPrimitives()
      .map((p) =>
        [
          p.getMode(),
          accessors.indexOf(p.getIndices()!),
          ...p.listSemantics().map((s) => `${s}:${accessors.indexOf(p.getAttribute(s)!)}`),
          materials.indexOf(p.getMaterial()!),
        ].join(','),
      )
      .sort();
    const where = node
      .getWorldMatrix()
      .map((v) => Math.round(v * 1e5) / 1e5)
      .join(',');
    const key = `${where}|${node.getSkin() ? 'skin' : ''}|${parts.join(';')}`;
    if (seen.has(key)) {
      node.setMesh(null);
      dropped++;
    } else seen.add(key);
  }
  return dropped;
}

/**
 * Materials in glTF's older specular-glossiness workflow (`KHR_materials_pbrSpecularGlossiness`,
 * which some scans still use) as ordinary base-colour ones, which every renderer reads, our
 * thumbnails and sketches included: the diffuse picture and colour become the base colour, the
 * surface isn't metal, and its roughness is one less its glossiness. No pixel is touched.
 */
function plainMaterials(doc: Document): void {
  const name = 'KHR_materials_pbrSpecularGlossiness';
  const extension = doc
    .getRoot()
    .listExtensionsUsed()
    .find((e) => e.extensionName === name);
  if (!extension) return;
  for (const material of doc.getRoot().listMaterials()) {
    const sg = material.getExtension<PBRSpecularGlossiness>(name);
    if (!sg) continue;
    material.setBaseColorFactor(sg.getDiffuseFactor());
    const picture = sg.getDiffuseTexture();
    if (picture) {
      material.setBaseColorTexture(picture);
      const from = sg.getDiffuseTextureInfo()!;
      material
        .getBaseColorTextureInfo()!
        .setTexCoord(from.getTexCoord())
        .setWrapS(from.getWrapS())
        .setWrapT(from.getWrapT());
    }
    material.setMetallicFactor(0).setRoughnessFactor(1 - sg.getGlossinessFactor());
    material.setExtension(name, null);
  }
  extension.dispose();
}

/**
 * How much of a model's pieces' borders a piece must share with another for the pieces to be one
 * surface cut into tiles, as scans come: their tiles share 98 to 100% (the museum scans, MV
 * Spartan), where parts made to fit together share less (Robonaut 2, 82%; the spacewalk suit, 56%)
 * and joining them lets the simplifier, measuring against the whole model, wear a thin part away.
 */
const ONE_SURFACE = 0.9;

/**
 * Whether a model's pieces should be joined before simplifying: pieces sharing a material that
 * are one surface cut into tiles (`ONE_SURFACE`), and nothing hanging on its nodes: no skin, no
 * clip, no morph target, and no node kept for a joint (`keepLeaves`). A model with joints but no
 * skin gets them only from its item's `bones`, which sets `keepLeaves` (backstage-sources'
 * `build.ts`); a new way to give such a model joints must set it too, or its nodes are flattened.
 */
function joinable(doc: Document, keepLeaves: boolean): boolean {
  const root = doc.getRoot();
  if (keepLeaves || root.listSkins().length > 0 || root.listAnimations().length > 0) return false;
  const prims = root.listMeshes().flatMap((m) => m.listPrimitives());
  if (prims.some((p) => p.listTargets().length > 0)) return false;
  if (new Set(prims.map((p) => p.getMaterial())).size === prims.length) return false;
  return sharedBorder(doc) >= ONE_SURFACE;
}

/**
 * The share of a model's pieces' border corners (on an edge only one triangle has, matched by
 * place, so a seam in a piece's picture isn't a border) that lie on another piece's border, in
 * the scene. 0 with no borders.
 */
function sharedBorder(doc: Document): number {
  const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
  if (!scene) return 0;
  const { min, max } = getBounds(scene);
  const step = Math.max(Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) * 1e-6, 1e-9);
  // Each corner's place as a number, places within `step` alike.
  const places = new Map<string, number>();
  const placeOf = (x: number, y: number, z: number) => {
    const key = `${Math.round(x / step)},${Math.round(y / step)},${Math.round(z / step)}`;
    let id = places.get(key);
    if (id === undefined) places.set(key, (id = places.size));
    return id;
  };
  const borders: Uint32Array[] = [];
  const v: number[] = [];
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const m = node.getWorldMatrix();
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION');
      if (prim.getMode() !== TRIANGLES || !pos) continue;
      const at = new Uint32Array(pos.getCount());
      for (let i = 0; i < at.length; i++) {
        pos.getElement(i, v);
        const [x, y, z] = v as [number, number, number];
        at[i] = placeOf(
          m[0] * x + m[4] * y + m[8] * z + m[12],
          m[1] * x + m[5] * y + m[9] * z + m[13],
          m[2] * x + m[6] * y + m[10] * z + m[14],
        );
      }
      const index = prim.getIndices()?.getArray() ?? at.map((_, i) => i);
      // Every edge as one number, sorted, so an edge only one triangle has stands alone.
      const edges: number[] = [];
      for (let t = 0; t + 2 < index.length; t += 3)
        for (const [a, b] of [
          [0, 1],
          [1, 2],
          [2, 0],
        ] as const) {
          const p = at[index[t + a]!]!;
          const q = at[index[t + b]!]!;
          if (p !== q) edges.push(Math.min(p, q) * 2 ** 26 + Math.max(p, q));
        }
      const sorted = Float64Array.from(edges).sort();
      const corners = new Set<number>();
      for (let i = 0; i < sorted.length; i++)
        if (sorted[i] !== sorted[i - 1] && sorted[i] !== sorted[i + 1]) {
          corners.add(Math.floor(sorted[i]! / 2 ** 26));
          corners.add(sorted[i]! % 2 ** 26);
        }
      borders.push(Uint32Array.from(corners));
    }
  }
  // How many pieces each border corner is on.
  const pieces = new Map<number, number>();
  for (const corners of borders) for (const c of corners) pieces.set(c, (pieces.get(c) ?? 0) + 1);
  let total = 0;
  let shared = 0;
  for (const corners of borders)
    for (const c of corners) {
      total++;
      if (pieces.get(c)! > 1) shared++;
    }
  return total > 0 ? shared / total : 0;
}

/** How far meshoptimizer may move the surface, as a share of the model's size: gentle first. */
const ERRORS = [0.005, 0.01, 0.02, 0.05, 0.1];

/**
 * The last step, only when the gentle ones stall above `target`: meshoptimizer's attribute-aware
 * simplifier in its Permissive mode, which may collapse edges across a picture's seams, weighing
 * the texture coordinates so the picture still lands where it should. Each primitive takes its
 * share of the target. It keeps a subset of the original corners, as the gentle steps do, so
 * joints and weights carry over. A primitive with no indices, or with positions not stored as
 * plain floats, is left as it is.
 */
function permissive(doc: Document, target: number): void {
  const total = countTriangles(doc);
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) {
      const indices = prim.getIndices()?.getArray();
      const positions = prim.getAttribute('POSITION')?.getArray();
      if (prim.getMode() !== 4 || !indices || !(positions instanceof Float32Array)) continue;
      const want = Math.max(3, Math.floor((indices.length * target) / total / 3) * 3);
      if (indices.length <= want) continue;
      const uv = prim.getAttribute('TEXCOORD_0')?.getArray();
      const triangles = new Uint32Array(indices);
      let kept: Uint32Array = triangles;
      for (const error of [0.02, 0.05, 0.1]) {
        [kept] =
          uv instanceof Float32Array
            ? MeshoptSimplifier.simplifyWithAttributes(
                triangles,
                positions,
                3,
                uv,
                2,
                [1, 1],
                null,
                want,
                error,
                ['Permissive'],
              )
            : MeshoptSimplifier.simplify(triangles, positions, 3, want, error, ['Permissive']);
        if (kept.length <= want) break;
      }
      const old = prim.getIndices()!;
      prim.setIndices(
        doc
          .createAccessor()
          .setType('SCALAR')
          .setArray(new Uint32Array(kept))
          .setBuffer(old.getBuffer()),
      );
    }
}

export async function reduceModel(
  doc: Document,
  budget: Budget,
  options: {
    readonly encodeTexture?: TextureEncoder;
    /**
     * Keep nodes with nothing on them: a joint a model's parts hang from, or one added to it
     * (Styloo's ladybird's head, 20 Nov 2026), which tidying would otherwise remove.
     */
    readonly keepLeaves?: boolean;
  } = {},
): Promise<ReduceReport> {
  const before = { triangles: countTriangles(doc), textureMaxPx: largestTexture(doc) };
  const tidy = () => prune({ keepLeaves: options.keepLeaves ?? false });
  plainMaterials(doc);
  await doc.transform(tidy(), dedup());
  if (dropDuplicateInstances(doc) > 0) await doc.transform(tidy());
  await doc.transform(weld());

  let simplified = false;
  if (countTriangles(doc) > budget.triangles) {
    // A surface split into pieces that share a material (museum scans, the bat star, 3 Dec 2026)
    // is joined into one mesh first. Simplified piece by piece, each piece's border moves on its
    // own and cracks open between them: white specks in a render. Joined, the simplifier keeps the
    // border closed. Only where nothing hangs on the model's nodes, which joining flattens.
    if (joinable(doc, options.keepLeaves ?? false))
      await doc.transform(flatten(), join({ keepNamed: false }), weld());
    await MeshoptSimplifier.ready;
    for (const error of ERRORS) {
      const ratio = budget.triangles / countTriangles(doc);
      await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error }));
      simplified = true;
      if (countTriangles(doc) <= budget.triangles) break;
    }
    // Scans whose pictures are cut into many small pieces stall above the budget, because the
    // gentle steps never collapse an edge along a picture's seam (museum scans, 11 Nov 2026).
    // Aimed a little under, since each primitive's share is rounded.
    if (countTriangles(doc) > budget.triangles) permissive(doc, budget.triangles * 0.98);
    await doc.transform(tidy());
  }

  if (options.encodeTexture) {
    let webp = false;
    for (const texture of doc.getRoot().listTextures()) {
      const image = texture.getImage();
      const size = texture.getSize();
      if (!image || !size) continue;
      const tooBig = Math.max(...size) > budget.textureMaxPx;
      if (!tooBig && texture.getMimeType() === 'image/webp') continue;
      const made = await options.encodeTexture(
        image,
        texture.getMimeType(),
        budget.textureMaxPx,
        size,
      );
      const encoded = made instanceof Uint8Array ? { bytes: made, mimeType: 'image/webp' } : made;
      texture.setImage(encoded.bytes);
      texture.setMimeType(encoded.mimeType);
      if (encoded.mimeType === 'image/webp') webp = true;
    }
    if (webp) doc.createExtension(EXTTextureWebP).setRequired(true);
  }

  const after = { triangles: countTriangles(doc), textureMaxPx: largestTexture(doc) };
  return {
    before,
    after,
    simplified,
    fits: after.triangles <= budget.triangles && after.textureMaxPx <= budget.textureMaxPx,
  };
}
