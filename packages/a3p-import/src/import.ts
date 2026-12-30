/**
 * WP9.2 and 9.3: an Alice 3 world (`.a3p`) as a one-scene StoryStage production, with a report of
 * everything that couldn't come across as it was (spec 19, sections 7 and 8; decision 0069).
 *
 * `importAliceWorld` reads the file safely (`readA3p`, 9.1), decodes Alice's XML, turns the scene
 * and its start into the set-up (`importSetUp`), the code into the program (`buildProgram`), and
 * puts them in a production marked `origin: 'alice'`, so a teacher can relax the storyboard rule
 * for it (WP10.8). The production always passes `checkReferences`, so it can be saved and opened.
 */
import { validateProgram } from '@storystage/ast';
import { ALICE_GROUNDS, ALICE_LIGHTING, ALICE_SKIES } from '@storystage/backstage';
import {
  checkReferences,
  filmKindFor,
  FORMAT_VERSION,
  sceneId,
  STARTING_STORY,
  type PackedModel,
  type Production,
  type SceneCard,
} from '@storystage/production';
import { modelKeyOf, type BackstageId, type StandIn, type Vec3 } from '@storystage/story-api';
import { buildProgram, type BuildOptions } from './code.ts';
import { AliceDecodeError, decodeAlice, type AliceNode } from './decode.ts';
import { firstFrame } from './first-frame.ts';
import type { GapKind, ImportGap } from './gaps.ts';
import { readA3p, refuse, type A3pProblem, type ReadA3pOptions } from './read.ts';
import type { AlicePose } from './poses.ts';
import { soundParts, type SoundFile } from './sound-parts.ts';
import { importSetUp, WHY_NOTE, type AliceSwap, type WorldOptions } from './world.ts';

export interface ImportOptions extends WorldOptions, ReadA3pOptions {
  /** The file's name: the production's title is it without `.a3p` or `.a3w` (spec 19, 8). */
  readonly fileName?: string;
  /** This build of StoryStage, for the manifest's `createdWith`. */
  readonly appVersion?: string;
  /**
   * Backstage's models as data, for a worker, which can't call back to the page: each Alice
   * gallery key (`Prop/MangoTree`, or with its variant, `Prop/MangoTree/DEFAULT`) to the model's
   * id and its height at scale 1 (`defaultSize.height`). The variant's key is tried first. The
   * models that take the place of The Sims 2's are there by their own ids. Used where `findModel` or `modelHeight` isn't given.
   */
  readonly models?: ReadonlyMap<string, AliceModel>;
}

/** One Backstage model, for `ImportOptions.models`. */
export interface AliceModel {
  readonly id: string;
  readonly height?: number | null;
  /** Its name, for one that takes the place of a Sims 2 model: the report says it. */
  readonly name?: string;
  /** Its joints, none for a prop that has none: a block for another one would stop the film. */
  readonly joints?: readonly string[];
  /** How far it's turned about Y from the way Alice's faces, in degrees (`AliceRef.turn`). */
  readonly turn?: number;
  /** How far it was moved from where Alice has it about its origin (`AliceRef.shift`). */
  readonly shift?: readonly [x: number, y: number, z: number];
}

/** `findModel`, `modelHeight`, `modelJoints`, `modelTurn` and `modelShift` from `models`, where they aren't given themselves. */
function lookups(options: ImportOptions): WorldOptions {
  const { models } = options;
  if (!models) return options;
  const heights = new Map<string, number>();
  const turns = new Map<string, number>();
  const shifts = new Map<string, Vec3>();
  const joints = new Map<string, readonly string[]>();
  for (const m of models.values()) {
    if (m.height && m.height > 0) heights.set(m.id, m.height);
    if (m.joints) joints.set(m.id, m.joints);
    if (m.turn) turns.set(m.id, m.turn);
    if (m.shift) shifts.set(m.id, { x: m.shift[0], y: m.shift[1], z: m.shift[2] });
  }
  return {
    ...options,
    findModel:
      options.findModel ??
      ((key, variant) =>
        (models.get(`${key}/${variant}`)?.id ?? models.get(key)?.id ?? null) as BackstageId | null),
    modelHeight: options.modelHeight ?? ((id) => heights.get(id) ?? null),
    modelJoints: options.modelJoints ?? ((id) => joints.get(id) ?? null),
    modelTurn: options.modelTurn ?? ((id) => turns.get(id) ?? 0),
    modelShift: options.modelShift ?? ((id) => shifts.get(id) ?? null),
    swapModel: options.swapModel ?? ((id) => models.get(id) ?? null),
  };
}

/** The report the studio shows after an import (spec 19, section 7). */
export interface ImportReport {
  /** Every gap, in the order the import met them. */
  readonly gaps: readonly ImportGap[];
  /** How many of each kind, for the report's headings. */
  readonly counts: Readonly<Record<GapKind, number>>;
  /**
   * Each object whose Sims 2 model was swapped for Backstage's closest, in the order the scene has
   * them; empty if none was. Not gaps, and not in `counts`. One with nothing close is a gap.
   */
  readonly swaps: readonly AliceSwap[];
  /**
   * Where each loop is that was given a short wait, as it could have stopped the film (section 5.5).
   * Not gaps, and not in `counts`.
   */
  readonly waits: readonly string[];
}

/** One of the world's own sounds, as it was in the file (`addAliceSounds` puts it in the film). */
export interface AliceSound {
  /** The id the program's blocks already name it by: `sn1`. */
  readonly id: string;
  /** Alice's name for it. */
  readonly name: string;
  /** The parts of one file share this array: the studio asks about each file once by it (S5). */
  readonly bytes: Uint8Array;
  /** The part the world plays, in seconds: `stop` is null for the end. */
  readonly start: number;
  readonly stop: number | null;
}

/**
 * A picture on one side of a billboard, or on a simple shape (`front`), as it was in the file
 * (`addAlicePictures` puts it in).
 */
export interface AlicePicture {
  /** The billboard or shape, as the scene's set-up names it. */
  readonly object: string;
  readonly side: 'front' | 'back';
  /** Its file, or null if the Alice file hasn't got it. Things with one picture share it. */
  readonly bytes: Uint8Array | null;
}

/** A model that came in with the world, for the report and the licence questions. */
export interface BroughtModel {
  /** Its Backstage id in the film. */
  readonly id: string;
  /** As the learner knows it: "Tiger". */
  readonly name: string;
  /**
   * From Alice's gallery, or somebody's own, whose licence the learner is asked: it starts as "not
   * sure", which keeps the film in school.
   */
  readonly origin: 'gallery' | 'own';
  /** For somebody's own: who Alice says made it, to show with the question. Often a pupil's own name. */
  readonly maker?: string;
}

export type ImportResult =
  | {
      readonly ok: true;
      readonly production: Production;
      readonly report: ImportReport;
      /** Poses from Alice's scene editor, which `withPoses` puts in the set-up. */
      readonly poses: readonly AlicePose[];
      /**
       * Alice's size, in metres, for each Backstage model Backstage gives no size for. A stand-in
       * carries its own (`StandIn.size`).
       */
      readonly sizes: ReadonlyMap<string, Vec3>;
      /** The files of the world's own models, as a film keeps them (`ProductionFiles.models`). */
      readonly modelFiles: ReadonlyMap<string, Uint8Array>;
      /** Those models, each with its name and whose it is. */
      readonly broughtModels: readonly BroughtModel[];
      readonly sounds: readonly AliceSound[];
      readonly pictures: readonly AlicePicture[];
    }
  | {
      readonly ok: false;
      /**
       * The reader's, `notAWorld` for a class on its own, or, from the worker, `broke` (a bug
       * here) and `timedOut` (over spec 15's 60 seconds). Each `message` is in plain words.
       */
      readonly problem:
        | A3pProblem
        | { readonly code: 'notAWorld' | 'broke' | 'timedOut'; readonly message: string };
    };

const KINDS: readonly GapKind[] = ['model', 'setUp', 'class', 'block', 'value', 'event', 'unknown'];

/**
 * `wonderland.a3p` is "wonderland"; no name at all is "Alice world". An Alice file is a zip, so some
 * computers save one as `wonderland.a3p.zip` (4 of the owner's own 5, 30 Dec 2026).
 */
const titleOf = (fileName: string | undefined) => {
  const base = (fileName ?? '')
    .replace(/^.*[\\/]/, '')
    .replace(/\.a3[pw](\.zip)?$/i, '')
    .trim();
  return base === '' ? 'Alice world' : base;
};

/** Reads an Alice 3 world and turns it into a production, or says in plain words why it can't. */
export function importAliceWorld(bytes: Uint8Array, options: ImportOptions = {}): ImportResult {
  const read = readA3p(bytes, options.limits ? { limits: options.limits } : {});
  if (!read.ok) return read;
  if (read.file.kind !== 'world')
    return {
      ok: false,
      problem: {
        code: 'notAWorld',
        message: 'This is one Alice class on its own, not a world, so there’s no scene to import.',
      },
    };

  let alice: AliceNode;
  try {
    alice = decodeAlice(read.file.program);
  } catch (e) {
    if (!(e instanceof AliceDecodeError)) throw e;
    return refuse('badXml');
  }

  // Its own sounds, by the id the code calls each one. The page puts them in the film.
  const files = new Map(
    read.file.resources.flatMap((r): [string, SoundFile][] =>
      r.bytes && r.className.endsWith('.AudioResource')
        ? [[r.uuid, { name: r.name || 'sound', path: r.entryName }]]
        : [],
    ),
  );
  const sounds = soundParts((id) => files.get(id) ?? null);
  const pictures = new Map(
    read.file.resources.flatMap((r) =>
      r.bytes && r.className.endsWith('.ImageResource') ? [[r.uuid, r.bytes] as const] : [],
    ),
  );
  const result = importDecodedWorld(alice, options, { sound: sounds.sound, pictures });
  const bytesOf = new Map(
    read.file.resources.flatMap((r) => (r.bytes ? [[r.entryName, r.bytes] as const] : [])),
  );
  return ifWhole({ ...result, sounds: sounds.all(bytesOf) });
}

/**
 * The import, or a refusal if its program isn't one a film can hold, as from a damaged world whose
 * class extends itself. Saved, such a film would be refused when it's opened again (S1's review of
 * #1266).
 */
export const ifWhole = (result: Extract<ImportResult, { ok: true }>): ImportResult =>
  validateProgram(result.production.program).length === 0 ? result : refuse('badXml');

/** The production for a world already read and decoded: `importAliceWorld`'s second half. */
export function importDecodedWorld(
  alice: AliceNode,
  options: ImportOptions = {},
  /**
   * What the file carries besides: its own sounds, its pictures by what the code calls each and, in
   * an `.a3w`, its models, packed.
   */
  carried: BuildOptions & {
    readonly models?: readonly PackedModel[];
    readonly pictures?: ReadonlyMap<string, Uint8Array>;
  } = {},
): Extract<ImportResult, { ok: true }> {
  const world = importSetUp(alice, {
    grounds: ALICE_GROUNDS,
    skies: ALICE_SKIES,
    lighting: ALICE_LIGHTING,
    ...lookups(options),
  });
  const built = buildProgram(alice, world, carried);
  const scene = sceneId('s1');

  // The scene's card names its cast, each model once.
  const cast: (BackstageId | StandIn)[] = [];
  const seen = new Set<string>();
  for (const object of world.setup.objects) {
    const key = modelKeyOf(object.model);
    if (seen.has(key)) continue;
    seen.add(key);
    cast.push(object.model);
  }
  const card: SceneCard = { id: scene, heading: world.sceneName, cast, arcPart: null };

  const production: Production = {
    manifest: {
      format: 'storystage',
      formatVersion: FORMAT_VERSION,
      createdWith: { app: 'StoryStage', version: options.appVersion ?? '0.0.0' },
      title: titleOf(options.fileName),
      origin: 'alice',
      filmKind: filmKindFor(built.program),
      runningOrder: [{ scene, transition: { kind: 'cut', duration: 0 } }],
      audio: [],
      models: carried.models ?? [],
    },
    program: built.program,
    scenes: [{ id: scene, setup: world.setup, method: built.sceneMethod }],
    storyboard: {
      ...STARTING_STORY,
      arc: { template: 'free', parts: [] },
      cards: [card],
    },
    script: [],
    // The page draws the models on it (`drawFirstFrame`).
    frames: [firstFrame(scene)],
  };

  // The import makes what `checkReferences` asks for; anything else is a bug here, not the file's.
  const problems = checkReferences(production);
  if (problems.length > 0)
    throw new Error(`An imported world fails checkReferences: ${problems[0]}`);

  const noted = new Set([...built.noted].map((s) => world.asCodeGaps.get(s)));
  const gaps = [
    ...world.gaps.map((g) => (noted.has(g) ? { ...g, why: WHY_NOTE } : g)),
    ...built.gaps,
  ];
  const counts = Object.fromEntries(
    KINDS.map((k) => [k, gaps.filter((g) => g.kind === k).length]),
  ) as Record<GapKind, number>;
  return {
    ok: true,
    production,
    report: { gaps, counts, swaps: world.swaps, waits: built.waits },
    poses: world.poses,
    sizes: world.sizes,
    modelFiles: new Map(),
    broughtModels: [],
    sounds: [],
    // What the code calls each one stays here: it can be a file's name, and so a child's.
    pictures: world.pictures.map(({ object, side, key }) => ({
      object,
      side,
      bytes: carried.pictures?.get(key) ?? null,
    })),
  };
}
