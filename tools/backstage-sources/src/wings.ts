/**
 * Worn wings: a downloaded pair of wings made into a Flyer a person can wear (`wings` in a source
 * list; the owner's choice of 22 Dec 2026, S3's design of the same day). The maker's meshes, often
 * both wings in one, are cut down the middle at the place the pair meets, and each half hangs on its
 * own joint, so the stage's spread, fold and wing beat move it:
 *
 * - `wing_base`, at the join, is the root (`spineBase` in the list's `bones`);
 * - `wing_upper.L` and `wing_upper.R` carry the upper pair (`leftWingShoulder`, `rightWingShoulder`),
 *   each where its own wing begins, out from the join: the stage tells which way a wing reaches,
 *   and so which way it beats, by the side its shoulder is on;
 * - `wing_lower.L` and `wing_lower.R`, children of the upper joints and left out of `bones`, carry
 *   a lower pair, which moves with the upper as a butterfly's hind wings do.
 *
 * No skin: each part is a mesh under its joint, which the stage moves as it moves Styloo's ladybird's
 * wing cases. Left is +X, as the model faces +Z. `white` repaints every surface near-white, so a
 * learner's paint, which multiplies, shows in any colour.
 *
 * The build then puts the join `WINGS_BEHIND` metres behind the model's origin and at its height,
 * not on the ground: "move to" a person's `spineUpper`, inside the chest, sets the wings on the
 * back, and "ride on" keeps them there (S3).
 *
 * A pair has no head, which a Flyer needs to count as mapped, so `wornJoints` takes it on its wing
 * joints alone; a head joint with nothing on it would show in a learner's joint menus.
 */
import type { Document, Material, Node, Primitive } from '@gltf-transform/core';
import type { SkeletonMapping } from '@storystage/backstage';
import type { JointName } from '@storystage/story-api';

export interface Wings {
  /** Where the pair meets, in the model's frame as fetched. */
  readonly join: readonly [number, number, number];
  /** The maker's mesh nodes that are the lower pair, by name; every other mesh is the upper. */
  readonly lower?: readonly string[];
  /** Repaint near-white, for paint to show (a dark pair). */
  readonly white?: boolean;
}

/** How far behind the wearer's `spineUpper` the join sits: half a chest, measured on Backstage's people. */
export const WINGS_BEHIND = 0.1;

/** The near-white of `white`: paint multiplies it, so it keeps a hint of shade. */
export const WINGS_WHITE = [0.92, 0.92, 0.92] as const;

/** A shoulder is at least this much of its wing's reach out from the join, so it has a side. */
const SHOULDER_OUT = 0.01;

export const WING_JOINTS = {
  base: 'wing_base',
  upper: { L: 'wing_upper.L', R: 'wing_upper.R' },
  lower: { L: 'wing_lower.L', R: 'wing_lower.R' },
} as const;

/** What's wrong with a `wings` setting, or null. */
export function wingsProblem(v: unknown): string | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v))
    return 'wings must be { join, lower?, white? }.';
  const { join, lower, white, ...rest } = v as Record<string, unknown>;
  if (Object.keys(rest).length) return 'wings has only join, lower and white.';
  if (
    !Array.isArray(join) ||
    join.length !== 3 ||
    !join.every((x) => typeof x === 'number' && Number.isFinite(x))
  )
    return "wings.join must be three numbers: where the pair meets, in the model's frame.";
  if (
    lower !== undefined &&
    (!Array.isArray(lower) ||
      lower.length === 0 ||
      !lower.every((x) => typeof x === 'string' && x.trim() !== ''))
  )
    return 'wings.lower must be a list of mesh node names, or left out.';
  if (white !== undefined && typeof white !== 'boolean')
    return 'wings.white must be true or false.';
  return null;
}

/** A worn pair's joints for the manifest: those it has, once both shoulders are found; else null. */
export function wornJoints(mapping: SkeletonMapping | null): JointName[] | null {
  if (!mapping?.bones.leftWingShoulder || !mapping.bones.rightWingShoulder) return null;
  return Object.keys(mapping.bones) as JointName[];
}

type Side = 'L' | 'R';

/** Cuts the model's meshes at the join and hangs each half on its joint (see above). */
export function makeWings(doc: Document, wings: Wings): void {
  const root = doc.getRoot();
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  if (!scene) throw new Error('wings: the model has no scene.');
  const [jx, jy, jz] = wings.join;
  const lowerNames = new Set(wings.lower ?? []);
  const meshNodes: Node[] = [];
  scene.traverse((n) => {
    if (n.getMesh()) meshNodes.push(n);
  });
  if (meshNodes.length === 0) throw new Error('wings: the model has no meshes.');
  if (root.listSkins().length) throw new Error('wings: the model is skinned already.');
  for (const name of lowerNames)
    if (!meshNodes.some((n) => n.getName() === name))
      throw new Error(`wings: no mesh node called "${name}" for the lower pair.`);

  // Each part's triangles, in the model's frame less the join, by side and pair.
  const parts = new Map<string, Primitive[]>();
  for (const node of meshNodes) {
    const pair = lowerNames.has(node.getName()) ? 'lower' : 'upper';
    const m = node.getWorldMatrix();
    for (const prim of node.getMesh()!.listPrimitives()) {
      for (const side of ['L', 'R'] as const) {
        const cut = halfOf(doc, prim, m, [jx, jy, jz], side);
        if (!cut) continue;
        const key = `${pair}.${side}`;
        parts.set(key, [...(parts.get(key) ?? []), cut]);
      }
    }
  }
  if (!parts.has('upper.L') || !parts.has('upper.R'))
    throw new Error('wings: the join must have an upper wing on each side.');

  if (wings.white) for (const material of root.listMaterials()) paintWhite(material);

  // The old nodes go; the new ones hang from the join.
  for (const child of scene.listChildren()) scene.removeChild(child);
  for (const node of root.listNodes()) node.dispose();
  for (const mesh of root.listMeshes()) mesh.dispose();

  const base = doc.createNode(WING_JOINTS.base).setTranslation([jx, jy, jz]);
  scene.addChild(base);
  for (const side of ['L', 'R'] as const) {
    const upperParts = parts.get(`upper.${side}`)!;
    const out = shoulderAt(upperParts, side);
    const upper = doc.createNode(WING_JOINTS.upper[side]).setTranslation([out, 0, 0]);
    base.addChild(upper);
    upper.addChild(partNode(doc, `wing upper ${side}`, upperParts, out));
    const lowerParts = parts.get(`lower.${side}`);
    if (lowerParts) {
      const lower = doc.createNode(WING_JOINTS.lower[side]);
      upper.addChild(lower);
      lower.addChild(partNode(doc, `wing lower ${side}`, lowerParts, out));
    }
  }
}

/** Where a side's shoulder is, across from the join: the inner edge of its upper wing. */
function shoulderAt(prims: readonly Primitive[], side: Side): number {
  let inner = Infinity;
  let outer = 0;
  for (const p of prims) {
    const positions = p.getAttribute('POSITION')!.getArray()!;
    for (let i = 0; i < positions.length; i += 3) {
      const across = side === 'L' ? positions[i]! : -positions[i]!;
      inner = Math.min(inner, across);
      outer = Math.max(outer, across);
    }
  }
  const out = Math.max(inner, outer * SHOULDER_OUT);
  return side === 'L' ? out : -out;
}

/** A part's mesh, its points less the join, set back by its shoulder's place so nothing moves. */
function partNode(doc: Document, name: string, prims: Primitive[], shoulder: number): Node {
  const mesh = doc.createMesh(name);
  for (const p of prims) mesh.addPrimitive(p);
  return doc.createNode(name).setTranslation([-shoulder, 0, 0]).setMesh(mesh);
}

function paintWhite(material: Material): void {
  const alpha = material.getBaseColorFactor()[3] ?? 1;
  material.setBaseColorFactor([...WINGS_WHITE, alpha]);
  material.setBaseColorTexture(null);
}

/**
 * The triangles of `prim` whose middle is on `side` of the join (L: x above it, as left is +X),
 * moved into the model's frame by `m` and then less the join; null if none are.
 */
function halfOf(
  doc: Document,
  prim: Primitive,
  m: readonly number[],
  join: readonly [number, number, number],
  side: Side,
): Primitive | null {
  const pos = prim.getAttribute('POSITION');
  if (!pos || prim.getMode() !== 4) return null;
  const count = pos.getCount();
  const idx = prim.getIndices();
  const index = (i: number) => (idx ? idx.getScalar(i) : i);
  const tris = idx ? idx.getCount() / 3 : count / 3;

  const world = new Float32Array(count * 3);
  const v: number[] = [];
  for (let i = 0; i < count; i++) {
    pos.getElement(i, v);
    const [x, y, z] = v as [number, number, number];
    world[i * 3] = m[0]! * x + m[4]! * y + m[8]! * z + m[12]! - join[0];
    world[i * 3 + 1] = m[1]! * x + m[5]! * y + m[9]! * z + m[13]! - join[1];
    world[i * 3 + 2] = m[2]! * x + m[6]! * y + m[10]! * z + m[14]! - join[2];
  }
  const kept: number[] = [];
  for (let t = 0; t < tris; t++) {
    const a = index(t * 3);
    const b = index(t * 3 + 1);
    const c = index(t * 3 + 2);
    const mid = world[a * 3]! + world[b * 3]! + world[c * 3]!;
    if (side === 'L' ? mid > 0 : mid <= 0) kept.push(a, b, c);
  }
  if (kept.length === 0) return null;

  // The vertices the kept triangles use, in order, and their new numbers.
  const used = new Map<number, number>();
  for (const i of kept) if (!used.has(i)) used.set(i, used.size);
  const order = [...used.keys()];
  const out = doc.createPrimitive().setMaterial(prim.getMaterial()).setMode(4);
  for (const semantic of prim.listSemantics()) {
    // Tangents and skin data aren't kept: a worn pair is panels with no skin.
    if (/^(TANGENT|JOINTS_|WEIGHTS_)/.test(semantic)) continue;
    const src = prim.getAttribute(semantic)!;
    const size = src.getElementSize();
    const array = new Float32Array(order.length * size);
    const e: number[] = [];
    order.forEach((from, to) => {
      if (semantic === 'POSITION') array.set(world.subarray(from * 3, from * 3 + 3), to * 3);
      else {
        src.getElement(from, e);
        if (semantic === 'NORMAL') {
          const n = turnNormal(m, e as [number, number, number]);
          const l = Math.hypot(...n) || 1;
          array.set(
            n.map((c) => c / l),
            to * 3,
          );
        } else array.set(e.slice(0, size), to * size);
      }
    });
    out.setAttribute(
      semantic,
      doc.createAccessor().setType(src.getType()).setArray(array).setBuffer(src.getBuffer()),
    );
  }
  const indices = new Uint32Array(kept.map((i) => used.get(i)!));
  out.setIndices(
    doc.createAccessor().setType('SCALAR').setArray(indices).setBuffer(pos.getBuffer()),
  );
  return out;
}

/**
 * Turns a normal by `m` (column-major 4×4): by the inverse transpose of its upper 3×3, which is
 * its cofactor matrix over its determinant; the sign doesn't matter, as the result is normalised
 * after, but a mirroring matrix flips it, so the determinant's sign is kept.
 */
function turnNormal(m: readonly number[], n: readonly [number, number, number]): number[] {
  // a(r, c): row r, column c of the 3×3.
  const a = (r: number, c: number) => m[c * 4 + r]!;
  const cof = (r: number, c: number) => {
    const rows = [0, 1, 2].filter((x) => x !== r);
    const cols = [0, 1, 2].filter((x) => x !== c);
    const minor =
      a(rows[0]!, cols[0]!) * a(rows[1]!, cols[1]!) - a(rows[0]!, cols[1]!) * a(rows[1]!, cols[0]!);
    return (r + c) % 2 === 0 ? minor : -minor;
  };
  const det = a(0, 0) * cof(0, 0) + a(0, 1) * cof(0, 1) + a(0, 2) * cof(0, 2);
  const sign = det < 0 ? -1 : 1;
  return [0, 1, 2].map((r) => sign * (cof(r, 0) * n[0] + cof(r, 1) * n[1] + cof(r, 2) * n[2]));
}

/**
 * Puts a worn pair's join `WINGS_BEHIND` metres behind the origin, at its height, after the build has
 * turned and scaled it (see above); in place of standing it on the ground.
 */
export function placeOnBack(
  doc: Document,
  bones?: Readonly<Record<string, string>>,
): [number, number, number] {
  // The list's `bones` rename the join (to `spineBase`) before the build places it.
  const name = bones?.[WING_JOINTS.base] ?? WING_JOINTS.base;
  const found = doc
    .getRoot()
    .listNodes()
    .filter((n) => n.getName() === name);
  if (found.length !== 1)
    throw new Error(`wings: ${found.length} nodes called "${name}" to place, not one.`);
  const base = found[0]!;
  const w = base.getWorldMatrix();
  return [-w[12]!, -w[13]!, -WINGS_BEHIND - w[14]!];
}
