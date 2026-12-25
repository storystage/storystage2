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

  it('closes both ends of every river bank with earth you can see from outside', async () => {
    for (const made of ['river-bank', 'river-bank-bend-in', 'river-bank-bend-out'] as const) {
      const earth = prims(await make(made)).find((p) => p.getMaterial()!.getName() === 'earth')!;
      const [position, index] = [earth.getAttribute('POSITION')!, earth.getIndices()!];
      const bend = { 'river-bank': 0, 'river-bank-bend-out': 1, 'river-bank-bend-in': -1 }[made];
      for (const side of [-1, 1]) {
        // Out of the end: along the bank, or an eighth of a turn round from its middle.
        const turn = bend === 0 ? 0 : Math.PI / 4;
        const out = [side * Math.cos(turn), -bend * Math.sin(turn)] as const;
        const onEnd = ([x, , z]: number[]) =>
          bend === 0
            ? Math.abs(x! - (side * BANK.length) / 2) < 1e-4
            : Math.abs(Math.atan2(x!, bend * z! + 7.64) - side * turn) < 1e-4;
        let area = 0;
        for (let i = 0; i < index.getCount(); i += 3) {
          const [a, b, c] = [0, 1, 2].map((k) => position.getElement(index.getScalar(i + k), []));
          if (![a, b, c].every((p) => onEnd(p!))) continue;
          const [u, v] = [b, c].map((p) => p!.map((n, k) => n - a![k]!));
          const nx = u![1]! * v![2]! - u![2]! * v![1]!;
          const nz = u![0]! * v![1]! - u![1]! * v![0]!;
          area += (nx * out[0] + nz * out[1]) / 2;
        }
        // About 6 m long and nearly a metre high.
        expect(area, `${made}, end ${side}`).toBeGreaterThan(4);
      }
    }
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
