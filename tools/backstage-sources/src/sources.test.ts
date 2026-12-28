import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Document, WebIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { catalogueJson, validateManifest } from '@storystage/backstage';
import {
  box,
  documentFromMesh,
  figure,
  glbFromMesh,
  vrmFromMesh,
} from '@storystage/sketches/testing';
import { buildSources, renameBones } from './build.ts';
import { fetchModel, type Fetcher } from './fetch.ts';
import { sharedNames, validateSources, type SourceItem } from './sources.ts';

const COMMIT = 'a'.repeat(40);
const RAW = `https://raw.githubusercontent.com/kaykit/pack/${COMMIT}/`;
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

/** A box whose texture is WebP, so the file requires `EXT_texture_webp`, as reduced models do. */
function webpModel() {
  const doc = documentFromMesh(box([0, 0, 0], [1, 1, 1]));
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const texture = doc
    .createTexture('paint')
    .setImage(new Uint8Array([0x52, 0x49, 0x46, 0x46]))
    .setMimeType('image/webp')
    .setURI('paint.webp');
  const material = doc.createMaterial('paint').setBaseColorTexture(texture);
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) prim.setMaterial(material);
  return doc;
}

const item = (over: Record<string, unknown>) => ({
  id: 'kaykit/Biped/knight',
  displayName: 'Knight',
  class: 'Biped',
  section: 'cast',
  themes: ['fantasy'],
  licence: 'CC0-1.0',
  credit: 'Knight by Kay Lousberg, KayKit (CC0)',
  page: 'https://github.com/kaykit/pack',
  fetch: { github: 'kaykit/pack', commit: COMMIT, path: 'chars/Knight.glb' },
  ...over,
});

let files: Map<string, Uint8Array>;
const fetcher: Fetcher = async (url) => {
  const f = files.get(url);
  if (!f) throw new Error(`404 ${url}`);
  return f;
};

beforeAll(async () => {
  files = new Map();
  files.set(`${RAW}chars/Knight.glb`, await glbFromMesh(figure()));
  // A .gltf with its buffer in a separate file, as many packs ship.
  const { json, resources } = await new WebIO().writeJSON(
    documentFromMesh(box([0, 0, 0], [1, 2, 1])),
  );
  const [binName, bin] = Object.entries(resources)[0]!;
  files.set(`${RAW}props/crate.gltf`, new TextEncoder().encode(JSON.stringify(json)));
  files.set(`${RAW}props/${binName}`, bin);
  files.set('https://arweave.net/robert', await vrmFromMesh(figure(), '0'));
});

describe('validateSources', () => {
  it('accepts a list of items with pinned sources', () => {
    expect(validateSources({ source: 'kaykit', items: [item({})] }).ok).toBe(true);
  });

  it('refuses licences the audit does not allow in the shipped catalogue, and unpinned sources', () => {
    const r = validateSources({
      source: 'x',
      items: [
        item({ licence: 'CC-BY-NC-4.0' }),
        item({ id: 'a/Prop/b', fetch: { github: 'a/b', commit: 'main', path: 'x.glb' } }),
        item({ id: 'a/Prop/c', fetch: { url: 'https://x.org/c.vrm', sha256: 'nope' } }),
        item({ id: 'a/Prop/d', credit: ' ' }),
      ],
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors.join('\n')).toMatch(/licence/);
    expect(r.errors.join('\n')).toMatch(/commit/);
    expect(r.errors.join('\n')).toMatch(/sha256/);
    expect(r.errors.join('\n')).toMatch(/credit/);
  });

  it('takes the VRM Public License only for a VRM file', () => {
    const seed = {
      id: 'vrmc/Biped/seed-san',
      licence: 'VRM-PL-1.0',
      credit: 'Seed-san by VirtualCast, Inc.',
    };
    const vrm = {
      github: 'vrm-c/vrm-specification',
      commit: COMMIT,
      path: 'samples/Seed-san/vrm/Seed-san.vrm',
    };
    expect(validateSources({ source: 'vrmc', items: [item({ ...seed, fetch: vrm })] }).ok).toBe(
      true,
    );
    const r = validateSources({ source: 'vrmc', items: [item(seed)] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join('\n')).toMatch(/VRM file/);
  });

  it('takes a public-domain item only with its record in docs/legal/', () => {
    const nasa = { licence: 'public-domain', credit: 'Saturn V by NASA (public domain)' };
    expect(
      validateSources({
        source: 'nasa',
        items: [item({ ...nasa, publicDomain: 'docs/legal/public-domain/nasa.md' })],
      }).ok,
    ).toBe(true);
    for (const bad of [
      item(nasa),
      item({ ...nasa, publicDomain: 'nasa.md' }),
      item({ publicDomain: 'docs/legal/public-domain/nasa.md' }),
    ]) {
      const r = validateSources({ source: 'nasa', items: [bad] });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errors.join('\n')).toMatch(/public-domain|publicDomain/);
    }
  });

  it('takes a permission item only with its record in docs/legal/, and Alice’s names as she writes them', () => {
    const owl = {
      licence: 'permission',
      permission: 'docs/legal/permissions/cmu-alice-models.md',
      alice: { key: 'Flyer/Owl', variant: 'DEFAULT' },
    };
    expect(validateSources({ source: 'alice', items: [item(owl)] }).ok).toBe(true);
    for (const [bad, why] of [
      [{ ...owl, permission: undefined }, /permission item must name its record/],
      [{ ...owl, permission: '../secret.md' }, /permission item must name its record/],
      [{ permission: owl.permission }, /only for a permission item/],
      [{ ...owl, alice: { key: 'owl', variant: 'DEFAULT' } }, /as Alice writes them/],
    ] as const) {
      const r = validateSources({ source: 'alice', items: [item(bad)] });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errors.join('\n')).toMatch(why);
    }
  });

  it("takes bones only as joints of the item's class, each once", () => {
    const butterfly = {
      id: 'styloo/Flyer/butterfly',
      class: 'Flyer',
      bones: { body: 'spineBase', 'Body.002': 'head', 'wingsupper.l': 'leftWingShoulder' },
    };
    expect(validateSources({ source: 'styloo', items: [item(butterfly)] }).ok).toBe(true);
    for (const [bones, why] of [
      [{ body: 'hips' }, /not a flyer joint/],
      [{ body: 'head', 'Body.002': 'head' }, /twice/],
      [['body'], /must map/],
    ] as const) {
      const r = validateSources({ source: 'styloo', items: [item({ ...butterfly, bones })] });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errors.join('\n')).toMatch(why);
    }
    const prop = validateSources({
      source: 'styloo',
      items: [item({ id: 'styloo/Prop/x', class: 'Prop', section: 'props', bones: { a: 'head' } })],
    });
    expect(prop.ok).toBe(false);
  });

  // Manifest 2.4.0 (owner, 20 Nov 2026; agreed with S3).
  it('takes a gait for an animal in the cast with no walk clip of its own', () => {
    const frog = {
      id: 'sketchfab/Quadruped/frog',
      class: 'Quadruped',
      gait: 'hop',
      clips: { idle: 'Take 001' },
    };
    expect(validateSources({ source: 's', items: [item(frog)] }).ok).toBe(true);
    for (const [over, why] of [
      [{ gait: 'waddle' }, /gait must be one of hop, own/],
      [{ clips: { idle: 'Take 001', walk: 'Take 001' } }, /no walk clip of its own/],
      [{ id: 'kaykit/Biped/knight', class: 'Biped' }, /the gait hop is for an animal/],
      [{ gait: 'own' }, /the gait own is for a Biped/],
      [{ id: 'k/Prop/frog', class: 'Prop', section: 'props' }, /the gait hop is for an animal/],
    ] as const) {
      const r = validateSources({ source: 's', items: [item({ ...frog, ...over })] });
      expect(r.ok, JSON.stringify(over)).toBe(false);
      if (!r.ok) expect(r.errors.join('\n')).toMatch(why);
    }
  });

  // The owner, 22 Dec 2026; decision 0093.
  it('takes glows as true or left out', () => {
    const check = (over: Record<string, unknown>) =>
      validateSources({ source: 's', items: [item(over)] });
    expect(check({ glows: true }).ok).toBe(true);
    const r = check({ glows: 'yes' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join('\n')).toMatch(/glows must be true, or left out/);
  });

  // Spec 21, section 5: the lights a learner places.
  it('takes what a light gives out, for exactly the items of the class Light', () => {
    const light = { kind: 'spot', colour: '#ffffff', brightness: 1, reach: 12, coneDegrees: 40 };
    const lamp = {
      id: 'storystage/Light/spotlight',
      class: 'Light',
      section: 'props',
      fetch: { made: 'spotlight' },
      light,
    };
    const check = (over: Record<string, unknown>) =>
      validateSources({ source: 's', items: [item({ ...lamp, ...over })] });
    const right = check({});
    expect(right.ok ? [] : right.errors).toEqual([]);
    for (const [over, why] of [
      [{ light: undefined }, /the class Light has a light/],
      [{ class: 'Prop' }, /a light has the class Light/],
      [{ section: 'set' }, /a light is one of the props/],
      [{ glows: true }, /a light cannot glow/],
      [{ light: { ...light, reach: 0 } }, /reach is more than 0/],
      [{ light: { ...light, kind: 'point' } }, /only a spotlight has coneDegrees/],
    ] as const) {
      const r = check(over);
      expect(r.ok ? '' : r.errors.join('\n'), JSON.stringify(over)).toMatch(why);
    }
  });

  // The owner, 22 Dec 2026: the Dragonflame, the glowing flame and the fireball.
  it('takes flames from a fetched .glb that glows, and a model the build makes', () => {
    const check = (over: Record<string, unknown>) =>
      validateSources({ source: 's', items: [item(over)] });
    for (const flames of ['light', 'dragon']) expect(check({ flames, glows: true }).ok).toBe(true);
    expect(check({ glows: true, fetch: { made: 'fireball' } }).ok).toBe(true);
    for (const [over, why] of [
      [{ flames: 'phoenix', glows: true }, /flames must be one of light, dragon/],
      [{ flames: 'light' }, /they need glows: true/],
      [
        { flames: 'light', glows: true, fetch: { made: 'fireball' } },
        /a flame fetched from GitHub/,
      ],
      [{ fetch: { made: 'sun' } }, /fetch.made must be one of fireball/],
    ] as const) {
      const r = check(over);
      expect(r.ok, JSON.stringify(over)).toBe(false);
      if (!r.ok) expect(r.errors.join('\n')).toMatch(why);
    }
  });

  // The owner, 23 Dec 2026: icebergs, a cave, river banks and pieces of a set of stalagmites.
  it('takes a cut, a colour, a smaller picture, and scenery the build makes', () => {
    const check = (over: Record<string, unknown>) =>
      validateSources({ source: 's', items: [item(over)] });
    expect(check({ cut: 0.3, colour: 'e3eef2', texture: 512 }).ok).toBe(true);
    expect(check({ bothSides: true }).ok).toBe(true);
    expect(check({ turnInsideOut: true }).ok).toBe(true);
    expect(check({ hinged: true }).ok).toBe(true);
    const post = { min: { x: 0, y: 0, z: 0 }, max: { x: 0.1, y: 2, z: 0.1 } };
    expect(check({ solid: [post] }).ok).toBe(true);
    expect(check({ fetch: { made: 'rope-snare' } }).ok).toBe(true);
    for (const [over, why] of [
      [{ cut: 0 }, /cut must be more than 0/],
      [{ cut: 0.95 }, /at most 0.9/],
      [{ cut: 0.3, bones: { hips: 'spineBase' } }, /no bones/],
      [{ colour: 'white' }, /colour must be rrggbb/],
      [{ bothSides: false }, /bothSides is true/],
      [{ turnInsideOut: 'yes' }, /turnInsideOut is true/],
      [{ hinged: false }, /hinged is true/],
      [{ solid: [{ min: post.min }] }, /solid must be 1 to 8 boxes/],
      [{ texture: 1024 }, /texture must be 256 or 512/],
      [{ fetch: { made: 'river-bank' } }, /pictures/],
    ] as const) {
      const r = check(over);
      expect(r.ok, JSON.stringify(over)).toBe(false);
      if (!r.ok) expect(r.errors.join('\n')).toMatch(why);
    }
  });

  // The owner's rule of 1 Dec 2026; the second Rose got into a build before this check.
  it('finds two items of a section with the same name, across the lists', () => {
    const named = (id: string, displayName: string, section: string) =>
      ({ ...item({}), id, displayName, section }) as unknown as SourceItem;
    const rose = named('a/Biped/rose', 'Rose', 'cast');
    expect(sharedNames([rose, named('b/Prop/rose', 'Rose', 'props')])).toEqual([]);
    expect(sharedNames([rose, named('b/Biped/p39', 'rose ', 'cast')])).toEqual([
      'cast: "Rose" is the name of a/Biped/rose and b/Biped/p39.',
    ]);
  });

  // The owner's choice of 20 Nov 2026: the chicken's wings and the ladybird's head.
  it('takes joints to add, only for a class with joints', () => {
    const ladybird = {
      id: 'styloo/Flyer/ladybird',
      class: 'Flyer',
      addJoints: [{ name: 'head', parent: 'Bone', at: [0, 0.07, 0] }],
    };
    expect(validateSources({ source: 's', items: [item(ladybird)] }).ok).toBe(true);
    for (const [over, why] of [
      [{ addJoints: [{ name: 'head', parent: 'Bone' }] }, /three numbers/],
      [{ id: 's/Prop/box', class: 'Prop', section: 'props' }, /only for a class with joints/],
    ] as const) {
      const r = validateSources({ source: 's', items: [item({ ...ladybird, ...over })] });
      expect(r.ok, JSON.stringify(over)).toBe(false);
      if (!r.ok) expect(r.errors.join('\n')).toMatch(why);
    }
  });

  // The owner's choices of 21 Nov 2026: the planets, and NASA's insignia painted out.
  it('takes a globe made from a picture fetched from GitHub, never as a backdrop', () => {
    const earth = {
      id: 'solar-system/Prop/earth',
      class: 'Prop',
      section: 'props',
      licence: 'CC-BY-4.0',
      fetch: {
        github: 'storystage/backstage-assets',
        commit: COMMIT,
        path: 'originals/solar-system/2k_earth_daymap.jpg',
      },
      globe: {},
      height: 1,
    };
    expect(validateSources({ source: 's', items: [item(earth)] }).ok).toBe(true);
    for (const [over, why] of [
      [
        { fetch: { github: 'storystage/backstage-assets', commit: COMMIT, path: 'earth.glb' } },
        /globe's fetch.path must be its picture/,
      ],
      [
        { fetch: { url: 'https://example.org/earth.jpg', sha256: 'a'.repeat(64), ext: 'jpg' } },
        /picture from GitHub/,
      ],
      [{ globe: { ring: { path: 'ring.png', inner: 3, outer: 2 } } }, /inner < outer/],
    ] as const) {
      const r = validateSources({ source: 's', items: [item({ ...earth, ...over })] });
      expect(r.ok, JSON.stringify(over)).toBe(false);
      if (!r.ok) expect(r.errors.join('\n')).toMatch(why);
    }
  });

  it("takes boxes to paint out of a model's pictures", () => {
    const ok = (cover: unknown) => validateSources({ source: 's', items: [item({ cover })] }).ok;
    expect(ok([{ texture: 'wingtop', at: [34, 135, 72, 72] }])).toBe(true);
    expect(ok([{ texture: 'texturelogo', at: [0, 0, 700, 700], colour: '#d2d4e5' }])).toBe(true);
    expect(ok([{ texture: 'wingtop', at: [34, 135, 72] }])).toBe(false);
    expect(ok([])).toBe(false);
  });

  it('accepts parts to exclude for the list and for an item, as lists of name patterns', () => {
    const list = (exclude: unknown, itemExclude?: unknown) =>
      validateSources({
        source: 'k',
        exclude,
        items: [item(itemExclude === undefined ? {} : { exclude: itemExclude })],
      }).ok;
    expect(list({ nodes: ['*Sword*'], animations: ['*Attack*'] }, { nodes: ['Cape'] })).toBe(true);
    expect(list(undefined, { allBut: ['crystal.042'] })).toBe(true);
    expect(list({ meshes: ['x'] })).toBe(false);
    expect(list({ nodes: 'Sword' })).toBe(false);
    expect(list(undefined, { animations: [''] })).toBe(false);
  });

  it('takes a real height in metres for a glTF model, not for a VRM', () => {
    const ok = (extra: Record<string, unknown>) =>
      validateSources({ source: 's', items: [item(extra)] }).ok;
    expect(ok({ height: 0.85 })).toBe(true);
    expect(ok({ height: 0 })).toBe(false);
    expect(ok({ height: 1001 })).toBe(false);
    expect(ok({ height: '2' })).toBe(false);
    expect(
      ok({
        height: 1.7,
        fetch: { url: 'https://x.org/a.vrm', sha256: 'a'.repeat(64), ext: 'vrm' },
      }),
    ).toBe(false);
  });

  it('takes turns in whole degrees for a glTF model, not for a VRM', () => {
    const ok = (extra: Record<string, unknown>) =>
      validateSources({ source: 's', items: [item(extra)] }).ok;
    expect(ok({ turn: { y: 180 } })).toBe(true);
    expect(ok({ turn: { x: -90, y: 270 } })).toBe(true);
    // A model that leans in its own data is stood up by whatever it takes.
    expect(ok({ turn: { x: -34 } })).toBe(true);
    expect(ok({ turn: { y: 22.5 } })).toBe(false);
    expect(ok({ turn: { y: '90' } })).toBe(false);
    expect(ok({ turn: { z: 90 } })).toBe(false);
    expect(ok({ turn: { y: 360 } })).toBe(false);
    expect(
      ok({
        turn: { y: 90 },
        fetch: { url: 'https://x.org/a.vrm', sha256: 'a'.repeat(64), ext: 'vrm' },
      }),
    ).toBe(false);
  });

  it('lets an Arweave address, which names fixed content, leave out the sha256', () => {
    const tx = 'gfVzs1oH_aPaHVxpQK86HT_rqzyrFPOUKUrDJ30yprs';
    const vrm = (url: string) =>
      validateSources({ source: 'osa', items: [item({ fetch: { url, ext: 'vrm' } })] }).ok;
    expect(vrm(`https://arweave.net/${tx}`)).toBe(true);
    expect(vrm('https://example.org/robert.vrm')).toBe(false);
  });
});

describe('fetchModel', () => {
  it('fetches a model from GitHub at a pinned commit, and records what it fetched', async () => {
    const got = await fetchModel(item({}) as never, fetcher);
    expect(got.ext).toBe('glb');
    expect(got.fetched).toEqual([
      { url: `${RAW}chars/Knight.glb`, sha256: sha(files.get(`${RAW}chars/Knight.glb`)!) },
    ]);
  });

  it('packs a .gltf and its files into one binary glTF', async () => {
    const got = await fetchModel(
      item({ fetch: { github: 'kaykit/pack', commit: COMMIT, path: 'props/crate.gltf' } }) as never,
      fetcher,
    );
    expect(got.ext).toBe('glb');
    expect(got.fetched).toHaveLength(2);
    expect(new TextDecoder().decode(got.bytes.slice(0, 4))).toBe('glTF');
  });

  it('packs a .gltf that needs a glTF extension, keeping it', async () => {
    const io = new WebIO().registerExtensions(ALL_EXTENSIONS);
    const { json, resources } = await io.writeJSON(webpModel());
    files.set(`${RAW}props/painted.gltf`, new TextEncoder().encode(JSON.stringify(json)));
    for (const [name, bytes] of Object.entries(resources)) files.set(`${RAW}props/${name}`, bytes);
    const got = await fetchModel(
      item({
        fetch: { github: 'kaykit/pack', commit: COMMIT, path: 'props/painted.gltf' },
      }) as never,
      fetcher,
    );
    const packed = await io.binaryToJSON(got.bytes);
    expect(packed.json.extensionsRequired).toEqual(['EXT_texture_webp']);
  });

  it('checks a downloaded file against its sha256', async () => {
    const vrm = files.get('https://arweave.net/robert')!;
    const ok = item({ fetch: { url: 'https://arweave.net/robert', sha256: sha(vrm), ext: 'vrm' } });
    expect((await fetchModel(ok as never, fetcher)).ext).toBe('vrm');
    const bad = item({
      fetch: { url: 'https://arweave.net/robert', sha256: 'b'.repeat(64), ext: 'vrm' },
    });
    await expect(fetchModel(bad as never, fetcher)).rejects.toThrow(/sha256/);
  });
});

describe('CC BY credits', () => {
  it('say "changed for StoryStage" on a glTF model, which the build changes, not on a VRM', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'backstage-ccby-'));
    await mkdir(join(dir, 'sources'));
    const vrm = files.get('https://arweave.net/robert')!;
    await writeFile(
      join(dir, 'sources/ccby.json'),
      JSON.stringify({
        source: 'ccby',
        items: [
          item({ licence: 'CC-BY-4.0', credit: 'Knight by Kay, CC BY 4.0' }),
          item({
            id: 'osa/Biped/robert',
            displayName: 'Robert',
            licence: 'CC-BY-4.0',
            credit: 'Robert by Polygonal Mind, CC BY 4.0',
            fetch: { url: 'https://arweave.net/robert', sha256: sha(vrm), ext: 'vrm' },
          }),
        ],
      }),
    );
    await buildSources(dir, { fetcher, today: '2026-11-08' });
    const manifest = JSON.parse(await readFile(join(dir, 'backstage.json'), 'utf8'));
    const credit = (id: string) =>
      manifest.items.find((i: { id: string }) => i.id === id).credit as string;
    expect(credit('kaykit/Biped/knight')).toBe('Knight by Kay, CC BY 4.0, changed for StoryStage');
    expect(credit('osa/Biped/robert')).toBe('Robert by Polygonal Mind, CC BY 4.0');
    await rm(dir, { recursive: true, force: true });
  });
});

describe('descriptions', () => {
  const list = (description: unknown) =>
    validateSources({ source: 'm', items: [item({ description })] });

  it('takes a plain line about what it looks like', () => {
    expect(list('a knight in silver armour').ok).toBe(true);
    expect(validateSources({ source: 'm', items: [item({})] }).ok).toBe(true);
  });

  it('refuses skin colour or ancestry, and long or empty lines', () => {
    expect(list('an Asian woman with a bob')).toMatchObject({
      ok: false,
      errors: [expect.stringMatching(/never by skin colour or ancestry/)],
    });
    expect(list('x'.repeat(121)).ok).toBe(false);
    expect(list('').ok).toBe(false);
    expect(list(7).ok).toBe(false);
  });
});

describe('generated models', () => {
  it('accepts a path under generated/, and nothing outside it', () => {
    const list = (generated: string) =>
      validateSources({ source: 'm', items: [item({ fetch: { generated } })] }).ok;
    expect(list('makehuman/p01.glb')).toBe(true);
    expect(list('../secrets/p01.glb')).toBe(false);
    expect(list('/etc/p01.glb')).toBe(false);
    expect(list('makehuman/p01.vrm')).toBe(false);
  });

  it('reads a generated model, and records where it came from', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'backstage-generated-'));
    await mkdir(join(dir, 'generated/makehuman'), { recursive: true });
    const glb = await glbFromMesh(figure());
    await writeFile(join(dir, 'generated/makehuman/p01.glb'), glb);
    const got = await fetchModel(
      item({ fetch: { generated: 'makehuman/p01.glb' } }) as never,
      fetcher,
      dir,
    );
    expect(got.ext).toBe('glb');
    expect(got.fetched).toEqual([{ url: 'generated:makehuman/p01.glb', sha256: sha(glb) }]);
    await rm(dir, { recursive: true, force: true });
  });

  // generated/ isn't committed: a rebuild that hasn't just made the people uses the shipped ones.
  it('uses the committed model when the generated one is not there', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'backstage-kept-'));
    await mkdir(join(dir, 'models/mh/Biped'), { recursive: true });
    const glb = await glbFromMesh(figure());
    await writeFile(join(dir, 'models/mh/Biped/p01.glb'), glb);
    const generated = item({ id: 'mh/Biped/p01', fetch: { generated: 'makehuman/p01.glb' } });
    const got = await fetchModel(generated as never, fetcher, dir);
    expect(got.ext).toBe('glb');
    expect(got.fetched).toEqual([{ url: 'kept:models/mh/Biped/p01.glb', sha256: sha(glb) }]);
    await rm(join(dir, 'models'), { recursive: true });
    await expect(fetchModel(generated as never, fetcher, dir)).rejects.toThrow(
      /makehuman\/p01\.glb.*models\/mh\/Biped\/p01\.glb/s,
    );
    await rm(dir, { recursive: true, force: true });
  });

  it('rebuilds a kept model, keeping where and when it was first made', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'backstage-rebuild-'));
    await mkdir(join(dir, 'sources'));
    await mkdir(join(dir, 'generated/makehuman'), { recursive: true });
    const glb = await glbFromMesh(figure());
    await writeFile(join(dir, 'generated/makehuman/p01.glb'), glb);
    await writeFile(
      join(dir, 'sources/makehuman.json'),
      JSON.stringify({
        source: 'makehuman',
        items: [item({ id: 'mh/Biped/p01', fetch: { generated: 'makehuman/p01.glb' } })],
      }),
    );
    await buildSources(dir, { fetcher, today: '2026-10-20' });
    const first = JSON.parse(await readFile(join(dir, 'provenance.json'), 'utf8'))['mh/Biped/p01'];

    await rm(join(dir, 'generated'), { recursive: true });
    await buildSources(dir, { fetcher, today: '2026-11-07' });
    const manifest = JSON.parse(await readFile(join(dir, 'backstage.json'), 'utf8'));
    const provenance = JSON.parse(await readFile(join(dir, 'provenance.json'), 'utf8'));
    expect(provenance['mh/Biped/p01']).toMatchObject({
      fetched: [{ url: 'generated:makehuman/p01.glb', sha256: sha(glb) }],
      retrieved: '2026-10-20',
      fetchedSize: first.fetchedSize,
    });
    expect(manifest.items[0].source.retrieved).toBe('2026-10-20');
    await rm(dir, { recursive: true, force: true });
  });
});

describe('buildSources', () => {
  let dir: string;
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'backstage-sources-'));
    await mkdir(join(dir, 'sources'));
    const vrm = files.get('https://arweave.net/robert')!;
    await writeFile(
      join(dir, 'sources/test.json'),
      JSON.stringify({
        source: 'test',
        items: [
          item({ description: 'a knight in silver armour with a blue tunic' }),
          item({
            id: 'kaykit/Prop/crate',
            displayName: 'Crate',
            class: 'Prop',
            section: 'props',
            credit: 'Crate by Kay Lousberg, KayKit (CC0)',
            fetch: { github: 'kaykit/pack', commit: COMMIT, path: 'props/crate.gltf' },
          }),
          item({
            id: 'osa/Biped/robert',
            displayName: 'Robert',
            credit: 'Robert by Polygonal Mind, 100Avatars (CC0)',
            page: 'https://arweave.net/robert',
            fetch: { url: 'https://arweave.net/robert', sha256: sha(vrm), ext: 'vrm' },
          }),
        ],
      }),
    );
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('writes the models, a manifest that validates, provenance and sketches', async () => {
    const report = await buildSources(dir, { fetcher, today: '2026-10-25' });
    expect(report.items).toBe(3);
    const manifest = JSON.parse(await readFile(join(dir, 'backstage.json'), 'utf8'));
    expect(validateManifest(manifest).ok).toBe(true);
    const byId = Object.fromEntries(manifest.items.map((i: { id: string }) => [i.id, i]));
    const knight = byId['kaykit/Biped/knight'];
    expect(knight.files.model).toBe('models/kaykit/Biped/knight.glb');
    // Its colour thumbnail, as WebP.
    expect(knight.files.thumbnail).toBe('thumbnails/kaykit/Biped/knight.webp');
    const webp = await readFile(join(dir, knight.files.thumbnail));
    expect(webp.subarray(0, 4).toString('latin1')).toBe('RIFF');
    expect(webp.subarray(8, 12).toString('latin1')).toBe('WEBP');
    expect(existsSync(join(dir, 'thumbnails/osa/Biped/robert.webp'))).toBe(true);
    expect(knight.joints).toContain('leftUpperArm');
    expect(knight.source).toEqual({
      url: 'https://github.com/kaykit/pack',
      retrieved: '2026-10-25',
    });
    expect(knight.defaultSize.height).toBeCloseTo(1.78, 1);
    expect(knight.budget).toEqual({ triangles: 180, textureMaxPx: 0 });
    expect(knight.vrm).toBeUndefined();
    expect(knight.sketches).toHaveLength(16);
    expect(byId['kaykit/Prop/crate'].joints).toBe('prop-only');
    expect(byId['kaykit/Prop/crate'].sketches).toHaveLength(4);
    // The VRM is kept byte for byte, and its VRM table maps its oddly named bones.
    expect(await readFile(join(dir, 'models/osa/Biped/robert.vrm'))).toEqual(
      Buffer.from(files.get('https://arweave.net/robert')!),
    );
    expect(byId['osa/Biped/robert'].joints).toContain('hips');
    // A VRM 0.x avatar faces -Z: the manifest says so, for the stage.
    expect(byId['osa/Biped/robert'].vrm).toBe('0');
    expect(byId['osa/Biped/robert'].sketches).toHaveLength(16);

    const provenance = JSON.parse(await readFile(join(dir, 'provenance.json'), 'utf8'));
    expect(provenance['osa/Biped/robert']).toMatchObject({ vrm: '0', skeleton: 'mapped' });
    expect(provenance['kaykit/Prop/crate'].fetched).toHaveLength(2);
    expect(provenance['kaykit/Biped/knight'].excluded).toEqual({ nodes: [], animations: [] });
    const md = await readFile(join(dir, 'sources-report.md'), 'utf8');
    expect(md).toContain('| `osa/Biped/robert` | Robert | CC0-1.0 |');
    expect(existsSync(join(dir, 'sketches/osa/Biped/robert/side-walk.svg'))).toBe(true);
  });

  it("writes each description, and the Prompter's catalogue, text and JSON, with their sizes", async () => {
    const manifest = JSON.parse(await readFile(join(dir, 'backstage.json'), 'utf8'));
    const knight = manifest.items.find((i: { id: string }) => i.id === 'kaykit/Biped/knight');
    expect(knight.description).toBe('a knight in silver armour with a blue tunic');
    expect(
      manifest.items.find((i: { id: string }) => i.id === 'osa/Biped/robert'),
    ).not.toHaveProperty('description');
    const catalogue = await readFile(join(dir, 'prompter-catalogue.txt'), 'utf8');
    expect(catalogue).toContain(
      'kaykit/Biped/knight: Knight, a knight in silver armour with a blue tunic [fantasy]',
    );
    expect(catalogue).toContain('kaykit/Prop/crate: Crate [fantasy]');
    const json = await readFile(join(dir, 'prompter-catalogue.json'), 'utf8');
    expect(json).toBe(catalogueJson(manifest));
    const md = await readFile(join(dir, 'sources-report.md'), 'utf8');
    expect(md).toMatch(
      /\*\*Prompter catalogue:\*\* the index in its system prompt is about [\d,]+ of 12,000 tokens; every full line, which requests carry a few at a time, about [\d,]+\./,
    );
  });

  it('builds one list on its own with only, leaving the others alone', async () => {
    await writeFile(
      join(dir, 'sources/other.json'),
      JSON.stringify({
        source: 'other',
        items: [
          item({
            id: 'other/Prop/widget',
            class: 'Prop',
            section: 'props',
            fetch: { github: 'kaykit/pack', commit: COMMIT, path: 'props/crate.gltf' },
          }),
        ],
      }),
    );
    const report = await buildSources(dir, { fetcher, today: '2026-11-01', only: 'other' });
    expect(report.items).toBe(1);
    const manifest = JSON.parse(await readFile(join(dir, 'backstage.json'), 'utf8'));
    const ids = manifest.items.map((i: { id: string }) => i.id);
    expect(ids).toContain('kaykit/Biped/knight');
    expect(ids).toContain('other/Prop/widget');
    await rm(join(dir, 'sources/other.json'));
  });

  // The owner, 25 Dec 2026: changing one model rebuilt its whole list, 17 minutes for the avatars.
  it('builds only the items named, takes nothing out, and refuses a name it does not know', async () => {
    const path = join(dir, 'backstage.json');
    const manifest = JSON.parse(await readFile(path, 'utf8'));
    const retrieved = (m: { items: { id: string; source: { retrieved: string } }[] }) =>
      Object.fromEntries(m.items.map((i) => [i.id, i.source.retrieved]));
    const before = retrieved(manifest);
    const only = 'kaykit/Prop/crate';
    const report = await buildSources(dir, { fetcher, today: '2026-11-02', only });
    expect(report.items).toBe(1);
    expect(report.takenOut).toEqual([]);
    const after = retrieved(JSON.parse(await readFile(path, 'utf8')));
    expect(after).toEqual({ ...before, [only]: '2026-11-02' });
    for (const wrong of ['kaykit/Prop/crate,kaykit/Prop/crat', 'kaykat'])
      await expect(buildSources(dir, { fetcher, only: wrong })).rejects.toThrow(/No source list/);
  });

  it('keeps items it did not build, and replaces those it rebuilt', async () => {
    const path = join(dir, 'backstage.json');
    const manifest = JSON.parse(await readFile(path, 'utf8'));
    const other = { ...manifest.items[1], id: 'other/Prop/thing', displayName: 'Thing' };
    manifest.items.push(other);
    await writeFile(path, JSON.stringify(manifest));
    const report = await buildSources(dir, { fetcher, today: '2026-10-26' });
    expect(report.items).toBe(3);
    const after = JSON.parse(await readFile(path, 'utf8'));
    expect(after.items.map((i: { id: string }) => i.id)).toContain('other/Prop/thing');
    expect(after.items.filter((i: { id: string }) => i.id === 'kaykit/Biped/knight')).toHaveLength(
      1,
    );
  });

  it('takes out an item its list no longer names, with its files, as when it is renamed', async () => {
    const list = join(dir, 'sources/test.json');
    const before = await readFile(list, 'utf8');
    const [knight, crate] = ['kaykit/Biped/knight', 'kaykit/Prop/crate'];
    await writeFile(
      list,
      before
        .replace(`"${knight}"`, '"kaykit/Biped/hero"')
        .replace(`"${crate}"`, '"kaykit/Prop/box"'),
    );
    try {
      const report = await buildSources(dir, { fetcher, today: '2026-10-27' });
      expect(report.takenOut).toEqual([knight, crate]);
      const after = JSON.parse(await readFile(join(dir, 'backstage.json'), 'utf8'));
      const ids = after.items.map((i: { id: string }) => i.id);
      expect(ids).toEqual(expect.arrayContaining(['kaykit/Biped/hero', 'kaykit/Prop/box']));
      expect(ids).not.toContain(knight);
      expect(ids).not.toContain(crate);
      // An item from no list, or from a list not read, is still left alone.
      expect(ids).toEqual(expect.arrayContaining(['other/Prop/thing', 'other/Prop/widget']));
      for (const f of [`models/${knight}.glb`, `thumbnails/${knight}.webp`, `sketches/${knight}`])
        expect(existsSync(join(dir, f))).toBe(false);
      expect(existsSync(join(dir, 'models/kaykit/Biped/hero.glb'))).toBe(true);
      // The crate's sketches go, but its model and thumbnail stay: the item added by hand above
      // uses them.
      expect(existsSync(join(dir, `sketches/${crate}`))).toBe(false);
      expect(existsSync(join(dir, `models/${crate}.glb`))).toBe(true);
      const provenance = JSON.parse(await readFile(join(dir, 'provenance.json'), 'utf8'));
      expect(provenance).not.toHaveProperty([knight]);
      expect(provenance).not.toHaveProperty([crate]);
      expect(await readFile(join(dir, 'sources-report.md'), 'utf8')).toContain(
        `**Taken out:** \`${knight}\`, \`${crate}\`.`,
      );
      // Built again, nothing more is taken out.
      expect((await buildSources(dir, { fetcher, today: '2026-10-28' })).takenOut).toEqual([]);
    } finally {
      await writeFile(list, before);
    }
  });
});

describe('renameBones', () => {
  it("renames a model's own bones to our joint ids, and refuses a name it can't find once", () => {
    const doc = new Document();
    doc.createNode('Body.002');
    doc.createNode('wingsupper.l');
    renameBones(doc, { 'Body.002': 'head', 'wingsupper.l': 'leftWingShoulder' });
    expect(
      doc
        .getRoot()
        .listNodes()
        .map((n) => n.getName()),
    ).toEqual(['head', 'leftWingShoulder']);
    expect(() => renameBones(doc, { tail: 'tail' })).toThrow(/0 nodes called "tail"/);
  });
});

// Manifest 2.4.0; S3's review of #573: a hopper whose own file keeps a clip called walk.
describe('a hopper with a walk of its own', () => {
  it('is refused by the build once its clips are made', async () => {
    const doc = documentFromMesh(figure());
    const root = doc.getRoot();
    const buffer = root.listBuffers()[0]!;
    const node = root.listNodes()[0]!;
    const sampler = doc
      .createAnimationSampler()
      .setInput(
        doc
          .createAccessor()
          .setType('SCALAR')
          .setArray(new Float32Array([0, 1]))
          .setBuffer(buffer),
      )
      .setOutput(
        doc
          .createAccessor()
          .setType('VEC3')
          .setArray(new Float32Array([0, 0, 0, 0, 0.1, 0]))
          .setBuffer(buffer),
      );
    doc
      .createAnimation('walk')
      .addSampler(sampler)
      .addChannel(
        doc
          .createAnimationChannel()
          .setTargetNode(node)
          .setTargetPath('translation')
          .setSampler(sampler),
      );
    files.set(`${RAW}chars/Hopper.glb`, await new WebIO().writeBinary(doc));
    const dir = await mkdtemp(join(tmpdir(), 'backstage-hopper-'));
    await mkdir(join(dir, 'sources'));
    await writeFile(
      join(dir, 'sources/test.json'),
      JSON.stringify({
        source: 'test',
        items: [
          item({
            id: 'kaykit/Quadruped/hopper',
            class: 'Quadruped',
            gait: 'hop',
            fetch: { github: 'kaykit/pack', commit: COMMIT, path: 'chars/Hopper.glb' },
          }),
        ],
      }),
    );
    await expect(buildSources(dir, { fetcher, today: '2026-11-20' })).rejects.toThrow(
      /its file has one/,
    );
    await rm(dir, { recursive: true, force: true });
  });
});

// Styloo's ladybird (owner, 20 Nov 2026): its parts hang on its bones, with no skin in use.
describe('a model whose parts hang on its bones', () => {
  it('is mapped from the bones its source list names, though it has no skin', async () => {
    const doc = documentFromMesh(box([-0.5, 0, -0.5], [0.5, 0.5, 0.5]));
    const root = doc.getRoot();
    const body = root.listNodes().find((n) => n.getMesh())!;
    body.setName('body');
    const mesh = body.getMesh()!;
    for (const [name, x] of [
      ['wing.L', 0.3],
      ['wing.R', -0.3],
    ] as const)
      body.addChild(doc.createNode(name).setTranslation([x, 0.5, 0]).setMesh(mesh));
    body.addChild(doc.createNode('front').setTranslation([0, 0.3, 0.5]));
    files.set(`${RAW}chars/Beetle.glb`, await new WebIO().writeBinary(doc));
    const dir = await mkdtemp(join(tmpdir(), 'backstage-beetle-'));
    await mkdir(join(dir, 'sources'));
    await writeFile(
      join(dir, 'sources/test.json'),
      JSON.stringify({
        source: 'test',
        items: [
          item({
            id: 'kaykit/Flyer/beetle',
            class: 'Flyer',
            bones: {
              body: 'spineBase',
              front: 'head',
              'wing.L': 'leftWingShoulder',
              'wing.R': 'rightWingShoulder',
            },
            fetch: { github: 'kaykit/pack', commit: COMMIT, path: 'chars/Beetle.glb' },
          }),
        ],
      }),
    );
    await buildSources(dir, { fetcher, today: '2026-11-20' });
    const manifest = JSON.parse(await readFile(join(dir, 'backstage.json'), 'utf8'));
    const beetle = manifest.items.find((i: { id: string }) => i.id === 'kaykit/Flyer/beetle');
    expect(beetle.joints).toEqual(
      expect.arrayContaining(['spineBase', 'head', 'leftWingShoulder', 'rightWingShoulder']),
    );
    await rm(dir, { recursive: true, force: true });
  });
});
