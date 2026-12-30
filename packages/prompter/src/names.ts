/**
 * Names in braces (`docs/spec/04-prompter.md` section 6.13, part B): `{score}` in a step's value
 * is a scene's or the film's variable's value, looked up as the scene runs. It can stand alone, or
 * among words: "You took {guesses} guesses." Inside an event, what the event gives is there too, such as
 * `{number}` or `{model}` (part C). Braces around anything else stay as they're typed.
 */
import type { Expression, FieldDecl, NodeId, ParameterDecl, TypeDecl } from '@storystage/ast';
import { classOfType, isKindOf, type TypeName } from '@storystage/story-api';
import { isSceneVariable, variableValue } from '@storystage/story-api/editing';

/** What a scene's or the film's variable can hold (spec 14, section 2.7). */
export const VARIABLE_TYPES = ['WholeNumber', 'Number', 'Text', 'Boolean'] as const;
export type VariableType = (typeof VARIABLE_TYPES)[number];
export const isVariableType = (name: string): name is VariableType =>
  (VARIABLE_TYPES as readonly string[]).includes(name);
export const isNumeric = (type: VariableType): boolean =>
  type === 'WholeNumber' || type === 'Number';

/** The type of what a name in braces stands for, or undefined for nothing in scope. */
export type NameTypes = (name: string) => TypeName | undefined;

const ALONE = /^\{([^{}]+)\}$/;
const AMONG = /\{([^{}]+)\}/g;

/** The name a value stands for, as in `{score}`, or null for a plain value. */
export const bracedName = (value: string): string | null => ALONE.exec(value.trim())?.[1] ?? null;
export const inBraces = (name: string): string => `{${name}}`;

/** Whether a field holds one of the four, so not a list (27.9), which a plan can't use yet. */
const holdsOne = ({ type }: FieldDecl): boolean =>
  type.kind === 'story' && isVariableType(type.name);
/** A scene's variables: its fields with a starting value. */
export const variablesIn = (scene: TypeDecl): FieldDecl[] =>
  scene.fields.filter((f) => isSceneVariable(f) && holdsOne(f));
export const variableType = (field: FieldDecl): VariableType =>
  (field.type as { readonly name: VariableType }).name;

/** Words split at the names in them: each a piece of words, or a variable's name. */
export type Piece = { readonly words: string } | { readonly name: string };
export function piecesOf(words: string, isName: (name: string) => boolean): Piece[] {
  const pieces: Piece[] = [];
  let from = 0;
  for (const found of words.matchAll(AMONG)) {
    if (!isName(found[1]!)) continue;
    if (found.index > from) pieces.push({ words: words.slice(from, found.index) });
    pieces.push({ name: found[1]! });
    from = found.index + found[0].length;
  }
  if (from < words.length) pieces.push({ words: words.slice(from) });
  return pieces;
}

/** Whether any variable is looked up in these words. */
export const looksUp = (words: string, isName: (name: string) => boolean): boolean =>
  piecesOf(words, isName).some((p) => 'name' in p);

/** A variable a scene can read: one of its own, or the film's. */
export interface HeldVariable {
  readonly field: FieldDecl;
  readonly film: boolean;
}
/** Where names are looked up: the scene, the film's variables, and what an event gives. */
export interface NameScope {
  readonly type: TypeDecl;
  readonly film?: readonly FieldDecl[];
  readonly given?: readonly ParameterDecl[];
}
/** The variables a scene can read and set, the film's first. No two may have the same name. */
export const variablesOn = ({ type, film = [] }: NameScope): HeldVariable[] => [
  ...film.filter(holdsOne).map((field) => ({ field, film: true })),
  ...variablesIn(type).map((field) => ({ field, film: false })),
];

/** A variable read in a scene. */
export const readVariable = ({ field, film }: HeldVariable, mint: () => NodeId): Expression =>
  variableValue({ id: field.id, ...(film ? { film } : { field: true }) }, mint);

/** What names in braces can read at a place in the scene: its variables, and what an event gives. */
export interface Readable {
  readonly type: TypeName;
  readonly read: (mint: () => NodeId) => Expression;
}
export function readableIn(scope: NameScope): ReadonlyMap<string, Readable> {
  const names = new Map<string, Readable>();
  for (const v of variablesOn(scope))
    names.set(v.field.name, {
      type: variableType(v.field),
      read: (mint) => readVariable(v, mint),
    });
  for (const p of scope.given ?? [])
    names.set(p.name, {
      type: (p.type as { readonly name: TypeName }).name,
      read: (mint) => ({ id: mint(), kind: 'variableRef', variable: p.id }),
    });
  return names;
}

/** Whether a value can be said among words: a number, words, or true or false. */
export const canBeSaid = (type: TypeName | undefined): boolean =>
  type !== undefined && isVariableType(type);

/** Words with their names looked up, joined in order; plain words when there are none. */
export function wordsWith(
  words: string,
  names: ReadonlyMap<string, Readable>,
  mint: () => NodeId,
): Expression {
  const plain = (value: string): Expression => ({ id: mint(), kind: 'text', value });
  const parts = piecesOf(words, (name) => canBeSaid(names.get(name)?.type)).map((p) =>
    'name' in p ? names.get(p.name)!.read(mint) : plain(p.words),
  );
  if (parts.length === 0) return plain('');
  // A join is always words, so one that starts with a number is given empty words before it.
  const first = parts[0]!;
  const start = first.kind === 'text' ? first : null;
  if (start && parts.length === 1) return start;
  return (start ? parts.slice(1) : parts).reduce<Expression>(
    (left, right) => ({ id: mint(), kind: 'join', left, right }),
    start ?? plain(''),
  );
}

/** Whether what a name stands for can go where a type is wanted, as the program check has it. */
export const canStandFor = (type: TypeName, wanted: TypeName): boolean =>
  type === wanted ||
  (type === 'WholeNumber' && wanted === 'Number') ||
  (wanted === 'Text' && canBeSaid(type)) ||
  isKind(classOfType(type), classOfType(wanted));
const isKind = (cls: ReturnType<typeof classOfType>, wanted: ReturnType<typeof classOfType>) =>
  cls !== null && wanted !== null && isKindOf(cls, wanted);
