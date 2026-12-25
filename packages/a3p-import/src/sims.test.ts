import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { BackstageItem } from '@storystage/backstage';
import { describe, expect, it } from 'vitest';
import { ALICE_REPLACED } from '@storystage/backstage/alice-gallery';
import { arg, color, make, n, resource, text } from './alice-testing.ts';
import type { AliceNode } from './decode.ts';
import { isSwappedModel, SIMS2_MODELS, simsPerson, simsThing } from './sims.ts';
import { SIMS_DRESSED, SIMS_PEOPLE, SIMS_THINGS, SWAP_MODELS } from './sims-swaps.ts';

describe('the table', () => {
  it('has the licence audit’s 95 Sims 2 models, as gallery keys', () => {
    const csv = readFileSync(
      new URL('../../../docs/legal/letters/cmu-sims2-models-left-out.csv', import.meta.url),
      'utf8',
    );
    const keys = csv
      .trim()
      .split(/\r?\n/)
      .slice(1)
      .map((row) => {
        const [, name, folder] = row.split(',');
        return `${folder}/${name}`;
      });
    expect(keys).toHaveLength(95);
    expect([...SIMS2_MODELS].sort()).toEqual(keys.sort());
  });

  it('has one line for each model and its looks, those for some looks first', () => {
    const lines = SIMS_THINGS.map(([key, looks]) => `${key} ${looks}`);
    expect(new Set(lines).size).toBe(lines.length);
    for (const [i, [key, looks]] of SIMS_THINGS.entries())
      if (looks === '') expect(SIMS_THINGS.slice(i + 1).some(([k]) => k === key)).toBe(false);
    for (const [, , what, model] of SIMS_THINGS) {
      expect(what).not.toMatch(/^(the|a|an) /);
      if (model) expect(model).toMatch(/^[a-z-]+\/(Prop|Transport)\/[a-z0-9-]+$/);
    }
  });

  it('has a line for people of every age, sex and tone', () => {
    const lines = SIMS_PEOPLE.map(([age, sex, tone]) => `${age} ${sex} ${tone}`);
    expect(new Set(lines).size).toBe(20);
    const dressed = SIMS_DRESSED.map((row) => row.slice(0, 4).join(' '));
    expect(new Set(dressed).size).toBe(dressed.length);
  });

  // Backstage's own list isn't in the repository: `pnpm backstage:fetch` puts it here, as CI does.
  const list =
    process.env.BACKSTAGE_JSON ??
    fileURLToPath(new URL('../../../.backstage/backstage.json', import.meta.url));
  it.skipIf(!existsSync(list))('names only models Backstage has, of the right class', () => {
    const { items } = JSON.parse(readFileSync(list, 'utf8')) as { items: BackstageItem[] };
    const classOf = new Map<string, string>(items.map((i) => [i.id, i.class]));
    expect([...SWAP_MODELS].filter((id) => !classOf.has(id))).toEqual([]);
    for (const [key, , , model] of SIMS_THINGS)
      if (model)
        expect(classOf.get(model), key).toBe(key.startsWith('Prop/') ? 'Prop' : 'Transport');
    for (const id of SWAP_MODELS) if (id.includes('/Biped/')) expect(classOf.get(id)).toBe('Biped');
  });
});

describe('simsThing', () => {
  it('goes by the look where the table does', () => {
    const model = (key: string, look: string) => simsThing(key, look)?.models[0];
    expect(model('Prop/Loveseat', 'PARK_BENCH_GREEN')).toBe('storystage/Prop/park-bench');
    expect(model('Prop/Loveseat', 'QUILTED')).toBe('kenney/Prop/small-sofa');
    expect(model('Prop/Chair', 'COLONIAL_BLUE')).toBe('polyhaven/Prop/leather-dining-chair');
    expect(model('Prop/Chair', 'ORIENTAL_RED')).toBe('kaykit/Prop/blue-dining-chair');
    expect(model('Prop/Lamp', 'STUDIO_BLACK')).toBe('polypizza/Prop/lantern');
    expect(model('Prop/Lamp', 'CLUB_BLUE')).toBe('polypizza/Prop/floor-lamp');
    expect(model('Prop/Bamboo', 'THICKET_DARK_GREEN')).toBe('poly-google/Prop/bamboo');
    expect(simsThing('Prop/Bamboo', 'SHOOT1')).toBeNull();
    expect(simsThing('Prop/Boulder', 'DEFAULT')).toBeNull();
    expect(simsThing('Aircraft/UFO', 'DEFAULT')).toMatchObject({
      what: 'flying saucer',
      models: ['poly-google/Transport/flying-saucer'],
    });
  });
});

/** `new AdultPersonResource(Gender.FEMALE, …)`, as an `.a3p` has a person. */
const person = (age: string, ...parts: AliceNode[]) =>
  n('InstanceCreation', {
    constructor: n(
      'JavaConstructor',
      {},
      {
        java: {
          kind: 'constructor',
          declaringClass: `org.lgna.story.resources.sims2.${age}PersonResource`,
          parameters: [],
        },
      },
    ),
    requiredArguments: parts.map((p) => arg(p)),
  });
/** One of a person's parts: `Gender.FEMALE`. */
const part = (cls: string, name: string) => {
  const field = resource('sims2', cls, name);
  (field.props['field'] as AliceNode & { java: { declaringClass: string } }).java.declaringClass =
    `org.lgna.story.resources.sims2.${cls}`;
  return field;
};

describe('simsPerson', () => {
  it('goes by age, sex and nearest skin tone, a tone or a colour', () => {
    const line = (r: AliceNode) => simsPerson(r)?.line;
    expect(line(person('Elder', part('Gender', 'MALE'), part('BaseSkinTone', 'DARKER')))).toBe(
      'Elder MALE darker',
    );
    expect(line(person('Child', part('Gender', 'FEMALE'), part('BaseSkinTone', 'LIGHT')))).toBe(
      'Child FEMALE lighter',
    );
    // Alice's own colours for LIGHT and DARK, and one a learner chose.
    expect(line(person('Teen', part('Gender', 'MALE'), color(0.741, 0.506, 0.353)))).toBe(
      'Teen MALE lighter',
    );
    expect(line(person('Teen', part('Gender', 'MALE'), color(0.62, 0.4, 0.227)))).toBe(
      'Teen MALE darker',
    );
    expect(line(person('Adult', part('Gender', 'FEMALE'), color(0.1, 0.1, 0.1)))).toBe(
      'Adult FEMALE darker',
    );
  });

  it('gives a child in costume a child of the same sex and tone in it, never a grown-up', () => {
    for (const [sex, tone, what, who] of [
      ['FEMALE', 'DARK', 'girl', 'amara'],
      ['FEMALE', 'LIGHT', 'girl', 'isla'],
      ['MALE', 'DARK', 'boy', 'kofi'],
      ['MALE', 'LIGHT', 'boy', 'rhys'],
    ] as const)
      for (const costume of ['Pirate', 'Astronaut']) {
        const rest = [part('Gender', sex), part('BaseSkinTone', tone)];
        const outfit = part(`ChildFullBodyOutfit${costume}`, 'RED_STRIPE');
        // Alice writes the outfit before or after the rest, so the order can't matter.
        for (const parts of [
          [...rest, outfit],
          [outfit, ...rest],
        ])
          expect(simsPerson(person('Child', ...parts))).toMatchObject({
            what: `${what} ${costume.toLowerCase()}`,
            models: [`storystage/Biped/${who}-${costume.toLowerCase()}`],
          });
      }
    // Any other age with no costume of its own keeps its age, in everyday clothes.
    const teen = person('Teen', part('Gender', 'MALE'), part('TeenFullBodyOutfitPirate', 'RED'));
    expect(simsPerson(teen)).toMatchObject({ what: 'teenage boy in pirate costume' });
    expect(simsPerson(teen)!.models[0]).toMatch(/^makehuman/);
  });

  it('gives a grown-up astronaut or pirate one', () => {
    const dressed = (cls: string) =>
      simsPerson(person('Adult', part('Gender', 'MALE'), part(cls, 'WHITE')));
    expect(dressed('AdultFullBodyOutfitAstronaut')?.what).toBe('astronaut');
    expect(dressed('FemaleAdultFullBodyOutfitPirate')?.what).toBe('pirate');
    expect(dressed('MaleAdultFullBodyOutfitKilt')?.what).toBe('man');
  });

  it('reads an .a3w’s, which says it all in a name', () => {
    const said = (name: string) => simsPerson(person('', text(name)));
    expect(
      said('Person/ADULT_FEMALE_DARK_Color(0.62,0.4,0.227)_LIGHT_BLUE_GREY_0.1_WHITE_HUMAN_00'),
    ).toMatchObject({ line: 'Adult FEMALE darker', what: 'woman' });
    expect(said('Person/TODDLER_MALE_LIGHTER_x')?.line).toBe('Toddler MALE lighter');
    // One it can't read is still a person, and never opened.
    expect(said('Person/SOMEBODY')).toMatchObject({ what: 'person', models: [] });
  });

  it('is null for anything else', () => {
    expect(simsPerson(null)).toBeNull();
    expect(simsPerson(make('Size', 1, 2, 3))).toBeNull();
    expect(simsPerson(resource('prop', 'Chair'))).toBeNull();
    // A learner's own model, whose name ends as theirs do (S1's review of #1270).
    expect(simsPerson(person('Snow', part('Gender', 'MALE')))).toBeNull();
    expect(
      isSwappedModel({ name: 'SnowPerson', maker: '', folder: 'models/SnowPerson/' }, ''),
    ).toBe(false);
  });
});

describe('isSwappedModel', () => {
  const model = (name: string, maker: string, folder = name) => ({
    name,
    maker,
    folder: `models/${folder}/`,
  });
  it.each([
    ['one made by EA, whatever it’s called', model('Zog', 'EA'), 'DEFAULT'],
    ['one by EA’s full name', model('Zog', 'Electronic Arts Inc.'), 'DEFAULT'],
    ['the bookcase, whose record names no maker', model('Bookcase', ''), 'DEFAULT'],
    ['one with a maker of Alice’s own gallery', model('Box', 'Laura Paoletti'), 'DEFAULT'],
    ['one renamed, in its own folder', model('Zog', '', 'Chair'), 'DEFAULT'],
    ['a person', model('Person', ''), 'ADULT_FEMALE_DARK'],
    ['one by the name older Alice gave it', model('UFOProp', ''), 'DEFAULT'],
    ['the bamboo that wears its picture', model('Bamboo', 'Matt Kline'), 'THICKET_LIGHT_GREEN'],
  ])('is true for %s', (_what, m, look) => {
    expect(isSwappedModel(m, look)).toBe(true);
  });

  it('is false for Alice’s own, other bamboo, and a learner’s own of the same name', () => {
    expect(isSwappedModel(model('Boulder', 'Laura Paoletti'), 'DEFAULT')).toBe(false);
    expect(isSwappedModel(model('Bamboo', 'Matt Kline'), 'CLUSTER1')).toBe(false);
    expect(isSwappedModel(model('Chair', 'Sam'), 'DEFAULT')).toBe(false);
  });
});

describe('Alice’s own that copy a real brand', () => {
  const cola = (maker: string, name = 'ColaBottle', folder = name) => ({
    name,
    maker,
    folder: `models/${folder}/`,
  });

  it('are in the table, and aren’t counted with The Sims 2’s', () => {
    expect(simsThing('Prop/ColaBottle', 'DEFAULT')).toMatchObject({
      what: 'cola bottle',
      brand: true,
    });
    expect(simsThing('Prop/Sofa', 'DEFAULT')).not.toHaveProperty('brand');
    expect(SIMS2_MODELS.has('Prop/ColaBottle')).toBe(false);
  });

  it('get the model S4’s list gives, which the build and the import of a file read too', () => {
    for (const [key, model] of Object.entries(ALICE_REPLACED))
      expect(simsThing(key, 'DEFAULT'), key).toMatchObject({ models: [model], brand: true });
  });

  it('are never unpacked, by their maker, no maker or their folder, but a learner’s own is', () => {
    for (const m of [cola('Laura Paoletti'), cola(''), cola('', 'Zog', 'ColaBottle')])
      expect(isSwappedModel(m, 'DEFAULT')).toBe(true);
    expect(isSwappedModel(cola('Sam'), 'DEFAULT')).toBe(false);
    expect(isSwappedModel(cola('Laura Paoletti', 'Boulder'), 'DEFAULT')).toBe(false);
    expect(isSwappedModel(cola('EA', 'Sofa'), 'DEFAULT')).toBe(true);
  });
});
