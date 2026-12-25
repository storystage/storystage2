/**
 * The AI mark on a block the Prompter added (`14-editors.md` section 3i.10), as Tiles has it: the
 * Prompter always wears it, and nothing else may. A label field, so its word is part of the
 * block's name and a screen reader hears it too. It holds no value and isn't saved, so the program
 * never sees it. It comes first in the row, as a long block's end can be out of sight.
 */
import * as Blockly from 'blockly/core';
import blockWords from './strings/en-GB.json' with { type: 'json' };

/** The input it sits in, before the block's own. */
export const AI_MARK_INPUT = 'SS_AI_MARK';

class AiMark extends Blockly.FieldLabel {
  override initView() {
    this.createBorderRect_();
    super.initView();
    this.fieldGroup_?.classList.add('ss-ai-mark');
  }
}

/** Puts the mark on `block`, or takes it off. */
export function markAi(block: Blockly.Block, on: boolean): void {
  const has = block.getInput(AI_MARK_INPUT) !== null;
  if (on === has) return;
  if (!on) {
    block.removeInput(AI_MARK_INPUT);
    return;
  }
  block.appendDummyInput(AI_MARK_INPUT).appendField(new AiMark(blockWords['block.aiMark']));
  block.moveNumberedInputBefore(block.inputList.length - 1, 0);
}
