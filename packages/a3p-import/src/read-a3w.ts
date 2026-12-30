/**
 * WP9.4: reading an Alice Player export (`.a3w`; decision 0095; spec 19, section 10).
 *
 * An `.a3w` is a zip holding `version.txt`, `manifest.json`, the world's code in Tweedle
 * (`src/<Class>.twe`) and, unlike an `.a3p`, the models it uses (`models/<Name>/`). It's read
 * under the same rules as an `.a3p` (`read.ts`; spec 15): the one archive reader and its limits,
 * nesting bounded, and any problem refusing the whole file in plain words that never quote it.
 *
 * It's read twice, on purpose. The first pass unpacks the text: the code and the models'
 * manifests. That's enough to see whether the world has any of The Sims 2's models, and if it
 * has, the file is refused there, before one byte of any model is unpacked. The second pass
 * (`readA3wParts`) unpacks only the models the import asks for, and the world's sounds and pictures.
 */
import { ARCHIVE_LIMITS, readArchive, readJson, type ArchiveLimits } from '@storystage/production';
import type { AliceNode } from './decode.ts';
import {
  refuse,
  versionOf,
  type A3pProblem,
  type AliceVersion,
  type ReadA3pOptions,
} from './read.ts';
import { decodeText } from './text.ts';
import { decodeTweedle } from './tweedle-decode.ts';
import { parseTweedle, TweedleRefused, tweedleHeader, type TweedleClass } from './tweedle.ts';
import { ALICE_RENAMED } from './world.ts';

/** One of the world's models: its folder in the file, and what its manifest says. */
export interface A3wModel {
  /** `models/Boulder/`. */
  readonly folder: string;
  /** The manifest, parsed and otherwise unchecked: S4's import checks it. */
  readonly manifest: unknown;
  /** Its class in the code, `BoulderResource`, or for a learner's own model one per variant. */
  readonly name: string;
  /** `Prop`, or empty if the manifest doesn't say. */
  readonly parentClass: string;
  readonly maker: string;
  readonly variants: readonly string[];
  /** The model file each variant is in: several can share one. */
  readonly files: ReadonlyMap<string, string>;
}

export interface A3wFile {
  readonly version: AliceVersion;
  /** The world's `Program`, as `decodeAlice` gives an `.a3p`'s. */
  readonly program: AliceNode;
  readonly models: readonly A3wModel[];
  /** The world's own sounds: each one's name, as the code has it, and its place in the file. */
  readonly sounds: ReadonlyMap<string, string>;
  /** The world's own pictures: each one's name, as the code has it, and its place in the file. */
  readonly pictures: ReadonlyMap<string, string>;
}

export type ReadA3wResult =
  | { readonly ok: true; readonly file: A3wFile }
  | { readonly ok: false; readonly problem: A3pProblem };

const SOURCE = /^src\/[^/]+\.twe$/;
const MODEL_MANIFEST = /^(models\/[^/]+\/)[^/]+\.json$/;

/**
 * Whether an archive holds an Alice Player export, by what's in it and never by its name, so
 * renaming one to `.a3p` doesn't get it past the checks for its kind.
 */
export const isA3w = (names: readonly string[]): boolean =>
  !names.includes('programType.xml') &&
  !names.includes('type.xml') &&
  names.includes('manifest.json') &&
  names.some((n) => SOURCE.test(n));

/** A model's manifest, with the name Alice 3.9 gives a model older Alice named otherwise. */
function underTodaysName(manifest: unknown): unknown {
  if (!isObject(manifest) || !isObject(manifest['description'])) return manifest;
  const { description } = manifest;
  const folder = text(manifest['parentClass']).replace(/Resource$/, '') || 'Prop';
  const today = ALICE_RENAMED.get(`${folder}/${text(description['name'])}`)?.split('/');
  if (!today) return manifest;
  return { ...manifest, parentClass: today[0], description: { ...description, name: today[1] } };
}

/** Whether these bytes are an Alice Player export. Unpacks nothing. */
export function isA3wFile(bytes: Uint8Array, options: ReadA3pOptions = {}): boolean {
  const archive = readArchive(bytes, { wanted: () => false, limits: options.limits ?? {} });
  return archive.ok && isA3w(archive.names);
}

const isObject = (v: unknown): v is Readonly<Record<string, unknown>> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const objects = (v: unknown) => (Array.isArray(v) ? v.filter(isObject) : []);

/** A model's manifest, as far as this file needs it. */
function modelOf(folder: string, manifest: unknown): A3wModel {
  const m = isObject(manifest) ? manifest : {};
  // A variant names its structure, whose resource names the file (S4's import reads it so too).
  const structures = new Map(
    objects(m['resources'])
      .filter((r) => r['type'] === 'skeletonMesh' || r['contentType'] === 'skeletonMesh')
      .map((r) => [text(r['name']), text(r['file'])]),
  );
  const inFolder = folder.slice('models/'.length, -1);
  return {
    folder,
    manifest,
    name: text(isObject(m['description']) ? m['description']['name'] : '') || inFolder,
    parentClass: text(m['parentClass']).replace(/Resource$/, ''),
    maker: text(isObject(m['provenance']) ? m['provenance']['creator'] : ''),
    variants: objects(m['models']).map((v) => text(v['name'])),
    files: new Map(
      objects(m['models']).map((v) => [
        text(v['name']),
        structures.get(text(v['structure'])) ?? '',
      ]),
    ),
  };
}

const TOO_DEEP: ReadA3wResult = {
  ok: false,
  problem: {
    code: 'tooDeep',
    message: 'Something inside this file is nested too deeply to open.',
  },
};

/**
 * The most code and lists an export may hold, unpacked: 4 MB. The largest of Alice's 34 starters
 * has 292 KB. Reading code takes some 45 times its size in memory, and the archive's own check on
 * how far a file unpacks starts at 1 MB each, so many files just under that would use up a tab's
 * memory (S1's review of #1270).
 */
export const A3W_CODE_BYTES = 4 * 1024 * 1024;

/** Reads an Alice Player export's world, without its models, or says in plain words why it can't. */
export function readA3w(bytes: Uint8Array, options: ReadA3pOptions = {}): ReadA3wResult {
  const limits: ArchiveLimits = { ...ARCHIVE_LIMITS, ...options.limits };
  const archive = readArchive(bytes, {
    wanted: (name) =>
      name === 'version.txt' ||
      name === 'manifest.json' ||
      SOURCE.test(name) ||
      MODEL_MANIFEST.test(name),
    isText: () => true,
    limits: { unpackedBytes: A3W_CODE_BYTES, ...options.limits },
  });
  if (!archive.ok) return { ok: false, problem: archive.problem };
  const { entries, names } = archive;
  const versionBytes = entries.get('version.txt');
  if (!isA3w(names) || !versionBytes) return refuse('notAlice');
  const versionText = decodeText(versionBytes);
  if (versionText === null) return refuse('notText');
  const version = versionOf(versionText);
  if (!version) return refuse('unknownVersion');

  const root = readJson(entries.get('manifest.json')!, limits.jsonDepth);
  if (!root.ok) return { ok: false, problem: root.problem };
  const metadata = isObject(root.value) ? root.value['metadata'] : null;
  // Alice 3.7 wrote its exports without saying what kind of file they are.
  if (!isObject(metadata) || text(metadata['fileType'] ?? 'a3w') !== 'a3w')
    return refuse('notAlice');

  const models: A3wModel[] = [];
  for (const [name, content] of entries) {
    const folder = MODEL_MANIFEST.exec(name)?.[1];
    if (folder === undefined) continue;
    const manifest = readJson(content, limits.jsonDepth);
    if (!manifest.ok) return { ok: false, problem: manifest.problem };
    models.push(modelOf(folder, underTodaysName(manifest.value)));
  }

  // The code: the world's own classes in full, and which gallery folder each model's class is in.
  const classes: TweedleClass[] = [];
  const folders = new Map<string, string>();
  try {
    for (const [name, content] of entries) {
      if (!SOURCE.test(name)) continue;
      const source = decodeText(content);
      if (source === null) return refuse('notText');
      const { name: cls, superName } = tweedleHeader(source);
      if (cls.endsWith('Resource')) folders.set(cls, superName.replace(/Resource$/, ''));
      else classes.push(parseTweedle(source, limits.jsonDepth));
    }
    const { program } = decodeTweedle({ classes, folders });
    const references = objects(isObject(root.value) ? root.value['resources'] : []);
    const sounds = new Map<string, string>();
    const pictures = new Map<string, string>();
    for (const r of references) {
      // The code names a sound or a picture just so, spaces and all.
      const name = typeof r['name'] === 'string' ? r['name'] : '';
      const kind = text(r['type']);
      const files = kind === 'audio' ? sounds : kind === 'image' ? pictures : null;
      if (files && !files.has(name)) files.set(name, text(r['file']));
    }
    return { ok: true, file: { version, program, models, sounds, pictures } };
  } catch (e) {
    if (!(e instanceof TweedleRefused)) throw e;
    return e.code === 'tooDeep' ? TOO_DEEP : refuse('badXml');
  }
}

export interface A3wParts {
  /** Each model's files, by its folder and then by their names inside it, as its manifest has. */
  readonly models: ReadonlyMap<string, ReadonlyMap<string, Uint8Array>>;
  /** The sounds and the pictures, by their place in the file. */
  readonly others: ReadonlyMap<string, Uint8Array>;
}

/**
 * The second pass: the models' files in `folders`, and the sounds and pictures at `places`, unpacked. Only the
 * looks the world uses are: Alice's own bamboo comes with two that wear a Sims 2 picture.
 */
export function readA3wParts(
  bytes: Uint8Array,
  /** Each model's folder, and the files in it that the world uses. */
  folders: ReadonlyMap<string, ReadonlySet<string>>,
  places: ReadonlySet<string>,
  options: ReadA3pOptions = {},
): A3wParts | A3pProblem {
  const folderOf = (name: string) => /^models\/[^/]+\//.exec(name)?.[0] ?? '';
  const archive = readArchive(bytes, {
    wanted: (name) =>
      Boolean(folders.get(folderOf(name))?.has(name.slice(folderOf(name).length))) ||
      (places.has(name) && !name.startsWith('models/')),
    limits: options.limits ?? {},
  });
  if (!archive.ok) return archive.problem;
  const models = new Map<string, Map<string, Uint8Array>>(
    [...folders.keys()].map((f) => [f, new Map()]),
  );
  const others = new Map<string, Uint8Array>();
  for (const [name, content] of archive.entries) {
    const folder = folderOf(name);
    if (folder === '') others.set(name, content);
    else models.get(folder)!.set(name.slice(folder.length), content);
  }
  return { models, others };
}
