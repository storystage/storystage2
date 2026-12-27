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
  /** The same whichever look the card shows, so focus stays on it. */
  readonly key: string;
  /** What the card shows, and Add adds: the look picked last, the usual one, or one searched for. */
  readonly item: BackstageItem;
  /** "Dragon", or with its look, "Dragon, green", if that was searched for or the name is taken. */
  readonly name: string;
  /** The model's own name, whichever look the card shows: "Dragon". */
  readonly model: string;
  /** Every look, in Backstage's order; none for a model with only one. */
  readonly looks: readonly Look[];
}

const groupOf = (item: BackstageItem) =>
  item.licence === 'permission' && item.alice ? `${item.section} ${item.alice.key}` : null;

/** Alice's own default is the usual look, or else the first. */
const usualOf = (looks: readonly BackstageItem[]) =>
  looks.find((i) => i.alice?.variant === 'DEFAULT') ?? looks[0]!;
/** A model's own name: "Dragon", for one that comes in looks. */
const modelOf = (looks: readonly BackstageItem[]) => {
  const { displayName } = usualOf(looks);
  return looks.length === 1 ? displayName : aliceLook(displayName).model;
};
const place = (section: string, name: string) => `${section} ${name.toLowerCase()}`;

/** The look picked last of each model, by its card's key. */
export type PickedLooks = ReadonlyMap<string, BackstageItem['id']>;

const NONE: PickedLooks = new Map();
const films = new WeakMap<object, ReturnType<typeof newPicks>>();
const newPicks = () => {
  let picked = NONE;
  const listeners = new Set<() => void>();
  return {
    get: () => picked,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    pick(card: BackstageCard, item: BackstageItem) {
      picked = new Map(picked).set(card.key, item.id);
      for (const l of [...listeners]) l();
    },
  };
};

/**
 * The looks picked in a film, for as long as it's open (the owner, 27 Dec): the Storyboard's
 * Backstage and the Production stage's show the same ones. `film` is anything that stands for the
 * open film, such as its session.
 */
export function picksOf(film: object): ReturnType<typeof newPicks> {
  const picks = films.get(film) ?? newPicks();
  films.set(film, picks);
  return picks;
}

/** A card for each model with an item that's `wanted`, in the order of the list. */
export function cardsOf(
  items: readonly BackstageItem[],
  wanted: (item: BackstageItem) => boolean,
  picked: PickedLooks = NONE,
): readonly BackstageCard[] {
  const groups = new Map<string, BackstageItem[]>();
  for (const item of items) {
    const group = groupOf(item) ?? item.id;
    const looks = groups.get(group);
    if (looks) looks.push(item);
    else groups.set(group, [item]);
  }
  // How many cards in a section have each model's name.
  const named = new Map<string, number>();
  for (const looks of groups.values()) {
    const at = place(looks[0]!.section, modelOf(looks));
    named.set(at, (named.get(at) ?? 0) + 1);
  }
  return [...groups].flatMap(([key, looks]): BackstageCard[] => {
    const usual = usualOf(looks);
    const last = looks.find((i) => i.id === picked.get(key));
    const item = [last, usual, ...looks].find((i) => i && wanted(i));
    if (!item) return [];
    if (looks.length === 1)
      return [{ key, item, name: item.displayName, model: item.displayName, looks: [] }];
    const model = modelOf(looks);
    // No two cards in a section share a name: "Chicken, plain", beside StoryStage's own Chicken.
    const alone = named.get(place(item.section, model)) === 1;
    return [
      {
        key,
        item,
        name: item === usual && alone ? model : item.displayName,
        model,
        looks: looks.map((i) => ({
          item: i,
          name: aliceLook(i.displayName).look ?? i.displayName,
        })),
      },
    ];
  });
}
