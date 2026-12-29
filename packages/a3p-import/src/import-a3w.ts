/**
 * WP9.4: an Alice Player export (`.a3w`) as a one-scene production, with its own models and
 * sounds (decision 0095; spec 19, section 10). The scene, the code and the report are made by the
 * same steps as an `.a3p`'s (`importDecodedWorld`); this adds what only an `.a3w` carries.
 *
 * It loads S4's model import, which is heavy, so the worker loads this file only for an `.a3w`.
 */
import type { AliceModelInput } from '@storystage/backstage-import/alice-models';
import { importAliceModels } from '@storystage/backstage-import/alice-models';
import { packFolder, type ImportTools } from '@storystage/backstage-import';
import type { PackedModel } from '@storystage/production';
import type { BackstageId } from '@storystage/story-api';
import { sketchesOf } from './first-frame.ts';
import type { ImportGap } from './gaps.ts';
import {
  ifWhole,
  importDecodedWorld,
  type AliceSound,
  type ImportOptions,
  type ImportResult,
  type BroughtModel,
} from './import.ts';
import { readA3w, readA3wParts, type A3wFile, type A3wModel } from './read-a3w.ts';
import { isSwappedModel, simsThing } from './sims.ts';
import { importSetUp } from './world.ts';

export interface A3wImportOptions extends ImportOptions {
  /** The browser's picture tools, for S4's import (`browserImageTools()` in the worker). */
  readonly tools: ImportTools;
  /** Ids a model of the world's can't have: those the class Backstage has had. */
  readonly taken?: ReadonlySet<string>;
  /** Called as each model's checks begin: its place, from 1, and how many there are. */
  readonly onModel?: (n: number, total: number) => void;
}

/**
 * Which of the file's models, and which look of it, the code means by a class and variant. Never one
 * of The Sims 2's, nor Alice's that copy a brand, so none is ever unpacked (decision 0095, point 3). With one of theirs beside a
 * learner's of the same name, the file doesn't say which is meant, so neither is used and the
 * object gets Backstage's closest (S1's and S4's reviews of #1270).
 */
function modelFor(file: A3wFile, key: string, variant: string) {
  const name = key.slice(key.indexOf('/') + 1);
  const named = file.models.filter((m) => m.name === name);
  if (named.some((m) => isSwappedModel(m, variant))) return null;
  const gallery = named.find((m) => m.variants.includes(variant));
  if (gallery) return { model: gallery, look: variant };
  // A learner's own model has a class for each look, called after it: `RobotResource.DEFAULT`.
  const own = file.models.find((m) => m.variants.includes(name) && !isSwappedModel(m, name));
  return own ? { model: own, look: name } : null;
}

/** Reads an Alice Player export and turns it into a production, or says in plain words why not. */
export async function importAlicePlayerWorld(
  bytes: Uint8Array,
  options: A3wImportOptions,
): Promise<ImportResult> {
  const limits = options.limits ? { limits: options.limits } : {};
  const read = readA3w(bytes, limits);
  if (!read.ok) return read;
  const { file } = read;

  // The models the scene asks for that Backstage hasn't got in the same look.
  const inBackstage = (key: string, variant: string): BackstageId | null =>
    (options.models?.get(`${key}/${variant}`)?.id ?? null) as BackstageId | null;
  const asked = new Map<A3wModel, Set<string>>();
  importSetUp(file.program, {
    findModel: (key, variant) => {
      const at = inBackstage(key, variant) ? null : modelFor(file, key, variant);
      if (at) asked.set(at.model, (asked.get(at.model) ?? new Set()).add(at.look));
      return null;
    },
  });

  // The sounds the code plays, each part of a file once, with the ids they'll have in the film.
  const sounds = new Map<string, AliceSound & { readonly path: string }>();
  const sound = (name: string, start: number, stop: number | null): string | null => {
    const path = file.sounds.get(name);
    if (path === undefined) return null;
    const at = `${path}|${start}|${stop}`;
    let known = sounds.get(at);
    if (!known) {
      known = { id: `sn${sounds.size + 1}`, name, bytes: new Uint8Array(), start, stop, path };
      sounds.set(at, known);
    }
    return known.id;
  };

  const parts = readA3wParts(
    bytes,
    new Map(
      [...asked].map(([m, looks]) => [
        m.folder,
        new Set([...looks].map((l) => m.files.get(l) ?? '')),
      ]),
    ),
    new Set(file.sounds.values()),
    limits,
  );
  if ('code' in parts) return { ok: false, problem: parts };

  const inputs = [...asked].map(([model, looks]): AliceModelInput => ({
    manifest: model.manifest,
    files: parts.models.get(model.folder) ?? new Map(),
    wanted: [...looks],
  }));
  const { found, leftOut } = await importAliceModels(inputs, options.tools, {
    ...(options.taken ? { taken: options.taken } : {}),
    ...(options.onModel ? { onModel: options.onModel } : {}),
  });

  const packed: PackedModel[] = [];
  const modelFiles = new Map<string, Uint8Array>();
  const broughtModels: BroughtModel[] = [];
  const folders = new Set<string>();
  const inFile = new Map<string, { readonly id: BackstageId; readonly height: number }>();
  for (const f of found) {
    const folder = packFolder(f.item.id, folders);
    folders.add(folder);
    packed.push({ folder, item: f.item });
    for (const { path, bytes: content } of f.files)
      modelFiles.set(`models/${folder}/${path}`, content);
    inFile.set(`${f.from} ${f.variant}`, {
      id: f.item.id as BackstageId,
      height: f.item.defaultSize.height,
    });
    broughtModels.push({
      id: f.item.id,
      name: f.item.displayName,
      origin: f.origin,
      ...(f.origin === 'own' && f.maker ? { maker: f.maker } : {}),
    });
  }
  const why = new Map(leftOut.map((l) => [`${l.from} ${l.variant}`, l.reason]));
  /** One of The Sims 2's that the table hasn't got, as from a newer Alice. */
  const unknownSims = (key: string, variant: string) =>
    !simsThing(key, variant) &&
    file.models.some((m) => m.name === key.split('/')[1] && isSwappedModel(m, variant));
  // By its place in the list, as S4's import tidies a model's name (S4's review of #1270).
  const order = [...asked.keys()];
  const own = <T>(of: ReadonlyMap<string, T>, key: string, variant: string): T | undefined => {
    const at = modelFor(file, key, variant);
    if (!at) return undefined;
    const from = order.indexOf(at.model);
    // With no look, it's about the whole model.
    return of.get(`${from} ${at.look}`) ?? of.get(`${from} `);
  };

  const heights = new Map([...inFile.values()].map((m) => [m.id, m.height]));
  for (const m of options.models?.values() ?? [])
    if (m.height && m.height > 0) heights.set(m.id as BackstageId, m.height);
  const result = importDecodedWorld(
    file.program,
    {
      ...options,
      // Backstage's own first, then the file's, then another look of it in Backstage.
      findModel: (key, variant) =>
        inBackstage(key, variant) ??
        own(inFile, key, variant)?.id ??
        ((options.models?.get(key)?.id ?? null) as BackstageId | null),
      modelHeight: (id) => heights.get(id) ?? null,
      whyNoModel: (key, variant) =>
        own(why, key, variant) ??
        (unknownSims(key, variant)
          ? 'It’s one of The Sims 2’s models, which StoryStage can’t use.'
          : null),
    },
    { models: packed, sound, sketches: sketchesOf(packed, modelFiles) },
  );

  // The world's own pictures come later (decision 0095, point 5): the report lists them.
  const pictures = file.pictures.map((name): ImportGap => ({
    kind: 'value',
    what: `the picture ${name}`,
    where: result.production.manifest.title,
    why: 'StoryStage doesn’t bring in a world’s own pictures yet, so what wore it has its usual look.',
  }));
  const gaps = [...result.report.gaps, ...pictures];
  return ifWhole({
    ...result,
    report: {
      ...result.report,
      gaps,
      counts: { ...result.report.counts, value: result.report.counts.value + pictures.length },
    },
    modelFiles,
    broughtModels,
    sounds: [...sounds.values()].map(({ path, ...s }) => ({
      ...s,
      bytes: parts.sounds.get(path) ?? new Uint8Array(),
    })),
  });
}
