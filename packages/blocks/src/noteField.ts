/**
 * A note's words (`14-editors.md` section 3i.5): all of them, on as many lines as they need, as
 * Tiles shows them. Blockly's own text field draws one line and cuts it at 50 characters, so a
 * note the Prompter wrote couldn't be read to its end (the owner's find, 25 Dec 2026). A subclass
 * through Blockly's public and protected hooks only (3i.12).
 */
import * as Blockly from 'blockly/core';

/** A note's lines are this wide at most, and never narrower than the second, in block units. */
const WIDEST = 360;
const NARROWEST = 80;
/** What's left of a note's box in the workspace: the method's edge, the notch and the AI mark. */
const BESIDE = 130;
/** Between one line and the next, more than the letters' own height. */
const LEADING = 5;

/**
 * `text` in lines no wider than `room`, broken at spaces, which stay at the ends of their lines. A
 * word wider than a line is broken too, so nothing is ever cut. Its own line breaks are kept.
 */
export function linesOf(text: string, room: number, widthOf: (words: string) => number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = '';
    for (const word of paragraph.match(/\s*\S+\s?|\s+/g) ?? ['']) {
      if (line !== '' && widthOf((line + word).trimEnd()) > room) {
        lines.push(line);
        line = '';
      }
      line += word;
      while (widthOf(line.trimEnd()) > room && [...line].length > 1) {
        const letters = [...line];
        // The most letters that fit, at least one, by halving: a very long word is quick too.
        let fits = 1;
        let over = letters.length;
        while (over - fits > 1) {
          const n = (fits + over) >> 1;
          if (widthOf(letters.slice(0, n).join('')) > room) over = n;
          else fits = n;
        }
        lines.push(letters.slice(0, fits).join(''));
        line = letters.slice(fits).join('');
      }
    }
    lines.push(line);
  }
  return lines;
}

let pen: CanvasRenderingContext2D | null = null;

/**
 * Measures words in a font, as Blockly's `getFastTextWidth` does, on a canvas that's never in the
 * page. Blockly's is, so each time its font is set the browser first settles every change made to
 * the page: a note is measured many times over, and that was a third of the time a long method took
 * to open (S2, 31 Dec 2026).
 */
function measuring(font: string): (words: string) => number {
  pen ??= document.createElement('canvas').getContext('2d');
  const on = pen;
  if (!on) return () => 0;
  on.font = font;
  return (words) => Math.ceil(on.measureText(words).width);
}

export class NoteField extends Blockly.FieldTextInput {
  /** What's drawn, and how wide it came out: only drawn again when the words or the room change. */
  private drawn: { key: string; lines: number; width: number } | null = null;

  /** The words are drawn a line at a time, below, not as Blockly's one line. */
  protected override getDisplayText_() {
    return '';
  }

  /** How wide a line can be, so that a note fits a narrow workspace. */
  private room(): number {
    const ws = this.getSourceBlock()?.workspace;
    if (!(ws instanceof Blockly.WorkspaceSvg)) return WIDEST;
    const seen = ws.getMetricsManager().getViewMetrics(true).width;
    return seen > 0 ? Math.min(WIDEST, Math.max(NARROWEST, seen - BESIDE)) : WIDEST;
  }

  private lineHeight() {
    return this.getConstants()!.FIELD_TEXT_HEIGHT + LEADING;
  }

  protected override updateSize_() {
    const constants = this.getConstants();
    const words = this.textElement_;
    if (!constants || !words || !this.textContent_) return;
    const room = this.room();
    const key = `${room} ${this.getText()}`;
    const padding = {
      x: constants.FIELD_BORDER_RECT_X_PADDING,
      y: constants.FIELD_BORDER_RECT_Y_PADDING,
    };
    if (this.drawn?.key !== key) {
      const { FIELD_TEXT_FONTSIZE, FIELD_TEXT_FONTWEIGHT, FIELD_TEXT_FONTFAMILY } = constants;
      const widthOf = measuring(
        `${FIELD_TEXT_FONTWEIGHT} ${FIELD_TEXT_FONTSIZE}pt ${FIELD_TEXT_FONTFAMILY}`,
      );
      const lines = linesOf(this.getText(), room, widthOf);
      const width = Math.max(...lines.map((l) => widthOf(l.trimEnd())));
      words.replaceChildren(
        this.textContent_,
        ...lines.map((line, i) => {
          const span = document.createElementNS(Blockly.utils.dom.SVG_NS, 'tspan');
          span.setAttribute('x', String(padding.x));
          span.setAttribute('y', String(padding.y + this.lineHeight() * (i + 0.5)));
          span.setAttribute('dominant-baseline', 'central');
          // Spaces are kept as typed, as Blockly's own field keeps them.
          span.textContent = line.replace(/\s/g, Blockly.Field.NBSP);
          return span;
        }),
      );
      this.drawn = { key, lines: lines.length, width };
    }
    this.size_ = new Blockly.utils.Size(
      this.drawn.width + padding.x * 2,
      Math.max(
        constants.FIELD_BORDER_RECT_HEIGHT,
        this.drawn.lines * this.lineHeight() + padding.y * 2,
      ),
    );
    this.positionBorderRect_();
  }

  /** Typed into a box of the same lines, in place of Blockly's one-line one. */
  protected override widgetCreate_() {
    const one = super.widgetCreate_();
    this.unbindInputEvents_();
    const box = document.createElement('textarea');
    for (const { name, value } of [...one.attributes]) box.setAttribute(name, value);
    box.classList.add('ss-note-input');
    box.rows = 1;
    const constants = this.getConstants()!;
    const scale = this.getSourceBlock() instanceof Blockly.BlockSvg ? this.scaleOf() : 1;
    // The room round the words. At the sides it's a border, as Blockly clears any padding there.
    box.style.paddingBlock = `${constants.FIELD_BORDER_RECT_Y_PADDING * scale}px`;
    box.style.borderWidth = `0 ${constants.FIELD_BORDER_RECT_X_PADDING * scale - 1}px`;
    box.style.lineHeight = `${this.lineHeight() * scale}px`;
    box.value = box.defaultValue = this.getText();
    one.replaceWith(box);
    this.bindInputEvents_(box);
    return box;
  }

  private scaleOf() {
    return (this.getSourceBlock() as Blockly.BlockSvg).workspace.getAbsoluteScale();
  }

  /** Enter finishes, as in every other box here, and never adds a line on its way out. */
  protected override onHtmlInputKeyDown_(e: KeyboardEvent) {
    if (e.key === 'Enter') e.preventDefault();
    super.onHtmlInputKeyDown_(e);
  }

  /** Draws again if the room for a line has changed, as when the window or a panel does. */
  refit() {
    if (this.drawn && !this.drawn.key.startsWith(`${this.room()} `)) this.forceRerender();
  }
}
