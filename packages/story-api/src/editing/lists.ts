/**
 * A list's items, one at a time, the same in both editors (`14-editors.md` section 2.3; the
 * owner's choice of 24 Nov 2026). A listener's list, a detail such as which keys (`keys`, spec 02
 * section 6a) or one its event needs, such as what the viewer moves (spec 23), is filled one item
 * at a time: its menu offers each item, making a list of one (`cascadeFor`), "or ▾" after the last
 * adds another (`addItemPlace`), and each item's menu takes it out (`itemChange` with `null`).
 * Taking the last one out takes a detail out, and leaves what an event needs to be chosen, so the
 * editors never leave a listener with an empty list, which would never run.
 *
 * The AST sets a list as a whole, so each change makes the list again and puts it where it is,
 * through `canDrop`, as one step.
 */
import { idMinter } from '@storystage/ast';
import type { Expression, ListenerDecl, NodeId, Program } from '@storystage/ast';
import { indexOf } from './cache.ts';
import { canDrop, type DropOptions, type ValuePlace } from './drop.ts';
import { changeFor, type MenuChange } from './menu.ts';
import { describer, fill, word } from './words.ts';

type List = Expression & { kind: 'arrayOf' };

/** A listener's list: a detail, or something its event needs. */
export interface ListenerList {
  readonly listener: ListenerDecl;
  readonly slot: 'args' | 'details';
  readonly name: string;
  /** What to call it: "which keys", "what the viewer moves". */
  readonly words: string;
}

/** Which of a listener's lists `list` is; null when it's any other list, or not one. */
export function listenerListOf(program: Program, list: NodeId): ListenerList | null {
  const index = indexOf(program);
  const at = index.get(list);
  if (at?.node.kind !== 'arrayOf' || !at.parent || typeof at.key !== 'string') return null;
  if (at.slot !== 'details' && at.slot !== 'args') return null;
  const holder = index.get(at.parent)?.node;
  if (holder?.kind !== 'listener') return null;
  const words = word(`${at.slot === 'args' ? 'param' : 'detail'}.${at.key}`);
  return { listener: holder, slot: at.slot, name: at.key, words };
}

/** Where "or ▾" puts another item: one place past the list's last (`itemChange` adds there). */
export function addItemPlace(program: Program, list: NodeId): ValuePlace | null {
  const node = indexOf(program).get(list)?.node;
  if (node?.kind !== 'arrayOf') return null;
  return { kind: 'value', node: list, slot: 'items', param: String(node.items.length) };
}

const gone = (): MenuChange => ({ ok: false, reason: word('menu.gone') });

/**
 * Changes item `index` of `list` to `value`, adds `value` when `index` is the list's length, or
 * takes the item out when `value` is null. Taking out a listener's last item takes its detail out,
 * or empties what its event needs. One step, labelled by the item ("Add up arrow to when W is pressed").
 */
export function itemChange(
  program: Program,
  list: NodeId,
  index: number,
  value: Expression | null,
  options: DropOptions = {},
): MenuChange {
  const where = indexOf(program).get(list);
  const node = where?.node as List | undefined;
  if (!where?.parent || node?.kind !== 'arrayOf') return gone();
  const end = node.items.length;
  if (!Number.isInteger(index) || index < 0 || index > (value ? end : end - 1)) return gone();

  const describe = describer(program, options);
  const owner = describe.ownerOf(list);
  const words = (e: Expression) => (owner ? describe.inside(e, owner, node.of) : describe(e));
  const of = listenerListOf(program, list);
  const holder: ValuePlace = {
    kind: 'value',
    node: where.parent,
    slot: where.slot,
    ...(typeof where.key === 'string' ? { param: where.key } : {}),
  };
  const what = describe.short(of?.listener ?? indexOf(program).get(where.parent)!.node);
  const old = node.items[index];

  let made: Expression | null;
  let label: string;
  if (value === null) {
    label = fill(word('label.removeItem'), { item: words(old!), what });
    made = of && end === 1 ? null : { ...node, items: node.items.filter((_, j) => j !== index) };
  } else if (index === end) {
    label = fill(word('label.addItem'), { item: words(value), what });
    made = { ...node, items: [...node.items, value] };
  } else {
    label = fill(word('label.change'), { from: words(old!), to: words(value), what });
    made = { ...node, items: node.items.map((x, j) => (j === index ? value : x)) };
  }

  // The last of a listener's keys or objects: the detail goes, as "Take which keys out" does. An
  // event can't do without what it needs, so that's left to be chosen, as in a new one.
  const result =
    made !== null
      ? canDrop(program, holder, made, options)
      : of!.slot === 'details'
        ? changeFor(program, of!.listener.id, { kind: 'removeDetail', detail: of!.name })
        : canDrop(program, holder, { id: idMinter(program)(), kind: 'none' }, options);
  if (!result.ok) return { ok: false, reason: result.reason };
  return { ok: true, edits: result.edits.map((e) => ({ ...e, label })), label };
}
