/**
 * Maths and tests, as Alice's menus offer them (the owner's choice of 2 Dec 2026; workplan 7.18;
 * spec 14, 2.3 item 6): each with empty sides, which an editor then asks for (`emptySlots`). The
 * value menus (`cascadeFor`) and the Questions tab (`palette`) both offer these, in these words.
 */
import { ARITHMETIC_OPS, COMPARE_OPS, LOGIC_OPS } from '@storystage/ast';
import type { Expression, NodeId } from '@storystage/ast';
import { fill, word } from './words.ts';

export interface OperatorChoice {
  readonly words: string;
  readonly value: Expression;
}

export interface OperatorGroup {
  /** The key of its words, `cascade.<key>` or `category.<key>`. */
  readonly key: string;
  readonly words: string;
  readonly choices: readonly OperatorChoice[];
}

const SIDES = { left: '???', right: '???' };

const blank = (mint: () => NodeId): Expression => ({ id: mint(), kind: 'none' });

function operator(
  kind: 'arithmetic' | 'compare' | 'logic',
  op: string,
  mint: () => NodeId,
): OperatorChoice {
  return {
    words: fill(word(`words.${op}`), SIDES),
    value: { id: mint(), kind, op, left: blank(mint), right: blank(mint) } as Expression,
  };
}

/** + − × ÷ remainder; no ÷ for a whole number, so it stays whole. */
export function mathsGroup(mint: () => NodeId, whole = false): OperatorGroup {
  return {
    key: 'maths',
    words: word('cascade.maths'),
    choices: ARITHMETIC_OPS.filter((op) => !whole || op !== 'divide').map((op) =>
      operator('arithmetic', op, mint),
    ),
  };
}

/** =, "=, ignoring capitals", ≠ < ≤ > ≥, then and, or, not. */
export function testGroups(mint: () => NodeId): readonly OperatorGroup[] {
  return [
    {
      key: 'compare',
      words: word('cascade.compare'),
      choices: COMPARE_OPS.map((op) => operator('compare', op, mint)),
    },
    {
      key: 'logic',
      words: word('cascade.logic'),
      choices: [
        ...LOGIC_OPS.map((op) => operator('logic', op, mint)),
        {
          words: fill(word('words.not'), { value: '???' }),
          value: { id: mint(), kind: 'not', value: blank(mint) },
        },
      ],
    },
  ];
}

/** "??? joined to ???". */
export function joinChoice(mint: () => NodeId): OperatorChoice {
  return {
    words: fill(word('words.join'), SIDES),
    value: { id: mint(), kind: 'join', left: blank(mint), right: blank(mint) },
  };
}

/**
 * The key an editor gives one of these in its palette, as `story:move` names a block:
 * `value:add`, `value:equal`, `value:and`, `value:not`, `value:join`.
 */
export function operatorKey(value: Expression): string {
  return `value:${'op' in value ? value.op : value.kind}`;
}
