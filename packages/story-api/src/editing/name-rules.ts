/** What every name a learner gives must keep to, and the names the whole film has taken. */
import type { NodeId, Program } from '@storystage/ast';

const NAME = /^\p{L}[\p{L}\p{N}_]*$/u;
const MAX_NAME = 60;

export type ParameterProblem = 'empty' | 'shape' | 'long' | 'taken';

/** What's wrong with how `name` is written, or `null`: nothing here looks for the same name. */
export function nameShapeProblem(name: string): Exclude<ParameterProblem, 'taken'> | null {
  if (name === '') return 'empty';
  if (name.length > MAX_NAME) return 'long';
  return NAME.test(name) ? null : 'shape';
}

/** Whether two names would look the same in a menu. */
export const sameName = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/**
 * Whether one of the film's variables has `name`, whatever its capitals. Every scene can read
 * them, so nothing else a menu offers may have the same one. `except`: one being renamed.
 */
export const isFilmVariableName = (program: Program, name: string, except?: NodeId): boolean =>
  (program.variables ?? []).some((v) => v.id !== except && sameName(v.name, name));
