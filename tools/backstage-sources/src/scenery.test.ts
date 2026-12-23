import { describe, expect, it } from 'vitest';
import { getBounds, WebIO, type Document } from '@gltf-transform/core';
import { budgetFor } from '@storystage/backstage';
import sharp from 'sharp';
import {
  BANK,
  makeScenery,
  oneColour,
  SCENERY,
  SCENERY_PICTURES,
  type Scenery,
} from './scenery.ts';

const flat = async (r: number, g: number, b: number) =>
  new Uint8Array(
    await sharp({ create: { width: 8, height: 8, channels: 3, background: { r, g, b } } })
      .png()
      .toBuffer(),
  );
const pictures = { grass: await flat(60, 120, 40), earth: await flat(90, 60, 40) };
const make = (made: Scenery) => makeScenery(made, made, SCENERY_PICTURES[made] ? pictures : {});
const prims = (doc: Document) =>
  doc
    .getRoot()
    .listMeshes()
    .flatMap((m) => m.listPrimitives());

/** Its points on the ground plan and up, as a set of rounded places. */
const points = (doc: Document) =>
  prims(doc).flatMap((p) => {
    const a = p.getAttribute('POSITION')!;
    return Array.from({ length: a.getCount() }, (_, i) => a.getElement(i, []));
  });

describe('scenery the build makes itself (owner, 23 Dec 2026)', () => {
  it.each(SCENERY)(
    '%s stands on the ground, within its budget, and is the same each time',
    async (made) => {
      const doc = await make(made);
      const { min, max } = getBounds(doc.getRoot().listScenes()[0]!);
      expect(Math.abs(min[1]!)).toBeLessThan(0.02);
      expect(max[1]!).toBeGreaterThan(0.02);
      const triangles = prims(doc).reduce((n, p) => n + p.getIndices()!.getCount() / 3, 0);
      const section = made.startsWith('river') ? 'set' : 'props';
      expect(triangles).toBeLessThanOrEqual(budgetFor({ section }).triangles);
      for (const p of prims(doc))
        for (const name of p.listSemantics())
          expect(p.getAttribute(name)!.getArray()!.every(Number.isFinite)).toBe(true);
      const io = new WebIO();
      // Compared as bytes: the test runner's own comparison of two whole models takes minutes.
      const [first, second] = [await io.writeBinary(doc), await io.writeBinary(await make(made))];
      expect(Buffer.compare(first, second)).toBe(0);
    },
  );

  it('ends every river bank the same way, so any piece joins any other', async () => {
    /** An end's points: how far behind the water's edge line, and how high. */
    const end = async (made: Scenery, side: -1 | 1) => {
      const bend = { 'river-bank': 0, 'river-bank-bend-out': 1, 'river-bank-bend-in': -1 }[
        made as string
      ]!;
      const all = points(await make(made));
      const radius = 7.64;
      return all
        .flatMap(([x, y, z]) => {
          if (bend === 0) return Math.abs(x! - (side * BANK.length) / 2) < 1e-4 ? [[-z!, y!]] : [];
          // Its ends lie an eighth of a turn round from its middle.
          const [px, pz] = [x!, bend * z! + radius];
          const back = Math.hypot(px, pz);
          return Math.abs(Math.atan2(px, pz) - (side * Math.PI) / 4) < 1e-4
            ? [[bend * (radius - back), y!]]
            : [];
        })
        .map((p) => p.map((v) => (Math.round(v * 1000) / 1000 || 0).toFixed(3)).join())
        .sort();
    };
    const first = await end('river-bank', -1);
    expect(first.length).toBeGreaterThan(15);
    for (const made of ['river-bank', 'river-bank-bend-in', 'river-bank-bend-out'] as const)
      for (const side of [-1, 1] as const) expect(await end(made, side)).toEqual(first);
  });

  it('needs a bank’s pictures', async () => {
    await expect(
      makeScenery('river-bank', 'River bank', { grass: pictures.grass }),
    ).rejects.toThrow('River bank: river-bank needs a picture of earth.');
  });

  it('paints a whole model one matt colour', async () => {
    const doc = await make('river-bank');
    oneColour(doc, 'ffffff');
    for (const m of doc.getRoot().listMaterials()) {
      expect(m.getBaseColorTexture()).toBeNull();
      expect(m.getBaseColorFactor()).toEqual([1, 1, 1, 1]);
      expect(m.getMetallicFactor()).toBe(0);
    }
  });
});
