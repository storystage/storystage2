import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  ageToMacro,
  peopleTable,
  skinFor,
  straightHem,
  validatePeople,
  type Person,
} from './people.ts';

/** The twins and the three sisters, one family: all fair-haired, with shaped faces. */
const FAMILY = ['p38', 'p39', 'p40', 'p41', 'p42'];
/** The three toddlers: no relation, but each with a toddler's rounder face. */
const TODDLERS = ['p44', 'p45', 'p46'];

const person = (over: Partial<Person> = {}): Person => ({
  id: 'p01',
  name: 'Alfie',
  description: 'a boy of 6 with short brown hair, in a blue shirt and jeans',
  ageYears: 6,
  gender: 0.7,
  build: { weight: 0.5, muscle: 0.5, height: 0.5, proportions: 0.5 },
  ancestry: { african: 0, asian: 0, caucasian: 1 },
  eyes: 'blue',
  hair: 'short02',
  eyebrows: 'eyebrow001',
  clothes: ['male_casualsuit01'],
  shoes: 'shoes01',
  ...over,
});

describe('ageToMacro', () => {
  it("follows MakeHuman's age slider: 1, 11, 25 and 90 years at 0, 0.1875, 0.5 and 1", () => {
    expect(ageToMacro(1)).toBe(0);
    expect(ageToMacro(11)).toBeCloseTo(0.1875);
    expect(ageToMacro(25)).toBe(0.5);
    expect(ageToMacro(90)).toBe(1);
    expect(ageToMacro(6)).toBeCloseTo(0.09375);
    expect(ageToMacro(57.5)).toBeCloseTo(0.75);
  });
});

describe('skinFor', () => {
  it('chooses the MakeHuman skin by age band, the largest ancestry share and the body', () => {
    expect(skinFor(person())).toBe('young_caucasian_male');
    expect(
      skinFor(
        person({ ageYears: 45, gender: 0.2, ancestry: { african: 0.7, asian: 0, caucasian: 0.3 } }),
      ),
    ).toBe('middleage_african_female');
    expect(
      skinFor(person({ ageYears: 70, ancestry: { african: 0, asian: 1, caucasian: 0 } })),
    ).toBe('old_asian_male');
  });
});

describe('validatePeople', () => {
  it('accepts people made only of assets in the CC0 system pack', () => {
    expect(validatePeople([person(), person({ id: 'p02', hair: null })]).ok).toBe(true);
  });

  it('refuses unknown assets, ancestry that does not add up, odd ages and repeated ids', () => {
    const r = validatePeople([
      person({ hair: 'dreadlocks01' }),
      person({ id: 'p02', ancestry: { african: 0.5, asian: 0, caucasian: 0.2 } }),
      person({ id: 'p03', ageYears: 120 }),
      person({ id: 'p03', clothes: ['hoodie99'] }),
    ]);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    const all = r.errors.join('\n');
    expect(all).toMatch(/hair/);
    expect(all).toMatch(/ancestry/);
    expect(all).toMatch(/age/);
    expect(all).toMatch(/same id/);
    expect(all).toMatch(/hoodie99/);
  });
});

describe('descriptions', () => {
  it('needs one, in plain words that never mention skin colour or ancestry', () => {
    expect(validatePeople([person()]).ok).toBe(true);
    const r = validatePeople([
      person({ description: undefined as never }),
      person({ id: 'p02', description: 'a Caucasian boy of 6' }),
      person({ id: 'p03', description: 'a boy with fair skin' }),
    ]);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors[0]).toMatch(/p01.*needs a description/);
    expect(r.errors[1]).toMatch(/p02.*never by skin colour or ancestry/);
    expect(r.errors[2]).toMatch(/p03.*never by skin colour or ancestry/);
  });
});

describe('clothes', () => {
  it('refuses a retired outfit and an unknown colour', () => {
    const r = validatePeople([
      person({ clothes: ['female_sportsuit01'] }),
      person({ id: 'p02', clothesColour: 'tartan' as never }),
    ]);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors.join('\n')).toMatch(/retired/);
    expect(r.errors.join('\n')).toMatch(/clothesColour/);
  });

  it("refuses a colour on an outfit that can't take one", () => {
    const r = validatePeople([person({ clothesColour: 'teal' })]);
    expect(r).toMatchObject({ ok: false, errors: [expect.stringMatching(/can't be recoloured/)] });
    expect(
      validatePeople([person({ clothes: ['male_casualsuit03'], clothesColour: 'teal' })]).ok,
    ).toBe(true);
  });

  it('shows the colour in the review table', () => {
    expect(peopleTable([person({ clothesColour: 'teal' })])).toContain(
      'male_casualsuit01 (teal), shoes01',
    );
  });
});

describe('hairTint', () => {
  it('accepts grey, white or fair on someone with hair, and nothing else', () => {
    expect(validatePeople([person({ hairTint: 'grey' })]).ok).toBe(true);
    expect(validatePeople([person({ hairTint: 'white' })]).ok).toBe(true);
    expect(validatePeople([person({ hairTint: 'fair' })]).ok).toBe(true);
    expect(validatePeople([person({ hairTint: 'green' as never })]).ok).toBe(false);
    expect(validatePeople([person({ hair: null, hairTint: 'grey' })]).ok).toBe(false);
  });

  it('shows in the review table', () => {
    expect(peopleTable([person({ hairTint: 'grey' })])).toContain('| short02, tinted grey |');
  });

  it('greys every older person with hair in people.json, and only them; the twins and the sisters are fair', () => {
    const file = fileURLToPath(new URL('../people.json', import.meta.url));
    const people = JSON.parse(readFileSync(file, 'utf8')) as Person[];
    expect(people.filter((p) => p.hairTint === 'fair').map((p) => p.id)).toEqual([
      ...FAMILY,
      ...TODDLERS,
    ]);
    const tinted = people.filter((p) => p.hairTint && p.hairTint !== 'fair').map((p) => p.name);
    expect(tinted).toEqual(
      people.filter((p) => p.ageYears >= 65 && p.hair !== null).map((p) => p.name),
    );
    expect(tinted).toEqual(['Margaret', 'Lin', 'Ravi', 'Eileen', 'George', 'Sorcerer']);
  });
});

describe('hairLength and face (the twins, 22 Dec 2026)', () => {
  it('shortens hair from 0.2 to 1 of its length, on someone with hair', () => {
    expect(validatePeople([person({ hairLength: 0.35 })]).ok).toBe(true);
    expect(validatePeople([person({ hairLength: 1 })]).ok).toBe(true);
    expect(validatePeople([person({ hairLength: 0.1 })]).ok).toBe(false);
    expect(validatePeople([person({ hairLength: 1.5 })]).ok).toBe(false);
    expect(validatePeople([person({ hair: null, hairLength: 0.5 })]).ok).toBe(false);
  });

  it('shapes a face with the listed targets only, each above 0 and up to 1', () => {
    expect(
      validatePeople([person({ face: { 'head-round': 0.5, 'l-cheek-volume-incr': 1 } })]).ok,
    ).toBe(true);
    expect(validatePeople([person({ face: { 'head-age-incr': 0.5 } })]).ok).toBe(false);
    expect(validatePeople([person({ face: { 'head-round': 0 } })]).ok).toBe(false);
    expect(validatePeople([person({ face: { 'head-round': 2 } })]).ok).toBe(false);
    expect(validatePeople([person({ face: ['head-round'] as never })]).ok).toBe(false);
  });

  it('shapes only the twins, the sisters and the toddlers, and gives the twins the same face and ponytail', () => {
    const file = fileURLToPath(new URL('../people.json', import.meta.url));
    const people = JSON.parse(readFileSync(file, 'utf8')) as Person[];
    const shaped = people.filter((p) => p.face || p.hairLength);
    expect(shaped.map((p) => p.id)).toEqual(FAMILY);
    expect(shaped[0]!.face).toEqual(shaped[1]!.face);
    expect(shaped.slice(0, 2).map((p) => [p.hair, p.hairLength])).toEqual([
      ['ponytail01', 0.35],
      ['ponytail01', 0.35],
    ]);
  });
});

describe('a dress for a child (the sisters, 23 Dec 2026)', () => {
  const dress = { clothes: ['female_elegantsuit01'], clothesColour: 'coral' } as const;
  const ok = (over: Partial<Person>) => validatePeople([person(over)]).ok;

  it('puts a top in a listed colour under the blouse, and under nothing else', () => {
    expect(ok({ ...dress, underTop: 'white' })).toBe(true);
    expect(ok({ ...dress, underTop: 'tartan' as never })).toBe(false);
    expect(ok({ clothes: ['male_casualsuit03'], underTop: 'white' })).toBe(false);
  });

  it('takes a cup size from 0 to 1', () => {
    expect(ok({ ...dress, cupsize: 0 })).toBe(true);
    expect(ok({ ...dress, cupsize: 1.2 })).toBe(false);
  });

  it('shows the top in the review table', () => {
    expect(peopleTable([person({ ...dress, underTop: 'white' })])).toContain(
      'white under-top (made)',
    );
  });

  it('dresses the three sisters alike, and gives each a face of her own', () => {
    const file = fileURLToPath(new URL('../people.json', import.meta.url));
    const people = JSON.parse(readFileSync(file, 'utf8')) as Person[];
    const family = people.filter((p) => FAMILY.includes(p.id));
    const [twin, , ...sisters] = family;
    expect(sisters.map((p) => p.ageYears)).toEqual([18, 17, 11]);
    for (const p of sisters) {
      expect(p).toMatchObject({ hairTint: 'fair', ancestry: twin!.ancestry });
      expect(p).toMatchObject({ skirtLength: 'ankle', underTop: 'white' });
    }
    // Her own head shape, brows, eyes and hair: the first trial's three faces were too alike.
    for (const of of [
      (p: Person) => Object.keys(p.face!).find((t) => /^head-(oval|round|square)$/.test(t)),
      (p: Person) => p.eyebrows,
      (p: Person) => p.eyes,
      (p: Person) => p.hair,
    ])
      expect(new Set(sisters.map(of)).size).toBe(3);
    expect(sisters.find((p) => p.ageYears < 12)!.cupsize).toBe(0);
  });
});

describe("the wizard's robe and hat", () => {
  const robe = { clothes: ['maciekg_wizard_robe'], clothesColour: 'purple' } as const;
  const ok = (over: Partial<Person>) => validatePeople([person(over)]).ok;

  it('takes the robe in a colour, alone or with its hat', () => {
    expect(ok(robe)).toBe(true);
    expect(ok({ ...robe, hat: 'maciekg_wizard_hat' })).toBe(true);
    expect(ok({ clothes: ['maciekg_wizard_robe'] })).toBe(false);
    expect(ok({ ...robe, pattern: 'dots' })).toBe(false);
  });

  it('takes the hat only with the robe, and neither in the other one’s place', () => {
    expect(ok({ hat: 'maciekg_wizard_hat' })).toBe(false);
    expect(ok({ ...robe, hat: 'maciekg_wizard_robe' })).toBe(false);
    expect(ok({ ...robe, clothes: ['maciekg_wizard_hat'] })).toBe(false);
  });
});

describe('glasses', () => {
  it('accepts plain frames from the CC0 glasses pack, and nothing else', () => {
    expect(validatePeople([person({ glasses: 'kwnet_at_optical_glasses' })]).ok).toBe(true);
    expect(validatePeople([person({ glasses: 'ews_3d_glasses' })]).ok).toBe(false);
    expect(validatePeople([person({ glasses: 'toigo_round_glasses_leopard' })]).ok).toBe(false);
  });

  it('shows in the review table', () => {
    expect(peopleTable([person({ glasses: 'kwnet_at_optical_glasses' })])).toContain(
      'male_casualsuit01, shoes01, kwnet_at_optical_glasses |',
    );
  });

  it('are worn by five people of mixed ages in people.json, and their descriptions say so', () => {
    const file = fileURLToPath(new URL('../people.json', import.meta.url));
    const people = JSON.parse(readFileSync(file, 'utf8')) as Person[];
    const wearing = people.filter((p) => p.glasses);
    expect(wearing.map((p) => [p.name, p.ageYears])).toEqual([
      ['Kai', 8],
      ['Oskar', 13],
      ['Hannah', 36],
      ['Chen', 45],
      ['Margaret', 72],
    ]);
    for (const p of wearing) expect(p.description).toMatch(/glasses/);
  });
});

describe('headwear and hearing aids', () => {
  const file = fileURLToPath(new URL('../people.json', import.meta.url));
  const people = JSON.parse(readFileSync(file, 'utf8')) as Person[];
  const ok = (over: Partial<Person>) => validatePeople([person(over)]).ok;

  it('accepts the four kinds in a listed colour; a hijab, turban or patka hides the hair', () => {
    expect(ok({ hair: null, headwear: { kind: 'hijab', colour: 'navy' } })).toBe(true);
    expect(ok({ hair: null, headwear: { kind: 'turban', colour: 'saffron' } })).toBe(true);
    expect(ok({ hair: null, headwear: { kind: 'patka', colour: 'black' } })).toBe(true);
    expect(ok({ headwear: { kind: 'kippah', colour: 'navy' } })).toBe(true);
    expect(ok({ headwear: { kind: 'hijab', colour: 'navy' } })).toBe(false);
    expect(ok({ headwear: { kind: 'beret' as never, colour: 'navy' } })).toBe(false);
    expect(ok({ headwear: { kind: 'kippah', colour: 'gold' as never } })).toBe(false);
    expect(ok({ hat: 'fedora01', headwear: { kind: 'kippah', colour: 'navy' } })).toBe(false);
  });

  it('accepts hearing aids in a listed colour', () => {
    expect(ok({ hearingAids: 'purple' })).toBe(true);
    expect(ok({ hearingAids: 'gold' as never })).toBe(false);
  });

  it('shows in the review table', () => {
    const table = peopleTable([
      person({ hair: null, headwear: { kind: 'hijab', colour: 'navy' }, hearingAids: 'beige' }),
    ]);
    expect(table).toContain('| covered |');
    expect(table).toContain('hijab (navy, made), hearing aids (beige, made) |');
  });

  it('are worn by the seven people of 16 Nov, and their descriptions say so', () => {
    expect(people.filter((p) => p.headwear).map((p) => [p.name, p.headwear!.kind])).toEqual([
      ['Maryam', 'hijab'],
      ['Samira', 'hijab'],
      ['Arjan', 'patka'],
      ['Gurdeep', 'turban'],
      ['Eli', 'kippah'],
    ]);
    expect(people.filter((p) => p.hearingAids).map((p) => [p.name, p.hearingAids])).toEqual([
      ['Poppy', 'purple'],
      ['George', 'beige'],
    ]);
    for (const p of people.filter((x) => x.headwear))
      expect(p.description).toContain(p.headwear!.kind);
    for (const p of people.filter((x) => x.hearingAids))
      expect(p.description).toContain('hearing aids');
  });
});

describe('trousersColour', () => {
  const file = fileURLToPath(new URL('../people.json', import.meta.url));
  const people = JSON.parse(readFileSync(file, 'utf8')) as Person[];
  const ok = (over: Partial<Person>) => validatePeople([person(over)]).ok;

  it('recolours the jeans of an outfit with jeans, in a listed colour', () => {
    expect(ok({ clothes: ['male_casualsuit03'], trousersColour: 'navy' })).toBe(true);
    expect(ok({ clothes: ['male_casualsuit05'], trousersColour: 'khaki' })).toBe(true);
    expect(ok({ clothes: ['male_casualsuit03'], trousersColour: 'pink' as never })).toBe(false);
    expect(ok({ clothes: ['male_casualsuit01'], trousersColour: 'grey' })).toBe(false);
    expect(ok({ clothes: ['female_elegantsuit01'], trousersColour: 'grey' })).toBe(false);
  });

  it('shows in the review table', () => {
    expect(
      peopleTable([person({ clothes: ['male_casualsuit03'], trousersColour: 'navy' })]),
    ).toContain('male_casualsuit03, navy trousers, shoes01');
  });

  it("isn't every child in jeans: six in other trousers, and their descriptions say so", () => {
    const children = people.filter((p) => p.ageYears <= 12);
    const inTrousers = children.filter((p) => p.trousersColour);
    expect(inTrousers.map((p) => p.name)).toEqual(['Kai', 'Rhys', 'Zain', 'Arjan', 'Eli', 'Otis']);
    for (const p of inTrousers) expect(p.description).toContain(`${p.trousersColour} trousers`);
    expect(children.filter((p) => !/jeans/.test(p.description)).length).toBeGreaterThan(
      children.length / 2,
    );
  });
});

describe('peopleTable', () => {
  it('describes each person in plain words for review', () => {
    const table = peopleTable([
      person({ build: { weight: 0.8, muscle: 0.5, height: 0.7, proportions: 0.5 } }),
    ]);
    expect(table).toContain(
      '| 1 | Alfie | 6 | taller, larger | Caucasian 100% | young_caucasian_male | short02 | blue | male_casualsuit01, shoes01 |',
    );
  });
});

describe('people.json', () => {
  const file = fileURLToPath(new URL('../people.json', import.meta.url));
  const people = JSON.parse(readFileSync(file, 'utf8')) as Person[];

  it('is valid, with 46 people', () => {
    const r = validatePeople(people);
    expect(r.ok ? [] : r.errors).toEqual([]);
    expect(people).toHaveLength(46);
  });

  it('spans children, teenagers, adults and older people', () => {
    const count = (lo: number, hi: number) =>
      people.filter((p) => p.ageYears >= lo && p.ageYears <= hi).length;
    expect(count(6, 12)).toBeGreaterThanOrEqual(8);
    expect(count(13, 17)).toBeGreaterThanOrEqual(5);
    expect(count(18, 64)).toBeGreaterThanOrEqual(8);
    expect(count(65, 90)).toBeGreaterThanOrEqual(4);
  });
});

describe('pattern', () => {
  const ok = (over: Partial<Person>) => validatePeople([person(over)]).ok;
  const shirt = { clothes: ['male_casualsuit03'], clothesColour: 'teal' } as const;

  it('makes a shirt or blouse on its own plain or checked, in its colour', () => {
    expect(ok({ ...shirt, pattern: 'plain' })).toBe(true);
    expect(ok({ ...shirt, pattern: 'checks' })).toBe(true);
    expect(
      ok({ clothes: ['female_elegantsuit01'], clothesColour: 'coral', pattern: 'checks' }),
    ).toBe(true);
    expect(ok({ ...shirt, pattern: 'tartan' as never })).toBe(false);
    expect(ok({ clothes: ['male_casualsuit03'], pattern: 'plain' })).toBe(false);
    expect(ok({ clothes: ['male_casualsuit05'], clothesColour: 'teal', pattern: 'plain' })).toBe(
      false,
    );
  });

  it('shows in the review table', () => {
    expect(peopleTable([person({ ...shirt, pattern: 'checks' })])).toContain(
      'male_casualsuit03 (teal, checks), shoes01',
    );
  });
});

describe('straightHem', () => {
  it('levels every skirt, not trousers', () => {
    expect(straightHem({ clothes: ['female_elegantsuit01'] })).toBe(true);
    expect(straightHem({ clothes: ['male_casualsuit03'] })).toBe(false);
  });
});

describe('more patterns, and a long skirt', () => {
  const ok = (over: Partial<Person>) => validatePeople([person(over)]).ok;
  const blouse = { clothes: ['female_elegantsuit01'], clothesColour: 'rose' } as const;

  it('takes spots, flowers and flecks as well as plain and checks', () => {
    for (const pattern of ['dots', 'flowers', 'flecks'] as const)
      expect(ok({ ...blouse, pattern })).toBe(true);
  });

  it('lengthens only the skirt, to the ankle', () => {
    expect(ok({ ...blouse, skirtLength: 'ankle' })).toBe(true);
    expect(ok({ ...blouse, skirtLength: 'floor' as never })).toBe(false);
    expect(ok({ clothes: ['male_casualsuit03'], skirtLength: 'ankle' })).toBe(false);
    expect(peopleTable([person({ ...blouse, skirtLength: 'ankle' })])).toContain(
      'skirt to the ankle',
    );
  });
});

describe('suitColour', () => {
  const ok = (over: Partial<Person>) => validatePeople([person(over)]).ok;
  const suit = { clothes: ['male_elegantsuit01'] } as const;

  it('recolours only the suit, in a listed colour, not with clothesColour', () => {
    expect(ok({ ...suit, suitColour: 'navy' })).toBe(true);
    expect(ok({ ...suit, suitColour: 'pink' as never })).toBe(false);
    expect(ok({ clothes: ['male_casualsuit03'], suitColour: 'navy' })).toBe(false);
    expect(ok({ ...suit, suitColour: 'navy', clothesColour: 'teal' })).toBe(false);
    expect(peopleTable([person({ ...suit, suitColour: 'brown' })])).toContain('brown suit');
  });
});
