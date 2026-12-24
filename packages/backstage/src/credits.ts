/**
 * WP3c (workplan 3.4): credits from the manifest, for the About screen (every shipped model) and
 * for a film's end credits (the models it uses, WP11.4). Spec 17, section 3a.
 *
 * Both group credits as Cast, Props, Set and Backdrops, as the sketch library and the Prompter's
 * catalogue do, and give each line its licence's name and link and the model's own page, which
 * CC BY asks for. A CC BY model the build or an import changed says so in its credit line
 * (`creditFor`; owner, 8 Nov 2026).
 */
import {
  SECTIONS,
  shelfSoundKind,
  type BackstageItem,
  type Licence,
  type Section,
  type ShelfSound,
  type ShelfSoundKind,
} from './manifest.ts';

/** What a credit needs from a manifest item. */
export type Creditable = Pick<BackstageItem, 'id' | 'section' | 'licence' | 'credit' | 'source'>;

export interface CreditLine {
  readonly id: BackstageItem['id'];
  /** The model's credit line, as the manifest gives it. */
  readonly text: string;
  /** The licence's short name and its deed, for Creative Commons licences. */
  readonly licence?: { readonly name: string; readonly url: string };
  /** The model's own page. */
  readonly source?: string;
}

export interface CreditSection {
  readonly section: Section;
  /** The heading: "Cast", "Props", "Set" or "Backdrops". */
  readonly title: string;
  readonly lines: readonly CreditLine[];
}

const TITLES: Readonly<Record<Section, string>> = {
  cast: 'Cast',
  props: 'Props',
  set: 'Set',
  backdrops: 'Backdrops',
};

export const LICENCE_LINKS: Readonly<Partial<Record<Licence, { name: string; url: string }>>> = {
  'CC0-1.0': { name: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' },
  'CC-BY-3.0': { name: 'CC BY 3.0', url: 'https://creativecommons.org/licenses/by/3.0/' },
  'CC-BY-4.0': { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
  'CC-BY-SA-4.0': { name: 'CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' },
  'CC-BY-NC-4.0': { name: 'CC BY-NC 4.0', url: 'https://creativecommons.org/licenses/by-nc/4.0/' },
  'VRM-PL-1.0': { name: 'VRM Public License 1.0', url: 'https://vrm.dev/licenses/1.0/' },
  // Clause 5 is the gallery's: personal, non-commercial and academic use only (0095).
  'alice-gallery': {
    name: 'Alice 3 licence',
    url: 'https://github.com/TheAliceProject/alice3/blob/develop/License.txt',
  },
};

/**
 * The models' credits by section, each model once, alphabetically within its section. Sections
 * with no models are left out, so a film's credits have no empty headings.
 */
export function creditsBySection(items: readonly Creditable[]): CreditSection[] {
  const once = new Map(items.map((i) => [i.id, i]));
  return SECTIONS.map((section) => ({
    section,
    title: TITLES[section],
    lines: [...once.values()]
      .filter((i) => i.section === section)
      .map((i): CreditLine => {
        const licence = LICENCE_LINKS[i.licence];
        return {
          id: i.id,
          text: i.credit,
          ...(licence ? { licence } : {}),
          ...(i.source?.url ? { source: i.source.url } : {}),
        };
      })
      .sort((a, b) => a.text.localeCompare(b.text, 'en') || (a.id < b.id ? -1 : 1)),
  })).filter((s) => s.lines.length > 0);
}

/** Appended to a changed CC BY model's credit line. */
export const CHANGED = ', changed for StoryStage';

/**
 * The licences that ask for credit: the CC BY licences, the VRM Public License and Alice 3's
 * (decision 0095). A film's
 * credits name and link these on a model's line, and leave CC0's and public domain's link off
 * (S2's #553; the list is kept here so a licence added later is added once).
 */
export const LICENCES_NAMED_IN_CREDIT: readonly Licence[] = [
  'CC-BY-3.0',
  'CC-BY-4.0',
  'CC-BY-SA-4.0',
  'CC-BY-NC-4.0',
  'VRM-PL-1.0',
  'alice-gallery',
];

/**
 * Those same licences ask that changes be indicated (CC BY 4.0, section 3(a)(1)(B); the VRM
 * Public License, section 4, when credit is required), and decision 0095 has Alice's gallery models say so.
 */
const SAYS_CHANGED: readonly Licence[] = LICENCES_NAMED_IN_CREDIT;

/**
 * The credit line to write into the manifest. The build changes every glTF model it ships
 * (re-encoded textures, perhaps simplified), and so does an import, so a CC BY model gets
 * `CHANGED`. A VRM file is changed only if the build shrank its pictures.
 */
export function creditFor(
  item: Pick<BackstageItem, 'licence' | 'credit'>,
  changed: boolean,
): string {
  if (!changed || !SAYS_CHANGED.includes(item.licence) || item.credit.endsWith(CHANGED))
    return item.credit;
  return `${item.credit}${CHANGED}`;
}

/** A shelf sound's credit (spec 17 section 2b, rule 7). */
export interface SoundCreditLine {
  readonly id: string;
  /** Its credit line, as the manifest gives it. */
  readonly text: string;
  /** The licence's short name and deed, only where the licence asks for credit (CC BY). */
  readonly licence?: { readonly name: string; readonly url: string };
  /** Its own page. */
  readonly source?: string;
}

export interface SoundCreditSection {
  readonly kind: ShelfSoundKind;
  /** The heading: "Music" or "Sound effects". */
  readonly title: string;
  readonly lines: readonly SoundCreditLine[];
}

const SOUND_TITLES: Readonly<Record<ShelfSoundKind, string>> = {
  Music: 'Music',
  Effect: 'Sound effects',
};

/**
 * The shelf sounds' credits, for the About screen after the models (rule 7): under Music and Sound
 * effects, each sound once, A to Z by its credit line. A CC BY line names and links its licence;
 * a CC0 or public-domain line has no link. A heading with no sounds is left out.
 */
export function shelfCredits(
  sounds: readonly Pick<ShelfSound, 'id' | 'licence' | 'credit' | 'source'>[],
): SoundCreditSection[] {
  const once = new Map(sounds.map((s) => [s.id, s]));
  return (['Music', 'Effect'] as const)
    .map((kind) => ({
      kind,
      title: SOUND_TITLES[kind],
      lines: [...once.values()]
        .filter((s) => shelfSoundKind(s.id) === kind)
        .map((s): SoundCreditLine => {
          const licence = LICENCES_NAMED_IN_CREDIT.includes(s.licence)
            ? LICENCE_LINKS[s.licence]
            : undefined;
          return {
            id: s.id,
            text: s.credit,
            ...(licence ? { licence } : {}),
            ...(s.source?.url ? { source: s.source.url } : {}),
          };
        })
        .sort((a, b) => a.text.localeCompare(b.text, 'en') || (a.id < b.id ? -1 : 1)),
    }))
    .filter((s) => s.lines.length > 0);
}
