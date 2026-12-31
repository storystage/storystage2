/**
 * WP11.4: the end credits (spec 08, section 7). They roll after the last scene, in this order:
 * the learners' own headings and names (WP11.8), the models by section, the pictures on billboards
 * and shapes, the music and Sound effects the film plays, the recordings, the voices that speak its
 * lines, the notices a licence requires, more of the learners' own, and "Made with StoryStage 2".
 * Only the headings StoryStage gives change with the interface's language.
 */
import {
  LICENCES_NAMED_IN_CREDIT,
  LICENCE_LINKS,
  creditsBySection,
  type BackstageItem,
  type CreditLine,
  type Section,
  type ShelfSound,
} from '@storystage/backstage';
import {
  SOUND_LINES,
  usedPictures,
  type CreditSection,
  type Production,
  type SoundClip,
  type SoundRef,
} from '@storystage/production';
import { musicOf } from '@storystage/sound';
import type { BackstageId } from '@storystage/story-api';
import { soundUses } from '@storystage/story-api/editing';

/** What the credits need from a model's Backstage record. */
export type FilmCreditable = Pick<
  BackstageItem,
  'id' | 'section' | 'licence' | 'credit' | 'source' | 'origin'
>;

export interface FilmCreditLine {
  readonly text: string;
  /** The licence's short name and address, for a licence that asks for credit (CC BY, VRM). */
  readonly licence?: { readonly name: string; readonly url: string };
  /** A model or sound the class imported, carried in the production's file (decision 0049). */
  readonly imported?: true;
  /**
   * Where the credited work came from, for the About screen's **Where it came from** link (the
   * owner's choice of 4 Dec 2026, decision 0083). A film's roll doesn't show it.
   */
  readonly source?: string;
}

export interface CreditBlock {
  /** `null` for the last line, which has no heading. */
  readonly heading: string | null;
  readonly lines: readonly FilmCreditLine[];
}

export type CreditHeading =
  Section | 'pictures' | 'music' | 'effects' | 'sound' | 'voices' | 'notices';

export const CREDIT_HEADINGS: Readonly<Record<CreditHeading, string>> = {
  cast: 'Cast',
  props: 'Props',
  set: 'Set',
  backdrops: 'Backdrops',
  pictures: 'Pictures',
  music: 'Music',
  effects: 'Sound effects',
  sound: 'Sound',
  voices: 'Voices',
  notices: 'Notices',
};

export const MADE_WITH = 'Made with StoryStage 2';

/**
 * The voices that speak a film's lines (spec 06 section 4.6, decision 0068): StoryStage's bundled
 * engine, Kokoro-82M, under the Apache License 2.0, as `NOTICE` credits it.
 */
export const VOICES_CREDIT: FilmCreditLine = {
  text: 'Kokoro-82M by hexgrad',
  licence: { name: 'Apache License 2.0', url: 'https://www.apache.org/licenses/LICENSE-2.0' },
};

/**
 * The CC BY recordings Kokoro was trained on in part (its model card), credited as their licences
 * ask (the owner's choice of 4 Dec 2026; `NOTICE`): Koniwa's `tnc` readings and the SIWIS database.
 */
export const VOICE_TRAINING_CREDITS: readonly FilmCreditLine[] = [
  {
    text: 'Trained in part on readings by TV Nishi-Nippon’s announcers, from Koniwa',
    licence: LICENCE_LINKS['CC-BY-3.0']!,
    source: 'https://github.com/koniwa/koniwa',
  },
  {
    text:
      'Trained in part on the SIWIS French Speech Synthesis Database by Junichi Yamagishi, ' +
      'Pierre-Edouard Honnet, Philip Garner and Alexandros Lazaridis',
    licence: LICENCE_LINKS['CC-BY-4.0']!,
    source: 'https://doi.org/10.7488/ds/1705',
  },
];

/** Every line under Voices: the engine, then what it was trained on. */
export const VOICES_CREDITS: readonly FilmCreditLine[] = [VOICES_CREDIT, ...VOICE_TRAINING_CREDITS];

// The browser version's AAC encoder, in a file of its own (see there).
export { AAC_ENCODER_CREDITS } from './aac-credits.ts';

/** What a film needs of a shelf sound (`Backstage.sounds`): its length, and its credit. */
export type FilmShelfSound = Pick<ShelfSound, 'id' | 'length' | 'licence' | 'credit'>;

export interface CreditOptions {
  /** The notice a model's licence requires, if any, such as CMU's for Alice's models. */
  readonly notices?: (item: FilmCreditable) => string | null;
  /** Headings in the interface's language; the rest stays as it is. */
  readonly headings?: Partial<Record<CreditHeading, string>>;
  /**
   * The sounds the film plays (`playedSounds`, from the measuring run), credited under Music and
   * Sound effects. Without them, no sound is credited.
   */
  readonly played?: { readonly music: readonly SoundRef[]; readonly effects: readonly SoundRef[] };
  /**
   * Backstage's sound shelf (`Backstage.sounds`, manifest 2.5.0): a shelf sound the film plays is
   * credited by its own line, and played for its `length`.
   */
  readonly shelf?: readonly FilmShelfSound[];
  /**
   * Whether StoryStage's voices speak the film's lines (a film with speak lines, exported with the
   * studio's voices): then they're credited under Voices (spec 06 section 4.6).
   */
  readonly voiced?: boolean;
}

/** Each model the production uses, once, in the order they first appear. Stand-ins aren't models. */
export function usedModels(production: Production): BackstageId[] {
  const seen = new Set<BackstageId>();
  for (const { setup } of production.scenes) {
    const { ground, sky, lighting } = setup.backdrop;
    for (const id of [ground, sky, lighting]) if (id) seen.add(id);
    for (const o of setup.objects) if (typeof o.model === 'string') seen.add(o.model);
  }
  return [...seen];
}

/**
 * Each imported sound the film uses, once, in the order imported (decision 0076): one a music
 * or background cue plays in a scene of the running order, or one a value in the code names (`soundUses`), whether
 * or not a run plays it. Export for distribution checks their licences.
 */
export function usedSounds(production: Production): SoundClip[] {
  const cued = new Set(
    production.manifest.runningOrder.flatMap(({ scene }) =>
      SOUND_LINES.flatMap((line) => musicOf(production, scene, line).map((c) => c.sound)),
    ),
  );
  return (production.manifest.sounds ?? []).filter(
    (c) => cued.has(c.id) || soundUses(production.program, c.id).length > 0,
  );
}

/**
 * The licences whose credit names them, so the film gives their address too: Backstage's list
 * (S4's #560), CC BY's deeds and the VRM Public License. CC0 asks for nothing, so its lines stay
 * short.
 */
const asksForCredit = (licence: BackstageItem['licence']) =>
  LICENCES_NAMED_IN_CREDIT.includes(licence);

/** "Owl from the StoryStage Cast (CC0)": the model's name, and where it's from. */
const SOURCE = /^(.+?) ((?:by|from) .+)$/u;

/** "Cat, Owl and Robot". */
export const joinNames = (all: readonly string[]) =>
  all.length === 1 ? all[0]! : `${all.slice(0, -1).join(', ')} and ${all.at(-1)!}`;

/**
 * A section's lines, with shipped models from one source made one line ("Cat, Owl and Robot
 * from the StoryStage Cast (CC0)"). An imported model always has a line of its own.
 */
function grouped(
  lines: readonly CreditLine[],
  items: ReadonlyMap<string, FilmCreditable & { readonly packed: boolean }>,
): FilmCreditLine[] {
  const out: { text: string[]; rest: string | null; line: FilmCreditLine }[] = [];
  for (const line of lines) {
    const item = items.get(line.id)!;
    const licence = asksForCredit(item.licence) && line.licence ? line.licence : undefined;
    const match = !item.packed ? SOURCE.exec(line.text) : null;
    const same = match && out.find((o) => o.rest === match[2]);
    if (same && match) {
      same.text.push(match[1]!);
      continue;
    }
    out.push({
      text: [match ? match[1]! : line.text],
      rest: match ? match[2]! : null,
      line: {
        text: line.text,
        ...(licence ? { licence } : {}),
        ...(item.packed ? { imported: true as const } : {}),
      },
    });
  }
  return out.map((o) =>
    o.rest === null || o.text.length === 1
      ? o.line
      : { ...o.line, text: `${joinNames(o.text)} ${o.rest}` },
  );
}

/**
 * The credit lines of the sounds `refs`, A to Z, with each one's licence and deed if it asks for
 * credit: an imported clip's own line, marked imported, and a shelf sound's from its Backstage
 * record (spec 17 section 2b, rule 7). A sound neither has isn't credited.
 */
function soundLines(
  production: Production,
  refs: readonly SoundRef[],
  shelf: readonly FilmShelfSound[],
): FilmCreditLine[] {
  const clips = new Map((production.manifest.sounds ?? []).map((c) => [c.id, c]));
  const shelved = new Map(shelf.map((s) => [s.id, s]));
  return refs
    .flatMap((ref): FilmCreditLine[] => {
      const clip = clips.get(ref);
      const sound = clip ?? shelved.get(ref);
      if (!sound) return [];
      const licence = asksForCredit(sound.licence) ? LICENCE_LINKS[sound.licence] : undefined;
      return [
        {
          text: sound.credit,
          ...(licence ? { licence } : {}),
          ...(clip ? { imported: true } : {}),
        },
      ];
    })
    .sort((a, b) => a.text.localeCompare(b.text, 'en'));
}

/**
 * The credit lines of the pictures the film shows, A to Z, each line once: pictures the learners
 * made all have the same one. Never a picture's `label`, which may name a child (S1, S5 and D).
 */
function pictureLines(production: Production): FilmCreditLine[] {
  const lines = new Map<string, FilmCreditLine>();
  for (const { credit, licence } of usedPictures(production)) {
    const link = asksForCredit(licence) ? LICENCE_LINKS[licence] : undefined;
    lines.set(credit, { text: credit, ...(link ? { licence: link } : {}), imported: true });
  }
  return [...lines.values()].sort((a, b) => a.text.localeCompare(b.text, 'en'));
}

/**
 * The credits a film must have: its models by section, its pictures, the sounds it plays, its
 * recordings, the voices that speak its lines and the notices a licence requires. The learners can't change them
 * (WP11.8), so the Screening room lists these same blocks, read-only. `find` looks up a shipped
 * model's Backstage record; a model the class imported comes from the production's own file. A
 * model neither knows is left out.
 */
export function mandatoryCredits(
  production: Production,
  find: (id: BackstageId) => FilmCreditable | undefined,
  options: CreditOptions = {},
): CreditBlock[] {
  const heading = (h: CreditHeading) => options.headings?.[h] ?? CREDIT_HEADINGS[h];
  const packed = new Map(production.manifest.models.map((m) => [m.item.id as string, m.item]));
  const items = new Map<string, FilmCreditable & { readonly packed: boolean }>();
  for (const id of usedModels(production)) {
    const own = packed.get(id);
    const item = own ?? find(id);
    if (item) items.set(id, { ...item, packed: own !== undefined });
  }

  const blocks: CreditBlock[] = [];
  for (const section of creditsBySection([...items.values()]))
    blocks.push({ heading: heading(section.section), lines: grouped(section.lines, items) });
  const pictures = pictureLines(production);
  if (pictures.length > 0) blocks.push({ heading: heading('pictures'), lines: pictures });
  for (const h of ['music', 'effects'] as const) {
    const lines = soundLines(production, options.played?.[h] ?? [], options.shelf ?? []);
    if (lines.length > 0) blocks.push({ heading: heading(h), lines });
  }
  const sound = production.manifest.audio.map((a) => a.label.trim()).filter((l) => l !== '');
  if (sound.length > 0)
    blocks.push({ heading: heading('sound'), lines: sound.map((text) => ({ text })) });
  if (options.voiced) blocks.push({ heading: heading('voices'), lines: [...VOICES_CREDITS] });
  const notices = new Set<string>();
  for (const item of items.values()) {
    const notice = options.notices?.(item);
    if (notice) notices.add(notice);
  }
  if (notices.size > 0)
    blocks.push({ heading: heading('notices'), lines: [...notices].map((text) => ({ text })) });
  return blocks;
}

/**
 * The learners' own headings and names (WP11.8) as they roll: spaces at the ends and empty names
 * left out, and a section with neither a heading nor a name.
 */
function ownCredits(sections: readonly CreditSection[]): CreditBlock[] {
  return sections.flatMap((section): CreditBlock[] => {
    const heading = section.heading.trim();
    const names = section.names.map((n) => n.trim()).filter((n) => n !== '');
    if (heading === '' && names.length === 0) return [];
    return [{ heading: heading === '' ? null : heading, lines: names.map((text) => ({ text })) }];
  });
}

/**
 * The film's credits, whole: the learners' own above, the mandatory ones, the learners' own below,
 * then StoryStage's line.
 */
export function filmCredits(
  production: Production,
  find: (id: BackstageId) => FilmCreditable | undefined,
  options: CreditOptions = {},
): CreditBlock[] {
  const own = production.manifest.ownCredits;
  return [
    ...ownCredits(own?.above ?? []),
    ...mandatoryCredits(production, find, options),
    ...ownCredits(own?.below ?? []),
    { heading: null, lines: [{ text: MADE_WITH }] },
  ];
}
