/**
 * A list's items, one at a time (the owner's choice of 24 Nov 2026; `14-editors.md` section 2.3
 * item 5), as Tiles has them: "add ▾" after the last item asks for another, or "or ▾" in a
 * listener's keys or objects, and each item's menu takes it out, through the shared model's
 * `addItemPlace` and `itemChange`. Taking out a listener's last takes the detail out, so it's never
 * left with an empty list.
 */
import type { NodeId, Program } from '@storystage/ast';
import {
  addItemPlace,
  describer,
  fill,
  itemChange,
  listenerListOf,
  type MenuChange,
  type ValuePlace,
  type WordsOptions,
} from '@storystage/story-api/editing';
import { indexProgram } from '@storystage/ast';
import { STORY_WORDS } from '@storystage/story-api';
import { joinWord } from './shapes.ts';
import blockWords from './strings/en-GB.json' with { type: 'json' };

const WORDS = blockWords as Readonly<Record<string, string>>;
const STORY = STORY_WORDS as Readonly<Record<string, string>>;

/** What "or ▾" or "add ▾" on `list` asks for, or null when it isn't a list. */
export function addItemAsk(
  program: Program,
  list: NodeId,
): { readonly place: ValuePlace; readonly label: string } | null {
  const place = addItemPlace(program, list);
  if (!place) return null;
  const nth = fill(WORDS['slot.itemAt']!, { n: String(Number(place.param) + 1) });
  return { place, label: listenerListOf(program, list)?.words ?? nth };
}

/** "or ▾", and its accessible name: "or, add another to which keys". Any other list has "add ▾". */
export function addItemWords(
  program: Program,
  list: NodeId,
): { readonly shows: string; readonly name: string } | null {
  const of = listenerListOf(program, list);
  if (!of)
    return (
      addItemPlace(program, list) && { shows: WORDS['block.add']!, name: WORDS['block.addName']! }
    );
  const join = joinWord(of.listener.event);
  return {
    shows: fill(WORDS['block.addItem']!, { join }),
    name: fill(WORDS['block.addItemName']!, { join, detail: of.words }),
  };
}

/**
 * "choose ▾" on something an event needs that hasn't been chosen, or has been taken out: what it
 * asks for, and its accessible name ("choose what the viewer moves"); null anywhere else.
 */
export function chooseNeeded(
  program: Program,
  empty: NodeId,
): { readonly place: ValuePlace; readonly label: string; readonly name: string } | null {
  const index = indexProgram(program);
  const at = index.get(empty);
  if (at?.node.kind !== 'none' || at.slot !== 'args' || typeof at.key !== 'string') return null;
  const holder = at.parent && index.get(at.parent)?.node;
  if (!holder || holder.kind !== 'listener') return null;
  const label = STORY[`param.${at.key}`] ?? at.key;
  return {
    place: { kind: 'value', node: holder.id, slot: 'args', param: at.key },
    label,
    name: fill(WORDS['block.chooseNeedName']!, { what: label }),
  };
}

/**
 * The item menu's "Take up arrow out" for `item`, with its change and where focus goes after it,
 * when `item` is in a list; else null. Focus stays on the list, or goes to the listener when the
 * last item takes the list with it (S6's review of #675).
 */
export function takeOutItem(
  program: Program,
  item: NodeId,
  options: WordsOptions = {},
): { readonly words: string; readonly change: MenuChange; readonly then: NodeId } | null {
  const at = indexProgram(program).get(item);
  if (!at?.parent || at.slot !== 'items' || typeof at.key !== 'number') return null;
  const list = indexProgram(program).get(at.parent)?.node;
  if (list?.kind !== 'arrayOf') return null;
  const of = list.items.length === 1 ? listenerListOf(program, at.parent) : null;
  return {
    then: of ? of.listener.id : at.parent,
    words: fill(WORDS['block.removeItem']!, {
      item: describer(program, options)(at.node as never),
    }),
    change: itemChange(program, at.parent, at.key, null, options),
  };
}
