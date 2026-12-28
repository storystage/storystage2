/**
 * Names in braces (`docs/spec/04-prompter.md` section 6.13, part B): `{score}` in a step's value
 * is the scene variable's value, looked up as the scene runs. It can stand alone, or among words:
 * "You took {guesses} guesses." Braces around anything that isn't a variable stay as they're typed.
 */
import type { Expression, FieldDecl, NodeId, TypeDecl } from '@storystage/ast';
import { isSceneVariable } from '@storystage/story-api/editing';

/** What a scene variable can hold (spec 14, section 2.7). */
export const VARIABLE_TYPES = ['WholeNumber', 'Number', 'Text', 'Boolean'] as const;
export type VariableType = (typeof VARIABLE_TYPES)[number];
export const isVariableType = (name: string): name is VariableType =>
  (VARIABLE_TYPES as readonly string[]).includes(name);
export const isNumeric = (type: VariableType): boolean =>
  type === 'WholeNumber' || type === 'Number';

/** The type of the variable a name in braces stands for, or undefined for no such variable. */
export type NameTypes = (name: string) => VariableType | undefined;

const ALONE = /^\{([^{}]+)\}$/;
const AMONG = /\{([^{}]+)\}/g;

/** The name a value stands for, as in `{score}`, or null for a plain value. */
export const bracedName = (value: string): string | null => ALONE.exec(value.trim())?.[1] ?? null;
export const inBraces = (name: string): string => `{${name}}`;

/** A scene's variables: its fields with a starting value. */
export const variablesIn = (scene: TypeDecl): FieldDecl[] => scene.fields.filter(isSceneVariable);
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

/** A variable read in the scene that has it. */
export function readVariable(field: FieldDecl, mint: () => NodeId): Expression {
  return { id: mint(), kind: 'fieldRef', target: { id: mint(), kind: 'this' }, field: field.id };
}

/** Words with their variables looked up, joined in order; plain words when there are none. */
export function wordsWith(words: string, scene: TypeDecl, mint: () => NodeId): Expression {
  const fields = new Map(variablesIn(scene).map((f) => [f.name, f] as const));
  const plain = (value: string): Expression => ({ id: mint(), kind: 'text', value });
  const parts = piecesOf(words, (name) => fields.has(name)).map((p) =>
    'name' in p ? readVariable(fields.get(p.name)!, mint) : plain(p.words),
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

/** Whether a variable of one type can stand where another is wanted, as the program check has it. */
export const canStandFor = (type: VariableType, wanted: VariableType): boolean =>
  type === wanted || (type === 'WholeNumber' && wanted === 'Number') || wanted === 'Text';
