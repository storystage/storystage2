/**
 * Opening an Alice world (spec 19; spec 15, section 3): a fresh worker for each import, which S6's
 * client ends after 60 seconds. The importer loads only inside it.
 */
import { logProblem } from '@storystage/diagnostics';
import type { AliceModel } from '@storystage/a3p-import';
import { aliceModelsFrom } from '@storystage/a3p-import/models';
import type { ImportWorker } from '@storystage/a3p-import/worker-client';
import { openBackstage, openClassBackstage } from '@storystage/backstage';
import type { HostInterface } from '@storystage/host';

export const startAliceWorker = (): ImportWorker =>
  new Worker(new URL('@storystage/a3p-import/worker', import.meta.url), {
    type: 'module',
  }) as unknown as ImportWorker;

/** No models to find: every Alice model comes in as a labelled stand-in, sized as Alice had it. */
export const NO_ALICE_MODELS: ReadonlyMap<string, AliceModel> = new Map();

/**
 * Backstage's models by Alice gallery key, for the import to find (S6's `aliceModelsFrom`): the
 * shipped Backstage's Alice models (S8's `backstageFolder`), read once and kept, then the class's
 * own, opened in Settings (a pack of Alice's models, spec 19 4.2), read at each import, as a
 * teacher can open more between two. Where the shipped Backstage has an Alice model, in any variant,
 * it's kept, and the class's for it is left out: the import asks for a variant before the model, so
 * mixing the two would pick the class's over the shipped one. Where neither
 * can be read, none, so each model is a stand-in and the report says so.
 */
export function aliceModelSource(
  host: HostInterface,
  options: { readonly fetch?: typeof globalThis.fetch } = {},
): () => Promise<ReadonlyMap<string, AliceModel>> {
  let reading: Promise<ReadonlyMap<string, AliceModel>> | null = null;
  return async () => {
    const shipped = await (reading ??=
      host.backstageFolder === ''
        ? Promise.resolve(NO_ALICE_MODELS)
        : openBackstage(host.backstageFolder, options).then(
            aliceModelsFrom,
            () => NO_ALICE_MODELS,
          ));
    const own = await classAliceModels(host);
    if (own.size === 0) return shipped;
    // An entry's Alice model: its key's folder and name, without a variant.
    const modelOf = (key: string) => key.split('/').slice(0, 2).join('/');
    const kept = new Set([...shipped.keys()].map(modelOf));
    const all = new Map(shipped);
    for (const [key, model] of own) if (!kept.has(modelOf(key))) all.set(key, model);
    return all;
  };
}

/**
 * Every id the class's Backstage has used, in the bin too: an `.a3w`'s own models take others, so
 * a film's model can't be mistaken for one of the class's (decision 0095). None where no class is
 * open on this device; `null` where the class's models can't be read, so nobody takes one of them
 * for the film's own.
 */
export async function usedModelIds(host: HostInterface): Promise<readonly string[] | null> {
  let store;
  try {
    store = host.classes.backstage();
  } catch {
    return []; // No class open on this device.
  }
  try {
    const [live, binned] = await Promise.all([store.list(), store.bin()]);
    return [...live, ...binned].map((m) => m.id);
  } catch (error) {
    logProblem('The class’s models could not be read.', error);
    return null;
  }
}

/** The class's own Alice models, or none where no class is open or it can't be read. */
async function classAliceModels(host: HostInterface): Promise<ReadonlyMap<string, AliceModel>> {
  let store;
  try {
    store = host.classes.backstage();
  } catch {
    return NO_ALICE_MODELS; // No class open on this device.
  }
  const view = await openClassBackstage(store).catch(() => null);
  if (!view) return NO_ALICE_MODELS;
  try {
    return aliceModelsFrom(view.backstage);
  } finally {
    view.dispose();
  }
}
