/**
 * WP8.4: saving and opening a `.storystage` file (`docs/spec/03-production-format.md`, section 1;
 * `docs/spec/15-security.md`, section 3).
 *
 * Saving gives the same bytes for the same production: entries in the order section 1 lists and
 * then by name, JSON with its keys sorted, the script as Fountain, and the archive writer's fixed
 * dates. Opening reads only the entries the format names, through the one archive reader, checks
 * every part's shape and then every reference before anything loads, and decides on the versions:
 * a newer file opens read-only, an older one is migrated and its original handed back to be kept.
 *
 * Both are pure: bytes in and bytes out. Where the bytes live (a pupil's folder, the system's file
 * picker) is the host's (`@storystage/host`, decision 0065).
 */
import {
  compareVersions,
  openProgram,
  serializeProgram,
  type OpenOptions,
  type Program,
  type TypeRef,
} from '@storystage/ast';
import type { ObjectId } from '@storystage/story-api';
import {
  ARCHIVE_LIMITS,
  readArchive,
  readJson,
  writeArchive,
  type ArchiveEntry,
} from './archive.ts';
import { filmKindFor } from './film-kind.ts';
import { readFountain, writeFountain, type FountainProblem } from './fountain.ts';
import { withMarkerFields } from './markers.ts';
import { jointBlocksTheOtherWay } from './older-joints.ts';
import {
  posesTheOtherWay,
  turnedRoundIn,
  type LeftAsItWas,
  type TurnedRound,
} from './turned-round.ts';
import {
  FORMAT_VERSION,
  SAFE_ID,
  ZIP_LAYOUT,
  checkReferences,
  lineId,
  sceneId,
  type Frame,
  type Production,
  type ProductionManifest,
  type Scene,
  type SceneId,
  type Storyboard,
} from './types.ts';
import {
  checkFrameCheck,
  checkFramePlan,
  checkFrameShape,
  checkManifestShape,
  checkSceneShape,
  checkStoryboardShape,
} from './validate.ts';
import { keptJoints, keptPlaces } from './pose.ts';
import { keptVoices, voiceNames } from './voices.ts';
import {
  PICTURE_TYPES,
  pictureFault,
  withoutUnusedPictures,
  type BillboardSide,
} from './picture.ts';
import { SOUND_TYPES, soundTypeOf } from './sound.ts';

/** Files a production carries besides its JSON and script, by their path inside the file. */
export interface ProductionFiles {
  /** Learner-recorded lines and narration, by `audio/<file>`. */
  readonly audio: ReadonlyMap<string, Uint8Array>;
  /**
   * Each packed model's files (model, thumbnail, sketches), by `models/<folder>/<path>`. They
   * are untrusted: each is checked as an import before it reaches the stage (spec 03, 1.3).
   */
  readonly models: ReadonlyMap<string, Uint8Array>;
  /**
   * Imported sounds (format 1.9.0), by `sounds/<file>`, as picked. Optional, so a host with no
   * sound yet passes none; a film whose manifest names a sound must have it.
   */
  readonly sounds?: ReadonlyMap<string, Uint8Array>;
  /** Billboards' pictures (format 1.21.0), by `pictures/<file>`. Optional, as sounds are. */
  readonly pictures?: ReadonlyMap<string, Uint8Array>;
}

const NO_FILES: ProductionFiles = { audio: new Map(), models: new Map() };

/** Saving refused: the production is broken, which is a bug, so `problems` are for developers. */
export class SaveRefused extends Error {
  readonly problems: readonly string[];
  constructor(problems: readonly string[]) {
    super(`This production can't be saved: ${problems[0]}`);
    this.name = 'SaveRefused';
    this.problems = problems;
  }
}

/** JSON with every object's keys sorted, so the same value always gives the same text. */
export function stableJson(value: unknown): string {
  const sort = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sort);
    if (typeof v !== 'object' || v === null) return v;
    const o = v as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(o)
        .filter((k) => o[k] !== undefined)
        .sort()
        .map((k) => [k, sort(o[k])]),
    );
  };
  return JSON.stringify(sort(value));
}

const text = (s: string) => new TextEncoder().encode(s);
const byName = (a: ArchiveEntry, b: ArchiveEntry) =>
  a.name < b.name ? -1 : a.name > b.name ? 1 : 0;

/** The paths of a packed model's files: its model, thumbnail and sketches. */
function packedPaths(manifest: ProductionManifest): string[] {
  return manifest.models.flatMap(({ folder, item }) =>
    [item.files.model, item.files.thumbnail, ...item.sketches.map((s) => s.file)].map((file) =>
      ZIP_LAYOUT.model(folder, file),
    ),
  );
}

/**
 * The production as a `.storystage` file. Refuses (`SaveRefused`) a production whose references
 * are broken, or whose audio or packed model files aren't all in `files`, so a saved file always
 * opens. A picture no billboard uses isn't written: one a learner took off has left the film.
 */
export function saveProduction(p: Production, files: ProductionFiles = NO_FILES): Uint8Array {
  return writeArchive(productionEntries(p, files));
}

/** The entries `saveProduction` writes, in its order. Refuses as it does. */
function productionEntries(whole: Production, files: ProductionFiles): ArchiveEntry[] {
  const p = withoutUnusedPictures(whole);
  const problems = checkReferences(p);
  const audio = p.manifest.audio.map((a) => `${ZIP_LAYOUT.audio}${a.file}`);
  const sounds = (p.manifest.sounds ?? []).map((c) => `${ZIP_LAYOUT.sounds}${c.file}`);
  const pictures = (p.manifest.pictures ?? []).map((c) => `${ZIP_LAYOUT.pictures}${c.file}`);
  const none = new Map<string, Uint8Array>();
  const given = (path: string) =>
    path.startsWith(ZIP_LAYOUT.audio)
      ? files.audio
      : path.startsWith(ZIP_LAYOUT.sounds)
        ? (files.sounds ?? none)
        : path.startsWith(ZIP_LAYOUT.pictures)
          ? (files.pictures ?? none)
          : files.models;
  for (const path of [...audio, ...sounds, ...pictures, ...packedPaths(p.manifest)])
    if (!given(path).has(path)) problems.push(`${path} is named in the manifest, but not given.`);
  if (problems.length > 0) throw new SaveRefused(problems);

  const json = (name: string, value: unknown): ArchiveEntry => ({
    name,
    bytes: text(stableJson(value)),
  });
  const entries: ArchiveEntry[] = [
    json(ZIP_LAYOUT.manifest, p.manifest),
    { name: ZIP_LAYOUT.program, bytes: text(serializeProgram(p.program)) },
    ...p.scenes.map((s) => json(ZIP_LAYOUT.scene(s.id), s)).sort(byName),
    json(ZIP_LAYOUT.storyboard, p.storyboard),
    { name: ZIP_LAYOUT.script, bytes: text(writeFountain(p)) },
    ...p.frames.map((f) => json(ZIP_LAYOUT.frame(f.id), f)).sort(byName),
    ...audio.map((name) => ({ name, bytes: files.audio.get(name)! })).sort(byName),
    ...sounds.map((name) => ({ name, bytes: files.sounds!.get(name)! })).sort(byName),
    ...pictures.map((name) => ({ name, bytes: files.pictures!.get(name)! })).sort(byName),
    ...[...new Set(packedPaths(p.manifest))]
      .map((name) => ({ name, bytes: files.models.get(name)! }))
      .sort(byName),
  ];
  return entries;
}

// ---- Versions in a pupil's folder (spec 03, section 1.4.1) -----------------------------------

/**
 * The entry a version in a pupil's folder has in place of its sounds: `{ "version": 1, "sounds":
 * { "<clip file>": "<kept name>" } }`. It's never in a whole film, and opening a picked file
 * ignores it, as any entry the format doesn't name.
 */
export const KEPT_SOUNDS = 'kept-sounds.json';

/** A kept sound's name: by its bytes' SHA-256, with its type (`@storystage/host`'s `KEPT_FILE`). */
export const KEPT_SOUND_NAME = new RegExp(
  `^sound-[0-9a-f]{32}\\.(${Object.keys(SOUND_TYPES).join('|')})$`,
);

/** The same for its pictures (format 1.21.0): `{ "version": 1, "pictures": { … } }`. */
export const KEPT_PICTURES = 'kept-pictures.json';

/** A kept picture's name (`@storystage/host`'s `KEPT_PICTURE`). */
export const KEPT_PICTURE_NAME = new RegExp(
  `^picture-[0-9a-f]{32}\\.(${Object.keys(PICTURE_TYPES).join('|')})$`,
);

/** What's kept once beside a film's versions, and what stands in a version for each kind. */
const KEPT_KINDS = [
  { list: 'sounds', entry: KEPT_SOUNDS, folder: ZIP_LAYOUT.sounds, name: KEPT_SOUND_NAME },
  { list: 'pictures', entry: KEPT_PICTURES, folder: ZIP_LAYOUT.pictures, name: KEPT_PICTURE_NAME },
] as const;

/** A sound's or a picture's file name in the film: its id, then its type. */
const CLIP_FILE = /^([^/.]+)\.([a-z0-9]+)$/;

/** A production packed for a pupil's folder: the film without its sounds and pictures, and those. */
export interface PackedVersion {
  /** The version: `saveProduction`'s file with `kept-sounds.json` in place of `sounds/`, and so on. */
  readonly bytes: Uint8Array;
  /** Every kept file the version uses, each once, sorted. */
  readonly uses: readonly string[];
  /** Each kept file's bytes, by its name. */
  readonly kept: ReadonlyMap<string, Uint8Array>;
  /** At least the size of the whole film `saveProduction` would give, for its limit. */
  readonly wholeBytes: number;
}

/** An archive entry's share of the file, beyond its data: its local and central headers. */
const entryOverhead = (name: string) => 30 + 46 + 2 * new TextEncoder().encode(name).length;

/**
 * Packs a production for a pupil's folder (spec 03, section 1.4.1, point 2). `names` gives each
 * file's kept name (`nameKeptFiles`). A film with neither sounds nor pictures packs as `saveProduction` does,
 * so its version is the whole film. Refuses as `saveProduction` does.
 */
export function packVersion(
  p: Production,
  files: ProductionFiles,
  names: ReadonlyMap<string, string>,
): PackedVersion {
  const kept = new Map<string, Uint8Array>();
  let keptBytes = 0;
  // What stands for each kind goes where its files would be, so putting them back gives
  // `saveProduction`'s bytes (point 5).
  const lists = new Map<string, Record<string, string>>();
  const entries = productionEntries(p, files).flatMap((e): ArchiveEntry[] => {
    const kind = KEPT_KINDS.find((k) => e.name.startsWith(k.folder));
    if (!kind) return [e];
    const file = e.name.slice(kind.folder.length);
    const name = names.get(file);
    if (name === undefined || !kind.name.test(name)) throw new Error(`No kept name for ${e.name}.`);
    kept.set(name, e.bytes);
    keptBytes += entryOverhead(e.name) + e.bytes.length;
    const list = lists.get(kind.entry);
    if (list) {
      list[file] = name;
      return [];
    }
    lists.set(kind.entry, { [file]: name });
    return [{ name: kind.entry, bytes: new Uint8Array() }];
  });
  const listed = entries.map((e) => {
    const kind = KEPT_KINDS.find((k) => k.entry === e.name);
    if (!kind) return e;
    const list = lists.get(kind.entry)!;
    return { name: e.name, bytes: text(stableJson({ version: 1, [kind.list]: list })) };
  });
  const bytes = writeArchive(listed);
  return { bytes, uses: [...kept.keys()].sort(), kept, wholeBytes: bytes.length + keptBytes };
}

/** A version's kept files: each one's kept name, by its path in the film. */
export type VersionKept =
  | { readonly ok: true; readonly kept: ReadonlyMap<string, string> }
  | { readonly ok: false; readonly opened: OpenedProduction };

/**
 * Reads a version's `kept-sounds.json` and `kept-pictures.json` (spec 03, section 1.4.1, point 4). A
 * version with neither is a whole film: a folder's from before kept sounds, or one with nothing to
 * keep. One that isn't what StoryStage writes makes the version damaged.
 */
export function versionKept(bytes: Uint8Array): VersionKept {
  const read = readArchive(bytes, { wanted: (name) => KEPT_KINDS.some((k) => k.entry === name) });
  if (!read.ok) return { ok: false, opened: broken(read.problem.message, [read.problem.code]) };
  const damaged = (problem: string) => ({ ok: false as const, opened: broken(DAMAGED, [problem]) });
  const kept = new Map<string, string>();
  for (const { list, entry: at, folder, name: pattern } of KEPT_KINDS) {
    const entry = read.entries.get(at);
    if (!entry) continue;
    const parsed = readJson(entry);
    if (!parsed.ok) return damaged(`${at}: ${parsed.problem.code}`);
    const value = parsed.value;
    const files = isRecord(value) && value.version === 1 ? value[list] : null;
    if (!isRecord(files)) return damaged(`${at} isn't a list of kept ${list}.`);
    for (const [file, name] of Object.entries(files)) {
      const own = CLIP_FILE.exec(file);
      const found = typeof name === 'string' ? pattern.exec(name) : null;
      if (!own || !SAFE_ID.test(own[1]!) || !found || found[1] !== own[2])
        return damaged(`${at} names one it can't have.`);
      kept.set(`${folder}${file}`, name as string);
    }
  }
  return { ok: true, kept };
}

/** A version's entries in its order, with its kept files (by their paths in the film) put back. */
function wholeEntries(
  names: readonly string[],
  entries: ReadonlyMap<string, Uint8Array>,
  kept: ReadonlyMap<string, Uint8Array>,
): ArchiveEntry[] {
  const back = [...kept].map(([name, bytes]) => ({ name, bytes })).sort(byName);
  return names.flatMap((name) => {
    const kind = KEPT_KINDS.find((k) => k.entry === name);
    if (kind) return back.filter((e) => e.name.startsWith(kind.folder));
    const bytes = entries.get(name);
    return bytes ? [{ name, bytes }] : [];
  });
}

/**
 * The whole film from a version and its kept files (spec 03, section 1.4.1, point 5), by their paths
 * in the film: the version's entries, every one, with `kept-sounds.json` replaced by the sounds and
 * `kept-pictures.json` by the pictures. For a version `packVersion` wrote, the same bytes as `saveProduction`. A whole film is
 * given back as it is.
 */
export function wholeFilm(version: Uint8Array, kept: ReadonlyMap<string, Uint8Array>): Uint8Array {
  const read = readArchive(version, { wanted: () => true });
  if (!read.ok || !KEPT_KINDS.some((k) => read.names.includes(k.entry))) return version;
  return writeArchive(wholeEntries(read.names, read.entries, kept));
}

// ---- Opening ---------------------------------------------------------------------------------

const DAMAGED = 'This file can’t be opened: part of it is damaged.';
const TOO_OLD = 'This film was made with a very old StoryStage, so this one can’t open it.';
const NOT_A_FILM = 'This isn’t a StoryStage film.';
const TOO_BIG = 'This film is too big to open.';
const NEWER =
  'This film was made with a newer StoryStage. You can watch it and read its code, but not change it. Update StoryStage to change it.';
const TOO_NEW =
  'This film was made with a newer StoryStage, and this one can’t open it. Update StoryStage to open it.';

/** A film's program and its scenes, which a step up may have to change together. */
export interface ProgramAndScenes {
  readonly program: Program;
  readonly scenes: readonly Scene[];
}

/** What a step up gives: the two, and what may look different in the film (`mayLookDifferent`). */
export interface SteppedUp extends ProgramAndScenes {
  readonly left?: readonly LeftAsItWas[];
}

/**
 * One step up the format's versions: from the version it's keyed by, `to` the next. `manifest`
 * changes the manifest as read, before its shape is checked; `formatVersion` is set to `to` after.
 * `frame`, where a step has one, changes each frame file as read, before its shape is checked.
 * `program`, where a step has one, changes the opened program, with the scenes beside it, once
 * every part's shape has been checked and before the references between them are. `parts` is the
 * same for a step that changes the scenes too, or that goes by which models were turned round
 * (`turned-round.ts`). `film`, where a step has one, changes the manifest
 * again once the program is known.
 * Each version that adds only optional fields has a step that changes nothing else.
 */
export interface FormatMigration {
  readonly to: string;
  readonly manifest: (m: Partial<ProductionManifest>) => Partial<ProductionManifest>;
  readonly frame?: (f: Readonly<Record<string, unknown>>) => Record<string, unknown>;
  readonly program?: (program: Program, scenes: readonly Scene[]) => Program;
  readonly parts?: (
    program: Program,
    scenes: readonly Scene[],
    turnedRound: TurnedRound,
  ) => SteppedUp;
  readonly film?: (m: ProductionManifest, program: Program) => ProductionManifest;
}

const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * 1.7.0 to 1.8.0: every step of a frame's plan gains `holds` 0, as no step held others before
 * repeat steps (spec 04 section 6.8). A plan that isn't shaped as one is left for the shape check.
 */
function planStepsHoldNothing(f: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const plan = f['plan'];
  if (!isRecord(plan)) return { ...f };
  const steps = (list: unknown) =>
    Array.isArray(list)
      ? list.map((step) => (isRecord(step) && !('holds' in step) ? { ...step, holds: 0 } : step))
      : list;
  return { ...f, plan: { ...plan, shown: steps(plan['shown']), agreed: steps(plan['agreed']) } };
}

const TEXT_MODEL: TypeRef = { kind: 'story', name: 'TextModel' };
const isWords = (t: TypeRef) => t.kind === 'story' && t.name === 'Text';

/**
 * 1.9.0 to 1.10.0: 3D text is `TextModel` in code, as `Text` is words (spec 02, section 1, rule 3;
 * the owner's choice of 22 Nov 2026). Before, a 3D text object's field, and a learner's class of
 * 3D text, were typed `Text`. Now the field of each set-up object of class `Text` that was typed
 * `Text`, and each class that extends `Text`, is `TextModel`. Words stay words: every other
 * field, variable and input of type `Text` is left as it is.
 */
function textIsTextModel(program: Program, scenes: readonly Scene[]): Program {
  let changed = false;
  const types = program.types.map((type) => {
    const texts = new Set(
      scenes
        .filter((s) => type.methods.some((m) => m.id === s.method))
        .flatMap((s) => s.setup.objects.filter((o) => o.class === 'Text').map((o) => o.id)),
    );
    let mine = false;
    const fields = type.fields.map((f) => {
      if (f.initial !== null || !texts.has(f.name as ObjectId) || !isWords(f.type)) return f;
      mine = true;
      return { ...f, type: TEXT_MODEL };
    });
    if (isWords(type.extends)) mine = true;
    if (!mine) return type;
    changed = true;
    return { ...type, extends: isWords(type.extends) ? TEXT_MODEL : type.extends, fields };
  });
  return changed ? { ...program, types } : program;
}

export type FormatMigrations = Readonly<Record<string, FormatMigration>>;

/** The format's migrations (spec 03, section 1.2; `packages/production/CHANGELOG.md`). */
export const FORMAT_MIGRATIONS: FormatMigrations = {
  // 1.1.0 adds two optional fields (credit names, retake notes): nothing else changes.
  '1.0.0': { to: '1.1.0', manifest: (m) => m },
  // 1.2.0 lets a stand-in carry its size (S6's `StandIn.size`): nothing else changes.
  '1.1.0': { to: '1.2.0', manifest: (m) => m },
  // 1.3.0 lets a frame keep its latest automatic check (S2's `Frame.check`): nothing else changes.
  '1.2.0': { to: '1.3.0', manifest: (m) => m },
  // 1.4.0 lets a production keep its characters' speak-line voices (`manifest.voices`): nothing
  // else changes.
  '1.3.0': { to: '1.4.0', manifest: (m) => m },
  // 1.5.0 lets a set-up object keep its pose (S3's `SceneObjectSetup.joints`): nothing else
  // changes.
  '1.4.0': { to: '1.5.0', manifest: (m) => m },
  // 1.6.0 lets a frame keep its agreed plan (spec 04 section 6.7, `Frame.plan`): nothing else
  // changes.
  '1.5.0': { to: '1.6.0', manifest: (m) => m },
  // 1.7.0 lets a frame's plan keep the steps Plan only ticked off (spec 04 section 6.6,
  // `FramePlan.done`): nothing else changes.
  '1.6.0': { to: '1.7.0', manifest: (m) => m },
  // 1.8.0 lets a plan repeat several steps (spec 04 section 6.8): `repeat` steps, and `holds` on
  // every step, which a plan kept before gains as 0.
  '1.7.0': { to: '1.8.0', manifest: (m) => m, frame: planStepsHoldNothing },
  // 1.9.0 lets a film keep imported sounds, its tracks' volumes and each scene's music (decision
  // 0076, `sounds/`, `manifest.sounds`, `manifest.mix`, `Scene.music`): nothing else changes.
  '1.8.0': { to: '1.9.0', manifest: (m) => m },
  // 1.10.0 types 3D text as `TextModel` in code, where it was `Text`, which is words: the first
  // migration that changes the program.
  '1.9.0': { to: '1.10.0', manifest: (m) => m, program: textIsTextModel },
  // 1.11.0 says where each imported sound came from (spec 03 section 1.7; the owner's choice of
  // 28 Nov 2026): a clip kept before is "not sure", so the film shows in school until it's set.
  '1.10.0': { to: '1.11.0', manifest: soundsNotSure },
  // 1.12.0 lets a scene turn its shadows off (spec 21 section 3, `SceneSetup.shadows`): nothing
  // else changes. It also marks Story API 0.14.0's new blocks, which came without a raise.
  '1.11.0': { to: '1.12.0', manifest: (m) => m },
  // 1.13.0 marks Story API 0.15.0's blocks, `makeEffect` and `setWeather` (spec 21 section 8), so
  // that a build without them only looks at a film that may use them. Nothing else changes.
  '1.12.0': { to: '1.13.0', manifest: (m) => m },
  // 1.14.0 has the class `Light` and its blocks (Story API 0.16.0), and a light's own values in the
  // set-up, `SceneObjectSetup.light` (spec 21 section 5). No film before it has either.
  '1.13.0': { to: '1.14.0', manifest: (m) => m },
  // 1.15.0 marks Story API 0.17.0's blocks, the camera looks, so an older build opens the film to
  // look at (spec 21 section 8). Nothing in the set-up is new.
  '1.14.0': { to: '1.15.0', manifest: (m) => m },
  // 1.16.0 lets learners head their own credits, above and below StoryStage's (WP11.8,
  // `manifest.ownCredits`). The names kept before, in `credits`, go under "Story and code", as the
  // film has shown them.
  '1.15.0': { to: '1.16.0', manifest: namesUnderAHeading },
  // 1.17.0 marks Story API 0.18.0's new value, `ModelPaint.original`, so an older build opens the
  // film to look at (spec 21 section 8). Nothing else changes.
  '1.16.0': { to: '1.17.0', manifest: (m) => m },
  // 1.18.0 marks Story API 0.19.0's blocks, an animal's `walkTo`, `runTo`, `enterFrom` and
  // `exitTo`, so an older build opens the film to look at (spec 21 section 8).
  '1.17.0': { to: '1.18.0', manifest: (m) => m },
  // 1.19.0 says whether a film is linear or interactive (decision 0097, `manifest.filmKind`): an
  // older one with an interactive block is interactive, so it plays as it did.
  '1.18.0': {
    to: '1.19.0',
    manifest: (m) => ({ ...m, filmKind: 'linear' }),
    film: (m, program) => ({ ...m, filmKind: filmKindFor(program) }),
  },
  // 1.20.0 has each marker of a scene as a field of its type, `Marker`, so blocks can use it
  // (WP7.21): an older film's markers get theirs.
  '1.19.0': { to: '1.20.0', manifest: (m) => m, parts: withMarkerFields },
  // 1.21.0 is one version for everything the next release adds (spec 03 section 1.2). Until that
  // release is out, whatever only adds goes into it with no raise of its own. A change to what
  // older films already hold never goes here: a film saved as 1.21.0 before it would miss it.
  '1.20.0': { to: '1.21.0', manifest: (m) => m },
  // 1.22.0 has the joints of models that face away turning the right way (issue 1441): an older
  // film's blocks and poses go the other way, so that it looks as it did. Blocks aimed at a joint
  // changed with it, in every film (issue 1488), and a film that has one says so.
  '1.21.0': { to: '1.22.0', manifest: (m) => m, parts: jointsTheOtherWay },
};

/** 1.21.0 to 1.22.0: the joints' blocks, then their saved poses, look as they did. */
function jointsTheOtherWay(
  program: Program,
  scenes: readonly Scene[],
  turnedRound: TurnedRound,
): SteppedUp {
  const blocks = jointBlocksTheOtherWay(program, scenes, turnedRound);
  const poses = posesTheOtherWay(scenes, turnedRound);
  return {
    program: blocks.program,
    scenes: poses.scenes,
    left: [...blocks.left, ...poses.left],
  };
}

/** 1.15.0 to 1.16.0: `credits.names` becomes the first heading of `ownCredits`. */
function namesUnderAHeading<M extends object>(m: M): M {
  if (!('credits' in m)) return m;
  const { credits, ...rest } = m as M & { credits: unknown };
  const names = (credits as { names?: unknown } | null)?.names;
  // Names that aren't a list were refused before, and still are.
  if (names !== undefined && !Array.isArray(names)) return m;
  if (!names?.length) return rest as unknown as M;
  const above = [{ heading: 'Story and code', names }];
  return { ...rest, ownCredits: { above, below: [] } } as unknown as M;
}

/** 1.10.0 to 1.11.0: each imported clip gains the licence "not sure", and its credit. */
function soundsNotSure<M extends object>(m: M): M {
  const sounds = (m as { sounds?: unknown }).sounds;
  if (!Array.isArray(sounds)) return m;
  return {
    ...m,
    sounds: sounds.map((c: unknown) =>
      c !== null && typeof c === 'object' && !Array.isArray(c)
        ? {
            ...c,
            licence: 'not-sure',
            credit: `${String((c as { label?: unknown }).label ?? '')}, source not checked`,
          }
        : c,
    ),
  };
}

/**
 * A frame's saved check is only a cached result (spec 08 section 9.6): one that doesn't fit its
 * shape is dropped, so the frame opens without it, rather than the file being refused.
 */
function withReadableCheck(
  frame: Frame,
  where: string,
  shape: { allowExtra: boolean },
  dropped: string[],
): Frame {
  if (!('check' in frame)) return frame;
  const problems = checkFrameCheck(frame.check, where, shape);
  if (problems.length === 0) return frame;
  dropped.push(...problems.map((p) => `${p} (the check is dropped)`));
  const rest: { -readonly [K in keyof Frame]?: Frame[K] } = { ...frame };
  delete rest.check;
  return rest as Frame;
}

/**
 * A frame's agreed plan is a record for the teacher (spec 04 section 6.7): one that doesn't fit
 * its shape is dropped whole, so the frame opens without it, rather than the file being refused.
 */
function withReadablePlan(
  frame: Frame,
  where: string,
  shape: { allowExtra: boolean },
  dropped: string[],
): Frame {
  if (!('plan' in frame)) return frame;
  const problems = checkFramePlan(frame.plan, where, shape);
  if (problems.length === 0) return frame;
  dropped.push(...problems.map((p) => `${p} (the plan is dropped)`));
  const rest: { -readonly [K in keyof Frame]?: Frame[K] } = { ...frame };
  delete rest.plan;
  return rest as Frame;
}

type ObjectSetup = Scene['setup']['objects'][number];

/**
 * A scene with each set-up object's pose, and where its joints start, as the format keeps them
 * (spec 03 section 2.2): entries that don't fit are dropped, and so is either with nothing left,
 * rather than the file refused.
 */
function withReadablePoses(scene: Scene, where: string, dropped: string[]): Scene {
  const has = (o: ObjectSetup) => 'joints' in o || 'jointPlaces' in o;
  if (!scene.setup.objects.some(has)) return scene;
  const objects = scene.setup.objects.map((object, i): ObjectSetup => {
    if (!has(object)) return object;
    const at = `${where}: setup.objects[${i}]`;
    const { joints, dropped: turns } = keptJoints(object, `${at}.joints`);
    const { places, dropped: moves } = keptPlaces(object, `${at}.jointPlaces`);
    dropped.push(...turns, ...moves);
    const rest: { -readonly [K in keyof ObjectSetup]?: ObjectSetup[K] } = { ...object };
    delete rest.joints;
    delete rest.jointPlaces;
    return {
      ...(rest as ObjectSetup),
      ...(joints ? { joints } : {}),
      ...(places ? { jointPlaces: places } : {}),
    };
  });
  return { ...scene, setup: { ...scene.setup, objects } };
}

export type OpenedProduction =
  | {
      /** `ok`: this version. `migrated`: older, brought up to date; keep `original` beside it. */
      readonly status: 'ok' | 'migrated' | 'readOnly';
      readonly production: Production;
      readonly files: ProductionFiles;
      /** For `readOnly`: why, in plain words, for the session's `readOnly` option. */
      readonly message: string | null;
      /** For `migrated`: the file as it was, for `PupilFolder.keepOriginal` (spec 03, 1.2). */
      readonly original: Uint8Array | null;
      /**
       * What opening left out rather than refusing the file, for developers and logs: a pose's
       * entries that don't fit (spec 03, 2.2), a voice (1.6) or a frame's check (6). Empty when
       * nothing was. `openProduction` always gives it; a production made some other way may not.
       */
      readonly dropped?: readonly string[];
      /**
       * For `migrated`: what may look different from before, each thing once for each reason, for
       * the one message as the film opens (issues 1441 and 1488). Left out when nothing may.
       */
      readonly mayLookDifferent?: readonly LeftAsItWas[];
      /**
       * Billboards' pictures the film couldn't open with, for one message naming the boards
       * (format 1.21.0). Left out when there are none.
       */
      readonly picturesLost?: readonly LostPicture[];
    }
  | {
      readonly status: 'broken';
      /** In plain words, for the learner; never quotes the file. */
      readonly message: string;
      /** For developers and logs. */
      readonly problems: readonly string[];
    };

const broken = (message: string, problems: readonly string[]): OpenedProduction => ({
  status: 'broken',
  message,
  problems,
});

/** The entries the format names (spec 03, section 1). Anything else is ignored, never unpacked. */
const FORMAT_ENTRY =
  /^(manifest\.json|program\.json|storyboard\.json|script\.fountain|scenes\/[^/]+\.json|frames\/[^/]+\.json|audio\/[^/]+|sounds\/[^/]+|pictures\/[^/]+|models\/[^/]+\/.+)$/;

const SCENE_FILE = /^scenes\/([^/]+)\.json$/;
const FRAME_FILE = /^frames\/([^/]+)\.json$/;

/** A billboard's or a shape's picture that a film couldn't open with, so its colour shows there. */
export interface LostPicture {
  readonly scene: SceneId;
  /** The billboard's or shape's name in the code. */
  readonly object: string;
  /** Which side of a billboard, or `null` for a shape, which has just one picture. */
  readonly side: BillboardSide | null;
  /** The picture's name, or `null` when the film doesn't say. */
  readonly label: string | null;
  /** For developers. */
  readonly why: string;
}

/**
 * The film with only the pictures that are what the manifest says (format 1.21.0). One that's
 * missing, damaged or too big never loses the film: it's taken off what shows it, and `lost` says
 * which. So a copy that 0.1.4 made, which names pictures it left out, opens as well.
 */
function withGoodPictures(
  manifest: ProductionManifest,
  scenes: readonly Scene[],
  bytesOf: (path: string) => Uint8Array | undefined,
): { manifest: ProductionManifest; scenes: readonly Scene[]; lost: readonly LostPicture[] } {
  const listed = manifest.pictures ?? [];
  const faults = new Map<string, string>();
  for (const c of listed) {
    const fault = pictureFault(c, bytesOf(`${ZIP_LAYOUT.pictures}${c.file}`));
    if (fault) faults.set(c.id, fault);
  }
  const named = new Map(listed.map((c) => [c.id, c]));
  const lost: LostPicture[] = [];
  const kept = scenes.map((scene) => {
    let changed = false;
    const objects = scene.setup.objects.map((o) => {
      const next: { -readonly [K in keyof typeof o]: (typeof o)[K] } = { ...o };
      for (const [side, field] of [
        ['front', 'frontPicture'],
        ['back', 'backPicture'],
      ] as const) {
        const id = o[field];
        if (id === undefined) continue;
        const why = named.has(id) ? faults.get(id) : 'isn’t in the manifest';
        if (why === undefined) continue;
        delete next[field];
        if (side === 'front') {
          delete next.pictureLayout;
          delete next.pictureLight;
        }
        changed = true;
        lost.push({
          scene: scene.id,
          object: o.id,
          side: o.class === 'Billboard' ? side : null,
          label: named.get(id)?.label ?? null,
          why,
        });
      }
      return next;
    });
    return changed ? { ...scene, setup: { ...scene.setup, objects } } : scene;
  });
  if (faults.size === 0) return { manifest, scenes: kept, lost };
  const good = listed.filter((c) => !faults.has(c.id));
  const next: { -readonly [K in keyof ProductionManifest]: ProductionManifest[K] } = {
    ...manifest,
    pictures: good,
  };
  if (good.length === 0) delete next.pictures;
  return { manifest: next, scenes: kept, lost };
}

/** Ids for script lines and scenes that arrive without one (a script from another tool). */
function freshIds(): { scene(): ReturnType<typeof sceneId>; line(): ReturnType<typeof lineId> } {
  let n = 0;
  return { scene: () => sceneId(`new-s${++n}`), line: () => lineId(`new-l${++n}`) };
}

const FOUNTAIN_WORDS: Readonly<Record<FountainProblem['code'], string>> = {
  tooBig: 'its script is too long',
  tooManyScenes: 'its script has too many scenes',
  tooManyLines: 'its script has too many lines',
  lineTooLong: 'a line in its script is too long',
  headingTooLong: 'a scene heading in its script is too long',
  nameTooLong: 'a speaker’s name in its script is too long',
};

/**
 * Opens a `.storystage` file: the archive reader's checks (spec 15, 3.1 and 3.2), then every
 * part's shape (3.3), the versions (spec 03, 1.2), the script, and `checkReferences`. A problem
 * anywhere opens nothing.
 */
export function openProduction(
  bytes: Uint8Array,
  options: {
    /** The format version this build reads. Tests pretend to be a later build. */
    readonly formatVersion?: string;
    /** For the program (`openProgram`): tests pass their own versions and migrations. */
    readonly program?: OpenOptions;
    /** The format's migrations. Tests pass their own. */
    readonly migrations?: FormatMigrations;
    /**
     * For a version from a pupil's folder (spec 03, section 1.4.1, point 4): its kept sounds and
     * pictures, by their paths in the film, already checked against their names. They're read as if they were in
     * the file, so every check is the one a whole film has.
     */
    readonly kept?: ReadonlyMap<string, Uint8Array>;
  } = {},
): OpenedProduction {
  const current = options.formatVersion ?? FORMAT_VERSION;
  const read = readArchive(bytes, { wanted: (name) => FORMAT_ENTRY.test(name) });
  if (!read.ok) return broken(read.problem.message, [read.problem.code]);
  let entries = read.entries;
  /** The file as it was, whole: for a version, with its kept files put back. */
  let whole = () => bytes;
  if (options.kept !== undefined && options.kept.size > 0) {
    const { kept } = options;
    let size = bytes.length;
    for (const [path, got] of kept) {
      // A version keeps these beside it, never in it; and the whole film has the limits.
      if (!KEPT_KINDS.some((k) => path.startsWith(k.folder)) || entries.has(path))
        return broken(DAMAGED, [`${path} is in the version and beside it.`]);
      if (got.length > ARCHIVE_LIMITS.entryBytes)
        return broken(DAMAGED, [`${path} is larger than an entry may be.`]);
      size += entryOverhead(path) + got.length;
    }
    if (size > ARCHIVE_LIMITS.fileBytes)
      return broken(TOO_BIG, ['The whole film is larger than a file may be.']);
    entries = new Map([...entries, ...kept]);
    whole = () => writeArchive(wholeEntries(read.names, entries, kept));
  }
  const json = (name: string): { ok: true; value: unknown } | { ok: false; problem: string } => {
    const entry = entries.get(name);
    if (!entry) return { ok: false, problem: `${name} is missing.` };
    const parsed = readJson(entry);
    return parsed.ok ? parsed : { ok: false, problem: `${name}: ${parsed.problem.code}` };
  };

  // The manifest first: it says which version the rest is.
  const manifestJson = json(ZIP_LAYOUT.manifest);
  // No manifest at all: some other zip. A manifest that won't parse: a damaged film.
  if (!manifestJson.ok)
    return broken(entries.has(ZIP_LAYOUT.manifest) ? DAMAGED : NOT_A_FILM, [manifestJson.problem]);
  const m = manifestJson.value as Partial<ProductionManifest> | null;
  if (typeof m !== 'object' || m === null || m.format !== 'storystage')
    return broken(NOT_A_FILM, ['manifest.json is not a StoryStage manifest.']);
  if (typeof m.formatVersion !== 'string' || !/^\d+\.\d+\.\d+$/.test(m.formatVersion))
    return broken(DAMAGED, ['manifest.json has no format version.']);
  let order = compareVersions(m.formatVersion, current);
  // An older file is brought up to date one step at a time (spec 03, section 1.2).
  let upgraded: Partial<ProductionManifest> = m;
  let formatMigrated = false;
  const frameSteps: NonNullable<FormatMigration['frame']>[] = [];
  const programSteps: NonNullable<FormatMigration['parts']>[] = [];
  const filmSteps: NonNullable<FormatMigration['film']>[] = [];
  const migrations = options.migrations ?? FORMAT_MIGRATIONS;
  while (order < 0) {
    const from = upgraded.formatVersion!;
    const step = migrations[from];
    if (!step) return broken(TOO_OLD, [`Nothing migrates format ${from} to ${current}.`]);
    // Migrations are code, but a step that doesn't go up would never end: refuse it.
    if (compareVersions(step.to, from) <= 0)
      return broken(TOO_OLD, [`The migration from format ${from} doesn't go to a newer one.`]);
    upgraded = { ...step.manifest(upgraded), formatVersion: step.to };
    if (step.frame) frameSteps.push(step.frame);
    const { program: up, parts } = step;
    if (up) programSteps.push((program, scenes) => ({ program: up(program, scenes), scenes }));
    if (parts) programSteps.push(parts);
    if (step.film) filmSteps.push(step.film);
    formatMigrated = true;
    order = compareVersions(step.to, current);
  }
  const newer = order > 0;
  const shape = { allowExtra: newer };
  // A newer file that doesn't pass this build's checks most likely has something new in it, so it
  // isn't called damaged. If it is, the newer StoryStage will say so.
  const unread = newer ? TOO_NEW : DAMAGED;

  const problems: string[] = [...checkManifestShape(upgraded, shape)];
  let manifest = upgraded as ProductionManifest;

  const readScenes: Scene[] = [];
  const frames: Frame[] = [];
  const dropped: string[] = [];
  for (const name of [...entries.keys()].sort()) {
    const scene = SCENE_FILE.exec(name);
    const frame = FRAME_FILE.exec(name);
    if (!scene && !frame) continue;
    const parsed = json(name);
    if (!parsed.ok) {
      problems.push(parsed.problem);
      continue;
    }
    // A frame from an older file is brought up to date as the manifest was, step by step.
    const value =
      frame && isRecord(parsed.value)
        ? frameSteps.reduce<Readonly<Record<string, unknown>>>((f, up) => up(f), parsed.value)
        : parsed.value;
    const v = value as { id?: unknown };
    const found = scene ? checkSceneShape(v, name, shape) : checkFrameShape(v, name, shape);
    const id = (scene ?? frame)![1]!;
    if (!SAFE_ID.test(id) || v?.id !== id) found.push(`${name}: its id doesn't match its name.`);
    problems.push(...found);
    if (found.length > 0) continue;
    if (scene) readScenes.push(withReadablePoses(v as Scene, name, dropped));
    else
      frames.push(
        withReadablePlan(withReadableCheck(v as Frame, name, shape, dropped), name, shape, dropped),
      );
  }

  const storyboardJson = json(ZIP_LAYOUT.storyboard);
  if (!storyboardJson.ok) problems.push(storyboardJson.problem);
  else problems.push(...checkStoryboardShape(storyboardJson.value, shape));

  const programJson = json(ZIP_LAYOUT.program);
  let program: Program | null = null;
  let programStatus: 'ok' | 'migrated' | 'readOnly' = 'ok';
  if (!programJson.ok) problems.push(programJson.problem);
  else {
    const opened = openProgram(programJson.value, options.program);
    if (opened.status === 'broken')
      return broken(newer ? TOO_NEW : opened.message, [
        ...problems,
        ...opened.problems.map((p) => p.message),
      ]);
    program = opened.program;
    programStatus = opened.status;
  }

  const scriptBytes = entries.get(ZIP_LAYOUT.script);
  let script: Production['script'] = [];
  if (!scriptBytes) problems.push('script.fountain is missing.');
  else {
    let source: string | null = null;
    try {
      source = new TextDecoder('utf-8', { fatal: true }).decode(scriptBytes);
    } catch {
      problems.push('script.fountain is not UTF-8.');
    }
    if (source !== null) {
      const result = readFountain(source, freshIds());
      if (!result.ok)
        return broken(`This film can’t be opened: ${FOUNTAIN_WORDS[result.problem.code]}.`, [
          `script.fountain: ${result.problem.code}`,
        ]);
      script = result.script.lines;
    }
  }

  if (problems.length > 0 || program === null) return broken(unread, problems);
  // The program of an older file is brought up to date as its frames were, with its scenes
  // beside it, before the references between them are checked.
  const turnedRound = turnedRoundIn(manifest.models, (path) => entries.get(path));
  const mayLook = new Map<string, LeftAsItWas>();
  const upToDate = programSteps.reduce<ProgramAndScenes>(
    (at, up) => {
      const next = up(at.program, at.scenes, turnedRound);
      for (const l of next.left ?? []) mayLook.set(JSON.stringify([l.scene, l.object, l.why]), l);
      return next;
    },
    { program, scenes: readScenes },
  );
  program = upToDate.program;
  for (const up of filmSteps) manifest = up(manifest, program);
  const pictured = withGoodPictures(manifest, upToDate.scenes, (path) => entries.get(path));
  manifest = pictured.manifest;
  const { scenes, lost: picturesLost } = pictured;
  for (const l of picturesLost)
    dropped.push(
      `scenes/${l.scene}.json: ${l.object}'s ${l.side ?? 'only'} picture: dropped: it ${l.why}`,
    );

  // Voices are a cache of the learner's choices: one that doesn't fit, or whose character no
  // scene has, is dropped rather than refusing the file (spec 03 section 1.6).
  const voices = keptVoices(manifest.voices, voiceNames({ scenes }));
  if (manifest.voices !== undefined) {
    const written =
      typeof manifest.voices === 'object' && manifest.voices !== null
        ? Object.keys(manifest.voices)
        : [];
    const lost = written.filter((name) => !voices || !Object.hasOwn(voices, name));
    if (written.length === 0 && !voices) dropped.push('manifest.json: voices: dropped');
    for (const name of lost)
      dropped.push(
        `manifest.json: voices.${name}: dropped: it doesn't fit, or no set-up object has that name`,
      );
  }
  const withoutVoices: { -readonly [K in keyof ProductionManifest]?: ProductionManifest[K] } = {
    ...manifest,
  };
  delete withoutVoices.voices;
  const production: Production = {
    manifest: voices
      ? { ...(withoutVoices as ProductionManifest), voices }
      : (withoutVoices as ProductionManifest),
    program,
    // Scenes and frames in file-name order: their order carries no meaning (the running order
    // and each frame's `order` do), so the same file always opens the same way.
    scenes,
    storyboard: (storyboardJson as { value: unknown }).value as Storyboard,
    script,
    frames,
  };
  const references = checkReferences(production);
  if (references.length > 0) return broken(unread, references);

  // The files the manifest names, and nothing else.
  const audio = new Map<string, Uint8Array>();
  for (const a of manifest.audio) {
    const path = `${ZIP_LAYOUT.audio}${a.file}`;
    const got = entries.get(path);
    if (!got) return broken(DAMAGED, [`${path} is named in the manifest, but missing.`]);
    audio.set(path, got);
  }
  // An imported sound must be what its manifest says: its size, and its type by its first bytes.
  const sounds = new Map<string, Uint8Array>();
  for (const c of manifest.sounds ?? []) {
    const path = `${ZIP_LAYOUT.sounds}${c.file}`;
    const got = entries.get(path);
    if (!got) return broken(DAMAGED, [`${path} is named in the manifest, but missing.`]);
    if (got.length !== c.bytes || `${c.id}.${soundTypeOf(got) ?? '?'}` !== c.file)
      return broken(DAMAGED, [`${path} isn't the sound the manifest says.`]);
    sounds.set(path, got);
  }
  const pictures = new Map(
    (manifest.pictures ?? []).map((c) => {
      const path = `${ZIP_LAYOUT.pictures}${c.file}`;
      return [path, entries.get(path)!] as const;
    }),
  );
  const models = new Map<string, Uint8Array>();
  for (const path of packedPaths(manifest)) {
    const got = entries.get(path);
    if (!got) return broken(DAMAGED, [`${path} is named in the manifest, but missing.`]);
    models.set(path, got);
  }

  const status =
    newer || programStatus === 'readOnly'
      ? 'readOnly'
      : formatMigrated || programStatus === 'migrated'
        ? 'migrated'
        : 'ok';
  return {
    status,
    production,
    files: { audio, models, sounds, pictures },
    message: status === 'readOnly' ? NEWER : null,
    original: status === 'migrated' ? whole() : null,
    dropped,
    ...(picturesLost.length > 0 ? { picturesLost } : {}),
    ...(status === 'migrated' && mayLook.size > 0
      ? { mayLookDifferent: [...mayLook.values()] }
      : {}),
  };
}
