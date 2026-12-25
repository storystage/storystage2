import { readFileSync } from 'node:fs';
import { backstageId, jointName } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { importAliceWorld } from './import.ts';
import { aliceKeyOf, aliceModelsFrom } from './models.ts';
import { smallAliceWorld } from './testing.ts';

const item = (id: string, height = 0.3) => ({ id: backstageId(id), defaultSize: { height } });

describe('aliceKeyOf (spec 19, 4.2)', () => {
  it('is the folder and the model, without the theme folder', () => {
    expect(aliceKeyOf('Quadruped/Cat/AbyssinianCat')).toBe('Quadruped/AbyssinianCat');
    expect(aliceKeyOf('Prop/Trees/Plants/MangoTree')).toBe('Prop/MangoTree');
    expect(aliceKeyOf('Prop/MangoTree')).toBe('Prop/MangoTree');
  });

  it('is null for a model that isn’t from Alice’s gallery', () => {
    expect(aliceKeyOf('kaykit/Biped/knight')).toBeNull();
    expect(aliceKeyOf('makehuman/Biped/child-7-afro')).toBeNull();
    expect(aliceKeyOf('Prop')).toBeNull();
  });
});

describe('aliceModelsFrom', () => {
  it('says how far a model is turned from the way Alice’s faces, and only for one that is', () => {
    const poster = { key: 'Prop/CircusPoster', variant: 'ADELAIDE' };
    const models = aliceModelsFrom({
      items: [
        { ...item('alice/Prop/poster', 2), alice: { ...poster, turn: 90 } },
        { ...item('alice/Prop/tent', 5), alice: { key: 'Prop/Tent', variant: 'DEFAULT' } },
      ],
    });
    expect(models.get('Prop/CircusPoster/ADELAIDE')).toMatchObject({ turn: 90 });
    expect(models.get('Prop/Tent')).not.toHaveProperty('turn');
  });

  it('keys each Alice gallery model as the import asks, with its height', () => {
    const models = aliceModelsFrom({
      items: [item('kaykit/Biped/knight'), item('Quadruped/Cat/AbyssinianCat', 0.25)],
    });
    expect([...models]).toEqual([
      ['Quadruped/AbyssinianCat', { id: 'Quadruped/Cat/AbyssinianCat', height: 0.25 }],
    ]);
  });

  it('keeps the first by id when two share a key, and no height that isn’t one', () => {
    const models = aliceModelsFrom({
      items: [item('Prop/Trees/MangoTree', 0), item('Prop/Fruit/MangoTree', 4)],
    });
    expect(models.get('Prop/MangoTree')).toEqual({ id: 'Prop/Fruit/MangoTree', height: 4 });
    expect(aliceModelsFrom({ items: [item('Prop/MangoTree', 0)] }).get('Prop/MangoTree')).toEqual({
      id: 'Prop/MangoTree',
      height: null,
    });
  });

  it('gives the import Backstage’s model, scaled to Alice’s size, with nothing to report', () => {
    const models = aliceModelsFrom({ items: [item('Quadruped/Cat/AbyssinianCat', 0.3)] });
    const result = importAliceWorld(smallAliceWorld(), { models });
    if (!result.ok) throw new Error(result.problem.message);
    const cat = result.production.scenes[0]!.setup.objects[0]!;
    expect(cat.model).toBe('Quadruped/Cat/AbyssinianCat');
    expect(cat.transform.scale.y).toBeCloseTo(2, 6); // Alice's 0.6 m over Backstage's 0.3 m
    expect(result.report.counts.model).toBe(0);
  });

  it('finds an item that names its Alice model by key and variant, and by key as its default', () => {
    const named = (id: string, key: string, variant: string, height = 1) => ({
      ...item(id, height),
      alice: { key, variant },
    });
    const models = aliceModelsFrom({
      items: [
        named('class/Quadruped/bear-polar', 'Quadruped/Bear', 'POLAR', 2),
        named('class/Quadruped/bear-brown', 'Quadruped/Bear', 'BROWN', 2.2),
        named('class/Prop/terrain-flat-moon', 'Prop/Terrain', 'FLAT_MOON'),
        named('class/Prop/zuma-rock', 'Prop/ZumaRock', 'DEFAULT'),
        // An id that's a gallery path, for a key an item named already: that item wins.
        item('Prop/Rocks/ZumaRock'),
        item('Quadruped/Cat/AbyssinianCat', 0.25),
      ],
    });
    expect(models.get('Quadruped/Bear/BROWN')?.id).toBe('class/Quadruped/bear-brown');
    expect(models.get('Quadruped/Bear/POLAR')).toEqual({
      id: 'class/Quadruped/bear-polar',
      height: 2,
    });
    // No DEFAULT bear: the key alone is the first by id.
    expect(models.get('Quadruped/Bear')?.id).toBe('class/Quadruped/bear-brown');
    expect(models.get('Prop/Terrain')?.id).toBe('class/Prop/terrain-flat-moon');
    expect(models.get('Prop/ZumaRock')?.id).toBe('class/Prop/zuma-rock');
    expect(models.get('Quadruped/AbyssinianCat')?.id).toBe('Quadruped/Cat/AbyssinianCat');
  });

  it('says how far a model was moved to stand it on the ground, by key and variant', () => {
    const models = aliceModelsFrom({
      items: [
        {
          ...item('alice/Prop/ice-floe', 1.05),
          alice: { key: 'Prop/IceFloe', variant: 'ICE_FLOE1', shift: [0, 0.679, 0] },
        },
      ],
    });
    const floe = { id: 'alice/Prop/ice-floe', height: 1.05, shift: [0, 0.679, 0] };
    expect(models.get('Prop/IceFloe/ICE_FLOE1')).toEqual(floe);
    expect(models.get('Prop/IceFloe')).toEqual(floe);
  });

  it('says which joints a model has, and that a prop has none', () => {
    const models = aliceModelsFrom({
      items: [
        {
          ...item('alice/Biped/cat', 1),
          alice: { key: 'Biped/Cat', variant: 'DEFAULT' },
          joints: [jointName('head')],
        },
        {
          ...item('alice/Transport/biplane', 3),
          alice: { key: 'Aircraft/Biplane', variant: 'DEFAULT' },
          joints: 'prop-only',
        },
      ],
    });
    expect(models.get('Biped/Cat')?.joints).toEqual(['head']);
    expect(models.get('Aircraft/Biplane')?.joints).toEqual([]);
  });

  it('gives the models that take the place of The Sims 2’s, by their own ids, with their names', () => {
    const models = aliceModelsFrom({
      items: [
        { ...item('polypizza/Prop/sofa', 0.8), displayName: 'Sofa' },
        { ...item('polypizza/Prop/teapot', 0.2), displayName: 'Teapot' },
      ],
    });
    expect([...models]).toEqual([
      ['polypizza/Prop/sofa', { id: 'polypizza/Prop/sofa', height: 0.8, name: 'Sofa' }],
    ]);
  });

  it('prefers the DEFAULT variant for the key alone, whatever its id', () => {
    const models = aliceModelsFrom({
      items: [
        { ...item('class/Biped/a-variant'), alice: { key: 'Biped/Fairy', variant: 'WINGS' } },
        { ...item('class/Biped/z-default'), alice: { key: 'Biped/Fairy', variant: 'DEFAULT' } },
      ],
    });
    expect(models.get('Biped/Fairy')?.id).toBe('class/Biped/z-default');
  });

  it('gives the import the variant the world asks for', () => {
    const models = aliceModelsFrom({
      items: [
        {
          ...item('class/Quadruped/cat-other', 0.3),
          alice: { key: 'Quadruped/AbyssinianCat', variant: 'OTHER' },
        },
        {
          ...item('class/Quadruped/cat', 0.3),
          alice: { key: 'Quadruped/AbyssinianCat', variant: 'DEFAULT' },
        },
      ],
    });
    const result = importAliceWorld(smallAliceWorld(), { models });
    if (!result.ok) throw new Error(result.problem.message);
    expect(result.production.scenes[0]!.setup.objects[0]!.model).toBe('class/Quadruped/cat');
    expect(result.report.counts.model).toBe(0);
  });

  it('loads nothing: the page can import it without the importer', () => {
    const source = readFileSync(new URL('./models.ts', import.meta.url), 'utf8');
    const imports = [...source.matchAll(/^import\s+(type\s+)?[^;]*?from\s+'([^']+)'/gms)];
    // All but the swap table are `import type`, which load nothing when it runs, and the table
    // imports nothing itself.
    expect(imports.length).toBeGreaterThan(1);
    expect(imports.filter((m) => !m[1]).map((m) => m[2])).toEqual(['./sims-swaps.ts']);
    const table = readFileSync(new URL('./sims-swaps.ts', import.meta.url), 'utf8');
    expect(table).not.toMatch(/^import/m);
  });
});
