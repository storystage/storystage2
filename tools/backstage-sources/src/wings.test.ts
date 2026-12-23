import { describe, expect, it } from 'vitest';
import { Document, type Node } from '@gltf-transform/core';
import {
  WING_JOINTS,
  WINGS_BEHIND,
  WINGS_WHITE,
  makeWings,
  placeOnBack,
  wingsProblem,
  wornJoints,
} from './wings.ts';
import { mapSkeleton } from '@storystage/backstage';
import { renameBones } from './build.ts';

/**
 * A pair like Sorfo's: the upper wings in one mesh across the middle, under a moved, scaled node,
 * and a lower wing on each side as meshes of their own. Each wing is one triangle.
 */
function pair() {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const material = doc.createMaterial('wing').setBaseColorFactor([0.05, 0.04, 0.06, 1]);
  const prim = (positions: number[], normals?: number[]) => {
    const p = doc
      .createPrimitive()
      .setMaterial(material)
      .setAttribute(
        'POSITION',
        doc
          .createAccessor()
          .setType('VEC3')
          .setArray(new Float32Array(positions))
          .setBuffer(buffer),
      );
    if (normals)
      p.setAttribute(
        'NORMAL',
        doc.createAccessor().setType('VEC3').setArray(new Float32Array(normals)).setBuffer(buffer),
      );
    return p;
  };
  const back = [0, 0, -1, 0, 0, -1, 0, 0, -1];
  // Upper: one triangle each side of x = 0, in the node's frame (moved +1 in y, scaled by 2).
  const upper = doc
    .createNode('upper')
    .setTranslation([0, 1, 0])
    .setScale([2, 2, 2])
    .setMesh(
      doc
        .createMesh()
        .addPrimitive(
          prim([0.1, 0, 0, 1, 0, 0, 1, 1, 0, -0.1, 0, 0, -1, 1, 0, -1, 0, 0], [...back, ...back]),
        ),
    );
  const lowL = doc
    .createNode('lowL')
    .setMesh(doc.createMesh().addPrimitive(prim([0.2, 1, 0, 1, 0, 0, 0.5, -0.5, 0])));
  const lowR = doc
    .createNode('lowR')
    .setMesh(doc.createMesh().addPrimitive(prim([-0.2, 1, 0, -1, 0, 0, -0.5, -0.5, 0])));
  const wrapper = doc.createNode('Sketchfab_model');
  wrapper.addChild(upper).addChild(lowL).addChild(lowR);
  doc.createScene().addChild(wrapper);
  return { doc, material };
}

const named = (doc: Document, name: string): Node =>
  doc
    .getRoot()
    .listNodes()
    .find((n) => n.getName() === name)!;

const worldPositions = (node: Node): number[] => {
  const m = node.getWorldMatrix();
  const out: number[] = [];
  for (const p of node.getMesh()!.listPrimitives()) {
    const a = p.getAttribute('POSITION')!;
    for (let i = 0; i < a.getCount(); i++) {
      const [x, y, z] = a.getElement(i, [0, 0, 0]) as [number, number, number];
      out.push(
        ...[
          m[0] * x + m[4] * y + m[8] * z + m[12],
          m[1] * x + m[5] * y + m[9] * z + m[13],
          m[2] * x + m[6] * y + m[10] * z + m[14],
        ].map((v) => Math.round(v * 1e6) / 1e6 + 0),
      );
    }
  }
  return out;
};

describe('wingsProblem', () => {
  it('takes a join, and lower meshes and white if given', () => {
    expect(wingsProblem({ join: [0, 1, 0] })).toBeNull();
    expect(wingsProblem({ join: [0, 1, 0], lower: ['a', 'b'], white: true })).toBeNull();
    expect(wingsProblem({ join: [0, 1] })).toMatch(/join must be three numbers/);
    expect(wingsProblem({ join: [0, 1, 0], lower: [] })).toMatch(/lower must be a list/);
    expect(wingsProblem({ join: [0, 1, 0], white: 'yes' })).toMatch(/white must be/);
    expect(wingsProblem({ join: [0, 1, 0], beat: true })).toMatch(/only join, lower and white/);
  });
});

describe('makeWings (owner, 22 Dec 2026; S3’s design)', () => {
  it('cuts the pair at the join and hangs each half on its joint, keeping every point in place', () => {
    const { doc } = pair();
    makeWings(doc, { join: [0, 1, 0], lower: ['lowL', 'lowR'] });
    const base = named(doc, WING_JOINTS.base);
    expect(doc.getRoot().listScenes()[0]!.listChildren()).toEqual([base]);
    expect(base.getTranslation()).toEqual([0, 1, 0]);
    const upperL = named(doc, WING_JOINTS.upper.L);
    const upperR = named(doc, WING_JOINTS.upper.R);
    const lowerL = named(doc, WING_JOINTS.lower.L);
    const lowerR = named(doc, WING_JOINTS.lower.R);
    expect(upperL.getParentNode()).toBe(base);
    expect(lowerL.getParentNode()).toBe(upperL);
    expect(lowerR.getParentNode()).toBe(upperR);
    // Left is +X: the upper triangle at x 0.2..2 (scaled by 2) hangs on the left shoulder.
    expect(worldPositions(upperL.listChildren()[0]!)).toEqual([0.2, 1, 0, 2, 1, 0, 2, 3, 0]);
    expect(worldPositions(upperR.listChildren()[0]!)).toEqual([-0.2, 1, 0, -2, 3, 0, -2, 1, 0]);
    expect(worldPositions(lowerL.listChildren()[0]!)).toEqual([0.2, 1, 0, 1, 0, 0, 0.5, -0.5, 0]);
    // The old nodes are gone.
    expect(
      doc
        .getRoot()
        .listNodes()
        .map((n) => n.getName()),
    ).not.toContain('Sketchfab_model');
  });

  it('sets each shoulder where its own wing begins, so the stage can tell the sides apart', () => {
    const { doc } = pair();
    makeWings(doc, { join: [0, 1, 0], lower: ['lowL', 'lowR'] });
    // The upper triangles start 0.2 out from the join (0.1, scaled by 2).
    expect(named(doc, WING_JOINTS.upper.L).getTranslation()[0]).toBeCloseTo(0.2, 6);
    expect(named(doc, WING_JOINTS.upper.R).getTranslation()[0]).toBeCloseTo(-0.2, 6);
    // Where a wing touches the join, its shoulder is still out on its own side.
    const touching = pair().doc;
    makeWings(touching, { join: [0.2, 1, 0], lower: ['lowL', 'lowR'] });
    expect(named(touching, WING_JOINTS.upper.L).getTranslation()[0]).toBeCloseTo(0.018, 6);
  });

  it('is taken on its wing joints, with no head', () => {
    const names = ['spineBase', 'leftWingShoulder', 'rightWingShoulder'];
    const mapping = mapSkeleton(names, 'flyer');
    expect(mapping.status).toBe('prop-only');
    expect([...wornJoints(mapping)!].sort()).toEqual([...names].sort());
    expect(wornJoints(mapSkeleton(['spineBase', 'leftWingShoulder'], 'flyer'))).toBeNull();
    expect(wornJoints(null)).toBeNull();
  });

  it('turns normals with their mesh, and keeps them one long', () => {
    const { doc } = pair();
    makeWings(doc, { join: [0, 1, 0], lower: ['lowL', 'lowR'] });
    const n = named(doc, WING_JOINTS.upper.L).listChildren()[0]!.getMesh()!.listPrimitives()[0]!;
    expect(Array.from(n.getAttribute('NORMAL')!.getArray()!)).toEqual([
      0, 0, -1, 0, 0, -1, 0, 0, -1,
    ]);
  });

  it('paints a dark pair near-white for paint to show, when asked', () => {
    const { doc, material } = pair();
    makeWings(doc, { join: [0, 1, 0], white: true });
    expect(material.getBaseColorFactor()).toEqual([...WINGS_WHITE, 1]);
    // With no lower list, everything is the upper pair.
    expect(named(doc, WING_JOINTS.lower.L)).toBeUndefined();
  });

  it('refuses a join with no wing on one side, and a lower mesh it can’t find', () => {
    expect(() => makeWings(pair().doc, { join: [5, 1, 0] })).toThrow(/upper wing on each side/);
    expect(() => makeWings(pair().doc, { join: [0, 1, 0], lower: ['nope'] })).toThrow(/"nope"/);
  });

  it('places the join behind the origin, at its height, wherever turning and scaling left it', () => {
    const { doc } = pair();
    makeWings(doc, { join: [0, 1, 0] });
    expect(placeOnBack(doc)).toEqual([-0, -1, -WINGS_BEHIND - 0]);
  });

  it('finds the join by the name the list’s bones gave it, as the build renames it first', () => {
    const { doc } = pair();
    makeWings(doc, { join: [0, 1, 0] });
    const bones = { [WING_JOINTS.base]: 'spineBase', [WING_JOINTS.upper.L]: 'leftWingShoulder' };
    renameBones(doc, bones);
    expect(placeOnBack(doc, bones)).toEqual([-0, -1, -WINGS_BEHIND - 0]);
    expect(() => placeOnBack(doc)).toThrow(/0 nodes called "wing_base"/);
  });
});
