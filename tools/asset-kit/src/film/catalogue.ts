/**
 * What the film tool knows of Backstage: `film-catalogue.json`, cut down from Backstage's own list
 * as the kit is built, so the tool needs no internet to plan and draw a storyboard. The models'
 * files are fetched for one film at a time (`models.ts`).
 */
import type { BackstageItem, BackstageManifest } from '@storystage/backstage';
import { BACKDROP_TEMPLATES, GROUND_TYPES, PICTURE_SKY_TYPES } from '@storystage/stage';
import type { StoryClass } from '@storystage/story-api';

export interface CatalogueItem {
  readonly id: string;
  readonly name: string;
  readonly section: string;
  readonly class: StoryClass;
  /** Metres, by its storyboard drawings: width from the front, depth from the side. */
  readonly size: { readonly width: number; readonly height: number; readonly depth: number };
  /** The poses the storyboard has drawings of, beyond standing. */
  readonly poses: readonly string[];
  readonly about: string;
  readonly themes: readonly string[];
  readonly credit: string;
  /** The model's file in Backstage. */
  readonly file: string;
  /** As the stage reads them. */
  readonly joints: BackstageItem['joints'];
  readonly gait?: BackstageItem['gait'];
  readonly glows?: true;
  /** The expressions its face can show. None: it hasn't a face that moves. */
  readonly faces?: readonly string[];
  /** Where a character's head starts, as a share of its height. */
  readonly head?: number;
  /**
   * A VRM 0.x avatar. Its file faces away and the stage turns it round, so its joints' own axes, which
   * a joint's blocks go by, are back to front: "forward" bends it backward, and "right" to its left.
   */
  readonly backToFront?: true;
  readonly light?: BackstageItem['light'];
}
export interface CatalogueSound {
  readonly id: string;
  readonly name: string;
  readonly about: string;
  readonly themes: readonly string[];
  readonly length: number;
}
export interface Catalogue {
  /** Where the models are: a commit of the public backstage-assets, so a film's never change. */
  readonly repository: string;
  readonly commit: string;
  readonly items: readonly CatalogueItem[];
  readonly sounds: readonly CatalogueSound[];
}

/**
 * Models whose makers tagged them "noai" on Sketchfab. StoryStage ships them, as it gives no model
 * to an AI, but this kit shows Claude their pictures, so it leaves them out altogether. All 103 of
 * Backstage's Sketchfab pages were checked by their tags on 26 Dec 2026: check new ones too.
 */
export const NO_AI: ReadonlySet<string> = new Set([
  'sketchfab/Biped/red-riding-hood',
  'sketchfab/Flyer/penguin',
]);
export const withoutNoAi = (m: BackstageManifest): BackstageManifest => ({
  ...m,
  items: m.items.filter((i) => !NO_AI.has(i.id)),
});

/** A drawing's width over its height. */
const aspectOf = (svg: string): number => {
  const box = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
  return box && +box[2]! > 0 ? +box[1]! / +box[2]! : 1;
};

/** `drawing` reads one of Backstage's storyboard drawings, by its file. */
export function catalogueFrom(
  m: BackstageManifest,
  lock: { repository: string; commit: string },
  drawing: (file: string) => string,
  more: ReadonlyMap<string, Pick<CatalogueItem, 'faces' | 'head' | 'backToFront'>> = new Map(),
): Catalogue {
  const aspect = (i: BackstageItem, facing: string) => {
    const s = i.sketches.find((k) => k.facing === facing && !k.pose);
    return s ? aspectOf(drawing(s.file)) : 1;
  };
  return {
    repository: lock.repository,
    commit: lock.commit,
    items: m.items.map((i) => ({
      id: i.id,
      name: i.displayName,
      section: i.section,
      class: i.class,
      size: {
        height: i.defaultSize.height,
        width: +(i.defaultSize.height * aspect(i, 'front')).toFixed(3),
        depth: +(i.defaultSize.height * aspect(i, 'side')).toFixed(3),
      },
      poses: [...new Set(i.sketches.flatMap((k) => (k.pose ? [k.pose] : [])))],
      about: i.description ?? '',
      themes: i.themes,
      credit: i.credit,
      file: i.files.model,
      joints: i.joints,
      ...(i.gait ? { gait: i.gait } : {}),
      ...(i.glows ? { glows: true as const } : {}),
      ...(i.light ? { light: i.light } : {}),
      ...more.get(i.id),
    })),
    sounds: (m.sounds ?? []).map((s) => ({
      id: s.id,
      name: s.displayName,
      about: s.description ?? '',
      themes: s.themes,
      length: s.length,
    })),
  };
}

/** `makehuman/p12` for `makehuman/Biped/p12`: an id without the class in its middle. */
const short = (id: string) => id.replace(/^([^/]+)\/[^/]+\//, '$1/');

/** Finds a model by its id, a short id, or the name learners see; or says what to ask for. */
export function finder(c: Catalogue): (model: string) => CatalogueItem | string {
  const byId = new Map(c.items.flatMap((i) => [[i.id, i] as const, [short(i.id), i] as const]));
  const byName = new Map<string, CatalogueItem[]>();
  for (const i of c.items)
    if (i.section !== 'backdrops') {
      const key = i.name.toLowerCase();
      byName.set(key, [...(byName.get(key) ?? []), i]);
    }
  return (model) => {
    const found = byId.get(model);
    if (found)
      return found.section === 'backdrops'
        ? `${model} is a backdrop, not something to place.`
        : found;
    const named = byName.get(model.trim().toLowerCase()) ?? [];
    if (named.length === 1) return named[0]!;
    return named.length
      ? `Backstage has ${named.length} called ${model}. Use its id: ${named.map((i) => i.id).join(', ')}.`
      : `Backstage has nothing called "${model}". Look with "backstage <words>".`;
  };
}

const last = (id: string) => id.split('/').at(-1)!;
/** The names a scene's ground, and its sky and light, can have: the stage's own lists. */
export const GROUNDS: readonly string[] = GROUND_TYPES.map(last).sort();
export const SKIES: readonly string[] = [
  ...PICTURE_SKY_TYPES.map(last),
  ...BACKDROP_TEMPLATES.map((t) => t.id),
];
