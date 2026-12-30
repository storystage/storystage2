/**
 * The film's own variables (`docs/spec/01-ast.md`, section 1.1; spec 22, section 2): what they can
 * hold, and what each begins with. Any scene reads and sets them, and they last from one scene to
 * the next.
 */
import type { NodeId } from './ids.ts';
import type { Expression, FieldDecl, Program, TypeRef } from './nodes.ts';

/** What a film variable holds. Not an object, which belongs to a scene, nor a list. */
export type FilmValue = number | string | boolean;

/** Each type a film variable can have, with the kinds of value it can start with. */
const STARTS: Readonly<Record<string, readonly Expression['kind'][]>> = {
  Number: ['number', 'wholeNumber'],
  WholeNumber: ['wholeNumber'],
  Text: ['text'],
  Boolean: ['boolean'],
};

export const FILM_VARIABLE_TYPES: readonly string[] = Object.keys(STARTS);

export const isFilmVariableType = (type: TypeRef): boolean =>
  type.kind === 'story' && Object.hasOwn(STARTS, type.name);

/**
 * Whether a field can be one of the film's variables: a type it can hold, and one written value of
 * that type to begin with. A sum or a random value can't be: the start is known without running
 * anything, for the check, a game's progress and a rehearsal of one scene.
 */
export const fitsFilm = ({ type, initial }: FieldDecl): boolean =>
  type.kind === 'story' &&
  Object.hasOwn(STARTS, type.name) &&
  initial !== null &&
  STARTS[type.name]!.includes(initial.kind);

/** What the film's variables hold at a moment, by their ids. */
export type FilmValues = Readonly<Record<NodeId, FilmValue>>;

/** Whether something can be kept in a film variable at all: not NaN or endless, which JSON loses. */
export const isFilmValue = (value: unknown): value is FilmValue =>
  typeof value === 'number' ? Number.isFinite(value) : ['string', 'boolean'].includes(typeof value);

/**
 * What each of the film's variables holds as a scene begins: what `held` says, where that's the
 * variable's kind of value, or else its start value. So something held for a variable that has since
 * gone, or changed its type, does nothing, and nor does a part of one for a whole number.
 */
export function filmValues(program: Program, held: Readonly<Record<string, unknown>> = {}) {
  const values: Record<NodeId, FilmValue> = {};
  for (const { id, type, initial } of program.variables ?? []) {
    if (!initial || !('value' in initial) || !isFilmValue(initial.value)) continue;
    const now = Object.hasOwn(held, id) ? held[id] : undefined;
    const whole = type.kind === 'story' && type.name === 'WholeNumber';
    const fits =
      isFilmValue(now) && typeof now === typeof initial.value && (!whole || Number.isInteger(now));
    values[id] = fits ? now : initial.value;
  }
  return values as FilmValues;
}
