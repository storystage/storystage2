/**
 * Backstage's cards (07-ux section 7.1): one for each model. Carnegie Mellon's Alice models come in
 * up to 120 looks (decision 0096), each a model of its own in the list, so a model's looks share a
 * card, which opens them (`LooksDialog`).
 */
import type { BackstageItem } from '@storystage/backstage';
import { aliceLook } from '@storystage/backstage/alice-gallery';

export interface Look {
  readonly item: BackstageItem;
  /** "green", for "Dragon, green". */
  readonly name: string;
}

export interface BackstageCard {
  /** What the card shows, and Add adds: the model's usual look, or the one searched for. */
  readonly item: BackstageItem;
  readonly name: string;
  /** The model's own name, whichever look the card shows: "Dragon". */
  readonly model: string;
  /** Every look, in Backstage's order; none for a model with only one. */
  readonly looks: readonly Look[];
}

const groupOf = (item: BackstageItem) =>
  item.licence === 'permission' && item.alice ? `${item.section} ${item.alice.key}` : null;

/** A card for each model with an item that's `wanted`, in the order of the list. */
export function cardsOf(
  items: readonly BackstageItem[],
  wanted: (item: BackstageItem) => boolean,
): readonly BackstageCard[] {
  const groups = new Map<string, BackstageItem[]>();
  for (const item of items) {
    const group = groupOf(item) ?? item.id;
    const looks = groups.get(group);
    if (looks) looks.push(item);
    else groups.set(group, [item]);
  }
  return [...groups.values()].flatMap((looks): BackstageCard[] => {
    // Alice's own default is the usual look, or else the first.
    const usual = looks.find((i) => i.alice?.variant === 'DEFAULT') ?? looks[0]!;
    const item = wanted(usual) ? usual : looks.find(wanted);
    if (!item) return [];
    if (looks.length === 1)
      return [{ item, name: item.displayName, model: item.displayName, looks: [] }];
    const { model } = aliceLook(usual.displayName);
    return [
      {
        item,
        name: item === usual ? model : item.displayName,
        model,
        looks: looks.map((i) => ({
          item: i,
          name: aliceLook(i.displayName).look ?? i.displayName,
        })),
      },
    ];
  });
}
