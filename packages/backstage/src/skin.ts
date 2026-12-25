/**
 * Two repairs to the skeletons of Alice's models (25 Dec 2026, when the owner asked whether every one
 * works), used by the shipped build and by the import alike.
 *
 * 1. **Weights that add up to 1** (`settleWeights`). glTF asks for it, and Alice's exporter doesn't
 *    always do it. Babylon.js then draws a point in the right place, but lights it as if it were
 *    nearer the world's middle, or further from it.
 * 2. **Joints that move no skin themselves** (`aliceJoints`, `losesJoint`). A ghost under a sheet has
 *    feet that nothing is fixed to, and the Alien Robot's head only carries its eyes. Alice gives
 *    them all the same, and StoryStage needs them to know the model can walk.
 */
import type { Document, Node, Primitive } from '@gltf-transform/core';
import type { Skeleton } from './joints.ts';
import { mapSkeleton } from './skeleton-map.ts';

/** The most joints one point can follow: Babylon.js reads two sets of four. */
const MOST = 8;

/** How far from 1 a point's weights may add up to, for whole numbers rounded to 8 bits. */
const SLACK = 0.01;

const sets = (prim: Primitive, kind: 'JOINTS' | 'WEIGHTS') => {
  const out = [];
  for (let n = 0; ; n++) {
    const a = prim.getAttribute(`${kind}_${n}`);
    if (!a) return out;
    out.push(a);
  }
};

/**
 * Makes every point's weights add up to 1, keeping its eight strongest joints if it has more. A
 * primitive whose weights are right already isn't touched. Returns how many were changed.
 */
export function settleWeights(doc: Document): number {
  let changed = 0;
  const seen = new Set<Primitive>();
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) {
      if (seen.has(prim)) continue;
      seen.add(prim);
      const weights = sets(prim, 'WEIGHTS');
      const joints = sets(prim, 'JOINTS');
      if (weights.length === 0 || weights.length !== joints.length) continue;
      const count = weights[0]!.getCount();
      const points = Array.from({ length: count }, (_, i) =>
        weights
          .flatMap((w, s) => {
            const share = w.getElement(i, []);
            const joint = joints[s]!.getElement(i, []);
            return share.map((weight, k) => ({ weight, joint: joint[k]! }));
          })
          .filter((p) => p.weight > 0 && Number.isFinite(p.weight)),
      );
      const total = (p: (typeof points)[number]) => p.reduce((sum, x) => sum + x.weight, 0);
      const sound = weights.every((w) => w.getArray()?.every(Number.isFinite) ?? true);
      if (
        sound &&
        weights.length * 4 <= MOST &&
        points.every((p) => p.length === 0 || Math.abs(total(p) - 1) <= SLACK)
      )
        continue;
      const kept = points.map((p) => p.sort((a, b) => b.weight - a.weight).slice(0, MOST));
      const needed = kept.reduce((most, p) => Math.max(most, Math.ceil(p.length / 4)), 1);
      const sums = kept.map(total);
      weights.forEach((old, s) => {
        if (s >= needed) {
          prim.setAttribute(`WEIGHTS_${s}`, null).setAttribute(`JOINTS_${s}`, null);
          return;
        }
        const w = new Float32Array(count * 4);
        const j = new Uint16Array(count * 4);
        kept.forEach((p, i) => {
          for (let k = 0; k < 4; k++) {
            const x = p[s * 4 + k];
            if (!x) continue;
            w[i * 4 + k] = x.weight / sums[i]!;
            j[i * 4 + k] = x.joint;
          }
        });
        const accessor = (array: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer>) =>
          doc.createAccessor().setType('VEC4').setArray(array).setBuffer(old.getBuffer());
        prim.setAttribute(`WEIGHTS_${s}`, accessor(w)).setAttribute(`JOINTS_${s}`, accessor(j));
      });
      changed++;
    }
  return changed;
}

const names = (nodes: readonly Node[]) => [...new Set(nodes.map((n) => n.getName()))];

/** The nodes that move the skin: a skin's joints, and every node one hangs from. */
function moving(doc: Document): Node[] {
  const all = doc.getRoot().listNodes();
  const above = new Map<Node, Node>();
  for (const node of all) for (const child of node.listChildren()) above.set(child, node);
  const moves = new Set<Node>();
  for (const skin of doc.getRoot().listSkins())
    for (const joint of skin.listJoints())
      for (let on: Node | undefined = joint; on && !moves.has(on); on = above.get(on))
        moves.add(on);
  return all.filter((node) => moves.has(node));
}

/**
 * Whether tidying a model of Alice's would take a joint its class needs, as nothing is fixed to the
 * joint. Keep every node of one that would (`reduceModel`'s `keepLeaves`).
 */
export function losesJoint(doc: Document, skeleton: Skeleton): boolean {
  const all = mapSkeleton(names(doc.getRoot().listNodes()), skeleton);
  return (
    all.convention === 'alice' &&
    all.status === 'mapped' &&
    mapSkeleton(names(moving(doc)), skeleton).status === 'prop-only'
  );
}

/**
 * The joints a model of Alice's has beyond those its skin names: every one that moves part of it by
 * what hangs from it, and any its class needs. None for a model named any other way.
 */
export function aliceJoints(
  doc: Document,
  skinned: readonly string[],
  skeleton: Skeleton,
): string[] {
  const all = mapSkeleton(names(doc.getRoot().listNodes()), skeleton);
  if (all.convention !== 'alice') return [];
  const moves = new Set(names(moving(doc)));
  const without = mapSkeleton([...new Set([...skinned, ...moves])], skeleton).missingRequired;
  const needed = new Set(without.map((id) => all.bones[id]));
  return Object.values(all.bones).filter(
    (bone) => !skinned.includes(bone) && (moves.has(bone) || needed.has(bone)),
  );
}
