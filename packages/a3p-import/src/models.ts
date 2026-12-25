/**
 * Backstage's models as data for the Alice import (`ImportOptions.models`), since the import runs
 * in a worker that can't call back to the page (spec 19, section 4.2). Light: it loads nothing,
 * so the page can import it (`@storystage/a3p-import/models`) without the importer.
 */
import type { BackstageItem } from '@storystage/backstage';
import type { AliceModel } from './import.ts';
import { SWAP_MODELS } from './sims-swaps.ts';

/**
 * An Alice gallery path's import key: its folder and its model, without the theme folder Backstage
 * adds (`Quadruped/Cat/AbyssinianCat` is `Quadruped/AbyssinianCat`), or null for an id that isn't
 * an Alice gallery path (`kaykit/Biped/knight`: those start with their source, in lower case).
 */
export function aliceKeyOf(id: string): string | null {
  const parts = id.split('/');
  if (parts.length < 2 || !/^[A-Z][A-Za-z]*$/.test(parts[0]!)) return null;
  const name = parts.at(-1)!;
  return /^[A-Za-z0-9]+$/.test(name) ? `${parts[0]}/${name}` : null;
}

/**
 * A Backstage item as `aliceModelsFrom` reads it: its id, its height, and which Alice gallery
 * model and variant it is, where it says (`alice`; the owner, 4 Dec 2026).
 */
export type AliceItem = Pick<BackstageItem, 'id' | 'defaultSize' | 'alice'> &
  Partial<Pick<BackstageItem, 'displayName' | 'joints'>>;

/**
 * Every Backstage item that is an Alice gallery model, by the keys the import asks for, with its
 * id and its height at scale 1 (`defaultSize.height`). Pass it as `importAliceInWorker`'s
 * `models`.
 *
 * An item that says which Alice model it is (`alice`) is found by its key and variant
 * (`Quadruped/Bear/BROWN`), and by its key alone (`Quadruped/Bear`) as its `DEFAULT`
 * variant, else its first by id, for a variant Backstage hasn't got. The import asks for both, in
 * that order. Its `turn` and `shift` go with it. An item without one whose id is an Alice gallery path is found by its key alone
 * (`aliceKeyOf`), where no item named that key. Should two items share a key, the first by id is
 * kept, so the answer doesn't depend on the order the items came in.
 *
 * Backstage's models that take the place of The Sims 2's (`sims-swaps.ts`) are there too, each by its
 * own id, with its name for the report. An id like that can't be a gallery key: its first part is in
 * small letters.
 */
export function aliceModelsFrom(backstage: {
  readonly items: readonly AliceItem[];
}): ReadonlyMap<string, AliceModel> {
  const models = new Map<string, AliceModel>();
  const items = [...backstage.items].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const model = (item: AliceItem): AliceModel => {
    const height = item.defaultSize.height;
    const { turn, shift } = item.alice ?? {};
    return {
      id: item.id,
      height: Number.isFinite(height) && height > 0 ? height : null,
      ...(item.joints ? { joints: item.joints === 'prop-only' ? [] : item.joints } : {}),
      ...(turn ? { turn } : {}),
      ...(shift ? { shift } : {}),
    };
  };
  for (const item of items)
    if (SWAP_MODELS.has(item.id))
      models.set(item.id, { ...model(item), name: item.displayName ?? item.id });
  const named = items.filter((i) => i.alice);
  for (const item of named) {
    const at = `${item.alice!.key}/${item.alice!.variant}`;
    if (!models.has(at)) models.set(at, model(item));
  }
  for (const item of [
    ...named.filter((i) => i.alice!.variant === 'DEFAULT'),
    ...named.filter((i) => i.alice!.variant !== 'DEFAULT'),
  ])
    if (!models.has(item.alice!.key)) models.set(item.alice!.key, model(item));
  for (const item of items) {
    if (item.alice) continue;
    const key = aliceKeyOf(item.id);
    if (key !== null && !models.has(key)) models.set(key, model(item));
  }
  return models;
}
