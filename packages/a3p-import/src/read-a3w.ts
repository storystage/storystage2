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
 * (`readA3wParts`) unpacks only the models the import asks for, and the world's sounds.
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
import { hasSims2Models } from './sims.ts';
import { decodeText } from './text.ts';
import { decodeTweedle, type ModelUse } from './tweedle-decode.ts';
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
}

export interface A3wFile {
  readonly version: AliceVersion;
  /** The world's `Program`, as `decodeAlice` gives an `.a3p`'s. */
  readonly program: AliceNode;
  readonly models: readonly A3wModel[];
  /** The models and variants the code names. */
  readonly uses: readonly ModelUse[];
  /** The world's own sounds: each one's name, as the code has it, and its place in the file. */
  readonly sounds: ReadonlyMap<string, string>;
  /** The names of the world's own pictures. */
  readonly pictures: readonly string[];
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
  const inFolder = folder.slice('models/'.length, -1);
  return {
    folder,
    manifest,
    name: text(isObject(m['description']) ? m['description']['name'] : '') || inFolder,
    parentClass: text(m['parentClass']).replace(/Resource$/, ''),
    maker: text(isObject(m['provenance']) ? m['provenance']['creator'] : ''),
    variants: objects(m['models']).map((v) => text(v['name'])),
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
  if (!isObject(metadata) || text(metadata['fileType']) !== 'a3w') return refuse('notAlice');

  const models: A3wModel[] = [];
  for (const [name, content] of entries) {
    const folder = MODEL_MANIFEST.exec(name)?.[1];
    if (folder === undefined) continue;
    const manifest = readJson(content, limits.jsonDepth);
    if (!manifest.ok) return { ok: false, problem: manifest.problem };
    models.push(modelOf(folder, underTodaysName(manifest.value)));
  }

  // The code: the world's own classes in full, and which gallery folder each model's class is in.
  const sources: string[] = [];
  const folders = new Map<string, string>();
  let unread: TweedleRefused | null = null;
  try {
    for (const [name, content] of entries) {
      if (!SOURCE.test(name)) continue;
      const source = decodeText(content);
      if (source === null) return refuse('notText');
      let header;
      try {
        header = tweedleHeader(source);
      } catch (e) {
        // Said below, once it's known whether there's a more important reason.
        if (!(e instanceof TweedleRefused)) throw e;
        unread ??= e;
        continue;
      }
      const { name: cls, superName } = header;
      if (cls.endsWith('Resource')) folders.set(cls, superName.replace(/Resource$/, ''));
      else sources.push(source);
    }
    const references = objects(isObject(root.value) ? root.value['resources'] : []);
    // Checked before the code is read, so a world with them is told why even if it's damaged too.
    const listed = {
      models,
      resources: [...folders.keys()],
      references: references.map((r) => text(r['name'])),
    };
    if (hasSims2Models({ ...listed, uses: [] })) return refuse('sims2');
    if (unread) throw unread;

    const classes: TweedleClass[] = sources.map((s) => parseTweedle(s, limits.jsonDepth));
    const { program, uses } = decodeTweedle({ classes, folders });
    if (hasSims2Models({ ...listed, uses })) return refuse('sims2');
    const sounds = new Map<string, string>();
    for (const r of references) {
      // The code names a sound just so, spaces and all.
      const name = typeof r['name'] === 'string' ? r['name'] : '';
      if (text(r['type']) === 'audio' && !sounds.has(name)) sounds.set(name, text(r['file']));
    }
    const pictures = references
      .filter((r) => text(r['type']) === 'image')
      .map((r) => text(r['name']));
    return { ok: true, file: { version, program, models, uses, sounds, pictures } };
  } catch (e) {
    if (!(e instanceof TweedleRefused)) throw e;
    return e.code === 'tooDeep' ? TOO_DEEP : refuse('badXml');
  }
}

export interface A3wParts {
  /** Each model's files, by its folder and then by their names inside it, as its manifest has. */
  readonly models: ReadonlyMap<string, ReadonlyMap<string, Uint8Array>>;
  /** The sounds, by their place in the file. */
  readonly sounds: ReadonlyMap<string, Uint8Array>;
}

/** The second pass: the models in `folders` and the sounds at `places`, unpacked. */
export function readA3wParts(
  bytes: Uint8Array,
  folders: ReadonlySet<string>,
  places: ReadonlySet<string>,
  options: ReadA3pOptions = {},
): A3wParts | A3pProblem {
  const folderOf = (name: string) => /^models\/[^/]+\//.exec(name)?.[0] ?? '';
  const archive = readArchive(bytes, {
    wanted: (name) =>
      (folders.has(folderOf(name)) && /\.glb$/i.test(name)) ||
      (places.has(name) && !name.startsWith('models/')),
    limits: options.limits ?? {},
  });
  if (!archive.ok) return archive.problem;
  const models = new Map<string, Map<string, Uint8Array>>([...folders].map((f) => [f, new Map()]));
  const sounds = new Map<string, Uint8Array>();
  for (const [name, content] of archive.entries) {
    const folder = folderOf(name);
    if (folder === '') sounds.set(name, content);
    else models.get(folder)!.set(name.slice(folder.length), content);
  }
  return { models, sounds };
}
