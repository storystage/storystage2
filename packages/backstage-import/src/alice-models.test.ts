import { describe, expect, it } from 'vitest';
import { WebIO } from '@gltf-transform/core';
import { EXTTextureWebP } from '@gltf-transform/extensions';
import { MANIFEST_VERSION, mayDistribute, validateManifest } from '@storystage/backstage';
import { meshFromDocument } from '@storystage/sketches';
import { importAliceModels } from './alice-models.ts';
import type { ImportTools } from './import.ts';
import { exampleProduction } from '@storystage/production';
import { ALICE_NOT_CLEARED, withLicence, withModelLicence } from './licence.ts';
import { aliceModel, aliceModelEntries } from './testing.ts';

const tools: ImportTools = {
  encodeTexture: async (image) => image,
  encodeThumbnail: async () => ({ bytes: new Uint8Array([1]), mimeType: 'image/webp' }),
};

/** The start of a PNG, 4 by 4 pixels: its size is read, and the test says what's in it. */
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 4,
  0, 0, 0, 4, 8, 6, 0, 0, 0,
]);

const alice = () => aliceModel({ name: 'Alice', parentClass: 'Biped', creator: 'Laura Paoletti' });

describe('importAliceModels: a gallery model (decision 0095)', () => {
  it('comes in as a film’s own model, with Alice’s terms, its maker and which model it is', async () => {
    const { found, leftOut } = await importAliceModels([await alice()], tools);
    expect(leftOut).toEqual([]);
    const { item, key, variant, origin, maker } = found[0]!;
    expect({ key, variant, origin, maker }).toEqual({
      key: 'Biped/Alice',
      variant: 'DEFAULT',
      origin: 'gallery',
      maker: undefined,
    });
    expect(item).toMatchObject({
      id: 'class/Biped/alice',
      section: 'cast',
      class: 'Biped',
      displayName: 'Alice',
      licence: 'alice-gallery',
      credit:
        'Alice by Laura Paoletti, 2014, from Alice 3, Carnegie Mellon University, changed for StoryStage',
      origin: 'imported',
      alice: { key: 'Biped/Alice', variant: 'DEFAULT' },
    });
    expect(
      validateManifest({ manifestVersion: MANIFEST_VERSION, sounds: [], items: [item] }).ok,
    ).toBe(true);
    // The film can be shared, with the credit (decision 0096).
    expect(mayDistribute(item)).toEqual({ allowed: true });
  });

  it('leaves a maker or a year the file doesn’t give out of the credit', async () => {
    const tiger = await aliceModel({ name: 'Tiger', parentClass: 'Quadruped', creator: '' });
    const provenance = { creator: null, created: '2026-12-24T10:00:00Z' };
    const { found } = await importAliceModels(
      [{ ...tiger, manifest: { ...tiger.manifest, provenance } }],
      tools,
    );
    expect(found[0]!.item.credit).toBe(
      'Tiger, from Alice 3, Carnegie Mellon University, changed for StoryStage',
    );
  });

  it('has its skeleton mended: feet that nothing is fixed to, and weights that don’t add up', async () => {
    // As Alice's own exporter writes the ghost in a sheet: the skin doesn't name the feet.
    const ghost = await aliceModel({ name: 'Ghost', parentClass: 'Biped' });
    const io = new WebIO();
    const [file, bytes] = [...ghost.files][0]!;
    const doc = await io.readBinary(bytes);
    const skin = doc.getRoot().listSkins()[0]!;
    const all = skin.listJoints();
    const kept = all.filter((n) => !n.getName().endsWith('_ANKLE'));
    expect(kept).toHaveLength(all.length - 2);
    const binds = skin.getInverseBindMatrices()!;
    const matrices = new Float32Array(kept.flatMap((n) => binds.getElement(all.indexOf(n), [])));
    all.filter((n) => !kept.includes(n)).forEach((n) => skin.removeJoint(n));
    binds.setArray(matrices);
    const body = doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
    const follows = body.getAttribute('JOINTS_0')!;
    const shares = body.getAttribute('WEIGHTS_0')!;
    for (let i = 0; i < follows.getCount(); i++) {
      const joint = (k: number) => {
        const node = all[k]!;
        return kept.indexOf(kept.includes(node) ? node : (node.getParentNode() as typeof node));
      };
      follows.setElement(i, follows.getElement(i, []).map(joint));
      shares.setElement(
        i,
        shares.getElement(i, []).map((w) => w * 1.9),
      );
    }
    const files = new Map([[file, await io.writeBinary(doc)]]);

    const { found } = await importAliceModels([{ ...ghost, files }], tools);
    const { item, files: written } = found[0]!;
    expect(item.joints).toEqual(expect.arrayContaining(['leftFoot', 'rightFoot']));
    const model = written.find((f) => f.path === item.files.model)!;
    const made = await io.readBinary(model.bytes);
    const share = made.getRoot().listMeshes()[0]!.listPrimitives()[0]!.getAttribute('WEIGHTS_0')!;
    for (let i = 0; i < share.getCount(); i++)
      expect(share.getElement(i, []).reduce((sum, w) => sum + w, 0)).toBeCloseTo(1, 5);
  });

  it('is turned to face +Z at Alice’s size, with its joints mapped', async () => {
    const { found } = await importAliceModels([await alice()], tools);
    const { item, files } = found[0]!;
    expect(item.joints).toContain('leftUpperArm');
    expect(item.defaultSize.height).toBeCloseTo(1.78, 2);
    const model = files.find((f) => f.path === item.files.model)!;
    const mesh = meshFromDocument(await new WebIO().readBinary(model.bytes));
    const along = (axis: number) => mesh.positions.filter((_, i) => i % 3 === axis);
    // The figure's feet point the way it faces, and reach 0.2 m.
    expect(Math.max(...along(2))).toBeCloseTo(0.2, 2);
    expect(Math.min(...along(2))).toBeGreaterThan(-0.15);
    // Its left hand is on its left: +X, facing +Z.
    const hand = mesh.nodes!.findIndex((n) => n.name === 'LEFT_WRIST');
    expect(hand).toBeGreaterThan(-1);
    let x = 0;
    for (let i = hand; i >= 0; i = mesh.nodes![i]!.parent) {
      const { name, local } = mesh.nodes![i]!;
      x = name === 'storystage-face-plus-z' ? -x : x + local[12]!;
    }
    expect(x).toBeCloseTo(0.74, 2);
  });

  it('is solid if its picture has nothing clear, though Alice marks it see-through', async () => {
    const robot = await aliceModel({ name: 'MyRobot', parentClass: 'Prop', creator: 'Sam' });
    const io = new WebIO().registerExtensions([EXTTextureWebP]);
    const [file, bytes] = [...robot.files][0]!;
    const doc = await io.readBinary(bytes);
    const { width, height, data } = { width: 4, height: 4, data: new Uint8Array(64).fill(255) };
    const picture = doc.createTexture().setImage(PNG).setMimeType('image/png');
    const buffer = doc.getRoot().listBuffers()[0]!;
    const looks = doc.createMaterial('looks').setAlphaMode('BLEND').setBaseColorTexture(picture);
    for (const mesh of doc.getRoot().listMeshes())
      for (const prim of mesh.listPrimitives()) {
        const uv = new Float32Array(prim.getAttribute('POSITION')!.getCount() * 2).fill(0.5);
        prim
          .setMaterial(looks)
          .setAttribute(
            'TEXCOORD_0',
            doc.createAccessor().setType('VEC2').setArray(uv).setBuffer(buffer),
          );
      }
    const files = new Map([[file, await io.writeBinary(doc)]]);
    const mode = async (decodeImage?: ImportTools['decodeImage']) => {
      const { found } = await importAliceModels(
        [{ ...robot, files }],
        decodeImage ? { ...tools, decodeImage } : tools,
      );
      const { item, files: written } = found[0]!;
      const made = await io.readBinary(written.find((f) => f.path === item.files.model)!.bytes);
      return made.getRoot().listMaterials()[0]!.getAlphaMode();
    };
    expect(await mode(async () => ({ width, height, data }))).toBe('OPAQUE');
    // A picture that can't be read doesn't keep the model out.
    expect(await mode(() => Promise.reject(new Error('damaged')))).toBe('BLEND');
    expect(await mode()).toBe('BLEND');
  });

  it('brings in only the variants the world uses, each with its own name and id', async () => {
    const bush = await aliceModel({
      name: 'JungleTree',
      parentClass: 'Prop',
      creator: 'Matt Kline',
      variants: ['DEFAULT', 'LARGE', 'SMALL_DARK'],
    });
    const { found } = await importAliceModels(
      [{ ...bush, wanted: ['LARGE', 'SMALL_DARK', 'LARGE'] }],
      tools,
    );
    expect(found.map((f) => [f.variant, f.item.displayName, f.item.section])).toEqual([
      ['LARGE', 'Jungle tree, large', 'set'],
      ['SMALL_DARK', 'Jungle tree, small dark', 'set'],
    ]);
    expect(new Set(found.map((f) => f.item.id)).size).toBe(2);
  });

  it('never has an id the class Backstage has had', async () => {
    const { found } = await importAliceModels([await alice()], tools, {
      taken: new Set(['class/Biped/alice']),
    });
    expect(found[0]!.item.id).toBe('class/Biped/alice-2');
  });

  it('is a stand-in if Carnegie Mellon says no, and a learner’s own model isn’t', async () => {
    const own = await aliceModel({ name: 'MyRobot', parentClass: 'Biped', creator: 'Pip' });
    const { found, leftOut } = await importAliceModels([await alice(), own], tools, {
      galleryCleared: false,
    });
    expect(found.map((f) => f.key)).toEqual(['Biped/MyRobot']);
    expect(leftOut).toEqual([
      { from: 0, key: 'Biped/Alice', variant: 'DEFAULT', name: 'Alice', reason: ALICE_NOT_CLEARED },
    ]);
  });
});

describe('importAliceModels: somebody’s own model', () => {
  it('starts as not sure, and never puts its maker’s name in the credit', async () => {
    const own = await aliceModel({
      name: 'MyRobot',
      parentClass: 'BipedResource',
      creator: 'Pip Example',
    });
    const { found } = await importAliceModels([own], tools);
    const { item, origin, maker } = found[0]!;
    expect({ origin, maker }).toEqual({ origin: 'own', maker: 'Pip Example' });
    expect(item).toMatchObject({
      class: 'Biped',
      displayName: 'My robot',
      licence: 'not-sure',
      credit: 'My robot, source not checked',
    });
    expect(item.alice).toBeUndefined();
    expect(JSON.stringify(item)).not.toContain('Pip Example');
  });

  it('isn’t Alice’s because it has a gallery model’s name', async () => {
    const own = await aliceModel({ name: 'Alice', parentClass: 'Biped', creator: 'Pip' });
    const { found } = await importAliceModels([own], tools);
    expect(found[0]).toMatchObject({ origin: 'own', item: { licence: 'not-sure' } });
  });

  it('takes a licence when somebody says what it is; a gallery model keeps Alice’s', async () => {
    const own = await aliceModel({ name: 'MyRobot', parentClass: 'Prop', creator: 'Pip' });
    const { found } = await importAliceModels([own, await alice()], tools);
    const mine = withLicence(found[0]!.item, { choice: 'own-work' });
    expect(mine).toMatchObject({
      ok: true,
      item: { licence: 'own-work', credit: 'My robot, made by our class' },
    });
    expect(withLicence(found[0]!.item, { choice: 'CC BY' })).toMatchObject({ ok: false });
    expect(withLicence(found[1]!.item, { choice: 'own-work' })).toEqual({
      ok: true,
      item: found[1]!.item,
    });
  });
});

describe('withModelLicence: a model already in a film', () => {
  it('changes that model’s record alone, or gives the problems', async () => {
    const own = (name: string) => aliceModel({ name, parentClass: 'Prop', creator: 'Pip' });
    const { found } = await importAliceModels([await own('Rocket'), await own('Moon')], tools);
    const p = exampleProduction();
    const film = {
      ...p,
      manifest: {
        ...p.manifest,
        models: found.map((f, i) => ({ folder: `m-${i}`, item: f.item })),
      },
    };
    const answers = {
      choice: 'CC BY' as const,
      maker: 'A. Maker',
      sourceUrl: 'https://example.org/rocket',
    };
    const done = withModelLicence(film, found[0]!.item.id, answers);
    if (!done.ok) throw new Error('refused');
    expect(done.production.manifest.models.map((m) => m.item.licence)).toEqual([
      'CC-BY-4.0',
      'not-sure',
    ]);
    expect(done.production.manifest.models[0]!.item).toMatchObject({
      credit: 'Rocket by A. Maker, CC BY 4.0, changed for StoryStage',
      source: { url: 'https://example.org/rocket' },
    });
    // Answered again: the page goes with the licence it was given for.
    const again = withModelLicence(done.production, found[0]!.item.id, { choice: 'own-work' });
    if (!again.ok) throw new Error('refused');
    expect(again.production.manifest.models[0]!.item.source).toBeUndefined();
    expect(withModelLicence(film, found[0]!.item.id, { choice: 'CC0' })).toEqual({
      ok: false,
      problems: ['needsSource'],
    });
  });
});

describe('importAliceModels: what’s left out, and why', () => {
  it('leaves out the cola bottle and Electronic Arts’ art', async () => {
    const { found, leftOut } = await importAliceModels(
      [
        await aliceModel({ name: 'ColaBottle', parentClass: 'Prop', creator: 'Matt Kline' }),
        await aliceModel({ name: 'Sofa', parentClass: 'Prop', creator: 'EA' }),
        await aliceModel({ name: 'Lamp', parentClass: 'Prop', creator: 'Electronic Arts Inc.' }),
      ],
      tools,
    );
    expect(found).toEqual([]);
    expect(leftOut.map((l) => [l.name, l.reason])).toEqual([
      ['Cola bottle', expect.stringMatching(/brand/)],
      ['Sofa', expect.stringMatching(/Sims 2/)],
      ['Lamp', expect.stringMatching(/Sims 2/)],
    ]);
  });

  it('lets in Alice’s weapons, and a learner’s own cola bottle', async () => {
    const { found, leftOut } = await importAliceModels(
      [
        await aliceModel({ name: 'Spear', parentClass: 'Prop', creator: 'Matt Kline' }),
        await aliceModel({ name: 'ColaBottle', parentClass: 'Prop', creator: 'Pip' }),
      ],
      tools,
    );
    expect(leftOut).toEqual([]);
    expect(found.map((f) => [f.item.displayName, f.origin])).toEqual([
      ['Spear', 'gallery'],
      ['Cola bottle', 'own'],
    ]);
  });

  it('isn’t got round by blanking or changing a gallery model’s maker (S1’s review)', async () => {
    const { found, leftOut } = await importAliceModels(
      [
        await aliceModel({ name: 'ColaBottle', parentClass: 'Prop', creator: null }),
        await aliceModel({ name: 'ColaBottle', parentClass: 'Prop', creator: 'Laura Paoletti' }),
        await aliceModel({ name: 'Alice', parentClass: 'Biped', creator: '  ' }),
      ],
      tools,
      { galleryCleared: false },
    );
    expect(found).toEqual([]);
    expect(leftOut.map((l) => l.reason)).toEqual([
      expect.stringMatching(/brand/),
      expect.stringMatching(/brand/),
      ALICE_NOT_CLEARED,
    ]);
  });

  it('leaves out one bad model and brings in the rest', async () => {
    const broken = await aliceModel({ name: 'Owl', parentClass: 'Flyer', creator: 'Pip' });
    const bad = {
      ...broken,
      files: new Map([...broken.files.keys()].map((f) => [f, new Uint8Array([1, 2, 3])])),
    };
    const empty = { ...(await alice()), files: new Map<string, Uint8Array>() };
    const steps: [number, number][] = [];
    const { found, leftOut } = await importAliceModels(
      [
        bad,
        { manifest: null, files: new Map() },
        empty,
        await aliceModel({ name: 'Crate', parentClass: 'Prop' }),
      ],
      tools,
      { onModel: (n, total) => steps.push([n, total]) },
    );
    expect(found.map((f) => f.item.displayName)).toEqual(['Crate']);
    expect(leftOut.map((l) => l.reason)).toEqual([
      expect.stringMatching(/damaged|isn't a model/),
      expect.stringMatching(/record in the Alice file is damaged/),
      expect.stringMatching(/isn't in the Alice file/),
    ]);
    expect(steps).toEqual([1, 2, 3, 4].map((n) => [n, 4]));
  });

  it('says so when the file has no such variant, or names a file outside its folder', async () => {
    const model = await alice();
    const escaped = structuredClone(model.manifest) as { resources: { file: string }[] };
    escaped.resources[0]!.file = '../Alice/Alice_Default.glb';
    const { found, leftOut } = await importAliceModels(
      [
        { ...model, wanted: ['WONDERLAND'] },
        { ...model, manifest: escaped },
      ],
      tools,
    );
    expect(found).toEqual([]);
    expect(leftOut.map((l) => l.reason)).toEqual(
      Array(2).fill("Its 3D model isn't in the Alice file."),
    );
  });

  it('copes with a manifest of nonsense', async () => {
    for (const manifest of [
      1,
      [],
      {},
      { description: { name: {} } },
      { description: { name: 'X' }, models: [null, 3, { name: 4 }], resources: 'no' },
    ]) {
      const r = await importAliceModels([{ manifest, files: new Map() }], tools);
      expect(r.found).toEqual([]);
      expect(r.leftOut).toHaveLength(1);
    }
  });
});

describe('aliceModelEntries', () => {
  it('lays models out as an .a3w does', async () => {
    expect([...aliceModelEntries([await alice()]).keys()]).toEqual([
      'models/Alice/Alice.json',
      'models/Alice/Alice_Default.glb',
    ]);
  });
});
