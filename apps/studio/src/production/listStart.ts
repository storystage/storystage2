/**
 * How a list starts, as its dialog has it (workplan 27.9; spec 22, section 2.2): how many items,
 * what each starts as, and the ones changed by hand. A row keeps what was typed until the list is
 * made, so going from 9 to 12 by way of 1 loses nothing.
 */
import type { Expression, NodeId } from '@storystage/ast';
import { MOST_ITEMS, itemCountFits } from '@storystage/story-api/editing';
import { words } from '../strings.ts';
import type { Gives } from './newMethodEdits.ts';
import { startText, startValue } from './startValues.ts';

export interface ListStart {
  /** How many items, as typed. */
  readonly count: string;
  /** What each starts as, unless it was changed by hand. */
  readonly each: string;
  /** The items changed by hand, by their place, counting from 0. */
  readonly changed: Readonly<Record<number, string>>;
  /** How many it has now, when it's a list already: a longer one from an import can stay so long. */
  readonly now: number;
}

export const NEW_LIST: Pick<ListStart, 'count' | 'changed' | 'now'> = {
  count: '3',
  changed: {},
  now: 0,
};

/** The commonest of `texts`, or the first of those when there's a tie. */
function commonest(texts: readonly string[]): string {
  const times = new Map<string, number>();
  for (const t of texts) times.set(t, (times.get(t) ?? 0) + 1);
  const most = Math.max(...times.values());
  return texts.find((t) => times.get(t) === most) ?? '';
}

/** A list as it starts now, to be changed: the items that differ count as changed by hand. */
export function listStartOf(items: readonly Expression[]): ListStart {
  const texts = items.map(startText);
  const each = commonest(texts);
  return {
    count: String(texts.length),
    each,
    changed: Object.fromEntries(texts.flatMap((t, i) => (t === each ? [] : [[i, t]]))),
    now: texts.length,
  };
}

/** How many items, or why that many won't do. */
export function countOf({ count, now }: ListStart): { count: number } | { problem: string } {
  const most = Math.max(MOST_ITEMS, now);
  const t = count.trim();
  const n = /^\d+$/.test(t) ? Number(t) : NaN;
  if (itemCountFits(n, now)) return { count: n };
  return {
    problem: words.t(
      n > most ? 'production.sceneList.tooMany' : 'production.sceneList.countProblem',
      { most },
    ),
  };
}

/** What each item starts as, as typed, by its place. Empty while how many won't do. */
export function rowsOf(list: ListStart): readonly string[] {
  const n = countOf(list);
  return 'count' in n
    ? Array.from({ length: n.count }, (_, i) => list.changed[i] ?? list.each)
    : [];
}

/** The items a list starts with, or why it can't start so: how many, each, or some changed ones. */
export type ListItems =
  | { readonly items: readonly Expression[] }
  | {
      readonly count: string | null;
      readonly each: string | null;
      readonly changed: Readonly<Record<number, string>>;
    };

export function listItems(list: ListStart, type: Gives, mint: () => NodeId): ListItems {
  const n = countOf(list);
  const each = startValue(type, list.each, mint);
  const items: Expression[] = [];
  const changed: Record<number, string> = {};
  rowsOf(list).forEach((typed, i) => {
    const start = startValue(type, typed, mint);
    if ('value' in start) items.push(start.value);
    else if (list.changed[i] !== undefined) changed[i] = start.problem;
  });
  if ('count' in n && 'value' in each && Object.keys(changed).length === 0) return { items };
  return {
    count: 'problem' in n ? n.problem : null,
    each: 'problem' in each ? each.problem : null,
    changed,
  };
}
