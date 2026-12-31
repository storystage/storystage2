/**
 * The film's own variables (workplan 27.1; spec 22, section 2): any scene reads and sets them, and
 * they keep their values from one scene to the next. Making one, and what the viewer sees of a
 * score (section 2.1). Renaming, restarting and removing one, and what uses it, are the scene
 * variables' functions (`scene-variables.ts`), which take either kind.
 */
import {
  fitsFilm,
  idMinter,
  walkProgram,
  type EditOperation,
  type Expression,
  type FieldDecl,
  type NodeId,
  type Program,
  type TypeRef,
} from '@storystage/ast';
import type { NotSaved } from '../catalog/may-save.ts';
import { shownProblem, type ShownProblem } from '../catalog/shown.ts';
import { indexOf, typesOf } from './cache.ts';
import {
  isFilmVariableName,
  nameShapeProblem,
  sameName,
  type ParameterProblem,
} from './name-rules.ts';
import { startingValue, type AddedSceneVariable } from './scene-variables.ts';
import { fill, word } from './words.ts';

// For a name made elsewhere, such as a new method's in the studio (S5).
export { isFilmVariableName };

/** The film's variables, in the order they were made. */
export const filmVariablesOf = (program: Program): readonly FieldDecl[] => program.variables ?? [];

/**
 * Why `name` can't be one of the film's variables, or `null` if it can: the same rules as an
 * input's name, and nobody else's in the film, whatever its capitals. That's a scene's objects,
 * variables and methods, a class's, and the names inside their code, as any of them would look the
 * same in a menu. `except`: one being renamed.
 */
export function filmVariableNameProblem(
  program: Program,
  name: string,
  except?: NodeId,
): ParameterProblem | null {
  const shape = nameShapeProblem(name);
  if (shape !== null) return shape;
  let taken = isFilmVariableName(program, name, except);
  walkProgram(program, (n) => {
    if (
      n.id !== except &&
      (n.kind === 'field' ||
        n.kind === 'method' ||
        n.kind === 'parameter' ||
        n.kind === 'local' ||
        n.kind === 'loopItem') &&
      sameName(n.name, name)
    )
      taken = true;
  });
  return taken ? 'taken' : null;
}

/**
 * A new variable `name` of `type` for the whole film, starting as `initial` (a fixed value of that
 * type; `startingValue` by default). `null` if the type or the starting value won't do, or the name
 * won't (`filmVariableNameProblem` says why).
 */
export function addFilmVariable(
  program: Program,
  name: string,
  type: TypeRef,
  initial?: Expression,
  label?: string,
  mint: () => NodeId = idMinter(program),
): AddedSceneVariable | null {
  if (filmVariableNameProblem(program, name) !== null) return null;
  const start = initial ?? startingValue(type, mint);
  const id = mint();
  const node: FieldDecl = { id, kind: 'field', name, type, initial: start };
  if (!fitsFilm(node)) return null;
  const said = label ?? fill(word('filmVariable.added'), { name });
  const index = filmVariablesOf(program).length;
  return { edits: [{ kind: 'declare', parent: null, index, node, label: said }], id };
}

/**
 * The line that tells the maker why the film's variable `field` isn't saved for a viewer who
 * carries on later (spec 22, section 3.1; D's words). `whatMayBeSaved` gives the reason, and the
 * blocks to show them.
 */
export function notSavedWords(why: NotSaved, field: FieldDecl): string {
  const yesOrNo = field.type.kind === 'story' && field.type.name === 'Boolean';
  return word(`filmVariable.${why}${why === 'usedElsewhere' && yesOrNo ? '.yesOrNo' : ''}`);
}

// ---- What the viewer sees (spec 22, section 2.1) ----------------------------------------------

/**
 * The words a variable's name gives the viewer, until somebody writes others: `hasKey` is "Has
 * key", and `player1_HP` is "Player 1 HP".
 */
export function viewerWords(name: string): string {
  const words = name
    .replace(/_+/gu, ' ')
    .replace(/(\p{Ll})([\p{Lu}\p{N}])/gu, '$1 $2')
    .replace(/(\p{N})(\p{L})/gu, '$1 $2')
    .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2')
    .trim()
    .split(/\s+/u)
    // Letters that stand for words keep their capitals: "HP".
    .map((w) => (/^\p{Lu}{2,}$/u.test(w) ? w : w.toLowerCase()))
    .join(' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export { shownProblem, type ShownProblem };

/** The words for a problem with what the viewer sees beside the variable `name`. */
export const shownProblemWords = (problem: ShownProblem, name: string): string =>
  word(`check.${problem}Shown`).replace('{word}', name);

/** Whether the viewer can be shown a variable: one of a scene's, or the film's. */
export function canShow(program: Program, variable: NodeId): boolean {
  const at = indexOf(program).get(variable);
  if (at?.node.kind !== 'field' || !fitsType(at.node)) return false;
  return (
    at.parent === null || typesOf(program).classOf({ kind: 'user', type: at.parent }) === 'Scene'
  );
}

const fitsType = (field: FieldDecl) =>
  field.initial !== null &&
  fitsFilm({ ...field, initial: startingValue(field.type, () => field.id) });

/**
 * Shows the viewer a scene variable or one of the film's, with `words` beside its value, or stops
 * showing it (`null`). `null` if it can't be shown, or the words won't do (`shownProblem`).
 */
export function showVariable(
  program: Program,
  variable: NodeId,
  words: string | null,
  label?: string,
): readonly EditOperation[] | null {
  const field = indexOf(program).get(variable)?.node;
  if (field?.kind !== 'field' || !canShow(program, variable)) return null;
  const next = words?.trim() ?? null;
  if (next !== null && shownProblem(next) !== null) return null;
  if (next === (field.shown ?? null)) return [];
  const key = next === null ? 'hidden' : field.shown === undefined ? 'shown' : 'reworded';
  const said = label ?? fill(word(`variable.${key}`), { name: field.name });
  return [{ kind: 'setShown', node: variable, words: next, label: said }];
}
