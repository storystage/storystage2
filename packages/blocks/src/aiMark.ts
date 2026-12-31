/**
 * The AI badge on a block (`14-editors.md` section 3j), first in its row, as a long block's end can
 * be out of sight. One badge for two marks: solid while the block is what the Prompter has just
 * built (section 3i.10), and outlined in the block's own text colour from then on, for the mark
 * that's saved with the film. A small pencil follows "AI" once somebody has changed the block.
 *
 * A label field, so it isn't a button or a tab stop. It holds no value and isn't saved.
 */
import { AI_PENCIL, type AiWords } from '@storystage/story-api/editing';
import * as Blockly from 'blockly/core';
import blockWords from './strings/en-GB.json' with { type: 'json' };

/** The input it sits in, before the block's own. */
export const AI_MARK_INPUT = 'SS_AI_MARK';

/** Between "AI" and the pencil. */
const GAP = 4;

export interface AiLook {
  /** The Prompter has just built it. */
  readonly fresh: boolean;
  /** The mark saved with the film, in the shared words, if it has one. */
  readonly saved: AiWords | null;
}

class AiMark extends Blockly.FieldLabel {
  private look: AiLook;
  private pencil: SVGPathElement | null = null;

  constructor(look: AiLook) {
    super(blockWords['block.aiMark']);
    this.look = look;
    this.setTooltip(look.saved?.words ?? null);
  }

  show(look: AiLook) {
    this.look = look;
    this.setTooltip(look.saved?.words ?? null);
    if (!this.fieldGroup_) return;
    this.dress();
    this.forceRerender();
  }

  override initView() {
    this.createBorderRect_();
    super.initView();
    this.fieldGroup_?.classList.add('ss-ai-mark');
    this.dress();
  }

  /** Its classes, and the pencil if it has one. */
  private dress() {
    this.fieldGroup_?.classList.toggle('ss-ai-saved', !this.look.fresh);
    if (this.look.saved?.pencil && !this.pencil && this.fieldGroup_)
      this.pencil = Blockly.utils.dom.createSvgElement(
        Blockly.utils.Svg.PATH,
        { class: 'ss-ai-pencil', d: AI_PENCIL.path, 'aria-hidden': 'true' },
        this.fieldGroup_,
      );
    if (!this.look.saved?.pencil && this.pencil) {
      this.pencil.remove();
      this.pencil = null;
    }
  }

  protected override updateSize_(margin?: number) {
    super.updateSize_(margin);
    if (!this.pencil) return;
    const { width, height } = this.size_;
    const constants = this.getConstants()!;
    const side = constants.FIELD_TEXT_HEIGHT;
    const x = width - constants.FIELD_BORDER_RECT_X_PADDING + GAP;
    // Its drawing is 16 by 16.
    this.pencil.setAttribute(
      'transform',
      `translate(${x}, ${(height - side) / 2}) scale(${side / 16})`,
    );
    this.size_ = new Blockly.utils.Size(width + GAP + side, height);
    this.positionBorderRect_();
  }

  /** The saved mark is heard after the block's kind (`markAi`), not first on every block. */
  override computeAriaLabel(includeTypeInfo?: boolean): string {
    return this.look.saved ? '' : super.computeAriaLabel(includeTypeInfo);
  }
}

/** What each block's kind was called before the mark's words went after it. */
const kinds = new WeakMap<Blockly.Block, string>();

/** Puts the badge on `block`, changes it, or takes it off. */
export function markAi(block: Blockly.Block, look: AiLook): void {
  const has = block.getInput(AI_MARK_INPUT);
  if (!has && !look.fresh && !look.saved) return;
  const kind = kinds.get(block) ?? block.getAriaRoleDescription();
  kinds.set(block, kind);
  const heard = look.saved ? `${kind}, ${look.saved.words}` : kind;
  block.setAriaRoleDescriptionProvider(() => heard);
  // Blockly writes it the next time the block has focus; a screen reader can be reading already.
  if (block instanceof Blockly.BlockSvg)
    Blockly.utils.aria.setState(
      block.getFocusableElement(),
      Blockly.utils.aria.State.ROLEDESCRIPTION,
      heard,
    );
  if (!look.fresh && !look.saved) {
    block.removeInput(AI_MARK_INPUT);
    return;
  }
  const mark = has?.fieldRow[0];
  if (mark instanceof AiMark) return mark.show(look);
  block.appendDummyInput(AI_MARK_INPUT).appendField(new AiMark(look));
  block.moveNumberedInputBefore(block.inputList.length - 1, 0);
}
