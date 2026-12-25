/**
 * WP11.3 and 11.4: what each frame of an exported film shows, and drawing the parts that aren't
 * the stage's: the title card, the captions on the picture and the credits roll (spec 08,
 * sections 4 to 7). `partAt` is pure; `drawPart` draws on any 2D canvas context, so it's tested
 * with a recorder.
 */
import { micros, type Micros } from '@storystage/story-api';
import { captionsAt, type Caption, type CaptionText } from './captions.ts';
import type { CreditBlock } from './credits.ts';
import type { TitleCard } from './titles.ts';

/** About 3 seconds a screenful (spec 08, section 7). */
export const CREDIT_SCREEN_SECONDS = 3;
/** Rows of the credits on one screen, at any resolution. */
export const CREDIT_ROWS_PER_SCREEN = 12;
/**
 * The most characters in a credit row: a longer line wraps between words onto more rows. At the
 * roll's size, 4% of the picture's height, about 70 letters fill 90% of a 16:9 picture's width,
 * at any resolution; 60 leaves room for wide ones, and drawing squeezes any row that's still too
 * wide (S1, 3 Dec: Sketchfab credits ran off both edges).
 */
export const CREDIT_LINE_CHARS = 60;
/** The title card fades in from black and out into the film over this long. */
export const TITLE_FADE = micros(0.5);

export interface FilmPlan {
  readonly title: TitleCard | null;
  readonly filmStart: Micros;
  readonly filmLength: Micros;
  readonly creditsStart: Micros;
  readonly creditsLength: Micros;
  readonly credits: readonly CreditBlock[];
  /** On the exported film's clock, title card included. */
  readonly captions: readonly Caption[];
  readonly captionsOnPicture: boolean;
  readonly total: Micros;
}

export type FramePart =
  | { readonly kind: 'title'; readonly card: TitleCard; readonly opacity: number }
  /** The stage's picture at film time `at`, with these captions over it. */
  | { readonly kind: 'film'; readonly at: Micros; readonly captions: readonly CaptionText[] }
  /** `progress` from 0, the first line below the picture, to 1, the last above it. */
  | {
      readonly kind: 'credits';
      readonly blocks: readonly CreditBlock[];
      readonly progress: number;
    };

type Row =
  | { readonly kind: 'heading' | 'line' | 'licence'; readonly text: string }
  | { readonly kind: 'gap' };

/**
 * `text` in lines, broken between words, each as long as `fits` allows, with where each starts
 * in `text`; a word too long for a line alone is a line of its own.
 */
function wrapWords(
  text: string,
  fits: (line: string, start: number) => boolean,
): { line: string; start: number }[] {
  const lines: { line: string; start: number }[] = [];
  let line = '';
  let start = 0;
  let at = 0;
  for (const word of text.split(' ')) {
    const here = at;
    at += word.length + 1;
    if (word === '') continue;
    if (line === '') {
      line = word;
      start = here;
      continue;
    }
    const longer = `${line} ${word}`;
    if (fits(longer, start)) line = longer;
    else {
      lines.push({ line, start });
      line = word;
      start = here;
    }
  }
  if (line !== '') lines.push({ line, start });
  return lines;
}

/** A caption's words, and where a thought's own words start: what the picture shows of it. */
const shown = (c: Caption): CaptionText =>
  c.thoughtFrom === undefined ? { text: c.text } : { text: c.text, thoughtFrom: c.thoughtFrom };

/** A licence's address as the roll shows it, under its line. */
export const licenceAddress = (licence: { readonly url: string }): string =>
  licence.url.replace(/^https?:\/\//, '').replace(/\/$/, '');

/** The credits as rows, top to bottom. */
function rows(blocks: readonly CreditBlock[]): Row[] {
  const out: Row[] = [];
  blocks.forEach((block, i) => {
    if (i > 0) out.push({ kind: 'gap' });
    if (block.heading !== null) out.push({ kind: 'heading', text: block.heading });
    for (const line of block.lines) {
      const text = line.imported ? `${line.text} · Imported` : line.text;
      for (const { line: part } of wrapWords(text, (t) => t.length <= CREDIT_LINE_CHARS))
        out.push({ kind: 'line', text: part });
      if (line.licence)
        out.push({
          kind: 'licence',
          text: licenceAddress(line.licence),
        });
    }
  });
  return out;
}

/** How long the roll takes: its rows at 3 seconds a screenful, and a screen to clear. */
export function creditsLength(blocks: readonly CreditBlock[]): Micros {
  const screens = rows(blocks).length / CREDIT_ROWS_PER_SCREEN + 1;
  return micros(screens * CREDIT_SCREEN_SECONDS);
}

export function filmPlan(options: {
  readonly title: TitleCard | null;
  readonly filmLength: Micros;
  readonly credits: readonly CreditBlock[];
  /**
   * On the exported film's clock, title card included, as the caption files have them
   * (`captionsFor(lines, script, { offset: title.duration })`).
   */
  readonly captions: readonly Caption[];
  readonly captionsOnPicture?: boolean;
}): FilmPlan {
  const filmStart = options.title?.duration ?? 0;
  const creditsStart = filmStart + options.filmLength;
  const length = creditsLength(options.credits);
  return {
    title: options.title,
    filmStart,
    filmLength: options.filmLength,
    creditsStart,
    creditsLength: length,
    credits: options.credits,
    captions: options.captions,
    captionsOnPicture: options.captionsOnPicture ?? true,
    total: creditsStart + length,
  };
}

/** What the exported film shows at time `t`. */
export function partAt(plan: FilmPlan, t: Micros): FramePart {
  if (plan.title && t < plan.filmStart) {
    const opacity = Math.max(0, Math.min(1, t / TITLE_FADE, (plan.filmStart - t) / TITLE_FADE));
    return { kind: 'title', card: plan.title, opacity };
  }
  if (t < plan.creditsStart) {
    const at = t - plan.filmStart;
    const showing = plan.captionsOnPicture ? captionsAt(plan.captions, t).map(shown) : [];
    return { kind: 'film', at, captions: showing };
  }
  const progress = Math.min(1, (t - plan.creditsStart) / Math.max(1, plan.creditsLength));
  return { kind: 'credits', blocks: plan.credits, progress };
}

/** The part of a 2D canvas context the overlay uses. */
export interface Canvas2D {
  fillStyle: string | CanvasGradient | CanvasPattern;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  globalAlpha: number;
  fillRect(x: number, y: number, w: number, h: number): void;
  fillText(text: string, x: number, y: number, maxWidth?: number): void;
  measureText(text: string): { readonly width: number };
}

const CAPTION_FONT = "'Atkinson Hyperlegible', sans-serif";
const TITLE_FONT = "'Bricolage Grotesque Variable', 'Bricolage Grotesque', sans-serif";
const WHITE = '#ffffff';
const BLACK = '#000000';
/**
 * How far the roll has gone (`progress`) at each full screen of it, top to bottom: a still version
 * of the credits, for a learner who has asked for less motion (WP11.8). There's always one, and a
 * roll that fits on it is shown half-way, in the middle of the picture.
 */
export function creditsScreens(blocks: readonly CreditBlock[]): number[] {
  const all = rows(blocks).length;
  const screens = Math.ceil(all / CREDIT_ROWS_PER_SCREEN);
  if (screens <= 1) return [0.5];
  return Array.from(
    { length: screens },
    (_, i) => ((i + 1) * CREDIT_ROWS_PER_SCREEN) / (all + CREDIT_ROWS_PER_SCREEN),
  );
}

/**
 * Loads the faces the overlay draws with, before the first frame. A canvas doesn't wait for a web
 * font: one the studio's own text hasn't used yet, such as the captions' italic for a thought,
 * would be drawn in a fallback face until it had loaded. Where there are no web fonts, or one
 * can't load, the frames are drawn with what there is.
 */
export async function loadOverlayFonts(): Promise<void> {
  // A page's faces are its document's; a worker's are its own (S1's review).
  const scope = globalThis as { document?: { fonts?: FontFaceSet }; fonts?: FontFaceSet };
  const fonts = scope.document?.fonts ?? scope.fonts;
  if (!fonts) return;
  await Promise.allSettled([
    fonts.load(`32px ${CAPTION_FONT}`),
    fonts.load(`italic 32px ${CAPTION_FONT}`),
    fonts.load(`32px ${TITLE_FONT}`),
  ]);
}

/** The dark panel behind a caption (decision 0031). */
const PANEL = 'rgba(0, 0, 0, 0.75)';

/**
 * Draws a part that isn't the stage's picture: the title card or the credits on black, or the
 * captions over the stage's picture, which is already on the canvas.
 */
export function drawPart(
  ctx: Canvas2D,
  part: FramePart,
  size: { readonly width: number; readonly height: number },
): void {
  const { width, height } = size;
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  switch (part.kind) {
    case 'title': {
      ctx.fillStyle = BLACK;
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = part.opacity;
      ctx.fillStyle = WHITE;
      ctx.font = `800 ${Math.round(height * 0.09)}px ${TITLE_FONT}`;
      ctx.fillText(part.card.title, width / 2, height * (part.card.byline ? 0.45 : 0.5));
      if (part.card.byline) {
        ctx.font = `${Math.round(height * 0.045)}px ${CAPTION_FONT}`;
        ctx.fillText(part.card.byline, width / 2, height * 0.58);
      }
      ctx.globalAlpha = 1;
      return;
    }
    case 'film': {
      // Sized to the picture's height; stacked from the bottom, earliest above.
      const px = Math.round(height * 0.045);
      const lineHeight = Math.round(px * 1.6);
      const upright = `${px}px ${CAPTION_FONT}`;
      // A thought's own words are in italics (the owner's choice of 4 Dec 2026, D's wording).
      const italic = `italic ${upright}`;
      // A line of a caption, starting at `start` in its text, in runs of one font each.
      const runs = (c: CaptionText, start: number, text: string) => {
        const cut = Math.min(Math.max((c.thoughtFrom ?? Infinity) - start, 0), text.length);
        return [
          { text: text.slice(0, cut), font: upright },
          { text: text.slice(cut), font: italic },
        ].filter((r) => r.text !== '');
      };
      const widthOf = (r: { text: string; font: string }) => {
        ctx.font = r.font;
        return ctx.measureText(r.text).width;
      };
      const across = (rs: readonly { text: string; font: string }[]) =>
        rs.reduce((sum, r) => sum + widthOf(r), 0);
      const bottom = height * 0.92;
      // A caption wider than the picture wraps between words (S1, 3 Dec).
      const most = width * 0.86;
      const lines = part.captions.flatMap((c) =>
        wrapWords(c.text, (t, start) => across(runs(c, start, t)) <= most).map(({ line, start }) =>
          runs(c, start, line),
        ),
      );
      lines.forEach((rs, i) => {
        const y = bottom - (lines.length - 1 - i) * (lineHeight + 4) - lineHeight / 2;
        const total = across(rs);
        const w = Math.min(width * 0.9, total + px);
        ctx.fillStyle = PANEL;
        ctx.fillRect(width / 2 - w / 2, y - lineHeight / 2, w, lineHeight);
        ctx.fillStyle = WHITE;
        if (rs.length === 1) {
          ctx.font = rs[0]!.font;
          ctx.fillText(rs[0]!.text, width / 2, y, most);
          return;
        }
        // Upright then italic, side by side, the two centred together and squeezed to fit.
        const squeeze = Math.min(1, most / total);
        let x = width / 2 - (total * squeeze) / 2;
        ctx.textAlign = 'left';
        for (const r of rs) {
          const rw = widthOf(r) * squeeze;
          ctx.fillText(r.text, x, y, rw);
          x += rw;
        }
        ctx.textAlign = 'center';
      });
      return;
    }
    case 'credits': {
      ctx.fillStyle = BLACK;
      ctx.fillRect(0, 0, width, height);
      const all = rows(part.blocks);
      const row = height / CREDIT_ROWS_PER_SCREEN;
      const travel = height + all.length * row;
      const top = height - part.progress * travel;
      all.forEach((r, i) => {
        const y = top + (i + 0.5) * row;
        if (r.kind === 'gap' || y < -row || y > height + row) return;
        const px = Math.round(
          height * (r.kind === 'heading' ? 0.05 : r.kind === 'licence' ? 0.03 : 0.04),
        );
        ctx.font = `${r.kind === 'heading' ? '700 ' : ''}${px}px ${CAPTION_FONT}`;
        ctx.fillStyle = WHITE;
        // A row still too wide is squeezed to fit, never cut off.
        ctx.fillText(r.text, width / 2, y, width * 0.9);
      });
      return;
    }
  }
}
