/**
 * The models inside an Alice Player export (`.a3w`; decision 0095; spec 17, section 5; WP9.4).
 *
 * Alice writes each model the world uses to `models/<Name>/`: a manifest, `<Name>.json`, and a
 * `.glb` for each variant's look. S6's reader (`@storystage/a3p-import`) opens the archive, refuses
 * a world with Sims 2 models, and passes each manifest with its folder's files here. This turns
 * them into Backstage items for the film that was opened, as packed models are (decision 0049):
 * they're never added to the class Backstage.
 *
 * - **Checked as an import** (`buildModel`): the ceilings, the picture limits, the reader, the
 *   reduction to its section's budget, the skeleton, new sketches and a new thumbnail. Alice's own
 *   thumbnails are never used.
 * - **Turned to face +Z:** everything in Alice faces -Z. Its size is Alice's, in metres.
 * - **Solid where it's solid:** Alice marks a surface see-through whenever its picture could be, and
 *   the picture says whether it is (`@storystage/backstage/see-through`).
 * - **Both sides, where Alice draws both,** needs nothing here: for each such surface Alice writes a
 *   second mesh facing the other way (`<name>_flipped`). Marking those two-sided as well would draw
 *   each side twice. A learner's own model is drawn from one side in Alice, and so here.
 * - **A gallery model** is one of Alice's 340 by its key, whose maker is one Alice names or blank. It has
 *   the licence `alice-gallery`, a credit naming its maker, and `alice`, saying which it is.
 * - **Any other model is somebody's own,** added to Alice by the person who made the world. Alice
 *   records who made it but no licence, so it starts as "not sure", which keeps the film in school,
 *   until somebody says (`withLicence`). Its maker is given for that question, and never put in the
 *   credit unasked: it's often a pupil's own name (WP11.4).
 * - **A model that can't come in is in `leftOut`,** with the reason in plain words, and the world
 *   gets a labelled stand-in: one that fails a check, or Electronic Arts' art, which S6 has already
 *   refused and this checks again. Alice's cola bottle is left out too, for StoryStage's own plain
 *   bottle of water (`ALICE_REPLACED`).
 *
 * It never throws for a bad model, and runs in the import's worker.
 */
import { backstageId } from '@storystage/story-api';
import { ALICE_VARIANT, creditFor, type AliceRef, type BackstageItem } from '@storystage/backstage';
import {
  ALICE_GALLERY_CLEARED,
  ALICE_PAGE,
  ALICE_REPLACED,
  aliceSection,
  aliceStoryClass,
  aliceWords,
  isAliceGallery,
} from '@storystage/backstage/alice-gallery';
import {
  buildModel,
  classModelId,
  type ImportReport,
  type ImportTools,
  type ImportedFile,
} from './import.ts';
import { ALICE_NOT_CLEARED, MAKER_MAX, licenceRecord, type LicenceRecord } from './licence.ts';

/** One model as the archive holds it. */
export interface AliceModelInput {
  /** `models/<Name>/<Name>.json`, parsed. Untrusted: it's checked here. */
  readonly manifest: unknown;
  /** The folder's files, by their names in the manifest (`Boulder_DEFAULT.glb`). */
  readonly files: ReadonlyMap<string, Uint8Array>;
  /** The variants the world uses. Every one the manifest lists, if left out. */
  readonly wanted?: readonly string[];
}

/** Which of the world's models it is, as the world's code names it. */
interface AliceName {
  /**
   * Its place in the list given, from 0. The key is made from the model's name as tidied here, so
   * match on this and not on the key.
   */
  readonly from: number;
  /** `<gallery folder>/<name>`, such as `Biped/Alice`: `aliceModelsFrom`'s key. */
  readonly key: string;
  readonly variant: string;
}

export interface FoundAliceModel extends AliceName {
  readonly item: BackstageItem;
  readonly files: readonly ImportedFile[];
  readonly report: ImportReport;
  /** From Alice's gallery, or somebody's own. */
  readonly origin: 'gallery' | 'own';
  /**
   * For somebody's own model: who Alice says made it, to show when asking about its licence. It
   * isn't in the credit.
   */
  readonly maker?: string;
}

export interface LeftOutAliceModel extends AliceName {
  /** The model's name in words, for the stand-in's label and the report. */
  readonly name: string;
  /** In plain words, as a sentence. */
  readonly reason: string;
}

export interface AliceModels {
  readonly found: readonly FoundAliceModel[];
  readonly leftOut: readonly LeftOutAliceModel[];
}

export interface AliceModelOptions {
  /** Ids a new model can't have: those the class Backstage has had, live and in the bin. */
  readonly taken?: ReadonlySet<string>;
  /**
   * Called as each model's checks begin, with its place (from 1) and how many there are: the worker
   * reports it, for the time limit per model (`runInWorker`'s `progress`).
   */
  readonly onModel?: (n: number, total: number) => void;
  /** Whether Alice's gallery models may be used: `ALICE_GALLERY_CLEARED`, except in tests. */
  readonly galleryCleared?: boolean;
}

const DAMAGED = 'Its record in the Alice file is damaged.';
const MISSING = "Its 3D model isn't in the Alice file.";
const REPLACED = "It has a well-known brand's look, so StoryStage uses its own instead.";
const SIMS = "It's from The Sims 2, whose copyright doesn't let StoryStage use it.";
const BROKE = "It couldn't be checked.";

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
/** One line, at most `max` characters. */
const line = (v: unknown, max: number): string =>
  [...text(v).slice(0, 2000).replace(/\s+/g, ' ').trim()].slice(0, max).join('').trim();
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const objects = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.slice(0, 1000).filter(isObject) : [];

/** Electronic Arts, as Alice's files name it. */
const isElectronicArts = (maker: string): boolean => /^(ea|electronic arts\b.*)$/i.test(maker);

/** What the manifest says, as far as it's used. */
function readManifest(manifest: unknown) {
  if (!isObject(manifest)) return null;
  const name = line(isObject(manifest.description) ? manifest.description.name : '', 80);
  if (name === '') return null;
  // Alice writes the folder ("Biped"), or its class for resources ("BipedResource").
  const folder = line(manifest.parentClass, 80).replace(/Resource$/, '') || 'Prop';
  const maker = line(isObject(manifest.provenance) ? manifest.provenance.creator : '', MAKER_MAX);
  // The year alone, as the gallery's models have it; a learner's own has a date and time.
  const created = isObject(manifest.provenance) ? manifest.provenance.created : '';
  const year = /^\d{4}$/.exec(String(created ?? ''))?.[0] ?? '';
  // A variant names its structure, and the structure's resource names the file: Alice names the
  // file for the texture set, not the variant, and calls its format "png".
  const structures = new Map(
    objects(manifest.resources)
      .filter((r) => r.type === 'skeletonMesh' || r.contentType === 'skeletonMesh')
      .map((r) => [text(r.name), text(r.file)]),
  );
  const variants = new Map(
    objects(manifest.models).map((m) => [text(m.name), structures.get(text(m.structure)) ?? '']),
  );
  return { name, folder, maker, year, variants };
}

/**
 * A gallery model's licence record: Alice's terms, the credit decision 0095 gives (without a maker
 * or year the file doesn't), and Alice's page.
 */
function galleryRecord(name: string, maker: string, year: string): LicenceRecord {
  const licence = 'alice-gallery';
  const by = [`${name}${maker ? ` by ${maker}` : ''}`, ...(year ? [year] : [])].join(', ');
  const credit = `${by}, from Alice 3, Carnegie Mellon University`;
  return {
    licence,
    credit: creditFor({ licence, credit }, true),
    source: { url: ALICE_PAGE },
  };
}

/** Turns a world's models into items for its film. `models` is one entry for each manifest. */
export async function importAliceModels(
  models: readonly AliceModelInput[],
  tools: ImportTools,
  options: AliceModelOptions = {},
): Promise<AliceModels> {
  const found: FoundAliceModel[] = [];
  const leftOut: LeftOutAliceModel[] = [];
  const taken = new Set(options.taken);
  const cleared = options.galleryCleared ?? ALICE_GALLERY_CLEARED;
  const seen = new Set<string>();

  const read = models.map((input) => {
    const manifest = readManifest(input.manifest);
    const wanted = [...new Set(input.wanted ?? manifest?.variants.keys() ?? [])];
    return { input, manifest, wanted };
  });
  const total = read.reduce((n, m) => n + Math.max(1, m.wanted.length), 0);
  let n = 0;

  for (const [from, { input, manifest, wanted }] of read.entries()) {
    if (!manifest || wanted.length === 0) {
      options.onModel?.(++n, total);
      leftOut.push({
        from,
        key: manifest ? `${manifest.folder}/${manifest.name}` : '',
        variant: '',
        name: manifest ? sentence(aliceWords(manifest.name)) : 'A model',
        reason: DAMAGED,
      });
      continue;
    }
    const key = `${manifest.folder}/${manifest.name}`;
    const gallery = isAliceGallery(key, manifest.maker);
    const storyClass = aliceStoryClass(manifest.folder);
    const model = sentence(aliceWords(manifest.name));

    for (const variant of wanted) {
      options.onModel?.(++n, total);
      const look = wanted.length > 1 && variant !== 'DEFAULT' ? aliceWords(variant) : '';
      const name = line(look ? `${model}, ${look}` : model, 80);
      const leave = (reason: string) => leftOut.push({ from, key, variant, name, reason });
      if (isElectronicArts(manifest.maker)) {
        leave(SIMS);
        continue;
      }
      // Alice's own, or one with no maker. A learner's own of the same name is theirs.
      if (gallery && Object.hasOwn(ALICE_REPLACED, key)) {
        leave(REPLACED);
        continue;
      }
      if (gallery && !cleared) {
        leave(ALICE_NOT_CLEARED);
        continue;
      }
      if (seen.has(`${key}/${variant}`) || (gallery && !ALICE_VARIANT.test(variant))) {
        leave(DAMAGED);
        continue;
      }
      seen.add(`${key}/${variant}`);
      const bytes = input.files.get(manifest.variants.get(variant) ?? '');
      if (!bytes) {
        leave(MISSING);
        continue;
      }

      const own = gallery ? null : licenceRecord(name, { choice: 'not-sure' });
      if (own && !own.ok) {
        leave(DAMAGED);
        continue;
      }
      const id = backstageId(classModelId(storyClass, name, taken));
      const built = await buildModel(
        new Map([['model.glb', bytes]]),
        {
          id,
          section: aliceSection(storyClass, manifest.name),
          class: storyClass,
          name,
          themes: [],
          licence: own ? own.record : galleryRecord(name, manifest.maker, manifest.year),
          reduce: 'always',
          fromAlice: true,
        },
        tools,
      ).catch(() => null);
      if (!built || !built.ok) {
        leave(
          built && 'problems' in built ? built.problems.map((p) => p.message).join(' ') : BROKE,
        );
        continue;
      }
      taken.add(id);
      const alice: AliceRef = { key, variant };
      found.push({
        from,
        key,
        variant,
        item: gallery ? { ...built.item, alice } : built.item,
        files: built.files,
        report: built.report,
        origin: gallery ? 'gallery' : 'own',
        ...(!gallery && manifest.maker ? { maker: manifest.maker } : {}),
      });
    }
  }
  return { found, leftOut };
}
