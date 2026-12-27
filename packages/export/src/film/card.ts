/**
 * Where the title card's words go (the owner, 27 Dec: a long title ran off both sides). A title
 * is broken over lines between words; one with too many lines, or a word too wide, gets smaller
 * letters; and only one that's still too long at the smallest is broken inside a word or cut. The
 * same for the byline under it. Everything is sized by the picture's shorter side, so it fits
 * whatever the picture's size and shape.
 */
import { CAPTION_FONT, TITLE_FONT } from './fonts.ts';
import type { Canvas2D } from './overlay.ts';
import type { TitleCard } from './titles.ts';
import { breakWord, lettersOf, roomOf, wrapWords } from './wrap.ts';

/** The most letters on a line of a title at its full size. Smaller letters have room for more. */
export const TITLE_LINE_CHARS = 32;
/** The most letters on a line of a byline at its full size. */
export const BYLINE_LINE_CHARS = 60;

/** A size of letters, as a share of the picture's shorter side, and the most lines of it. */
interface Step {
  readonly size: number;
  readonly lines: number;
}
interface Style {
  readonly font: (px: number) => string;
  /** From one line to the next, in letters' heights. */
  readonly leading: number;
  readonly chars: number;
  /** Largest first. */
  readonly steps: readonly [Step, ...Step[]];
}

const TITLE: Style = {
  font: (px) => `800 ${px}px ${TITLE_FONT}`,
  leading: 1.15,
  chars: TITLE_LINE_CHARS,
  steps: [
    { size: 0.09, lines: 4 },
    { size: 0.075, lines: 4 },
    { size: 0.062, lines: 5 },
    { size: 0.052, lines: 6 },
  ],
};
const BYLINE: Style = {
  font: (px) => `${px}px ${CAPTION_FONT}`,
  leading: 1.3,
  chars: BYLINE_LINE_CHARS,
  steps: [
    { size: 0.045, lines: 2 },
    { size: 0.038, lines: 3 },
    { size: 0.032, lines: 3 },
  ],
};

/** The most of the picture's width a line takes. */
const ACROSS = 0.86;
/** Between the title and the byline, as a share of the picture's shorter side. */
const GAP = 0.049;

/** Enough of a title to fill the card and be cut, however long the rest of it is. */
const MOST_READ = 2000;

/** One line of the card: its middle, and the most width it may take. */
export interface CardLine {
  readonly text: string;
  readonly font: string;
  readonly x: number;
  readonly y: number;
  readonly maxWidth: number;
  /** The whole title's or byline's words, which say which way the line is read. */
  readonly of: string;
}

interface Block {
  readonly lines: readonly string[];
  readonly font: string;
  readonly lineHeight: number;
  readonly of: string;
}

type Measure = Pick<Canvas2D, 'font' | 'measureText'>;

function block(ctx: Measure, written: string, style: Style, side: number, most: number): Block {
  const text = written.replace(/\s+/g, ' ').trim().slice(0, MOST_READ);
  const words = text.split(' ');
  const at = (step: Step) => {
    const px = Math.round(side * step.size);
    const font = style.font(px);
    const chars = Math.floor((style.chars * style.steps[0].size) / step.size);
    const widthOf = (line: string) => {
      ctx.font = font;
      return ctx.measureText(line).width;
    };
    const fits = (line: string, width = most) => roomOf(line) <= chars && widthOf(line) <= width;
    /** The words over lines, a word broken only where it's wider than a whole line. */
    const wrap = (width: number) => {
      const pieces = words.flatMap((word) => breakWord(word, (p) => fits(p, width)));
      return wrapWords(pieces.join(' '), (l) => fits(l, width)).map((l) => l.line);
    };
    /** As few lines as it takes, evened out: the narrowest that needs no more. */
    const even = () => {
      let best = wrap(most);
      const count = best.length;
      // No narrower than its widest word, so evening out never breaks one.
      let low = Math.max(0, ...words.filter((word) => fits(word)).map(widthOf));
      let high = most;
      while (count > 1 && high - low > 1) {
        const middle = (low + high) / 2;
        const narrower = wrap(middle);
        if (narrower.length > count) low = middle;
        else {
          best = narrower;
          high = middle;
        }
      }
      return best;
    };
    const made = (lines: readonly string[]): Block => ({
      lines,
      font,
      lineHeight: px * style.leading,
      of: text,
    });
    return { fits, wrap, even, made };
  };

  for (const step of style.steps) {
    const { fits, even, made } = at(step);
    if (!words.every((word) => fits(word))) continue;
    const lines = even();
    if (lines.length <= step.lines) return made(lines);
  }

  // Too long even at the smallest: any word wider than a line is broken, then what's over is cut.
  const last = style.steps.at(-1)!;
  const { fits, wrap, even, made } = at(last);
  const lines = wrap(most);
  if (lines.length <= last.lines) return made(even());
  const kept = lines.slice(0, last.lines);
  const end = lettersOf(kept.pop()!);
  while (end.length > 1 && !fits(`${end.join('').trimEnd()}…`)) end.pop();
  return made([...kept, `${end.join('').trimEnd()}…`]);
}

interface Size {
  readonly width: number;
  readonly height: number;
}
type Words = Pick<TitleCard, 'title' | 'byline'>;

const laid = new WeakMap<Words, { readonly size: Size; readonly lines: readonly CardLine[] }>();

/**
 * The title card's lines, top to bottom, for a picture of this size. Worked out once for a card:
 * the card's 4 seconds are over a hundred frames.
 */
export function layCard(ctx: Measure, card: Words, size: Size): readonly CardLine[] {
  const had = laid.get(card);
  if (had && had.size.width === size.width && had.size.height === size.height) return had.lines;
  const lines = lay(ctx, card, size);
  laid.set(card, { size: { width: size.width, height: size.height }, lines });
  return lines;
}

function lay(ctx: Measure, card: Words, { width, height }: Size): CardLine[] {
  const side = Math.min(width, height);
  const most = width * ACROSS;
  const blocks = [block(ctx, card.title, TITLE, side, most)];
  if (card.byline) blocks.push(block(ctx, card.byline, BYLINE, side, most));
  const tall = blocks.reduce((sum, b) => sum + b.lines.length * b.lineHeight, 0);
  // The title and the byline together are in the middle of the picture.
  let y = height / 2 - (tall + (blocks.length - 1) * GAP * side) / 2;
  return blocks.flatMap((b) => {
    const top = y;
    y += b.lines.length * b.lineHeight + GAP * side;
    return b.lines.map((text, i) => ({
      text,
      font: b.font,
      x: width / 2,
      y: top + (i + 0.5) * b.lineHeight,
      maxWidth: most,
      of: b.of,
    }));
  });
}
