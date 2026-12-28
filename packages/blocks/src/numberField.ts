/**
 * A number block's box (`14-editors.md` section 2.3 item 8): a number typed there is checked
 * against the limit of the place it's in, as Tiles checks "Other number…". One that's outside it
 * shows Blockly's own mark for a value that won't do as it's typed; leaving the box puts the number
 * back and says why.
 *
 * Only what's typed is checked. A film can hold a number past its limit, and giving the box
 * Blockly's `min` and `max` would change it as the film opens.
 */
import * as Blockly from 'blockly/core';
import { indexProgram, type NodeId, type Program } from '@storystage/ast';
import { answer, rangeAt } from '@storystage/story-api/editing';

export interface NumberLimits {
  /** Why the number `typed` won't do in `block`, or null when it will. */
  readonly problem: (block: Blockly.Block, typed: number) => string | null;
  /** The box was left with a number that won't do, so the one before it is back. */
  readonly refuse: (reason: string) => void;
}

const LIMITS = new WeakMap<Blockly.Workspace, NumberLimits>();

/** Gives `workspace`'s number blocks the limits of the places they're in. */
export function limitsFor(workspace: Blockly.Workspace, limits: NumberLimits): void {
  LIMITS.set(workspace, limits);
}

/** Why `typed` won't do as the number `id`, in the shared words, or null when it will. */
export function numberProblem(program: Program, id: NodeId, typed: number): string | null {
  const at = indexProgram(program).get(id);
  if (!at?.parent || !at.slot) return null;
  const range = rangeAt(program, {
    kind: 'value',
    node: at.parent,
    slot: at.slot,
    ...(typeof at.key === 'string' ? { param: at.key } : {}),
  });
  const said = answer('number', String(typed), () => id, range);
  return said.ok ? null : said.reason;
}

export class NumberField extends Blockly.FieldNumber {
  private refused: string | null = null;

  protected override doClassValidation_(value?: unknown): number | null {
    const typed = super.doClassValidation_(value);
    this.refused = null;
    const block = this.getSourceBlock();
    // The number that was there when the box opened stays allowed, so Escape can put it back.
    if (!block || !this.isBeingEdited_ || typed === null) return typed;
    if (typed === Number(this.valueWhenEditorWasOpened_)) return typed;
    this.refused = LIMITS.get(block.workspace)?.problem(block, typed) ?? null;
    return this.refused === null ? typed : null;
  }

  override onFinishEditing_(value: unknown) {
    super.onFinishEditing_(value);
    const { refused } = this;
    this.refused = null;
    const block = this.getSourceBlock();
    if (refused !== null && block) LIMITS.get(block.workspace)?.refuse(refused);
  }
}
