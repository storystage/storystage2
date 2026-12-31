/**
 * A number block's box (`14-editors.md` section 2.3 item 8): a number typed there is checked
 * against the limit of the place it's in, as Tiles checks "Other number…". One that's outside it
 * shows Blockly's own mark for a value that won't do as it's typed; leaving the box puts the number
 * back and says why.
 *
 * Only what's typed is checked. A film can hold a number past its limit, and giving the box
 * Blockly's `min` and `max` would change it as the film opens.
 *
 * A box for words does the same, where the place has a limit: the words on a joystick's button.
 */
import * as Blockly from 'blockly/core';
import { indexProgram, type NodeId, type Program } from '@storystage/ast';
import { answerAt } from '@storystage/story-api/editing';

export interface NumberLimits {
  /** Why `typed`, a number or words, won't do in `block`, or null when it will. */
  readonly problem: (block: Blockly.Block, typed: number | string) => string | null;
  /** The box was left with something that won't do, so what was there before is back. */
  readonly refuse: (reason: string) => void;
}

const LIMITS = new WeakMap<Blockly.Workspace, NumberLimits>();

/** Gives `workspace`'s boxes the limits of the places they're in. */
export function limitsFor(workspace: Blockly.Workspace, limits: NumberLimits): void {
  LIMITS.set(workspace, limits);
}

/** Why `typed` won't do as the number or words `id`, said as Tiles says it, or null when it will. */
export function valueProblem(program: Program, id: NodeId, typed: number | string): string | null {
  const at = indexProgram(program).get(id);
  if (!at?.parent || !at.slot) return null;
  const place = {
    kind: 'value',
    node: at.parent,
    slot: at.slot,
    ...(typeof at.key === 'string' ? { param: at.key } : {}),
  } as const;
  const ask = typeof typed === 'number' ? 'number' : 'text';
  const said = answerAt(program, place, ask, String(typed), () => id);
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

export class WordsField extends Blockly.FieldTextInput {
  private refused: string | null = null;

  protected override doClassValidation_(value?: unknown): string | null {
    const typed = super.doClassValidation_(value);
    this.refused = null;
    const block = this.getSourceBlock();
    if (!block || !this.isBeingEdited_ || typed === null) return typed;
    if (typed === this.valueWhenEditorWasOpened_) return typed;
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
