import { describe, expect, it } from 'vitest';
import {
  MANIFEST_VERSION,
  SHELF_SOUND_LIMITS,
  SHIPPED_LICENCES,
  creditLines,
  mayDistribute,
  shelfSoundKind,
  validateManifest,
} from './manifest.ts';

const cat = {
  id: 'kenney/Quadruped/cat',
  section: 'cast',
  class: 'Quadruped',
  displayName: 'Cat',
  themes: ['animals'],
  files: { model: 'models/kenney/cat.glb', thumbnail: 'thumbs/kenney/cat.webp' },
  joints: ['head', 'neck'],
  defaultSize: { height: 0.3 },
  budget: { triangles: 4386, textureMaxPx: 512 },
  licence: 'CC0-1.0',
  credit: 'Cat by Kenney (CC0)',
  source: { url: 'https://kenney.nl/assets', retrieved: '2026-10-20' },
  origin: 'shipped',
  sketches: [{ facing: 'front', file: 'sketches/kenney/cat-front.svg' }],
};
const manifest = (...items: unknown[]) => ({
  manifestVersion: MANIFEST_VERSION,
  items,
  sounds: [],
});
const door = {
  id: 'kenney/Effect/door-creak',
  displayName: 'Door creak',
  themes: ['home', 'spooky'],
  description: 'a wooden door creaks slowly open',
  files: { sound: 'sounds/kenney/Effect/door-creak.mp3' },
  length: 1.234,
  bytes: 19_744,
  licence: 'CC0-1.0',
  credit: 'Door creak by Kenney (CC0)',
  source: { url: 'https://kenney.nl/assets/rpg-audio', retrieved: '2026-11-22' },
  origin: 'shipped',
};
const shelf = (...sounds: unknown[]) => ({ ...manifest(cat), sounds });

// 2.5.0 (decision 0076; spec 17 section 2b): the sound shelf.
describe('the sound shelf (manifest 2.5.0)', () => {
  it('accepts a complete sound, and an empty shelf', () => {
    expect(validateManifest(shelf(door))).toMatchObject({ ok: true });
    expect(validateManifest(shelf())).toMatchObject({ ok: true });
  });

  it('needs the shelf, even an empty one', () => {
    const r = validateManifest({ manifestVersion: MANIFEST_VERSION, items: [cat] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join('\n')).toMatch(/sounds must be a list/);
  });

  it('refuses each broken field, saying which', () => {
    for (const [over, why] of [
      [{ id: 'kenney/Sound/door' }, /source\/Music\/name or source\/Effect\/name/],
      [{ id: 'Kenney/Effect/Door' }, /source\/Music\/name/],
      [{ displayName: ' ' }, /display name/],
      [{ themes: 'home' }, /themes must be a list/],
      [{ description: 'a door\ncreaks' }, /description must be one line/],
      [{ files: { sound: 'sounds/door.ogg' } }, /an MP3 file/],
      [{ length: 0 }, /length must be more than 0/],
      [
        { length: SHELF_SOUND_LIMITS.seconds + 1 },
        /length must be more than 0 seconds and at most 900/,
      ],
      [{ bytes: 1.5 }, /bytes must be a whole number/],
      [{ bytes: SHELF_SOUND_LIMITS.fileBytes + 1 }, /bytes must be a whole number/],
      [
        { licence: 'CC-BY-NC-4.0' },
        /licence must be one of CC0-1.0, CC-BY-4.0, CC-BY-3.0, public-domain/,
      ],
      [{ licence: 'not-sure' }, /licence must be one of/],
      [{ credit: '' }, /credit line/],
      [{ source: undefined }, /source URL/],
      [{ licence: 'public-domain' }, /must name its record in docs\/legal/],
      [{ origin: 'imported' }, /the shelf is shipped only/],
    ] as const) {
      const r = validateManifest(shelf({ ...door, ...over }));
      expect(r.ok, JSON.stringify(over)).toBe(false);
      if (!r.ok) expect(r.errors.join('\n')).toMatch(why);
    }
    expect(
      validateManifest(
        shelf({
          ...door,
          licence: 'public-domain',
          publicDomain: 'docs/legal/public-domain/musopen.md',
        }),
      ),
    ).toMatchObject({ ok: true });
  });

  it('never shares an id with another sound or a model', () => {
    const r = validateManifest(shelf(door, { ...door, displayName: 'Door creak 2' }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join('\n')).toMatch(/same id as an earlier model or sound/);
  });

  it('tells a sound’s kind by its id', () => {
    expect(shelfSoundKind('kenney/Effect/door-creak')).toBe('Effect');
    expect(shelfSoundKind('macleod/Music/morning-walk')).toBe('Music');
    expect(shelfSoundKind('kenney/Quadruped/cat')).toBeNull();
  });
});

describe('validateManifest', () => {
  it('accepts a complete item', () => {
    expect(validateManifest(manifest(cat))).toMatchObject({ ok: true });
  });

  // 2.5.0, also (owner, 4 Dec 2026; agreed with S4): which of Alice's models and variants it is.
  it('takes an Alice model and variant, as Alice writes them, one item to each', () => {
    const bear = (id: string, variant: string) => ({
      ...cat,
      id,
      alice: { key: 'Quadruped/Bear', variant },
    });
    expect(
      validateManifest(
        manifest(bear('a/Quadruped/bear-brown', 'BROWN'), bear('a/Quadruped/bear', 'DEFAULT')),
      ),
    ).toMatchObject({ ok: true });
    const turned = { ...cat, alice: { key: 'Prop/CircusPoster', variant: 'ADELAIDE', turn: 90 } };
    expect(validateManifest(manifest(turned))).toMatchObject({ ok: true });
    for (const alice of [
      'Quadruped/Bear',
      { key: 'quadruped/Bear', variant: 'BROWN' },
      { key: 'Quadruped/Bear/Brown', variant: 'BROWN' },
      { key: 'Quadruped/Bear', variant: 'brown' },
      { key: 'Quadruped/Bear' },
      { key: 'Quadruped/Bear', variant: 'BROWN', turn: 45 },
      { key: 'Quadruped/Bear', variant: 'BROWN', turn: '90' },
      { key: 'Quadruped/Bear', variant: 'BROWN', shift: [0, 1] },
      { key: 'Quadruped/Bear', variant: 'BROWN', shift: [0, '1', 0] },
      { key: 'Quadruped/Bear', variant: 'BROWN', shift: 1 },
    ]) {
      const r = validateManifest(manifest({ ...cat, alice }));
      expect(r.ok, JSON.stringify(alice)).toBe(false);
      if (!r.ok) expect(r.errors.join('\n')).toMatch(/alice must be/);
    }
    const twice = validateManifest(
      manifest(bear('a/Quadruped/bear-brown', 'BROWN'), bear('b/Quadruped/bear-brown', 'BROWN')),
    );
    expect(twice.ok).toBe(false);
    if (!twice.ok) expect(twice.errors.join('\n')).toMatch(/same Alice model and variant/);
  });

  // 25 Dec 2026, with S3: the Chimpanzee walks with its file's own clip.
  it('takes its own gait for a Biped with joints, never an imported one', () => {
    const chimpanzee = { ...cat, id: 'k/Biped/chimpanzee', class: 'Biped', gait: 'own' };
    const ready = { ...chimpanzee, joints: ['hips', 'leftUpperLeg', 'rightUpperLeg'] };
    expect(validateManifest(manifest(ready))).toMatchObject({ ok: true });
    const r = validateManifest(manifest({ ...ready, origin: 'imported' }));
    if (r.ok) throw new Error('taken');
    expect(r.errors.join()).toMatch(/imported model cannot have a gait/);
  });

  // 2.4.0 (owner, 20 Nov 2026; agreed with S3): the frog hops, in the stage's code.
  it('takes a gait only for a shipped animal in the cast whose class has joints, not a Biped', () => {
    const frog = { ...cat, id: 'sketchfab/Quadruped/frog', joints: 'prop-only', gait: 'hop' };
    expect(validateManifest(manifest(frog))).toMatchObject({ ok: true });
    for (const [over, why] of [
      [{ gait: 'waddle' }, /gait must be one of hop, own/],
      [{ section: 'props' }, /the gait hop is for an animal in the cast/],
      [{ class: 'Biped' }, /the gait hop is for an animal in the cast/],
      [{ class: 'Prop' }, /the gait hop is for an animal in the cast/],
      [{ gait: 'own' }, /the gait own is for a Biped in the cast/],
      [{ gait: 'own', class: 'Biped' }, /the gait own needs a skeleton/],
      [{ origin: 'imported' }, /imported model cannot have a gait/],
    ] as const) {
      const r = validateManifest(manifest({ ...frog, ...over }));
      expect(r.ok, JSON.stringify(over)).toBe(false);
      if (!r.ok) expect(r.errors.join('\n')).toMatch(why);
    }
  });

  // The owner, 22 Dec 2026; decision 0093.
  it('takes glows as true or left out, and never on a backdrop', () => {
    expect(validateManifest(manifest({ ...cat, glows: true }))).toMatchObject({ ok: true });
    for (const [over, why] of [
      [{ glows: false }, /glows must be true, or left out/],
      [{ glows: 'yes' }, /glows must be true, or left out/],
      [{ glows: true, section: 'backdrops' }, /a backdrop cannot glow/],
    ] as const) {
      const r = validateManifest(manifest({ ...cat, ...over }));
      expect(r.ok, JSON.stringify(over)).toBe(false);
      if (!r.ok) expect(r.errors.join('\n')).toMatch(why);
    }
  });

  // Spec 21, section 5.
  it('takes a light with every value it needs, for a shipped prop only', () => {
    const lamp = { ...cat, class: 'Light', section: 'props', joints: 'prop-only' };
    const point = { kind: 'point', colour: '#ffd9a0', brightness: 1, reach: 6 };
    const spot = { ...point, kind: 'spot', coneDegrees: 40 };
    for (const light of [point, spot, { ...spot, coneDegrees: undefined }])
      expect(validateManifest(manifest({ ...lamp, light }))).toMatchObject({ ok: true });
    for (const [over, why] of [
      [{ light: true }, /light must give its kind/],
      [{ light: { ...point, kind: 'beam' } }, /a light's kind is point or spot/],
      [{ light: { ...point, colour: 'white' } }, /a light's colour is written #rrggbb/],
      [{ light: { ...point, brightness: 1.5 } }, /a light's brightness is from 0 to 1/],
      [{ light: { ...point, brightness: undefined } }, /a light's brightness is from 0 to 1/],
      [{ light: { ...point, reach: 0 } }, /a light's reach is more than 0 metres/],
      [{ light: { ...point, reach: Infinity } }, /a light's reach is more than 0 metres/],
      [{ light: { ...point, coneDegrees: 40 } }, /only a spotlight has coneDegrees/],
      [{ light: { ...spot, coneDegrees: 161 } }, /coneDegrees is from 1 to 160/],
      [{ light: { ...spot, coneDegrees: NaN } }, /coneDegrees is from 1 to 160/],
      [{ light: { ...point, size: 2 } }, /a light has no size/],
      [{ light: undefined }, /the class Light has a light/],
      [{ light: point, class: 'Prop' }, /a light has the class Light/],
      [{ light: point, section: 'cast' }, /a light is one of the props, with no joints/],
      [{ light: point, joints: ['head'] }, /a light is one of the props, with no joints/],
      [{ light: point, glows: true }, /a light cannot glow/],
      [{ light: point, origin: 'imported' }, /an imported model cannot be a light/],
    ] as const) {
      const r = validateManifest(manifest({ ...lamp, ...over }));
      expect(r.ok, JSON.stringify(over)).toBe(false);
      if (!r.ok) expect(r.errors.join('\n')).toMatch(why);
    }
  });

  it('takes the solid parts of a shipped thing with no joints', () => {
    const at = (x: number, y: number, z: number) => ({ x, y, z });
    const post = { min: at(-0.1, 0, -0.1), max: at(0, 2, 0.1) };
    const frame = { ...cat, class: 'Prop', section: 'set', joints: 'prop-only' };
    for (const solid of [[post], Array.from({ length: 8 }, () => post)])
      expect(validateManifest(manifest({ ...frame, solid }))).toMatchObject({ ok: true });
    const boxes = /solid must be 1 to 8 boxes/;
    for (const [over, why] of [
      [{ solid: true }, boxes],
      [{ solid: [] }, boxes],
      [{ solid: Array.from({ length: 9 }, () => post) }, boxes],
      [{ solid: [{ min: post.min }] }, boxes],
      [{ solid: [{ ...post, name: 'post' }] }, boxes],
      [{ solid: [{ ...post, max: [0, 2, 0.1] }] }, boxes],
      [{ solid: [{ ...post, max: at(0, NaN, 0.1) }] }, boxes],
      [{ solid: [{ min: post.max, max: post.min }] }, boxes],
      [{ solid: [post], section: 'backdrops' }, /solid parts are for a thing/],
      [{ solid: [post], joints: ['head'] }, /solid parts are for a thing/],
      [{ solid: [post], origin: 'imported' }, /an imported model cannot list its solid parts/],
    ] as const) {
      const r = validateManifest(manifest({ ...frame, ...over }));
      expect(r.ok, JSON.stringify(over)).toBe(false);
      if (!r.ok) expect(r.errors.join('\n')).toMatch(why);
    }
  });

  it('needs a section, a licence and a credit for every item', () => {
    const r = validateManifest(
      manifest({ ...cat, section: 'scenery', licence: 'MIT', credit: ' ' }),
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors.join('\n')).toMatch(/section/);
    expect(r.errors.join('\n')).toMatch(/licence/);
    expect(r.errors.join('\n')).toMatch(/credit/);
  });

  it('refuses duplicate ids, a missing source, and "not sure" in a shipped model', () => {
    const r = validateManifest(
      manifest(
        cat,
        cat,
        { ...cat, id: 'x', source: undefined },
        { ...cat, id: 'y', licence: 'not-sure' },
      ),
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors).toHaveLength(3);
  });

  it('lets own work leave out the source, and accepts prop-only joints', () => {
    const own = {
      ...cat,
      id: 'class/Prop/box',
      class: 'Prop',
      section: 'props',
      joints: 'prop-only',
      licence: 'own-work',
      source: undefined,
      origin: 'imported',
    };
    expect(validateManifest(manifest(own))).toMatchObject({ ok: true });
  });

  it('lets an imported "not sure" model leave out the source (owner, 28 Nov 2026)', () => {
    const unsure = {
      ...cat,
      id: 'class/Prop/crate',
      licence: 'not-sure',
      source: undefined,
      origin: 'imported',
    };
    expect(validateManifest(manifest(unsure))).toMatchObject({ ok: true });
  });

  it('needs a permission record for a "permission" licence', () => {
    expect(validateManifest(manifest({ ...cat, licence: 'permission' })).ok).toBe(false);
    expect(
      validateManifest(manifest({ ...cat, licence: 'permission', permission: 'docs/legal/cmu.md' }))
        .ok,
    ).toBe(true);
  });

  it('takes the VRM Public License for a shipped VRM file only', () => {
    const seed = {
      ...cat,
      licence: 'VRM-PL-1.0',
      vrm: '1',
      files: { model: 'models/vrmc/seed-san.vrm', thumbnail: 'thumbs/vrmc/seed-san.webp' },
    };
    expect(validateManifest(manifest(seed)).ok).toBe(true);
    const glb = validateManifest(manifest({ ...seed, files: cat.files }));
    expect(glb.ok).toBe(false);
    if (!glb.ok) expect(glb.errors.join('\n')).toMatch(/VRM file/);
    const imported = validateManifest(manifest({ ...seed, origin: 'imported' }));
    expect(imported.ok).toBe(false);
    if (!imported.ok) expect(imported.errors.join('\n')).toMatch(/short list/);
  });

  it('needs a record for a "public-domain" licence, and keeps it for shipped models', () => {
    expect(validateManifest(manifest({ ...cat, licence: 'public-domain' })).ok).toBe(false);
    const nasa = {
      ...cat,
      licence: 'public-domain',
      publicDomain: 'docs/legal/public-domain/nasa.md',
    };
    expect(validateManifest(manifest(nasa)).ok).toBe(true);
    const imported = validateManifest(manifest({ ...nasa, origin: 'imported' }));
    expect(imported.ok).toBe(false);
    if (!imported.ok) expect(imported.errors.join('\n')).toMatch(/short list/);
    expect(
      validateManifest(
        manifest({
          ...cat,
          origin: 'imported',
          licence: 'permission',
          permission: 'docs/legal/cmu.md',
        }),
      ).ok,
    ).toBe(false);
  });

  it('ships only the licences the audit allows: CC0, CC BY, written permission and public domain', () => {
    for (const licence of [
      'CC-BY-SA-4.0',
      'CC-BY-NC-4.0',
      'own-work',
      'not-sure',
      'alice-gallery',
    ]) {
      const r = validateManifest(manifest({ ...cat, licence }));
      expect(r.ok, licence).toBe(false);
      if (!r.ok) expect(r.errors.join('\n')).toMatch(/shipped/);
    }
    for (const licence of ['CC0-1.0', 'CC-BY-3.0', 'CC-BY-4.0'])
      expect(validateManifest(manifest({ ...cat, licence })).ok, licence).toBe(true);
    // A class may still import a share-alike or non-commercial model (3.12).
    const imported = { ...cat, origin: 'imported' };
    expect(validateManifest(manifest({ ...imported, licence: 'CC-BY-SA-4.0' })).ok).toBe(true);
    expect(validateManifest(manifest({ ...imported, licence: 'CC-BY-NC-4.0' })).ok).toBe(true);
    expect(SHIPPED_LICENCES).toEqual([
      'CC0-1.0',
      'CC-BY-3.0',
      'CC-BY-4.0',
      'permission',
      'public-domain',
      'VRM-PL-1.0',
    ]);
  });

  it('needs what every model was reduced to', () => {
    const noBudget = { ...cat, budget: undefined };
    for (const bad of [
      noBudget,
      { ...cat, budget: { triangles: -1, textureMaxPx: 512 } },
      { ...cat, budget: { triangles: 4386.5, textureMaxPx: 512 } },
      { ...cat, budget: { triangles: 4386 } },
    ]) {
      const r = validateManifest(manifest(bad));
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errors.join('\n')).toMatch(/budget/);
    }
    // A model with no textures has a largest texture of 0.
    expect(
      validateManifest(manifest({ ...cat, budget: { triangles: 12, textureMaxPx: 0 } })).ok,
    ).toBe(true);
  });

  it('takes a short one-line description, or none', () => {
    const described = (description: unknown) =>
      validateManifest(manifest({ ...cat, description })).ok;
    expect(described('a ginger cat with a white chest')).toBe(true);
    expect(validateManifest(manifest(cat)).ok).toBe(true);
    expect(described('')).toBe(false);
    expect(described('two\nlines')).toBe(false);
    expect(described('x'.repeat(121))).toBe(false);
    expect(described(7)).toBe(false);
  });

  it("records a VRM file's version, and nothing else there", () => {
    expect(validateManifest(manifest({ ...cat, vrm: '0' })).ok).toBe(true);
    expect(validateManifest(manifest({ ...cat, vrm: '1' })).ok).toBe(true);
    expect(validateManifest(manifest({ ...cat, vrm: '2' })).ok).toBe(false);
  });

  it('refuses the wrong version and junk', () => {
    expect(MANIFEST_VERSION).toBe('2.5.0');
    expect(validateManifest({ manifestVersion: '1.0.0', items: [] }).ok).toBe(false);
    expect(validateManifest({ manifestVersion: '0.1', items: [] }).ok).toBe(false);
    expect(validateManifest(null).ok).toBe(false);
    expect(validateManifest(manifest('cat')).ok).toBe(false);
  });
});

describe('mayDistribute', () => {
  it('keeps non-commercial and "not sure" models in school, with a plain reason', () => {
    expect(mayDistribute({ licence: 'CC0-1.0', displayName: 'Cat' })).toEqual({ allowed: true });
    expect(mayDistribute({ licence: 'CC-BY-4.0', displayName: 'Cat' })).toEqual({ allowed: true });
    const nc = mayDistribute({ licence: 'CC-BY-NC-4.0', displayName: 'Dragon' });
    expect(nc.allowed).toBe(false);
    if (!nc.allowed) expect(nc.reason).toMatch(/Dragon/);
    expect(mayDistribute({ licence: 'not-sure', displayName: 'Robot' }).allowed).toBe(false);
  });

  it('lets Alice’s gallery models leave the school, shipped or from a world (decision 0096)', () => {
    for (const licence of ['alice-gallery', 'permission'] as const)
      expect(mayDistribute({ licence, displayName: 'Owl' })).toEqual({ allowed: true });
  });
});

describe('creditLines', () => {
  it('lists each model once, in a stable order', () => {
    const lines = creditLines([
      { id: 'b' as never, credit: 'B by someone' },
      { id: 'a' as never, credit: 'A by someone' },
      { id: 'b' as never, credit: 'B by someone' },
    ]);
    expect(lines).toEqual(['A by someone', 'B by someone']);
  });
});
