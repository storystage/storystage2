/**
 * The Sims 2's models in an Alice world, and what takes their place (decision 0095, point 3; spec
 * 19, section 11). Alice's gallery has 95 of them, two bamboo that wear one's picture, and all its
 * people: Electronic Arts' art, which StoryStage never opens, shows or saves. Each object gets
 * Backstage's closest model from `sims-swaps.ts`, or a labelled stand-in where nothing is close.
 */
import { isAliceMaker } from '@storystage/backstage/alice-gallery';
import { listProp, nodeProp, textProp, type AliceNode } from './decode.ts';
import {
  BRAND_THINGS,
  PEOPLE,
  SIMS_DRESSED,
  SIMS_PEOPLE,
  SIMS_THINGS,
  type Age,
  type Sex,
  type Tone,
} from './sims-swaps.ts';

/** One line of the table, for one object. */
export interface SimsMatch {
  /** The line, so people take turns along it. */
  readonly line: string;
  /** What it is: "sailing boat". */
  readonly what: string;
  /** Backstage's models for it, in the order they're used; none for a labelled stand-in. */
  readonly models: readonly string[];
  /** Set for one of Alice's own that copies a real brand: it isn't The Sims 2's. */
  readonly brand?: true;
}

/** The 95 Sims 2 models, as `<class folder>/<name>` keys. Bamboo is Alice's own, bar two looks. */
export const SIMS2_MODELS: ReadonlySet<string> = new Set(
  SIMS_THINGS.map(([key]) => key).filter((key) => key !== 'Prop/Bamboo'),
);

/** The names alone. No other gallery model shares one, so a renamed folder doesn't hide them. */
const SIMS2_NAMES: ReadonlySet<string> = new Set([
  ...[...SIMS2_MODELS].map((k) => k.split('/')[1]!),
  // Older Alice's names for two of them, whose classes Alice still has.
  'HelicopterProp',
  'UFOProp',
  // Its people: `Person`, and older worlds' `AdultPerson` and so on.
  ...['', 'Toddler', 'Child', 'Teen', 'Adult', 'Elder'].map((age) => `${age}Person`),
]);

/** The line for a gallery model and look, or null if it isn't one of The Sims 2's. */
export function simsThing(key: string, variant: string): SimsMatch | null {
  const row = SIMS_THINGS.find(
    ([k, looks]) =>
      k === key && (looks === '' || looks.split(' ').some((look) => variant.startsWith(look))),
  );
  if (!row) return null;
  const [, looks, what, model] = row;
  return {
    line: `${key} ${looks}`,
    what,
    models: model === null ? [] : [model],
  };
}

/** The line for one of Alice's own models that copies a real brand (its cola bottle), or null. */
export function brandThing(key: string): SimsMatch | null {
  const row = BRAND_THINGS.find(([k]) => k === key);
  if (!row) return null;
  const [, , what, model] = row;
  return { line: key, what, models: model === null ? [] : [model], brand: true };
}

/** Alice's own colours for its four skin tones, read from Alice 3.9.1. */
const TONES: readonly (readonly [Tone, number, number, number])[] = [
  ['lighter', 206, 148, 115],
  ['lighter', 189, 129, 90],
  ['darker', 158, 102, 58],
  ['darker', 102, 54, 13],
];

/** The skin tone nearest a colour whose parts are 0 to 1. */
function nearestTone([r, g, b]: readonly number[]): Tone {
  const far = ([, x, y, z]: (typeof TONES)[number]) =>
    (r! * 255 - x) ** 2 + (g! * 255 - y) ** 2 + (b! * 255 - z) ** 2;
  return TONES.reduce((best, tone) => (far(tone) < far(best) ? tone : best))[0];
}

const AGES: Readonly<Record<string, Age>> = {
  TODDLER: 'Toddler',
  CHILD: 'Child',
  TEEN: 'Teen',
  ADULT: 'Adult',
  ELDER: 'Elder',
};

/**
 * The line for one of Alice's people, or null if `resource`, what the object is made from, isn't
 * one. An `.a3p` says each part (`new AdultPersonResource(Gender.FEMALE, new Color(…), …)`). An
 * `.a3w` says it all in a name (`new PersonResource("Person/ADULT_FEMALE_DARK_Color(…)…")`), which
 * leaves the kind of outfit out, so an astronaut there is a woman or a man.
 */
export function simsPerson(resource: AliceNode | null): SimsMatch | null {
  if (resource?.type !== 'InstanceCreation') return null;
  const java = nodeProp(resource, 'constructor')?.java;
  if (java?.kind !== 'constructor') return null;
  const made = /(?:^|\.)(Toddler|Child|Teen|Adult|Elder)?PersonResource$/.exec(java.declaringClass);
  if (!made) return null;

  let age = made[1] as Age | undefined;
  let sex: Sex | undefined;
  let tone: Tone = 'lighter';
  let costume: string | undefined;
  for (const argument of listProp(resource, 'requiredArguments')) {
    const value = nodeProp(argument, 'expression');
    if (!value) continue;
    const name = value.type === 'StringLiteral' ? textProp(value, 'value') : null;
    if (name) {
      const said =
        /^Person\/(TODDLER|CHILD|TEEN|ADULT|ELDER)_(FEMALE|MALE)_(LIGHT|DARK)(?:ER)?_/.exec(name);
      if (!said) continue;
      age = AGES[said[1]!];
      sex = said[2] as Sex;
      tone = said[3] === 'DARK' ? 'darker' : 'lighter';
      continue;
    }
    const field = nodeProp(value, 'field')?.java;
    if (field?.kind === 'field') {
      const kind = field.declaringClass.slice(field.declaringClass.lastIndexOf('.') + 1);
      if (kind === 'Gender') sex = field.name === 'MALE' ? 'MALE' : 'FEMALE';
      else if (kind === 'BaseSkinTone') tone = field.name.startsWith('DARK') ? 'darker' : 'lighter';
      costume ??= SIMS_DRESSED.find(([ends]) => kind.endsWith(`Outfit${ends}`))?.[0];
      continue;
    }
    // Alice since 3.4 says a skin tone as a colour.
    const colour = nodeProp(value, 'constructor')?.java;
    if (colour?.kind === 'constructor' && colour.declaringClass.endsWith('.Color')) {
      const parts = listProp(value, 'requiredArguments').map(
        (a) => nodeProp(a, 'expression')?.props['value'],
      );
      if (parts.length >= 3 && parts.every((p) => typeof p === 'number'))
        tone = nearestTone(parts as number[]);
    }
  }
  const young = age === 'Toddler' || age === 'Child' || age === 'Teen';
  const dressed = SIMS_DRESSED.find(
    ([ends, a, s, t]) =>
      ends === costume &&
      (a === '' ? !young : a === age) &&
      (s === '' || s === sex) &&
      (t === '' || t === tone),
  );
  if (dressed) {
    const [ends, a, s, t, what, models] = dressed;
    return { line: [ends, a, s, t].join(' '), what, models };
  }
  const row = SIMS_PEOPLE.find(([a, s, t]) => a === age && s === sex && t === tone);
  const what = row?.[3] ?? 'person';
  return {
    line: `${age} ${sex} ${tone}`,
    what: costume ? `${what} in ${costume.toLowerCase()} costume` : what,
    models: (row?.[4] ?? []).map((id) => PEOPLE + id),
  };
}

/** Electronic Arts, as Alice's files name it. */
const isElectronicArts = (maker: string) => /^(ea|electronic arts\b.*)$/i.test(maker);

/**
 * Whether one of an `.a3w`'s models, or one look of it, is The Sims 2's, so its files are never
 * unpacked. Its maker, its name and its folder are all looked at, so changing one isn't enough.
 *
 * A model a learner brought into Alice and called "Chair" isn't one: its maker is somebody else.
 * Alice's 95 records name EA for 94 and nobody for the bookcase, so a blank says nothing, and a
 * maker of Alice's own gallery is a changed record (S1's review, 24 Dec 2026).
 */
export function isSims2Model(
  model: { readonly name: string; readonly folder: string; readonly maker: string },
  look: string,
): boolean {
  const { maker } = model;
  if (isElectronicArts(maker)) return true;
  if (model.name === 'Bamboo') return simsThing('Prop/Bamboo', look) !== null;
  if (maker !== '' && !isAliceMaker(maker)) return false;
  return [model.name, model.folder.split('/')[1] ?? ''].some((name) => SIMS2_NAMES.has(name));
}

/**
 * Whether one of an `.a3w`'s models, or one look of it, is never unpacked, as Backstage's closest
 * takes its place: The Sims 2's, and Alice's own that copy a real brand. A learner's own cola bottle
 * is theirs, as its maker is somebody else.
 */
export const isSwappedModel = (
  model: { readonly name: string; readonly folder: string; readonly maker: string },
  look: string,
): boolean =>
  isSims2Model(model, look) ||
  ((model.maker === '' || isAliceMaker(model.maker)) &&
    [model.name, model.folder.split('/')[1] ?? ''].some((name) => brandThing(`Prop/${name}`)));
