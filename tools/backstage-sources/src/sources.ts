/**
 * WP3.7: the source lists in a Backstage folder (`sources/*.json`). Each item says what it is,
 * its licence and credit line (from the licence audit, `docs/legal/licence-audit.md`), its own
 * page, and where to fetch it from, pinned: a GitHub repository at a commit, a URL with the
 * file's SHA-256, or an Arweave address (whose transaction id names fixed content). Pinning
 * means a build fetches exactly what was reviewed.
 */
import {
  ALICE_REF_PROBLEM,
  type AliceRef,
  descriptionProblem,
  type Gait,
  gaitProblem,
  isAliceRef,
  jointsOf,
  lightProblems,
  type Section,
  SECTIONS,
  skeletonOf,
  solidProblem,
  type SolidPart,
} from '@storystage/backstage';
import { groundLook } from '@storystage/stage';
import { STORY_CLASSES, backstageId, type LightLook, type StoryClass } from '@storystage/story-api';
import { addJointsProblem, type AddedJoint } from './add-joints.ts';
import { coverProblem, type Cover } from './cover.ts';
import { FLAMES, MADE, type Flames, type Made } from './flames.ts';
import { SCENERY, SCENERY_PICTURES, type Scenery } from './scenery.ts';
import { globeProblem, type Globe } from './globe.ts';
import { clipsProblem, type Clips } from './clips.ts';
import type { Exclude } from './exclude.ts';
import { kitbashProblems, type Kitbash } from './kitbash.ts';
import { wingsProblem, type Wings } from './wings.ts';

/** Licences the audit allows in the shipped catalogue (audit, section 2, rule 1). */
export const SHIPPABLE_LICENCES = [
  'CC0-1.0',
  'CC-BY-3.0',
  'CC-BY-4.0',
  'permission',
  'public-domain',
  'VRM-PL-1.0',
] as const;
export type ShippableLicence = (typeof SHIPPABLE_LICENCES)[number];

export type FetchSpec =
  /** A backdrop's `path` is its picture: .jpg, .png or .webp. */
  | { readonly github: string; readonly commit: string; readonly path: string }
  /** `sha256` may be left out only for an Arweave address, which names fixed content. */
  | {
      readonly url: string;
      readonly sha256?: string;
      readonly ext: 'glb' | 'vrm' | 'jpg' | 'png' | 'webp';
    }
  /** A model made in the build itself: a path under the Backstage folder's `generated/`. */
  | { readonly generated: string }
  /**
   * A model the build makes itself: the fireball (`flames.ts`), or scenery (`scenery.ts`), some of
   * it dressed in `pictures`, each pinned to its commit as a backdrop's is.
   */
  | {
      readonly made: Made | Scenery;
      readonly pictures?: Readonly<
        Record<string, { readonly github: string; readonly commit: string; readonly path: string }>
      >;
    };

export interface SourceItem {
  /** `source/Class/name`, as the manifest's ids (WP3.4). */
  readonly id: string;
  readonly displayName: string;
  readonly class: StoryClass;
  readonly section: Section;
  readonly themes: readonly string[];
  /** What it looks like, for the Prompter's catalogue (spec 17, section 1, rule 5). */
  readonly description?: string;
  /**
   * Its real height in metres, where the file's own scale is something else: the build scales a
   * glTF model to it (spec 17, section 3, pipelines). Models from galleries such as Poly Pizza
   * come at every scale their makers used. Not for VRM files, which are kept byte for byte.
   */
  readonly height?: number;
  /**
   * Turns in whole degrees, so a glTF model faces +Z and stands up as every Backstage model
   * does (spec 17, section 1): `x` first (to stand it up), then `y` (to face it forward).
   * Galleries' models face every way their makers chose. Usually quarter turns, but a model that
   * leans in its own data (Poly Pizza's crutches lean 34°) takes whatever stands it up. Not for
   * VRM files.
   */
  readonly turn?: { readonly x?: number; readonly y?: number };
  readonly licence: ShippableLicence;
  /**
   * For `public-domain`, and only there: its record in `docs/legal/` (for NASA's models,
   * `docs/legal/public-domain/nasa.md`), which says why and keeps the guidelines that come with it.
   */
  readonly publicDomain?: string;
  /**
   * For `permission`, and only there: the record in `docs/legal/` of who allowed it and what they
   * allowed (for Carnegie Mellon's Alice models, `docs/legal/permissions/cmu-alice-models.md`;
   * decision 0096).
   */
  readonly permission?: string;
  /** Which of Alice's gallery models and looks it is, copied to the manifest (spec 17, section 1). */
  readonly alice?: AliceRef;
  readonly credit: string;
  /** The item's own page: the manifest's `source.url`. */
  readonly page: string;
  readonly fetch: FetchSpec;
  /**
   * The model's own bone names, each with the joint it is (`{ "Body.002": "head" }`), for a
   * glTF model whose maker named its bones in a way the joint map can't read (spec 17, section
   * 2a): the build renames them before mapping, so the joint map reads our own ids. Every joint
   * must be one of the item's class, and each at most once. Not for VRM files.
   */
  readonly bones?: Readonly<Record<string, string>>;
  /**
   * Which of the model's own animations are its standard clips (`idle`, `walk`, `run`, `jump`,
   * `fly`, `swim`), each by name or as `{ clip, start, end }` in seconds for a stretch of one long
   * track (spec 17, section 3). The build renames them, makes them play in place, and drops every
   * other animation. Without it the model keeps its animations as they are. Not for VRM files.
   */
  readonly clips?: Clips;
  /**
   * Joints the model lacks, each hung on one of its own bones at a place in its frame, moving
   * nothing (`add-joints.ts`): the chicken's wings, the ladybird's head. Added before `bones`
   * renames, which can then name them.
   */
  readonly addJoints?: readonly AddedJoint[];
  /**
   * Marks to paint out of the model's pictures in the shipped copy (`cover.ts`): NASA's insignia
   * (the owner's choice of 21 Nov 2026). For a glTF model only.
   */
  readonly cover?: readonly Cover[];
  /**
   * A sphere the build makes from the fetched picture (`globe.ts`): the Sun, the Moon and the
   * planets (the owner's choice of 21 Nov 2026). Its fetch is the picture, from GitHub.
   */
  readonly globe?: Globe;
  /**
   * How it moves when it walks, in place of the stage's own choice (manifest 2.4.0): `hop` for the
   * frog, `own` for an upright character that walks with its own `walk` clip.
   * Copied to the manifest. `hop` isn't with a `walk` clip, so the two can't disagree.
   */
  readonly gait?: Gait;
  /**
   * The stage draws a soft glow round it (the owner, 22 Dec 2026; decision 0093). Its model must
   * light itself (`glow.ts`). A globe with `glow` (the Sun) is marked without it.
   */
  readonly glows?: true;
  /**
   * What a light the learner places gives out (spec 21, section 5): copied to the manifest. For
   * exactly the items of the class `Light`. The stage never draws its model: that is for pictures.
   */
  readonly light?: LightLook;
  /**
   * How much of its height to slice off the bottom, 0 to 0.9 (`cut.ts`): an iceberg's part under
   * the water, a cave's rough floor. Its `height` is what is left. For a glTF with no bones.
   */
  readonly cut?: number;
  /**
   * Its pictures' longest side in pixels, where less than the section's budget is enough: 256 or
   * 512. A stalagmite's picture is shared by a set of 14, and it uses a corner of it.
   */
  readonly texture?: 256 | 512;
  /** One matt colour for the whole model, `rrggbb`, in place of its own (`scenery.ts`). */
  readonly colour?: string;
  /**
   * Draws the model's faces from both sides: for one whose maker left some facing inwards, which
   * the stage wouldn't draw from outside (the crab's shell, the toy block's panels). glTF only.
   */
  readonly bothSides?: true;
  /**
   * Turns round its closed parts that the maker left inside out (`inside-out.ts`): the red panda's
   * ears. Better than `bothSides` for a thin part, whose two sides would lie on each other.
   */
  readonly turnInsideOut?: true;
  /**
   * Keeps the model's turning point where its maker put it, at its edge, rather than moving it to
   * the middle: a door turns about its hinge, and its frame fits round it when both are put in the
   * same place. glTF only.
   */
  readonly hinged?: true;
  /**
   * The parts that are in somebody's way, for a thing people walk through (a door frame): copied to
   * the manifest. In metres, as the model ships. The build stops if one is outside the model.
   */
  readonly solid?: readonly SolidPart[];
  /**
   * What to make of a fetched flame (`flames.ts`; the owner's choices of 22 Dec 2026): `light`, the
   * flame lit in its own colours, or `dragon`, a dragon built from its tongues. With `glows`.
   */
  readonly flames?: Flames;
  /** Parts to remove, added to the list's own `exclude` (`exclude.ts`). */
  readonly exclude?: Exclude;
  /**
   * A character made from KayKit's parts (`kitbash.ts`; spec 17, section 3): the fetched model is
   * the base, and other parts come from the same repository and commit. Applied before the
   * excludes. For a glTF fetched from GitHub only.
   */
  readonly kitbash?: Kitbash;
  /**
   * A pair of wings for a person to wear (`wings.ts`; the owner's choice of 22 Dec 2026): cut at
   * `join`, hung on wing joints, set behind the origin rather than on the ground. A Flyer, from
   * an unskinned glTF; its `bones` name `wing_base` and `wing_upper.L`/`.R`.
   */
  readonly wings?: Wings;
  /**
   * For the `backdrops` section, and only there: what to make of the fetched picture (spec 17
   * section 2, `backdrops.ts`). A ground is a tile `tile` metres across, colour-matched to
   * `look`, the stage's flat colour for it as `rrggbb`; a sky is a dome. A sky's light may be
   * scaled by `exposure` (0.05 to 1, default 1) and coloured by `tint` (what white becomes, as
   * `rrggbb`), since a gallery's night sky comes as bright and grey as noon; `ahead` (0 to 1,
   * default 0.5) is the picture's column that faces straight ahead, so a sunset's sun is there.
   */
  readonly backdrop?: Backdrop;
}

export type Backdrop =
  | { readonly kind: 'ground'; readonly tile: number; readonly look?: string }
  | {
      readonly kind: 'sky';
      readonly exposure?: number;
      readonly tint?: string;
      readonly ahead?: number;
    };

/**
 * How the stage draws ground `id` flat, as `rrggbb` (S3's `groundLook`, from the stage's own table),
 * or null if the stage has no such ground. A ground's picture is matched to it.
 */
export function stageLook(id: string): string | null {
  return groundLook(backstageId(id))?.replace(/^#/, '').toLowerCase() ?? null;
}

/** The ids the stage draws backdrops under (spec 17 section 2). */
const BACKDROP_IDS = {
  ground: /^storystage\/Ground\/[a-z][A-Za-z0-9]*$/,
  sky: /^storystage\/Sky\/[a-z][A-Za-z0-9]*$/,
} as const;
const BACKDROP_CLASS = { ground: 'Ground', sky: 'Scene' } as const;
const PICTURE = /\.(jpg|png|webp)$/;

export interface SourceList {
  readonly source: string;
  /** Parts to remove from every item in the list, for example the weapons a game pack carries. */
  readonly exclude?: Exclude;
  readonly items: readonly SourceItem[];
}

/** The list's and the item's excludes together. */
export const excludesFor = (list: SourceList, item: SourceItem): Exclude => ({
  nodes: [...(list.exclude?.nodes ?? []), ...(item.exclude?.nodes ?? [])],
  allBut: item.exclude?.allBut ?? list.exclude?.allBut ?? [],
  animations: [...(list.exclude?.animations ?? []), ...(item.exclude?.animations ?? [])],
});

const badExclude = (x: unknown) =>
  x !== undefined &&
  !(
    isObject(x) &&
    Object.keys(x).every((k) => k === 'nodes' || k === 'allBut' || k === 'animations') &&
    Object.values(x).every((v) => Array.isArray(v) && v.every(isText))
  );

type Result = { ok: true; list: SourceList } | { ok: false; errors: string[] };

const isObject = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);
const isText = (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0;
const isUrl = (x: unknown) => typeof x === 'string' && /^https:\/\/\S+$/.test(x);

/**
 * Names given to two items of the same section, in any of the lists: a learner browsing the section
 * couldn't tell them apart (the owner's rule of 1 Dec 2026).
 */
export function sharedNames(items: readonly SourceItem[]): string[] {
  const byName = new Map<string, SourceItem[]>();
  for (const item of items) {
    const key = `${item.section}/${item.displayName.trim().toLowerCase()}`;
    byName.set(key, [...(byName.get(key) ?? []), item]);
  }
  return [...byName.values()]
    .filter((same) => same.length > 1)
    .map(
      (same) =>
        `${same[0]!.section}: "${same[0]!.displayName}" is the name of ${same.map((i) => i.id).join(' and ')}.`,
    );
}

export function validateSources(json: unknown): Result {
  if (!isObject(json) || !isText(json.source) || !Array.isArray(json.items))
    return { ok: false, errors: ['A source list needs a "source" name and a list of "items".'] };
  const errors: string[] = [];
  const EXCLUDE =
    'exclude must be { nodes?: [...], allBut?: [...], animations?: [...] }, lists of name patterns.';
  if (badExclude(json.exclude)) errors.push(EXCLUDE);
  const seen = new Set<string>();
  json.items.forEach((item: unknown, i: number) => {
    const e = (m: string) =>
      errors.push(`items[${i}]${isObject(item) && isText(item.id) ? ` (${item.id})` : ''}: ${m}`);
    if (!isObject(item)) {
      e('is not an object.');
      return;
    }
    const backdrop = item.section === 'backdrops';
    if (backdrop) {
      // The stage's ids, which name grounds and skies in camelCase (`storystage/Ground/darkGrass`).
      if (!isText(item.id) || !Object.values(BACKDROP_IDS).some((r) => r.test(item.id as string)))
        e('a backdrop id must be storystage/Ground/<name> or storystage/Sky/<name>.');
    } else if (!isText(item.id) || !/^[a-z0-9-]+\/[A-Z][A-Za-z]+\/[a-z0-9-]+$/.test(item.id))
      e('id must be source/Class/name, for example kaykit/Biped/knight.');
    if (isText(item.id)) {
      if (seen.has(item.id)) e('has the same id as an earlier item.');
      else seen.add(item.id);
    }
    if (!isText(item.displayName)) e('needs a display name.');
    if (!STORY_CLASSES.includes(item.class as StoryClass)) e('class must be a Story API class.');
    if (!SECTIONS.includes(item.section as Section))
      e(`section must be one of ${SECTIONS.join(', ')}.`);
    if (!Array.isArray(item.themes) || !item.themes.every((t) => typeof t === 'string'))
      e('themes must be a list of words.');
    if (item.description !== undefined) {
      const problem =
        typeof item.description === 'string'
          ? descriptionProblem(item.description)
          : 'A description is one line of plain words.';
      if (problem) e(problem);
    }
    if (!SHIPPABLE_LICENCES.includes(item.licence as ShippableLicence))
      e(`licence must be one the audit allows to ship: ${SHIPPABLE_LICENCES.join(', ')}.`);
    if (
      item.licence === 'public-domain' &&
      !/^docs\/legal\/[\w./-]+\.md$/.test(String(item.publicDomain ?? ''))
    )
      e('a public-domain item must name its record, as a path under docs/legal/ ending .md.');
    if (item.licence === 'VRM-PL-1.0' && !fetchesVrm(item.fetch))
      e('the VRM Public License is for a VRM file.');
    if (item.licence !== 'public-domain' && item.publicDomain !== undefined)
      e('publicDomain is only for a public-domain item.');
    if (
      item.licence === 'permission' &&
      !/^docs\/legal\/[\w./-]+\.md$/.test(String(item.permission ?? ''))
    )
      e('a permission item must name its record, as a path under docs/legal/ ending .md.');
    if (item.licence !== 'permission' && item.permission !== undefined)
      e('permission is only for a permission item.');
    if (item.alice !== undefined && !isAliceRef(item.alice)) e(ALICE_REF_PROBLEM);
    if (!isText(item.credit)) e('needs a credit line.');
    if (!isUrl(item.page)) e("page must be the https address of the item's own page.");
    if (badExclude(item.exclude)) e(EXCLUDE);
    if (item.clips !== undefined) {
      const problem = clipsProblem(item.clips);
      if (problem) e(problem);
    }
    if (item.gait !== undefined) {
      const problem = gaitProblem(item.gait, item.section, item.class);
      if (problem) e(problem);
      if (item.gait === 'hop' && isObject(item.clips) && 'walk' in item.clips)
        e('the gait hop is for an animal with no walk clip of its own; it has one.');
    }
    if (item.flames !== undefined) {
      if (!(FLAMES as readonly unknown[]).includes(item.flames))
        e(`flames must be one of ${FLAMES.join(', ')}.`);
      if (item.glows !== true) e('flames light themselves, so they need glows: true.');
      const ff = item.fetch as Record<string, unknown> | undefined;
      if (!ff || !('github' in ff) || typeof ff.path !== 'string' || !ff.path.endsWith('.glb'))
        e('flames are made from a flame fetched from GitHub, a .glb.');
    }
    if (item.cut !== undefined) {
      if (typeof item.cut !== 'number' || !(item.cut > 0 && item.cut <= 0.9))
        e('cut must be more than 0 and at most 0.9 of its height.');
      if (item.bones !== undefined || item.clips !== undefined || backdrop)
        e('cut is for a model with no bones.');
    }
    if (item.texture !== undefined && item.texture !== 256 && item.texture !== 512)
      e('texture must be 256 or 512, or left out.');
    if (item.colour !== undefined && !(isText(item.colour) && /^[0-9a-f]{6}$/.test(item.colour)))
      e('colour must be rrggbb.');
    if (item.bothSides !== undefined && item.bothSides !== true)
      e('bothSides is true, or left out.');
    if (item.turnInsideOut !== undefined && item.turnInsideOut !== true)
      e('turnInsideOut is true, or left out.');
    if (item.hinged !== undefined) {
      if (item.hinged !== true) e('hinged is true, or left out.');
      if (backdrop || item.wings !== undefined)
        e('hinged is for a thing that stands on the ground.');
    }
    if (item.solid !== undefined) {
      const problem = solidProblem(item.solid);
      if (problem) e(problem);
      if (backdrop || item.wings !== undefined || item.light !== undefined)
        e('solid is for a thing that stands on the ground.');
    }
    if (item.glows !== undefined) {
      if (item.glows !== true) e('glows must be true, or left out.');
      if (backdrop) e('a backdrop cannot glow.');
    }
    if ((item.class === 'Light') !== (item.light !== undefined))
      e('a light has the class Light, and the class Light has a light.');
    if (item.light !== undefined) {
      for (const problem of lightProblems(item.light)) e(problem);
      if (item.section !== 'props') e('a light is one of the props.');
      if (item.glows !== undefined) e('a light cannot glow, as it is not seen.');
    }
    if (item.cover !== undefined) {
      const problem = coverProblem(item.cover);
      if (problem) e(problem);
    }
    if (item.globe !== undefined) {
      const problem = globeProblem(item.globe);
      if (problem) e(problem);
      if (backdrop) e('a globe is a model, not a backdrop.');
      const gf = item.fetch as Record<string, unknown> | undefined;
      if (!gf || !('github' in gf))
        e("a globe's fetch is its picture from GitHub, so a ring comes from the same commit.");
    }
    if (item.addJoints !== undefined) {
      const problem = addJointsProblem(item.addJoints);
      if (problem) e(problem);
      if (!skeletonOf(item.class as StoryClass))
        e(`addJoints is only for a class with joints, not ${String(item.class)}.`);
    }
    if (item.bones !== undefined) {
      const problem = bonesProblem(item.bones, item.class as StoryClass);
      if (problem) e(problem);
    }
    if (item.kitbash !== undefined) {
      kitbashProblems(item.kitbash).forEach(e);
      const kf = item.fetch as Record<string, unknown> | undefined;
      if (!kf || !('github' in kf) || typeof kf.path !== 'string' || !/.(glb|gltf)$/.test(kf.path))
        e('kitbash needs a glTF base fetched from GitHub, so its parts come from the same commit.');
    }
    if (item.wings !== undefined) {
      const problem = wingsProblem(item.wings);
      if (problem) e(problem);
      if (item.class !== 'Flyer')
        e('wings are a Flyer, so the stage spreads, folds and beats them.');
      if (item.globe !== undefined || item.kitbash !== undefined)
        e('wings come from a fetched glTF, not a globe or a kitbash.');
    }
    if (backdrop) backdropProblems(item).forEach(e);
    else if (item.backdrop !== undefined) e('backdrop is for the backdrops section only.');
    if (item.turn !== undefined) {
      const t = item.turn as Record<string, unknown>;
      const degrees = (v: unknown) =>
        v === undefined || (Number.isInteger(v) && Math.abs(v as number) <= 270);
      if (
        !isObject(t) ||
        !Object.keys(t).every((k) => k === 'x' || k === 'y') ||
        !degrees(t.x) ||
        !degrees(t.y)
      )
        e('turn must be { x?, y? }, each a whole number of degrees from -270 to 270.');
    }
    if (item.height !== undefined || item.turn !== undefined) {
      if (
        item.height !== undefined &&
        (typeof item.height !== 'number' || !(item.height > 0 && item.height <= 1000))
      )
        e('height must be metres, more than 0 and at most 1,000.');
      const f = item.fetch as Record<string, unknown> | undefined;
      const vrm = f && (f.ext === 'vrm' || (typeof f.path === 'string' && f.path.endsWith('.vrm')));
      if (vrm) e('height and turn are for glTF models; a VRM file keeps its own size and facing.');
    }
    const f = item.fetch;
    if (!isObject(f))
      e(
        'needs a fetch: { github, commit, path }, { url, sha256, ext }, { generated } or { made }.',
      );
    else if ('made' in f) {
      const makes: readonly unknown[] = [...MADE, ...SCENERY];
      if (!makes.includes(f.made)) e(`fetch.made must be one of ${makes.join(', ')}.`);
      const needs = SCENERY_PICTURES[f.made as Scenery] ?? [];
      const pictures = isObject(f.pictures) ? f.pictures : {};
      if (Object.keys(pictures).sort().join() !== [...needs].sort().join())
        e(
          `fetch.pictures must be ${needs.length ? `pictures of ${needs.join(' and ')}` : 'left out'}.`,
        );
      for (const p of Object.values(pictures))
        if (
          !isObject(p) ||
          !isText(p.github) ||
          !/^[\w.-]+\/[\w.-]+$/.test(p.github) ||
          typeof p.commit !== 'string' ||
          !/^[0-9a-f]{40}$/.test(p.commit) ||
          !isText(p.path) ||
          !PICTURE.test(p.path)
        )
          e('each of fetch.pictures needs { github, commit, path }: a full commit, and a picture.');
      if (backdrop || item.globe !== undefined) e('a backdrop or a globe is made from a picture.');
    } else if ('generated' in f) {
      if (typeof f.generated !== 'string' || !/^[\w-]+(\/[\w-]+)*\.glb$/.test(f.generated))
        e('fetch.generated must be a .glb path under generated/.');
    } else if ('github' in f) {
      if (!isText(f.github) || !/^[\w.-]+\/[\w.-]+$/.test(f.github))
        e('fetch.github must be owner/repository.');
      if (typeof f.commit !== 'string' || !/^[0-9a-f]{40}$/.test(f.commit))
        e(
          'fetch.commit must be a full 40-character commit, so the build fetches what was reviewed.',
        );
      if (backdrop || item.globe !== undefined) {
        if (!isText(f.path) || !PICTURE.test(f.path))
          e(
            `a ${backdrop ? 'backdrop' : 'globe'}'s fetch.path must be its picture: .jpg, .png or .webp.`,
          );
      } else if (!isText(f.path) || !/\.(glb|gltf|vrm)$/.test(f.path))
        e('fetch.path must end .glb, .gltf or .vrm.');
    } else {
      if (!isUrl(f.url)) e('fetch.url must be an https address.');
      // An Arweave transaction id names fixed content, so it pins the file by itself.
      const arweave =
        typeof f.url === 'string' && /^https:\/\/arweave\.net\/[\w-]{43}$/.test(f.url);
      const hasSha = typeof f.sha256 === 'string' && /^[0-9a-f]{64}$/.test(f.sha256);
      if (!hasSha && !(arweave && f.sha256 === undefined))
        e(
          "fetch.sha256 must be the file's SHA-256, 64 hex characters (only an Arweave address may leave it out).",
        );
      if (backdrop) {
        if (f.ext !== 'jpg' && f.ext !== 'png' && f.ext !== 'webp')
          e("a backdrop's fetch.ext must be jpg, png or webp.");
      } else if (f.ext !== 'glb' && f.ext !== 'vrm') e('fetch.ext must be glb or vrm.');
    }
  });
  return errors.length ? { ok: false, errors } : { ok: true, list: json as unknown as SourceList };
}

/** A backdrop item's own rules: its kind, its class, and nothing a model would take. */
function backdropProblems(item: Record<string, unknown>): string[] {
  const b = item.backdrop;
  if (!isObject(b) || (b.kind !== 'ground' && b.kind !== 'sky'))
    return ["a backdrop needs backdrop: { kind: 'ground', tile, look? } or { kind: 'sky' }."];
  const problems: string[] = [];
  const kind = b.kind;
  if (typeof item.id === 'string' && !BACKDROP_IDS[kind].test(item.id))
    problems.push(
      `a ${kind}'s id must be storystage/${kind === 'ground' ? 'Ground' : 'Sky'}/<name>.`,
    );
  if (item.class !== BACKDROP_CLASS[kind])
    problems.push(`a ${kind}'s class must be ${BACKDROP_CLASS[kind]}.`);
  if (kind === 'ground') {
    if (!Object.keys(b).every((k) => k === 'kind' || k === 'tile' || k === 'look'))
      problems.push('a ground takes only kind, tile and look.');
    if (typeof b.tile !== 'number' || !(b.tile >= 0.5 && b.tile <= 20))
      problems.push("a ground's tile must be its size in metres, from 0.5 to 20.");
    // The stage's table is the one source of the colour: a list may leave it out, and one it gives
    // must agree, so the two can't drift apart.
    const stage = typeof item.id === 'string' ? stageLook(item.id) : null;
    if (typeof item.id === 'string' && BACKDROP_IDS.ground.test(item.id) && stage === null)
      problems.push(`the stage has no ground called ${item.id}.`);
    if (b.look !== undefined) {
      if (typeof b.look !== 'string' || !/^[0-9a-f]{6}$/.test(b.look))
        problems.push("a ground's look must be the stage's flat colour as rrggbb.");
      else if (stage !== null && b.look !== stage)
        problems.push(`a ground's look is #${b.look}, but the stage draws it #${stage}.`);
    }
  } else {
    if (!Object.keys(b).every((k) => ['kind', 'exposure', 'tint', 'ahead'].includes(k)))
      problems.push('a sky takes only kind, exposure, tint and ahead.');
    if (b.tint !== undefined && (typeof b.tint !== 'string' || !/^[0-9a-f]{6}$/.test(b.tint)))
      problems.push("a sky's tint must be what white becomes, as rrggbb.");
    if (b.ahead !== undefined && (typeof b.ahead !== 'number' || !(b.ahead >= 0 && b.ahead <= 1)))
      problems.push("a sky's ahead must be the picture's column that faces ahead, from 0 to 1.");
    if (
      b.exposure !== undefined &&
      (typeof b.exposure !== 'number' || !(b.exposure >= 0.05 && b.exposure <= 1))
    )
      problems.push("a sky's exposure must be from 0.05 to 1.");
  }
  if (item.height !== undefined || item.turn !== undefined || item.exclude !== undefined)
    problems.push('a backdrop takes no height, turn or exclude: the build makes its model.');
  if (isObject(item.fetch) && 'generated' in item.fetch)
    problems.push(
      "a backdrop's fetch is its picture, pinned: { github, commit, path } or { url, sha256, ext }.",
    );
  return problems;
}

/** What is wrong with an item's `bones`, or null: each a joint of its class, used once. */
export function bonesProblem(bones: unknown, cls: StoryClass): string | null {
  const skeleton = skeletonOf(cls);
  if (!skeleton) return `bones is only for a class with joints, not ${cls}.`;
  if (typeof bones !== 'object' || bones === null || Array.isArray(bones))
    return 'bones must map bone names to joints.';
  const joints = new Set<string>(jointsOf(skeleton).map((d) => d.id));
  const used = new Set<string>();
  for (const [bone, joint] of Object.entries(bones)) {
    if (!bone.trim()) return 'bones has an empty bone name.';
    if (typeof joint !== 'string' || !joints.has(joint))
      return `bones: "${String(joint)}" is not a ${skeleton} joint.`;
    if (used.has(joint)) return `bones: ${joint} is given twice.`;
    used.add(joint);
  }
  return null;
}

/** Whether an item fetches a VRM file (by its `ext`, or its path or address). */
function fetchesVrm(fetch: unknown): boolean {
  const f = (fetch ?? {}) as { ext?: unknown; path?: unknown; url?: unknown };
  if (f.ext !== undefined) return f.ext === 'vrm';
  return /\.vrm$/i.test(String(f.path ?? f.url ?? ''));
}
