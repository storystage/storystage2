/**
 * A list that a scene remembers (workplan 27.9; spec 22, section 2.2): a scene variable that holds
 * several values of one kind, such as the nine squares of noughts and crosses. In the code it's a
 * field of the scene's type with a list as its starting value.
 *
 * It isn't a scene variable to the rest of the code (`isSceneVariable`), so nothing that expects one
 * value is handed a list. `renameSceneVariable`, `removeSceneVariable` and `sceneVariableUses` take
 * either. Items count from 0 everywhere (the owner's choice of 30 Dec 2026).
 */
import { idMinter } from '@storystage/ast';
import type {
  EditOperation,
  Expression,
  FieldDecl,
  NodeId,
  Program,
  TypeRef,
} from '@storystage/ast';
import { indexOf } from './cache.ts';
import {
  holds,
  isSceneList,
  sceneVariableNameProblem,
  startingValue,
  startsAs,
  type AddedSceneVariable,
} from './scene-variables.ts';
import { fill, word } from './words.ts';

/** The most items a list can be made with. A longer one in an imported world stays as it is. */
export const MOST_ITEMS = 100;

type List = Expression & { readonly kind: 'arrayOf' };

/** The lists of the type `scene`, in the order they were made: a learner's, and an import's. */
export function sceneListsOf(program: Program, scene: NodeId): readonly FieldDecl[] {
  const type = indexOf(program).get(scene)?.node;
  return type?.kind === 'type' ? type.fields.filter(isSceneList) : [];
}

/**
 * What `field` starts as, item by item, when each is a fixed value: what "Change what it starts as"
 * can show and change. `null` for a list of objects, one whose start is worked out, or no list.
 */
export function startingItems(field: FieldDecl): readonly Expression[] | null {
  if (!isSceneList(field) || field.type.kind !== 'array' || !holds(field.type.of)) return null;
  const { of } = field.type;
  const start = field.initial;
  if (start?.kind !== 'arrayOf' || !start.items.every((x) => startsAs(x, of))) return null;
  return start.items;
}

/** Whether a list can start with this many items: 1 to 100, or as many as a longer one has now. */
export const itemCountFits = (count: number, now = 0): boolean =>
  Number.isInteger(count) && count >= 1 && count <= Math.max(MOST_ITEMS, now);

function listOf(of: TypeRef, items: readonly Expression[], mint: () => NodeId): List | null {
  return items.every((x) => startsAs(x, of)) ? { id: mint(), kind: 'arrayOf', of, items } : null;
}

/** `count` starting values of the kind `of`: 0, 0, no words, or false. */
export const blankItems = (of: TypeRef, count: number, mint: () => NodeId): Expression[] =>
  Array.from({ length: count }, () => startingValue(of, mint));

/**
 * A new list `name` on the scene's type `scene`, of the kind `of` (`SCENE_VARIABLE_TYPES`), starting
 * as `items` (fixed values of that kind, each with an id of its own). `null` if `scene` isn't a type,
 * or the kind, the items, how many there are, or the name won't do.
 */
export function addSceneList(
  program: Program,
  scene: NodeId,
  name: string,
  of: TypeRef,
  items: readonly Expression[],
  label?: string,
  mint: () => NodeId = idMinter(program),
): AddedSceneVariable | null {
  const owner = indexOf(program).get(scene)?.node;
  if (owner?.kind !== 'type' || !holds(of) || !itemCountFits(items.length)) return null;
  if (sceneVariableNameProblem(program, scene, name) !== null) return null;
  const initial = listOf(of, items, mint);
  if (!initial) return null;
  const id = mint();
  const node: FieldDecl = { id, kind: 'field', name, type: { kind: 'array', of }, initial };
  const said = label ?? fill(word('sceneVariable.added'), { name });
  return {
    edits: [{ kind: 'declare', parent: scene, index: owner.fields.length, node, label: said }],
    id,
  };
}

/**
 * Changes what a list starts as, how many items included, as one step. `null` if it isn't a list
 * whose start can be changed (`startingItems`), or the items or how many there are won't do.
 */
export function restartSceneList(
  program: Program,
  list: NodeId,
  items: readonly Expression[],
  label?: string,
  mint: () => NodeId = idMinter(program),
): readonly EditOperation[] | null {
  const field = indexOf(program).get(list)?.node;
  if (field?.kind !== 'field' || field.type.kind !== 'array') return null;
  const now = startingItems(field);
  if (!now || !itemCountFits(items.length, now.length)) return null;
  const value = listOf(field.type.of, items, mint);
  if (!value) return null;
  const said = label ?? fill(word('sceneVariable.restarted'), { name: field.name });
  return [{ kind: 'setArgument', node: list, slot: 'initial', value, label: said }];
}
