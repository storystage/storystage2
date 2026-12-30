/** What a scene variable or one item of a list starts as, as it's typed in the dialog. */
import type { Expression, NodeId, TypeRef } from '@storystage/ast';
import { words } from '../strings.ts';
import { GIVES, type Gives } from './newMethodEdits.ts';

/** The kind a type is, when it's one that a scene variable or a list's items can be. */
export const typeName = (type: TypeRef): Gives | null =>
  type.kind === 'story' && (GIVES as readonly string[]).includes(type.name)
    ? (type.name as Gives)
    : null;

/** What a starting value is typed as: "0", "2.5", the words, or "true". */
export function startText(value: Expression | null): string {
  if (!value) return '';
  switch (value.kind) {
    case 'number':
    case 'wholeNumber':
      return String(value.value);
    case 'text':
      return value.value;
    case 'boolean':
      return value.value ? 'true' : 'false';
    default:
      return '';
  }
}

/** The start box's first value for a type: 0, no words, or false (S6's `startingValue`). */
export const FIRST_START: Record<Gives, string> = {
  Number: '0',
  WholeNumber: '0',
  Text: '',
  Boolean: 'false',
};

/** The starting value as typed, or why it won't do. */
export function startValue(
  type: Gives,
  typed: string,
  mint: () => NodeId,
): { value: Expression } | { problem: string } {
  const id = mint();
  const t = typed.trim();
  // A number too long to keep exactly is refused in the same words: past a safe whole number, or
  // so long it reads as Infinity, which the program can't hold (S6's review of #916).
  switch (type) {
    case 'WholeNumber':
      return /^-?\d+$/.test(t) && Number.isSafeInteger(Number(t))
        ? { value: { id, kind: 'wholeNumber', value: Number(t) } }
        : { problem: words.t('production.sceneVariable.wholeOnly') };
    case 'Number':
      // One very big or very small, as an import may have, is shown as "1e-7".
      return /^-?(\d+(\.\d*)?|\.\d+)(e[-+]?\d+)?$/.test(t) && Number.isFinite(Number(t))
        ? { value: { id, kind: 'number', value: Number(t) } }
        : { problem: words.t('production.sceneVariable.numberOnly') };
    case 'Text':
      return { value: { id, kind: 'text', value: typed } };
    case 'Boolean':
      return { value: { id, kind: 'boolean', value: t === 'true' } };
  }
}
