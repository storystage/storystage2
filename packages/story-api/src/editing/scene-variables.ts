/**
 * A scene variable (the owner's choice of 2 Dec 2026; workplan 7.18; spec 14, 2.7): a value the
 * scene keeps while it runs, so a count made in "when the dragon is clicked" lasts from one click
 * to the next, as a local made inside it doesn't. In the code it's a field of the scene's type
 * with a starting value (`FieldDecl.initial`), as Alice's scene properties are; the scene's
 * objects are fields too, but with no starting value, as their set-up says where they start.
 * Each function here gives the edits for one undo step and applies nothing, as `parameters.ts`'s
 * do; the studio's "Add a scene variable…" (S5) calls them. The film's own variables are fields too,
 * of no type (`film-variables.ts`), and what changes, removes or looks for a variable takes either.
 */
import {
  idMinter,
  walk,
  walkProgram,
  type EditOperation,
  type Expression,
  type FieldDecl,
  type NodeId,
  type Program,
  type TypeDecl,
  type TypeRef,
} from '@storystage/ast';
import { indexOf } from './cache.ts';
import { PARAMETER_TYPES, parameterNameProblem, type ParameterProblem } from './parameters.ts';
import { filmVariableNameProblem } from './film-variables.ts';
import { fill, word } from './words.ts';

/** What a scene variable can hold: a number, a whole number, words, or true or false. */
export const SCENE_VARIABLE_TYPES: readonly TypeRef[] = PARAMETER_TYPES;

/** Whether `type` is one of those four. */
export const holds = (type: TypeRef): boolean =>
  type.kind === 'story' &&
  SCENE_VARIABLE_TYPES.some((t) => t.kind === 'story' && t.name === type.name);

/** Whether `field` is a scene variable: a value with a starting value, not one of the objects. */
export function isSceneVariable(field: FieldDecl): boolean {
  return field.initial !== null && holds(field.type);
}

/**
 * Whether `field` is a list the scene remembers (27.9; `scene-lists.ts`). Kept apart from
 * `isSceneVariable`, so that nothing that expects one value is handed a list.
 */
export function isSceneList(field: FieldDecl): boolean {
  return field.initial !== null && field.type.kind === 'array';
}

/** The scene variables of the type `scene`, in the order they were made. */
export function sceneVariablesOf(program: Program, scene: NodeId): readonly FieldDecl[] {
  const type = indexOf(program).get(scene)?.node;
  return type?.kind === 'type' ? type.fields.filter(isSceneVariable) : [];
}

/**
 * The scene variable or scene list `id` and its type, or one of the film's variables, with no type;
 * `null` for anything else.
 */
function variableOf(
  program: Program,
  id: NodeId,
): { field: FieldDecl; owner: TypeDecl | null } | null {
  const at = indexOf(program).get(id);
  if (at?.node.kind !== 'field') return null;
  if (!isSceneVariable(at.node) && !isSceneList(at.node)) return null;
  if (at.parent === null) return { field: at.node, owner: null };
  const owner = indexOf(program).get(at.parent)?.node;
  return owner?.kind === 'type' ? { field: at.node, owner } : null;
}

/**
 * Why `name` can't be a scene variable of `scene`, or `null` if it can: the same rules as an
 * input's name, and not the name of anything else in the scene (an object, a method, another
 * variable, or a name inside its code) or of one of the film's variables. `except`: one being
 * renamed.
 */
export function sceneVariableNameProblem(
  program: Program,
  scene: NodeId,
  name: string,
  except?: NodeId,
): ParameterProblem | null {
  // The shape of a name, as for an input (no method: nothing inside one to clash with).
  const shape = parameterNameProblem(program, scene, name);
  if (shape !== null) return shape;
  const type = indexOf(program).get(scene)?.node;
  if (type?.kind !== 'type') return null;
  const taken = new Set<string>();
  for (const f of type.fields) if (f.id !== except) taken.add(f.name.toLowerCase());
  for (const m of [...type.methods, ...type.listeners])
    walk(m, (n) => {
      if (
        n.kind === 'method' ||
        n.kind === 'parameter' ||
        n.kind === 'local' ||
        n.kind === 'loopItem'
      )
        taken.add(n.name.toLowerCase());
    });
  return taken.has(name.toLowerCase()) ? 'taken' : null;
}

/** A starting value of `type`: 0, 0, empty words, or false, as a count or a flag starts. */
export function startingValue(type: TypeRef, mint: () => NodeId): Expression {
  const id = mint();
  if (type.kind === 'story')
    switch (type.name) {
      case 'Number':
        return { id, kind: 'number', value: 0 };
      case 'WholeNumber':
        return { id, kind: 'wholeNumber', value: 0 };
      case 'Text':
        return { id, kind: 'text', value: '' };
      case 'Boolean':
        return { id, kind: 'boolean', value: false };
    }
  return { id, kind: 'none' };
}

/** Whether `value` is a fixed value of `type`, as a starting value must be. */
export function startsAs(value: Expression, type: TypeRef): boolean {
  if (type.kind !== 'story') return false;
  switch (type.name) {
    case 'Number':
      return value.kind === 'number' || value.kind === 'wholeNumber';
    case 'WholeNumber':
      return value.kind === 'wholeNumber';
    case 'Text':
      return value.kind === 'text';
    case 'Boolean':
      return value.kind === 'boolean';
  }
  return false;
}

export interface AddedSceneVariable {
  readonly edits: readonly EditOperation[];
  /** The new variable's id. */
  readonly id: NodeId;
}

/**
 * A new scene variable `name` of `type` on the scene's type `scene`, starting as `initial` (a
 * fixed value of that type; `startingValue` by default). `null` if `scene` isn't a type, the
 * type or the starting value won't do, or the name won't (`sceneVariableNameProblem` says why).
 */
export function addSceneVariable(
  program: Program,
  scene: NodeId,
  name: string,
  type: TypeRef,
  initial?: Expression,
  label?: string,
  mint: () => NodeId = idMinter(program),
): AddedSceneVariable | null {
  const owner = indexOf(program).get(scene)?.node;
  if (owner?.kind !== 'type' || !holds(type)) return null;
  if (sceneVariableNameProblem(program, scene, name) !== null) return null;
  const start = initial ?? startingValue(type, mint);
  if (!startsAs(start, type)) return null;
  const id = mint();
  const node: FieldDecl = { id, kind: 'field', name, type, initial: start };
  const said = label ?? fill(word('sceneVariable.added'), { name });
  // After the other fields: the objects keep their places, and so the set-up's order.
  return {
    edits: [{ kind: 'declare', parent: scene, index: owner.fields.length, node, label: said }],
    id,
  };
}

/** Renames a scene or film variable, or `null` if the name won't do. Its uses follow by id. */
export function renameSceneVariable(
  program: Program,
  variable: NodeId,
  name: string,
  label?: string,
): readonly EditOperation[] | null {
  const found = variableOf(program, variable);
  if (!found) return null;
  if (name === found.field.name) return [];
  const problem = found.owner
    ? sceneVariableNameProblem(program, found.owner.id, name, variable)
    : filmVariableNameProblem(program, name, variable);
  if (problem !== null) return null;
  const said =
    label ??
    fill(word(found.owner ? 'sceneVariable.renamed' : 'filmVariable.renamed'), {
      old: found.field.name,
      name,
    });
  return [{ kind: 'rename', node: variable, name, label: said }];
}

/** Changes what a scene or film variable starts as, or `null` if it isn't a fixed value of its type. */
export function restartSceneVariable(
  program: Program,
  variable: NodeId,
  initial: Expression,
  label?: string,
): readonly EditOperation[] | null {
  const found = variableOf(program, variable);
  if (!found || !startsAs(initial, found.field.type)) return null;
  const said = label ?? fill(word('sceneVariable.restarted'), { name: found.field.name });
  return [{ kind: 'setArgument', node: variable, slot: 'initial', value: initial, label: said }];
}

/** Every value that reads or sets a scene variable, or one of the film's, in any scene. */
export function sceneVariableUses(program: Program, variable: NodeId): readonly NodeId[] {
  const uses: NodeId[] = [];
  walkProgram(program, (n) => {
    if ((n.kind === 'fieldRef' || n.kind === 'filmRef') && n.field === variable) uses.push(n.id);
  });
  return uses;
}

export type RemovedSceneVariable =
  | { readonly edits: readonly EditOperation[] }
  /** The code still reads or sets it: these values, for the editor to show. */
  | { readonly usedBy: readonly NodeId[] };

/**
 * Takes a scene variable, or one of the film's, out. Refused while the code uses it, with the values
 * that do, as an input in use is. `null` if it's neither.
 */
export function removeSceneVariable(
  program: Program,
  variable: NodeId,
  label?: string,
): RemovedSceneVariable | null {
  const found = variableOf(program, variable);
  if (!found) return null;
  const usedBy = sceneVariableUses(program, variable);
  if (usedBy.length > 0) return { usedBy };
  const said =
    label ??
    fill(word(found.owner ? 'sceneVariable.removed' : 'filmVariable.removed'), {
      name: found.field.name,
    });
  return { edits: [{ kind: 'remove', node: variable, label: said }] };
}
