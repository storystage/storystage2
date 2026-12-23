import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { validateSources } from '../../backstage-sources/src/sources.ts';
import { humanInfo, sourceList } from './human-info.ts';
import type { Person } from './people.ts';

const person: Person = {
  id: 'p26',
  name: 'Margaret',
  description: 'an older woman of 72 with a grey bob, in a pink striped blouse and pink skirt',
  ageYears: 72,
  gender: 0.15,
  build: { weight: 0.55, muscle: 0.4, height: 0.4, proportions: 0.5 },
  ancestry: { african: 0, asian: 0, caucasian: 1 },
  eyes: 'grey',
  hair: 'bob02',
  hairTint: 'grey',
  eyebrows: 'eyebrow002',
  clothes: ['female_casualsuit02'],
  shoes: 'shoes06',
};

describe('humanInfo', () => {
  it("gives MPFB2 the person's shape, in its macro sliders", () => {
    const info = humanInfo(person);
    expect(info.phenotype).toMatchObject({
      gender: 0.15,
      muscle: 0.4,
      weight: 0.55,
      height: 0.4,
      proportions: 0.5,
      race: { african: 0, asian: 0, caucasian: 1 },
    });
    expect(info.phenotype.age).toBeCloseTo(0.8615, 3);
  });

  it('names assets as files, and uses the game-engine rig and materials', () => {
    expect(humanInfo(person)).toMatchObject({
      name: 'p26',
      rig: 'game_engine',
      hair: 'bob02.mhclo',
      eyebrows: 'eyebrow002.mhclo',
      eyes: 'low-poly.mhclo',
      skin_mhmat: 'old_caucasian_female.mhmat',
      skin_material_type: 'GAMEENGINE',
      clothes_material_type: 'GAMEENGINE',
      clothes: ['female_casualsuit02.mhclo', 'shoes06.mhclo'],
    });
  });

  it('puts glasses on with the clothes, and names them for the Blender script', () => {
    const info = humanInfo({ ...person, glasses: 'kwnet_at_optical_glasses' });
    expect(info.clothes).toEqual([
      'female_casualsuit02.mhclo',
      'shoes06.mhclo',
      'kwnet_at_optical_glasses.mhclo',
    ]);
    // So it keeps their lenses clear, rather than making them solid as other clothes are.
    expect(info.storystage.glasses).toBe('kwnet_at_optical_glasses');
    expect(humanInfo(person).storystage.glasses).toBeNull();
  });

  it('passes on what only the Blender script can do: eye colour and hair tint', () => {
    expect(humanInfo(person)).toMatchObject({ storystage: { eyes: 'grey', hairTint: 'grey' } });
  });

  it('gives MPFB2 the face targets, and the script how long the hair is', () => {
    expect(humanInfo(person).targets).toEqual([]);
    expect(humanInfo(person).storystage.hairLength).toBe(1);
    const round = humanInfo({ ...person, face: { 'head-round': 0.5 }, hairLength: 0.4 });
    expect(round.targets).toEqual([{ target: 'head-round', value: 0.5 }]);
    expect(round.storystage.hairLength).toBe(0.4);
  });

  it('gives MPFB2 the cup size, and the script the under-top as numbers', () => {
    expect(humanInfo(person).phenotype.cupsize).toBe(0.5);
    expect(humanInfo(person).storystage.underTop).toBeNull();
    const orla = humanInfo({ ...person, cupsize: 0, underTop: 'white' });
    expect(orla.phenotype.cupsize).toBe(0);
    expect(orla.storystage.underTop).toEqual([0.92, 0.92, 0.9]);
  });

  it('gives the script the outfit to recolour and the colour as numbers', () => {
    expect(humanInfo({ ...person, clothesColour: 'teal' }).storystage).toMatchObject({
      outfit: 'female_casualsuit02',
      clothesColour: [0.16, 0.56, 0.58],
    });
    expect(humanInfo(person).storystage.clothesColour).toBeNull();
  });

  it('leaves hair empty for someone with none, and adds a hat to the clothes', () => {
    const winston = humanInfo({ ...person, hair: null, hairTint: undefined, hat: 'fedora01' });
    expect(winston.hair).toBe('');
    expect(winston.clothes).toContain('fedora01.mhclo');
    expect(winston.storystage.hairTint).toBeNull();
  });

  it('gives the script the headwear and hearing aids to make, with their colours as numbers', () => {
    const maryam = humanInfo({
      ...person,
      hair: null,
      hairTint: undefined,
      headwear: { kind: 'hijab', colour: 'navy' },
      hearingAids: 'purple',
    });
    expect(maryam.hair).toBe('');
    expect(maryam.storystage.headwear).toEqual({ kind: 'hijab', colour: [0.1, 0.15, 0.35] });
    expect(maryam.storystage.hearingAids).toEqual([0.5, 0.25, 0.75]);
    expect(humanInfo(person).storystage).toMatchObject({ headwear: null, hearingAids: null });
  });
});

describe('sourceList', () => {
  const people = JSON.parse(
    readFileSync(fileURLToPath(new URL('../people.json', import.meta.url)), 'utf8'),
  ) as Person[];

  it("names the author of CC BY clothes in the wearer's credit, and nobody else changes", () => {
    const file = fileURLToPath(new URL('../people.json', import.meta.url));
    const list = sourceList(JSON.parse(readFileSync(file, 'utf8')) as Person[]);
    const credited = list.items.filter((i) => i.licence !== 'CC0-1.0');
    expect(credited.map((i) => [i.id, i.licence, i.credit])).toEqual([
      [
        'makehuman/Biped/p43',
        'CC-BY-4.0',
        'Sorcerer, made with MakeHuman; wizard robe and wizard hat by MaciekG, recoloured (CC BY 4.0), via MakeHuman Community',
      ],
    ]);
  });

  it('makes a valid Backstage source list of generated models', () => {
    const list = sourceList(people);
    expect(validateSources(list).ok).toBe(true);
    expect(list.items).toHaveLength(43);
    expect(list.items[25]).toMatchObject({
      id: 'makehuman/Biped/p26',
      displayName: 'Margaret',
      description:
        'an older woman of 72 with a grey bob and glasses, in a pink flowered blouse and long skirt',
      class: 'Biped',
      section: 'cast',
      licence: 'CC0-1.0',
      credit: 'Margaret, made with MakeHuman (CC0)',
      fetch: { generated: 'makehuman/p26.glb' },
    });
  });

  it('files children, teenagers, adults and older people under themes learners can browse', () => {
    const themes = (id: string) => sourceList(people).items.find((i) => i.id.endsWith(id))!.themes;
    expect(themes('p01')).toEqual(['everyday', 'children']);
    expect(themes('p11')).toEqual(['everyday', 'teenagers']);
    expect(themes('p17')).toEqual(['everyday', 'adults']);
    expect(themes('p26')).toEqual(['everyday', 'older people']);
  });
});
