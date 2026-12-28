import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { Document, WebIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { ITEM_BUDGETS, validateManifest } from '@storystage/backstage';
import { meshFromDocument } from '@storystage/sketches';
import {
  buildSources,
  groundShift,
  scaleToHeight,
  standOnGround,
  stripExtras,
  turnModel,
} from './build.ts';
import { sharpEncoder } from './sharp-encoder.ts';
import type { Fetcher } from './fetch.ts';

const COMMIT = 'b'.repeat(40);
const URL_ = `https://raw.githubusercontent.com/pack/props/${COMMIT}/rock.glb`;

/** A textured sphere of 40,000 triangles with a 2048-pixel picture: far over a prop's budget. */
async function heavyRock(): Promise<Uint8Array> {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const [rings, segments] = [100, 200];
  const positions: number[] = [];
  const uvs: number[] = [];
  for (let r = 0; r <= rings; r++)
    for (let s = 0; s <= segments; s++) {
      const phi = (Math.PI * r) / rings;
      const theta = (2 * Math.PI * s) / segments;
      positions.push(
        Math.sin(phi) * Math.cos(theta),
        Math.cos(phi) + 1,
        Math.sin(phi) * Math.sin(theta),
      );
      uvs.push(s / segments, r / rings);
    }
  const indices: number[] = [];
  const at = (r: number, s: number) => r * (segments + 1) + s;
  for (let r = 0; r < rings; r++)
    for (let s = 0; s < segments; s++)
      indices.push(
        at(r, s),
        at(r + 1, s),
        at(r, s + 1),
        at(r, s + 1),
        at(r + 1, s),
        at(r + 1, s + 1),
      );
  // A picture with real variation in it: a texture of one solid colour is rightly replaced by a
  // plain colour on the material when the model is cleaned up.
  const side = 2048;
  const pixels = new Uint8Array(side * side * 3);
  for (let i = 0; i < pixels.length; i++) pixels[i] = (i * 7919) % 251;
  const picture = await sharp(pixels, { raw: { width: side, height: side, channels: 3 } })
    .png()
    .toBuffer();
  const texture = doc
    .createTexture('rock')
    .setImage(new Uint8Array(picture))
    .setMimeType('image/png');
  const prim = doc
    .createPrimitive()
    .setAttribute(
      'POSITION',
      doc.createAccessor().setType('VEC3').setArray(new Float32Array(positions)).setBuffer(buffer),
    )
    .setAttribute(
      'TEXCOORD_0',
      doc.createAccessor().setType('VEC2').setArray(new Float32Array(uvs)).setBuffer(buffer),
    )
    .setIndices(
      doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(indices)).setBuffer(buffer),
    )
    .setMaterial(doc.createMaterial('rock').setBaseColorTexture(texture));
  const node = doc.createNode('rock').setMesh(doc.createMesh('rock').addPrimitive(prim));
  doc.getRoot().setDefaultScene(doc.createScene().addChild(node));
  return new WebIO().writeBinary(doc);
}

let dir: string;
let rock: Uint8Array;
const fetcher: Fetcher = async (url) => {
  if (url !== URL_) throw new Error(`404 ${url}`);
  return rock;
};

beforeAll(async () => {
  rock = await heavyRock();
  dir = await mkdtemp(join(tmpdir(), 'backstage-reduce-'));
  await mkdir(join(dir, 'sources'));
  await writeFile(
    join(dir, 'sources/props.json'),
    JSON.stringify({
      source: 'pack',
      items: [
        {
          id: 'pack/Prop/rock',
          displayName: 'Rock',
          class: 'Prop',
          section: 'props',
          themes: ['outdoors'],
          licence: 'CC0-1.0',
          credit: 'Rock by a tester (CC0)',
          page: 'https://github.com/pack/props',
          // The rock is 2 m tall as made; its real height is 1.5 m.
          height: 1.5,
          fetch: { github: 'pack/props', commit: COMMIT, path: 'rock.glb' },
        },
      ],
    }),
  );
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('reduceModel with real pictures', () => {
  it('turns a texture of one solid colour into a plain colour on the material', async () => {
    const doc = new Document();
    const buffer = doc.createBuffer();
    const solid = await sharp({
      create: { width: 512, height: 512, channels: 3, background: { r: 255, g: 0, b: 0 } },
    })
      .png()
      .toBuffer();
    const texture = doc
      .createTexture('red')
      .setImage(new Uint8Array(solid))
      .setMimeType('image/png');
    const material = doc.createMaterial('red').setBaseColorTexture(texture);
    const prim = doc
      .createPrimitive()
      .setAttribute(
        'POSITION',
        doc
          .createAccessor()
          .setType('VEC3')
          .setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]))
          .setBuffer(buffer),
      )
      .setMaterial(material);
    const node = doc.createNode('n').setMesh(doc.createMesh('m').addPrimitive(prim));
    doc.getRoot().setDefaultScene(doc.createScene().addChild(node));
    const { reduceModel } = await import('@storystage/backstage/optimize');
    const report = await reduceModel(doc, ITEM_BUDGETS.props, { encodeTexture: sharpEncoder });
    expect(doc.getRoot().listTextures()).toHaveLength(0);
    expect(material.getBaseColorFactor().slice(0, 3)).toEqual([1, 0, 0]);
    expect(report.after.textureMaxPx).toBe(0);
  });
});

describe('turnModel', () => {
  it('turns a model about X first, then Y, under one root node', () => {
    const doc = new Document();
    const scene = doc.createScene();
    doc.getRoot().setDefaultScene(scene);
    // A point in front of the model, at +Z.
    const point = doc.createNode('point').setTranslation([0, 0, 1]);
    scene.addChild(point);
    turnModel(doc, { y: 180 });
    expect(point.getWorldTranslation().map((v) => Math.round(v * 1e6) / 1e6 + 0)).toEqual([
      0, 0, -1,
    ]);
    // Half a turn took it to -Z. x: -90 takes -Z to -Y, and a quarter turn about Y leaves it there.
    turnModel(doc, { x: -90, y: 90 });
    expect(point.getWorldTranslation().map((v) => Math.round(v * 1e6) / 1e6 + 0)).toEqual([
      0, -1, 0,
    ]);
    expect(scene.listChildren().map((n) => n.getName())).toEqual(['storystage-turn']);
  });

  it('stands up a model that leans in its own data', () => {
    const doc = new Document();
    const scene = doc.createScene();
    doc.getRoot().setDefaultScene(scene);
    // The top of a stick leaning forward by 34°, as Poly Pizza's crutches do.
    const a = (34 * Math.PI) / 180;
    const top = doc.createNode('top').setTranslation([0, Math.cos(a), Math.sin(a)]);
    scene.addChild(top);
    turnModel(doc, { x: -34 });
    expect(top.getWorldTranslation().map((v) => Math.round(v * 1e6) / 1e6 + 0)).toEqual([0, 1, 0]);
  });
});

describe('stripExtras', () => {
  it("clears a maker's extras on the file, its asset record and every part", async () => {
    const doc = new Document();
    const buffer = doc.createBuffer();
    const advert = { workflow: 'Generate it with an AI tool', url: 'https://example.com' };
    (doc.getRoot().getAsset() as { extras?: unknown }).extras = advert;
    doc.getRoot().setExtras(advert);
    const prim = doc
      .createPrimitive()
      .setExtras(advert)
      .setAttribute(
        'POSITION',
        doc
          .createAccessor()
          .setType('VEC3')
          .setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]))
          .setBuffer(buffer),
      );
    const node = doc
      .createNode('animal')
      .setExtras(advert)
      .setMesh(doc.createMesh('animal').setExtras(advert).addPrimitive(prim));
    doc.getRoot().setDefaultScene(doc.createScene().setExtras(advert).addChild(node));
    doc.createMaterial('skin').setExtras(advert);
    stripExtras(doc);
    const io = new WebIO();
    const { json } = await io.binaryToJSON(await io.writeBinary(doc));
    expect(JSON.stringify(json)).not.toContain('AI tool');
    expect(JSON.stringify(json)).not.toContain('example.com');
  });
});

describe('scaleToHeight', () => {
  it('scales by the height as measured, not as rounded to the centimetre', () => {
    // Poly Haven's rat: 3.4 cm tall, asked for 8 cm.
    const doc = new Document();
    const prim = doc.createPrimitive().setAttribute(
      'POSITION',
      doc
        .createAccessor()
        .setType('VEC3')
        .setArray(new Float32Array([0, 0, 0, 0.15, 0, 0, 0, 0.034, 0]))
        .setBuffer(doc.createBuffer()),
    );
    doc
      .getRoot()
      .setDefaultScene(
        doc
          .createScene()
          .addChild(doc.createNode('rat').setMesh(doc.createMesh().addPrimitive(prim))),
      );
    scaleToHeight(doc, 0.08);
    const p = meshFromDocument(doc).positions;
    expect(Math.max(...p.filter((_, i) => i % 3 === 1))).toBeCloseTo(0.08, 6);
  });
});

describe('standOnGround', () => {
  /** Lowest and highest x, y and z as drawn. */
  const extent = (doc: Document) => {
    const p = meshFromDocument(doc).positions;
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.length; i += 3)
      for (let a = 0; a < 3; a++) {
        lo[a] = Math.min(lo[a]!, p[i + a]!);
        hi[a] = Math.max(hi[a]!, p[i + a]!);
      }
    return { lo, hi };
  };
  const lowest = (doc: Document) => extent(doc).lo[1]!;

  it('stands a skinned model on its rest pose as drawn, centred if its origin is at its edge', () => {
    // As the African penguin: the skinned mesh's node sits far from where its joints put it
    // (glTF ignores a skinned mesh's own transform), the maker's origin is mid-body, and the
    // body is all to one side of it (here across, 0 to 1 m).
    const doc = new Document();
    const buffer = doc.createBuffer();
    const acc = (
      type: 'VEC3' | 'VEC4' | 'MAT4',
      array: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer>,
    ) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
    const joint = doc.createNode('body').setTranslation([0, -0.3, 0]);
    const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const skin = doc
      .createSkin()
      .addJoint(joint)
      .setInverseBindMatrices(acc('MAT4', new Float32Array(identity)));
    const prim = doc
      .createPrimitive()
      .setAttribute('POSITION', acc('VEC3', new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0])))
      .setAttribute('JOINTS_0', acc('VEC4', new Uint16Array(12)))
      .setAttribute(
        'WEIGHTS_0',
        acc('VEC4', new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0])),
      );
    const body = doc
      .createNode('mesh')
      .setTranslation([0, 5, 0])
      .setMesh(doc.createMesh().addPrimitive(prim))
      .setSkin(skin);
    doc.getRoot().setDefaultScene(doc.createScene().addChild(joint).addChild(body));
    expect(lowest(doc)).toBeCloseTo(-0.3, 6);
    standOnGround(doc);
    expect(lowest(doc)).toBeCloseTo(0, 6);
    const { lo, hi } = extent(doc);
    expect([lo[0], hi[0]].map((x) => Math.round(x! * 1e6) / 1e6)).toEqual([-0.5, 0.5]);
    expect(
      doc
        .getRoot()
        .getDefaultScene()!
        .listChildren()
        .map((n) => n.getName()),
    ).toEqual(['storystage-ground']);
    // How far it moved, for the Alice import; and still the whole of it if it's moved again.
    expect(groundShift(doc)).toEqual([-0.5, 0.3, 0]);
    body.setMesh(null).setSkin(null);
    const block = doc.createPrimitive().setAttribute('POSITION', prim.getAttribute('POSITION')!);
    body.setTranslation([-0.5, 1, 0]).setMesh(doc.createMesh().addPrimitive(block));
    standOnGround(doc);
    expect(lowest(doc)).toBeCloseTo(0, 6);
    expect(groundShift(doc)).toEqual([0, -1, 0]);
  });

  it('leaves a model on the ground with its origin inside it as it is, even off-centre', () => {
    const doc = new Document();
    const buffer = doc.createBuffer();
    // Its origin a fifth of the way along it, as an animal with a long tail behind.
    const prim = doc.createPrimitive().setAttribute(
      'POSITION',
      doc
        .createAccessor()
        .setType('VEC3')
        .setArray(new Float32Array([-0.5, 0, -0.8, 0.5, 0, -0.8, 0, 1, 0.2]))
        .setBuffer(buffer),
    );
    const node = doc.createNode('table').setMesh(doc.createMesh().addPrimitive(prim));
    doc.getRoot().setDefaultScene(doc.createScene().addChild(node));
    standOnGround(doc);
    expect(lowest(doc)).toBeCloseTo(0, 6);
    expect(doc.getRoot().getDefaultScene()!.listChildren()).toEqual([node]);
    expect(groundShift(doc)).toBeNull();
  });

  it('keeps a door turning about its hinge, and still stands it on the ground', () => {
    const doc = new Document();
    const prim = doc.createPrimitive().setAttribute(
      'POSITION',
      doc
        .createAccessor()
        .setType('VEC3')
        .setArray(new Float32Array([0, 0.5, 0, 0.9, 0.5, 0, 0, 2.5, 0]))
        .setBuffer(doc.createBuffer()),
    );
    const node = doc.createNode('door').setMesh(doc.createMesh().addPrimitive(prim));
    doc.getRoot().setDefaultScene(doc.createScene().addChild(node));
    standOnGround(doc, false);
    const { lo, hi } = extent(doc);
    expect([lo[0], hi[0]].map((x) => Math.round(x! * 1e6) / 1e6)).toEqual([0, 0.9]);
    expect(lowest(doc)).toBeCloseTo(0, 6);
  });
});

describe('buildSources reduces every glTF model to its budget', () => {
  it('simplifies it, shrinks its picture to WebP, and records before and after', async () => {
    const report = await buildSources(dir, { fetcher, today: '2026-11-07' });
    const budget = ITEM_BUDGETS.props;
    const p = report.provenance['pack/Prop/rock']!;
    expect(p.fetchedSize).toEqual({ triangles: 40_000, textureMaxPx: 2048 });
    expect(p.triangles).toBeLessThanOrEqual(budget.triangles);
    expect(p.textureMaxPx).toBe(budget.textureMaxPx);
    expect(p.fitsBudget).toBe(true);

    const manifest = JSON.parse(await readFile(join(dir, 'backstage.json'), 'utf8'));
    expect(validateManifest(manifest).ok).toBe(true);
    expect(manifest.items[0].budget).toEqual({ triangles: p.triangles, textureMaxPx: 1024 });
    // Scaled to its real height, under one new root node.
    expect(manifest.items[0].defaultSize).toEqual({ height: 1.5 });

    const doc = await new WebIO()
      .registerExtensions(ALL_EXTENSIONS)
      .readBinary(await readFile(join(dir, 'models/pack/Prop/rock.glb')));
    expect(doc.getRoot().listTextures()[0]!.getMimeType()).toBe('image/webp');
    const [sized] = doc.getRoot().getDefaultScene()!.listChildren();
    expect(sized!.getName()).toBe('storystage-size');
    expect(sized!.getScale()[1]).toBeCloseTo(0.75, 2);
    expect(
      doc
        .getRoot()
        .listExtensionsUsed()
        .map((e) => e.extensionName),
    ).toContain('EXT_texture_webp');

    const md = await readFile(join(dir, 'sources-report.md'), 'utf8');
    expect(md).toContain(`| 40000 → ${p.triangles} | 2048 → 1024 | yes |`);
  });
});

describe('an Alice model in the manifest', () => {
  it('says how far it was moved to stand on the ground, and one that wasn’t says nothing', async () => {
    const slab = async (y: number, height = 1) => {
      const doc = new Document();
      const positions = new Float32Array([-1, y, -1, 1, y, -1, 0, y + height, 1]);
      const at = doc.createAccessor().setType('VEC3').setArray(positions);
      const prim = doc.createPrimitive().setAttribute('POSITION', at.setBuffer(doc.createBuffer()));
      const node = doc.createNode('slab').setMesh(doc.createMesh().addPrimitive(prim));
      doc.getRoot().setDefaultScene(doc.createScene().addChild(node));
      return new WebIO().writeBinary(doc);
    };
    const files: Record<string, Uint8Array> = {
      'floe.glb': await slab(-0.68),
      'tile.glb': await slab(0, 0.0228125),
    };
    const folder = await mkdtemp(join(tmpdir(), 'backstage-alice-'));
    try {
      const item = (name: string, key: string) => ({
        id: `pack/Prop/${name}`,
        displayName: name,
        class: 'Prop',
        section: 'props',
        themes: ['alice'],
        licence: 'CC0-1.0',
        credit: 'A slab by a tester (CC0)',
        page: 'https://github.com/pack/props',
        alice: { key, variant: 'DEFAULT' },
        fetch: { github: 'pack/props', commit: COMMIT, path: `${name}.glb` },
      });
      await mkdir(join(folder, 'sources'));
      await writeFile(
        join(folder, 'sources/slabs.json'),
        JSON.stringify({
          source: 'pack',
          items: [item('floe', 'Prop/IceFloe'), item('tile', 'Prop/Tile')],
        }),
      );
      await buildSources(folder, {
        fetcher: async (url) => files[url.slice(url.lastIndexOf('/') + 1)]!,
        today: '2026-12-25',
      });
      const manifest = JSON.parse(await readFile(join(folder, 'backstage.json'), 'utf8'));
      expect(validateManifest(manifest).ok).toBe(true);
      expect(manifest.items.map((i: { alice: unknown }) => i.alice)).toEqual([
        { key: 'Prop/IceFloe', variant: 'DEFAULT', shift: [0, 0.68, 0] },
        { key: 'Prop/Tile', variant: 'DEFAULT' },
      ]);
      // To a thousandth of a millimetre, as the import sizes an object by it.
      expect(manifest.items.map((i: { defaultSize: unknown }) => i.defaultSize)).toEqual([
        { height: 1 },
        { height: 0.022813 },
      ]);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
});
