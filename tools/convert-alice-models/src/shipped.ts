/**
 * Carnegie Mellon's Alice models in the shipped Backstage (decision 0096; the owner, 24 Dec 2026):
 * the source list the build reads (`sources/alice.json`), made from the converter's
 * `alice-models.json`. Every converted look goes in, but for the weapons and those the owner hasn't
 * decided on (`HELD_BACK`).
 *
 * The converted files themselves aren't published. The build reads them once from the Backstage
 * folder's `generated/`, which isn't committed, and a later build uses the model it shipped.
 */
import type { AliceRef, AliceTurn, Section } from '@storystage/backstage';
import {
  ALICE_GALLERY,
  ALICE_PAGE,
  aliceSection,
  aliceWords,
  isAliceWeapon,
} from '@storystage/backstage/alice-gallery';
import type { StoryClass } from '@storystage/story-api';
import type { FinishedModel } from './finish.ts';

/** The record of what Carnegie Mellon allowed, which every one of its models names. */
export const CMU_PERMISSION = 'docs/legal/permissions/cmu-alice-models.md';

/**
 * Left out until the owner decides (decision 0096), each with why: a gallery key, or a key and look.
 * The first six carry somebody else's mark, or Alice's own. The rest belong to living religions
 * and cultures, and wait for a check that they're shown with respect. (Three circus posters ship with
 * new artwork, `repaint.ts`.)
 */
export const HELD_BACK: Readonly<Record<string, string>> = {
  'Aircraft/Biplane/PLANE3': 'First World War German crosses',
  'Prop/RedRover': 'the Google Lunar X Prize’s and Carnegie Mellon’s logos',
  'Prop/ColaBottle': 'it copies a well-known cola’s lettering and bottle',
  'Prop/WackAMole': 'its sign is a toy maker’s trade mark',
  'Biped/StuffedTiger': 'Alice’s name on its shirt',
  'Watercraft/PirateShip': 'Alice’s emblem on its sails',
  'Biped/MonkeyKing': 'cultural check',
  'Biped/Rakshasa': 'cultural check',
  'Biped/Curupira': 'cultural check',
  'Biped/Mapinguari': 'cultural check',
  'Slitherer/Nagi': 'cultural check',
  'Quadruped/Yali': 'cultural check',
  'Prop/Shrine': 'cultural check',
  'Prop/ShrineLantern': 'cultural check',
  'Prop/WaterTankShrine': 'cultural check',
  'Prop/PrayerFlags': 'cultural check',
  'Prop/NavajoBlanket': 'cultural check',
  'Prop/Hogan': 'cultural check',
};

/** The two looks of Alice's own bamboo that are The Sims 2's, which are never shipped. */
const SIMS_LOOKS: ReadonlySet<string> = new Set([
  'Prop/Bamboo/THICKET_DARK_GREEN',
  'Prop/Bamboo/THICKET_LIGHT_GREEN',
]);

/** Why a look isn't shipped, or null if it is. */
export function heldBack({ key, variant }: AliceRef): string | null {
  if (isAliceWeapon(key)) return 'a weapon';
  return HELD_BACK[key] ?? HELD_BACK[`${key}/${variant}`] ?? null;
}

/**
 * Names Alice gives that a learner here would read as something else, or as a trade mark. The rest
 * stay as Alice has them (the owner, 24 Dec 2026), odd words and all.
 */
const NAMES: Readonly<Record<string, string>> = {
  'Biped/Mandril': 'Mandrill',
  'Fish/PajamaFish': 'Pyjama fish',
  'Prop/SavanaGrass': 'Savannah grass',
  'Prop/SoccerBall': 'Football',
  'Prop/SoccerGoal': 'Football goal',
  'Prop/WackAMole': 'Mole game',
  'Prop/WackAMoleHammer': 'Mole game hammer',
  'Aircraft/SpaceShip': 'Spaceship',
  'Biped/SnowMan': 'Snowman',
  'Fish/ClownFish': 'Clownfish',
};

/**
 * Models Alice has facing sideways, turned so that a learner sees their front, in degrees about Y.
 * `shipped-cli.ts` turns the file (`turn.ts`) and the list says so, for the Alice import. The
 * posters' picture is on Alice's right-hand side of them: from the front there's only an edge,
 * and from the usual view the blank back.
 */
export const TURNS: Readonly<Record<string, AliceTurn>> = { 'Prop/CircusPoster': 90 };

/** The people, who say so in their themes: the object panel tells them by it (S5, 24 Dec 2026). */
export const PEOPLE: ReadonlySet<string> = new Set(
  [
    'Alice',
    'Freya',
    'IceSkater',
    'Loki',
    'MadHatter',
    'Odin',
    'QueenOfHearts',
    'Skadi',
    'Thor',
    'Valkyrie',
    'Witch',
  ].map((name) => `Biped/${name}`),
);

/** Names inside a look that take a capital letter. */
const PROPER =
  /\b(adelaide|african|asian|carnegie|cheshire|esther|gideon|mars|mellon|nicholas|prenderghast|wonderland)\b/g;

const sentence = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** A look in words, without what the model's own name already says: `LEATHER_BOOK_LIME`, "lime". */
function lookWords(model: string, variant: string): string {
  const own = aliceWords(model);
  let look = aliceWords(variant);
  if (look.startsWith(`${own} `)) look = look.slice(own.length + 1);
  return (
    look
      .replace(/^default ?/, '')
      // Alice writes the number twice: "eight 8".
      .replace(/^(one|two|three|four|five|six|seven|eight|nine|ten) \d+$/, '$1')
      .replace(/\bgray\b/g, 'grey')
      .replace(/\bsavana\b/g, 'savannah')
      .replace(/\bcalculus 3 d\b/g, 'calculus in 3D')
      .replace(/\bprender ghast\b/g, 'prenderghast')
      .replace(/\bdiffuse original\b/g, 'second colour')
      .replace(/\bstory\b/g, 'storey')
      .replace(/^(?:oven mitt )?l$/, 'left')
      .replace(/^(?:oven mitt )?r$/, 'right')
      .replace(PROPER, (w) => sentence(w))
      .trim()
  );
}

/** One entry of `sources/alice.json`, as `tools/backstage-sources` reads it. */
export interface AliceSource {
  readonly id: string;
  readonly displayName: string;
  readonly class: StoryClass;
  readonly section: Section;
  readonly themes: readonly string[];
  readonly licence: 'permission';
  readonly permission: string;
  readonly alice: AliceRef;
  readonly bothSides?: true;
  readonly credit: string;
  readonly page: string;
  readonly fetch: { readonly generated: string };
}

export interface ShippedAlice {
  readonly items: readonly AliceSource[];
  /** The converted file each item's `generated` path is copied from. */
  readonly files: ReadonlyMap<string, string>;
  readonly held: readonly { readonly alice: AliceRef; readonly why: string }[];
}

/**
 * The list, from the converter's models and who made each (`makers.json`: `[maker, year]` as Alice's
 * own files give them). `taken` is the names Backstage's sections already have, as
 * `<section>/<name in lower case>`: a model whose name is taken says it's Alice's. `bothSides` is the
 * looks Alice draws from both sides (`both-sides.json`): a net, leaves, the inside of a coat.
 */
export function planShipped(
  models: readonly FinishedModel[],
  makers: Readonly<Record<string, readonly [string, string]>>,
  taken: ReadonlySet<string>,
  bothSides: ReadonlySet<string> = new Set(),
): ShippedAlice {
  const converted = models
    .filter(
      (m): m is FinishedModel & { variant: string; file: string } =>
        m.problem === null && m.variant !== null && m.file !== null,
    )
    .sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
  const held: { alice: AliceRef; why: string }[] = [];
  const ship: (typeof converted)[number][] = [];
  for (const m of converted) {
    if (!ALICE_GALLERY.has(m.key)) throw new Error(`${m.key} isn't one of Alice's own models.`);
    if (SIMS_LOOKS.has(`${m.key}/${m.variant}`))
      throw new Error(`${m.key}/${m.variant} is one of The Sims 2's.`);
    const alice = { key: m.key, variant: m.variant };
    const why = heldBack(alice);
    if (why) held.push({ alice, why });
    else ship.push(m);
  }
  const looks = new Map<string, number>();
  for (const m of ship) looks.set(m.key, (looks.get(m.key) ?? 0) + 1);

  const names = new Set(taken);
  const ids = new Set<string>();
  const files = new Map<string, string>();
  const items = ship.map((m): AliceSource => {
    const [, model] = m.key.split('/') as [string, string];
    const maker = makers[m.key];
    if (!maker) throw new Error(`Nobody is listed as the maker of ${m.key}, not even a blank.`);
    const storyClass = m.storyClass as StoryClass;
    const section = aliceSection(storyClass, model);
    const own = NAMES[m.key] ?? sentence(aliceWords(model).replace(/\bsavana\b/g, 'savannah'));
    const many = looks.get(m.key)! > 1;
    const look = many ? lookWords(model, m.variant) || 'plain' : '';
    const full = many ? aliceWords(m.variant) : '';
    // A look that says the same as another in fewer words keeps all of its own.
    const choices = [look, full].map((l) => (l ? `${own}, ${l}` : own));
    const name = [...choices, ...choices.map((c) => `${c} (Alice)`)].find(
      (n) => !names.has(`${section}/${n.toLowerCase()}`),
    );
    if (!name) throw new Error(`No free name for ${m.key}/${m.variant}.`);
    names.add(`${section}/${name.toLowerCase()}`);
    const slug = (s: string) => aliceWords(s).replace(/ /g, '-');
    const id = `alice/${storyClass}/${slug(model)}${many ? `-${slug(m.variant)}` : ''}`;
    if (ids.has(id)) throw new Error(`Two models would be ${id}.`);
    ids.add(id);
    const generated = `${id}.glb`;
    files.set(generated, m.file);
    // The year alone: a model with none gives the day it was exported.
    const year = /^\d{4}$/.test(maker[1]) ? maker[1] : '';
    const by = [`${own}${maker[0] ? ` by ${maker[0]}` : ''}`, ...(year ? [year] : [])].join(', ');
    const turn = TURNS[m.key];
    return {
      id,
      displayName: name,
      class: storyClass,
      section,
      themes: PEOPLE.has(m.key) ? ['alice', 'people'] : ['alice'],
      licence: 'permission',
      permission: CMU_PERMISSION,
      alice: { key: m.key, variant: m.variant, ...(turn ? { turn } : {}) },
      ...(bothSides.has(`${m.key}/${m.variant}`) ? { bothSides: true as const } : {}),
      credit: `${by}, from Alice 3, Carnegie Mellon University, changed for StoryStage`,
      page: ALICE_PAGE,
      fetch: { generated },
    };
  });
  return { items, files, held };
}
