/**
 * WP3.5: from `people.json` to what the pipeline needs.
 *
 * - `humanInfo`: one person as MPFB2's character dict (`HumanService.deserialize_from_dict`).
 *   The Blender script (`blender/make_people.py`) stays thin, and the decisions are here, tested.
 * - `sourceList`: the people as a Backstage source list (`sources/makehuman.json`), so they get
 *   the same manifest items, joint mapping, provenance and sketches as every other model.
 */
import {
  ageToMacro,
  CLOTHES_COLOURS,
  creditedClothes,
  PIECE_COLOURS,
  ROBE,
  skinFor,
  straightHem,
  SUIT_COLOURS,
  TROUSERS_COLOURS,
  type Person,
} from './people.ts';

/** The skeleton in MPFB2 that matches the joint map's `unreal` convention (spec 17, 2a). */
const RIG = 'game_engine';
/**
 * Plain materials: a base colour texture, which glTF can carry. MPFB2's richer skin materials
 * are shader graphs that an export would lose.
 */
const MATERIAL = 'GAMEENGINE';

export interface HumanInfo {
  readonly name: string;
  readonly phenotype: {
    readonly gender: number;
    readonly age: number;
    readonly muscle: number;
    readonly weight: number;
    readonly proportions: number;
    readonly height: number;
    readonly cupsize: number;
    readonly firmness: number;
    readonly race: { readonly african: number; readonly asian: number; readonly caucasian: number };
  };
  readonly rig: string;
  readonly eyes: string;
  readonly eyebrows: string;
  readonly eyelashes: string;
  readonly tongue: string;
  readonly teeth: string;
  readonly hair: string;
  readonly proxy: string;
  readonly targets: readonly unknown[];
  readonly clothes: readonly string[];
  readonly expressions: readonly unknown[];
  readonly skin_mhmat: string;
  readonly skin_material_type: string;
  readonly eyes_material_type: string;
  readonly clothes_material_type: string;
  readonly skin_material_settings: Readonly<Record<string, unknown>>;
  readonly eyes_material_settings: Readonly<Record<string, unknown>>;
  /** Not MPFB2's: read by `make_people.py`, for what its dict can't say. */
  readonly storystage: {
    readonly displayName: string;
    readonly eyes: string;
    readonly hairTint: 'grey' | 'white' | 'fair' | null;
    /** How long the hair hangs below the nape, as a share of the pack's; 1 leaves it. */
    readonly hairLength: number;
    /** The outfit to recolour, and its colour: red, green and blue from 0 to 1. */
    readonly outfit: string;
    readonly clothesColour: readonly [number, number, number] | null;
    /** The jeans' colour, or null to leave them denim. */
    readonly trousersColour: readonly [number, number, number] | null;
    /** The dark suit's colour, or null to leave it dark. */
    readonly suitColour: readonly [number, number, number] | null;
    /** The shirt's pattern, or null for the pack's stripes. */
    readonly pattern: string | null;
    /** Whether to level a skirt's hem. */
    readonly straightHem: boolean;
    /** Whether the skirt goes to the ankle. */
    readonly longSkirt: boolean;
    /** Whether they wear the wizard's robe, which is dyed `clothesColour` with a gold hem. */
    readonly robe: boolean;
    /** The hat; the wizard's is dyed to match the robe. */
    readonly hat: string | null;
    /** The colour of a top to make under the blouse, or null for none. */
    readonly underTop: readonly [number, number, number] | null;
    /** The glasses, whose lenses stay clear (`make_people.py` exports them as glTF's MASK). */
    readonly glasses: string | null;
    /** Headwear for `make_people.py` to make from the head, and its colour. */
    readonly headwear: {
      readonly kind: string;
      readonly colour: readonly [number, number, number];
    } | null;
    /** The hearing aids' colour, or null for none. */
    readonly hearingAids: readonly [number, number, number] | null;
  };
}

export function humanInfo(p: Person): HumanInfo {
  return {
    name: p.id,
    phenotype: {
      gender: p.gender,
      age: ageToMacro(p.ageYears),
      muscle: p.build.muscle,
      weight: p.build.weight,
      proportions: p.build.proportions,
      height: p.build.height,
      cupsize: p.cupsize ?? 0.5,
      firmness: 0.5,
      race: { ...p.ancestry },
    },
    rig: RIG,
    eyes: 'low-poly.mhclo',
    eyebrows: `${p.eyebrows}.mhclo`,
    eyelashes: 'eyelashes01.mhclo',
    tongue: 'tongue01.mhclo',
    teeth: 'teeth_base.mhclo',
    hair: p.hair === null ? '' : `${p.hair}.mhclo`,
    proxy: '',
    targets: Object.entries(p.face ?? {}).map(([target, value]) => ({ target, value })),
    clothes: [
      ...p.clothes,
      p.shoes,
      ...(p.hat ? [p.hat] : []),
      ...(p.glasses ? [p.glasses] : []),
    ].map((c) => `${c}.mhclo`),
    expressions: [],
    skin_mhmat: `${skinFor(p)}.mhmat`,
    skin_material_type: MATERIAL,
    eyes_material_type: MATERIAL,
    clothes_material_type: MATERIAL,
    skin_material_settings: {},
    eyes_material_settings: {},
    storystage: {
      displayName: p.name,
      eyes: p.eyes,
      hairTint: p.hairTint ?? null,
      hairLength: p.hairLength ?? 1,
      outfit: p.clothes[0]!,
      clothesColour: p.clothesColour ? CLOTHES_COLOURS[p.clothesColour] : null,
      trousersColour: p.trousersColour ? TROUSERS_COLOURS[p.trousersColour] : null,
      suitColour: p.suitColour ? SUIT_COLOURS[p.suitColour] : null,
      pattern: p.pattern ?? null,
      straightHem: straightHem(p),
      longSkirt: p.skirtLength === 'ankle',
      robe: p.clothes[0] === ROBE,
      hat: p.hat ?? null,
      underTop: p.underTop ? PIECE_COLOURS[p.underTop] : null,
      glasses: p.glasses ?? null,
      headwear: p.headwear
        ? { kind: p.headwear.kind, colour: PIECE_COLOURS[p.headwear.colour] }
        : null,
      hearingAids: p.hearingAids ? PIECE_COLOURS[p.hearingAids] : null,
    },
  };
}

const MAKEHUMAN_LICENCE_PAGE =
  'https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html';

const ageGroup = (years: number) =>
  years <= 12 ? 'children' : years <= 17 ? 'teenagers' : years <= 64 ? 'adults' : 'older people';

/** CC0, unless they wear someone's CC BY clothes: then CC BY, with the clothes' author named. */
function licenceAndCredit(p: Person) {
  const worn = creditedClothes(p);
  if (worn.length === 0)
    return { licence: 'CC0-1.0', credit: `${p.name}, made with MakeHuman (CC0)` };
  const by = [...new Set(worn.map((w) => w.by))].map((author) => {
    const theirs = worn.filter((w) => w.by === author).map((w) => w.title);
    return `${theirs.join(' and ')} by ${author}`;
  });
  return {
    licence: 'CC-BY-4.0',
    credit: `${p.name}, made with MakeHuman; ${by.join('; ')}, recoloured (CC BY 4.0), via MakeHuman Community`,
  };
}

/** The people as a Backstage source list. The models are made in CI, not fetched. */
export function sourceList(people: readonly Person[]) {
  return {
    source: 'makehuman',
    items: people.map((p) => ({
      id: `makehuman/Biped/${p.id}`,
      displayName: p.name,
      class: 'Biped',
      section: 'cast',
      themes: ['everyday', ageGroup(p.ageYears)],
      description: p.description,
      ...licenceAndCredit(p),
      page: MAKEHUMAN_LICENCE_PAGE,
      fetch: { generated: `makehuman/${p.id}.glb` },
    })),
  };
}
