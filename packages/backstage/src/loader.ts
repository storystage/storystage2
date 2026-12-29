/**
 * WP3c (workplan 3.9): opening a Backstage folder. Spec 17, section 4b.
 *
 * The shipped Backstage is bundled with the app (decision 0062): the Tauri apps carry it as
 * resources, and the browser version serves it from its own origin. A class's imports travel in
 * the production (decision 0049). Either way the app has a folder address, and this reads its
 * `backstage.json`, checks it, and answers what the rest of the app asks of it:
 *
 * - the stage: a model's address, joints and VRM version (`find`, as its `ModelSource` wants);
 * - Backstage's browse views: items and thumbnails;
 * - the Storyboard: a model's own sketches (`sketch`, WP10.9);
 * - the About screen and film credits: `credits()`;
 * - the Prompter: `catalogue()`, the shipped models only;
 * - the sound shelf (manifest 2.5.0): `sounds`, and a sound's address and length (`sound`).
 *
 * Models load lazily: the stage fetches a model only when a scene places it, and shares one copy
 * across the scene (`packages/stage`). The manifest is read once a session.
 */
import { catalogueText } from './catalogue.ts';
import {
  creditsBySection,
  shelfCredits,
  type CreditSection,
  type SoundCreditSection,
} from './credits.ts';
import {
  MANIFEST_VERSION,
  validateManifest,
  type BackstageItem,
  type BackstageManifest,
  type Facing,
  type ShelfSound,
} from './manifest.ts';

type Id = BackstageItem['id'];

/** What the stage needs to load a model. */
export interface BackstageModel {
  /** Where its file is. Empty for one that comes as its `bytes`. */
  readonly url: string;
  /**
   * The file itself, for a model that isn't in a folder (`blob-backstage.ts`). They're the bytes a
   * film is saved with, so nothing may write to them.
   */
  readonly bytes?: Uint8Array;
  readonly joints: BackstageItem['joints'];
  /** For a VRM file, its version: a 0.x avatar faces -Z and must be turned (spec 17, rule 3). */
  readonly vrm?: '0' | '1';
  /** How it moves when it walks, in place of the stage's own choice (manifest 2.4.0): the frog hops. */
  readonly gait?: BackstageItem['gait'];
  /** The stage draws a soft glow round it (decision 0093): the Sun, a flame. */
  readonly glows?: true;
  /** For a light the learner places: what it gives out to start with (spec 21, section 5). */
  readonly light?: BackstageItem['light'];
  /** The parts of it people walk round, if that isn't its whole box: a door frame's posts and top. */
  readonly solid?: BackstageItem['solid'];
}

/** What a player needs of a shelf sound (spec 17 section 2b, rule 9). */
export interface BackstageSound {
  /** Where its MP3 file is. */
  readonly url: string;
  /** The whole file's length in seconds: a shelf sound plays whole, from 0 to `length`. */
  readonly length: number;
}

export interface Backstage {
  /** Every model, each id once. */
  readonly items: readonly BackstageItem[];
  item(id: Id): BackstageItem | undefined;
  /** A model's file, joints and VRM version, or null if there's none by that id. */
  find(id: Id): BackstageModel | null;
  /** Its colour thumbnail's address, or null. */
  thumbnail(id: Id): string | null;
  /**
   * The address of its sketch from `facing`, in `pose` (none, or null, for standing), or null if
   * it has none from that facing. A pose it wasn't drawn in falls back to standing in the same
   * facing, so the Storyboard draws the model's own lines wherever it has them (WP10.9).
   */
  sketch(id: Id, facing: Facing, pose?: string | null): string | null;
  /** Credits for every model, by section (spec 17, section 3a). */
  credits(): CreditSection[];
  /** The Prompter's catalogue: shipped models only (spec 17, section 4a). */
  catalogue(): string;
  /** The sound shelf (manifest 2.5.0), each id once. A class's Backstage has none. */
  readonly sounds: readonly ShelfSound[];
  /**
   * A shelf sound's file and length, or null if the shelf hasn't got it: an id from a newer
   * Backstage, or one taken off the shelf, plays as silence (spec 17 section 2b, rule 2).
   */
  sound(id: string): BackstageSound | null;
  /** Credits for every shelf sound, under Music and Sound effects, for the About screen after the models (rule 7). */
  soundCredits(): SoundCreditSection[];
}

export type BackstageErrorCode = 'missing' | 'damaged';

/** Backstage couldn't be opened. `message` is in plain words for a person; `details` for a log. */
export class BackstageError extends Error {
  readonly code: BackstageErrorCode;
  readonly details: readonly string[];
  constructor(code: BackstageErrorCode, message: string, details: readonly string[] = []) {
    super(message);
    this.name = 'BackstageError';
    this.code = code;
    this.details = details;
  }
}

const MISSING =
  'Backstage couldn’t be opened: its list of models is missing. Try installing StoryStage again.';
const DAMAGED =
  'Backstage couldn’t be opened: its list of models is damaged or out of date. Try installing StoryStage again.';

/** The folder without trailing slashes. A loop, not a regular expression: linear on any input. */
function trimSlash(folder: string): string {
  let end = folder.length;
  while (end > 0 && folder[end - 1] === '/') end--;
  return folder.slice(0, end);
}

/** A path inside the folder, made safe for an address segment by segment. */
const address = (folder: string, path: string) =>
  `${trimSlash(folder)}/${path.split('/').map(encodeURIComponent).join('/')}`;

/**
 * The file of `item`'s sketch from `facing` in `pose`, or standing in that facing if it has no
 * such pose, or null (`Backstage.sketch`).
 */
export function sketchFile(
  item: BackstageItem,
  facing: Facing,
  pose?: string | null,
): string | null {
  const from = item.sketches.filter((s) => s.facing === facing);
  const standing = from.find((s) => s.pose === undefined);
  if (pose === undefined || pose === null) return standing?.file ?? null;
  return (from.find((s) => s.pose === pose) ?? standing)?.file ?? null;
}

/** A Backstage from a manifest already read, with `folder` the address its paths are under. */
export function backstageFrom(manifest: BackstageManifest, folder: string): Backstage {
  const checked = validateManifest(manifest);
  if (!checked.ok) throw new BackstageError('damaged', DAMAGED, checked.errors);
  const byId = new Map(manifest.items.map((i) => [i.id, i]));
  const items = [...byId.values()];
  const soundsById = new Map(manifest.sounds.map((s) => [s.id, s]));
  return {
    items,
    sounds: [...soundsById.values()],
    sound(id) {
      const s = soundsById.get(id);
      return s ? { url: address(folder, s.files.sound), length: s.length } : null;
    },
    soundCredits: () => shelfCredits([...soundsById.values()]),
    item: (id) => byId.get(id),
    find(id) {
      const i = byId.get(id);
      if (!i) return null;
      return {
        url: address(folder, i.files.model),
        joints: i.joints,
        ...(i.vrm ? { vrm: i.vrm } : {}),
        ...(i.gait ? { gait: i.gait } : {}),
        ...(i.glows ? { glows: i.glows } : {}),
        ...(i.light ? { light: i.light } : {}),
        ...(i.solid ? { solid: i.solid } : {}),
      };
    },
    thumbnail(id) {
      const i = byId.get(id);
      return i ? address(folder, i.files.thumbnail) : null;
    },
    sketch(id, facing, pose) {
      const i = byId.get(id);
      const file = i ? sketchFile(i, facing, pose) : null;
      return file === null ? null : address(folder, file);
    },
    credits: () => creditsBySection(items),
    catalogue: () => catalogueText({ manifestVersion: MANIFEST_VERSION, items, sounds: [] }),
  };
}

const opened = new Map<string, Promise<Backstage>>();

/**
 * Opens the Backstage folder at `folder`: reads `backstage.json` once a session and checks it.
 * Rejects with a `BackstageError` if it's missing, damaged or of another manifest version; a
 * failure isn't remembered, so the next call tries again.
 */
export function openBackstage(
  folder: string,
  options: { readonly fetch?: typeof globalThis.fetch } = {},
): Promise<Backstage> {
  const key = trimSlash(folder);
  let backstage = opened.get(key);
  if (!backstage) {
    backstage = read(key, options.fetch ?? globalThis.fetch);
    opened.set(key, backstage);
    backstage.catch(() => opened.delete(key));
  }
  return backstage;
}

async function read(folder: string, fetch: typeof globalThis.fetch): Promise<Backstage> {
  const url = `${folder}/backstage.json`;
  let text: string;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    text = await res.text();
  } catch (e) {
    throw new BackstageError('missing', MISSING, [`${url}: ${(e as Error).message}`]);
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (e) {
    throw new BackstageError('damaged', DAMAGED, [`${url}: ${(e as Error).message}`]);
  }
  return backstageFrom(json as BackstageManifest, folder);
}

/** For tests: forget the Backstages opened this session. */
export function forgetOpenedBackstages(): void {
  opened.clear();
}

/**
 * Several Backstages as one: the shipped one first, then a class's. An id is answered by the
 * first that has it, so a class's import can't stand in for a shipped model.
 *
 * It's a snapshot: which Backstage owns which id is settled when it's made. A model a class view
 * adds later (`openClassBackstage`'s `prepare`) isn't found through a combination made before;
 * ask the Backstages in order at each `find`, or combine again (S2's review).
 */
export function combineBackstages(...backstages: readonly Backstage[]): Backstage {
  const owner = new Map<Id, Backstage>();
  for (const b of backstages) for (const i of b.items) if (!owner.has(i.id)) owner.set(i.id, b);
  const items = [...owner].map(([id, b]) => b.item(id)!);
  const soundOwner = new Map<string, Backstage>();
  for (const b of backstages)
    for (const s of b.sounds) if (!soundOwner.has(s.id)) soundOwner.set(s.id, b);
  const sounds = [...soundOwner].map(([id, b]) => b.sounds.find((s) => s.id === id)!);
  return {
    items,
    sounds,
    sound: (id) => soundOwner.get(id)?.sound(id) ?? null,
    soundCredits: () => shelfCredits(sounds),
    item: (id) => owner.get(id)?.item(id),
    find: (id) => owner.get(id)?.find(id) ?? null,
    thumbnail: (id) => owner.get(id)?.thumbnail(id) ?? null,
    sketch: (id, facing, pose) => owner.get(id)?.sketch(id, facing, pose) ?? null,
    credits: () => creditsBySection(items),
    catalogue: () => catalogueText({ manifestVersion: MANIFEST_VERSION, items, sounds: [] }),
  };
}
