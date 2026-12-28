/**
 * Makes one use case's slides into a PowerPoint file: a 16:9 deck in StoryStage's colours
 * (packages/ui tokens.ts), for the board in class. Every slide's words are checked to fit, so a
 * slide that's too full stops the build instead of spilling off the slide.
 */
import { readFileSync } from 'node:fs';
import PptxGenJS from 'pptxgenjs';
import type { Deck, Family, Item, Slide } from './parse.ts';

type Pres = InstanceType<typeof PptxGenJS>;
type PSlide = ReturnType<Pres['addSlide']>;

// ---- Look ----------------------------------------------------------------------------------

const W = 13.333;
const H = 7.5;
const M = 0.6;

const C = {
  stage: '1F1A17',
  panel: '2B2520',
  cream: 'F5EFE6',
  amber: 'F4B740',
  onAmber: '1B1407',
  ink: '1F1A17',
  muted: '5A4B3D',
  line: 'D8CDBF',
  white: 'FFFFFF',
};

/** The Blocks editor's block colours (packages/ui tokens.ts), with their text colours. */
const BLOCK: Record<Family, [string, string]> = {
  move: ['2F64C8', 'FFFFFF'],
  speech: ['B8466E', 'FFFFFF'],
  camera: ['E0A030', '1B1407'],
  look: ['5A44B5', 'FFFFFF'],
  sound: ['1D7068', 'FFFFFF'],
  question: ['964AA5', 'FFFFFF'],
  yours: ['4A5A70', 'FFFFFF'],
  loop: ['2E852E', 'FFFFFF'],
  /** do in order, do together, if and else: the code-method colour the editor gives control blocks. */
  control: ['3A3027', 'F5EFE6'],
  /** A listener's heading, as "When the scene starts" is drawn: the band colour. */
  event: ['3A3129', 'F5EFE6'],
};

/** Verdana: wide, plain letters that read well from the back of a classroom, on every computer. */
const FONT = 'Verdana';
/** Bold letters' width, against their size. */
const BOLD = 0.68;
const FOOTER = 'StoryStage teacher pack · CC BY 4.0 · storystage.org';

// ---- Fitting -------------------------------------------------------------------------------

/** Verdana's average letter is about half its size (`letter`; bold is wider). A little generous, so PowerPoint fits too. */
const lineCount = (text: string, size: number, width: number, letter = 0.56) => {
  const perLine = Math.max(1, Math.floor((width * 72) / (size * letter)));
  const words = text.split(/\s+/);
  let lines = 1;
  let used = 0;
  for (const w of words) {
    const need = used ? used + 1 + w.length : w.length;
    if (need > perLine && used) {
      lines++;
      used = w.length;
    } else used = need;
  }
  return lines;
};
const heightOf = (texts: readonly string[], size: number, width: number, gap: number) =>
  texts.reduce((h, t) => h + (lineCount(t, size, width) * size * 1.25) / 72 + gap, 0);

export class FitError extends Error {}

/** The largest size from `sizes` at which the texts fit in the box. */
function fit(
  where: string,
  texts: readonly string[],
  width: number,
  height: number,
  sizes: readonly number[],
  gap = 0.12,
): number {
  for (const size of sizes) if (heightOf(texts, size, width, gap) <= height) return size;
  throw new FitError(
    `${where}: the words don't fit at ${sizes.at(-1)} pt. Cut some, or split the slide.`,
  );
}

// ---- Pictures ------------------------------------------------------------------------------

/** A PNG's or JPEG's width and height, from its header. */
function pictureSize(path: string): [number, number] {
  const b = readFileSync(path);
  if (b.readUInt32BE(12) === 0x49484452) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b.readUInt16BE(0) === 0xffd8) {
    // A JPEG: walk the segments to the frame header (SOF0 to SOF15, not DHT, JPG or DAC).
    for (let at = 2; at + 9 < b.length;) {
      const marker = b.readUInt16BE(at);
      const length = b.readUInt16BE(at + 2);
      if (marker >= 0xffc0 && marker <= 0xffcf && ![0xffc4, 0xffc8, 0xffcc].includes(marker))
        return [b.readUInt16BE(at + 7), b.readUInt16BE(at + 5)];
      at += 2 + length;
    }
  }
  throw new Error(`${path} is not a PNG or a JPEG`);
}

function addPicture(
  slide: PSlide,
  path: string,
  x: number,
  y: number,
  w: number,
  h: number,
  alt: string,
) {
  const [pw, ph] = pictureSize(path);
  const scale = Math.min(w / pw, h / ph);
  const iw = pw * scale;
  const ih = ph * scale;
  const ix = x + (w - iw) / 2;
  const iy = y;
  slide.addShape('rect', {
    x: ix - 0.04,
    y: iy - 0.04,
    w: iw + 0.08,
    h: ih + 0.08,
    fill: { color: C.line },
    line: { type: 'none' },
  });
  slide.addImage({ path, x: ix, y: iy, w: iw, h: ih, altText: alt });
}

// ---- Layouts -------------------------------------------------------------------------------

function defineLayouts(pres: Pres) {
  const footer = (color: string) => [
    {
      text: {
        text: FOOTER,
        options: { x: M, y: H - 0.5, w: 8, h: 0.3, fontSize: 10, color, fontFace: FONT, margin: 0 },
      },
    },
  ];
  pres.defineSlideMaster({
    title: 'Dark',
    background: { color: C.stage },
    objects: footer(C.cream),
    slideNumber: {
      x: W - M - 0.6,
      y: H - 0.5,
      w: 0.6,
      h: 0.3,
      fontSize: 10,
      color: C.cream,
      align: 'right',
    },
  });
  pres.defineSlideMaster({
    title: 'Lesson',
    background: { color: C.panel },
    objects: footer(C.cream),
    slideNumber: {
      x: W - M - 0.6,
      y: H - 0.5,
      w: 0.6,
      h: 0.3,
      fontSize: 10,
      color: C.cream,
      align: 'right',
    },
  });
  pres.defineSlideMaster({
    title: 'Light',
    background: { color: C.white },
    objects: footer(C.muted),
    slideNumber: {
      x: W - M - 0.6,
      y: H - 0.5,
      w: 0.6,
      h: 0.3,
      fontSize: 10,
      color: C.muted,
      align: 'right',
    },
  });
  pres.defineSlideMaster({
    title: 'Amber',
    background: { color: C.amber },
    objects: footer(C.onAmber),
    slideNumber: {
      x: W - M - 0.6,
      y: H - 0.5,
      w: 0.6,
      h: 0.3,
      fontSize: 10,
      color: C.onAmber,
      align: 'right',
    },
  });
}

// ---- Pieces --------------------------------------------------------------------------------

const TITLE_Y = 0.45;
const TITLE_H = 0.95;
const BODY_Y = 1.6;
const BODY_BOTTOM = H - 0.75;

function addTitle(slide: PSlide, text: string, color: string, where: string, width = W - 2 * M) {
  const size = fit(where, [text], width, TITLE_H, [32, 28, 24]);
  slide.addText(text, {
    x: M,
    y: TITLE_Y,
    w: width,
    h: TITLE_H,
    fontSize: size,
    bold: true,
    color,
    fontFace: FONT,
    valign: 'middle',
    margin: 0,
    isTextBox: true,
  });
}

/** The motif: an amber spotlight with a number in it. */
function addSpot(slide: PSlide, label: string, x: number, y: number, d: number, size: number) {
  slide.addShape('ellipse', { x, y, w: d, h: d, fill: { color: C.amber }, line: { type: 'none' } });
  slide.addText(label, {
    x,
    y,
    w: d,
    h: d,
    fontSize: size,
    bold: true,
    color: C.onAmber,
    fontFace: FONT,
    align: 'center',
    valign: 'middle',
    margin: 0,
    isTextBox: true,
  });
}

/** Bullets and numbered steps in one list, numbers in spotlights. */
function addList(
  slide: PSlide,
  items: readonly Item[],
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  where: string,
) {
  const spot = 0.5;
  const textW = (i: Item) => w - (i.numbered ? spot + 0.25 : 0.4) - i.level * 0.5;
  const size = fit(
    where,
    items.map((i) => i.text),
    Math.min(...items.map(textW)),
    h - items.length * 0.12,
    [28, 26, 24, 22, 20, 18],
    0.2,
  );
  let top = y;
  let n = 0;
  for (const item of items) {
    const tw = textW(item);
    const rows = lineCount(item.text, size, tw);
    const ih = Math.max((rows * size * 1.25) / 72, item.numbered ? spot : 0);
    const left = x + item.level * 0.5;
    if (item.numbered) {
      n = item.level ? n : n + 1;
      addSpot(slide, String(n), left, top + (ih - spot) / 2, spot, 16);
      slide.addText(item.text, {
        x: left + spot + 0.25,
        y: top,
        w: tw,
        h: ih,
        fontSize: size,
        color,
        fontFace: FONT,
        valign: 'middle',
        margin: 0,
        isTextBox: true,
      });
    } else {
      slide.addText(item.text, {
        x: left,
        y: top,
        w: tw + 0.4,
        h: ih,
        fontSize: size,
        color,
        fontFace: FONT,
        valign: 'middle',
        bullet: { indent: 22 },
        margin: 0,
        isTextBox: true,
      });
    }
    top += ih + 0.2;
  }
  return top;
}

function addParagraphs(
  slide: PSlide,
  paragraphs: readonly string[],
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  where: string,
  sizes: readonly number[] = [24, 22, 20, 18],
) {
  if (!paragraphs.length) return;
  const size = fit(where, paragraphs, w, h, sizes, 0.1);
  slide.addText(
    paragraphs.map((p, i) => ({
      text: p,
      options: { breakLine: i < paragraphs.length - 1, paraSpaceAfter: 6 },
    })),
    {
      x,
      y,
      w,
      h,
      fontSize: size,
      color,
      fontFace: FONT,
      valign: 'top',
      margin: 0,
      isTextBox: true,
    },
  );
}

// ---- Slides --------------------------------------------------------------------------------

/** "Use case 2", or what an extra lesson calls itself. */
const nameOf = (deck: Deck) => deck.label ?? `Use case ${deck.useCase}`;

function titleSlide(pres: Pres, deck: Deck) {
  const s = pres.addSlide({ masterName: 'Dark' });
  s.addShape('ellipse', {
    x: 7.6,
    y: 5.0,
    w: 5.0,
    h: 1.6,
    fill: { color: C.amber, transparency: 70 },
    line: { type: 'none' },
  });
  s.addText(`${nameOf(deck)} · ages ${deck.ages}`, {
    x: M,
    y: 1.3,
    w: W - 2 * M,
    h: 0.5,
    fontSize: 20,
    bold: true,
    color: C.amber,
    fontFace: FONT,
    margin: 0,
    isTextBox: true,
  });
  const where = `${deck.title}, the title slide`;
  const size = fit(where, [deck.title], W - 2 * M, 1.8, [44, 40, 36]);
  s.addText(deck.title, {
    x: M,
    y: 1.9,
    w: W - 2 * M,
    h: 1.8,
    fontSize: size,
    bold: true,
    color: C.cream,
    fontFace: FONT,
    valign: 'top',
    margin: 0,
    isTextBox: true,
  });
  if (deck.summary)
    addParagraphs(s, [deck.summary], M, 3.9, 8.6, 2.2, C.cream, where, [22, 20, 18]);
  if (deck.notes.length) s.addNotes(deck.notes.join('\n'));
}

function lessonSlide(pres: Pres, slide: Slide, where: string): PSlide {
  const s = pres.addSlide({ masterName: 'Lesson' });
  const number = /^Lesson (\d+)/.exec(slide.title)?.[1];
  const x = number ? M + 1.7 : M;
  if (number) addSpot(s, number, M, 0.55, 1.3, 44);
  const size = fit(where, [slide.title], W - x - M, 1.3, [36, 32, 28]);
  s.addText(slide.title, {
    x,
    y: 0.55,
    w: W - x - M,
    h: 1.3,
    fontSize: size,
    bold: true,
    color: C.cream,
    fontFace: FONT,
    valign: 'middle',
    margin: 0,
    isTextBox: true,
  });
  let y = 2.35;
  if (slide.items.length) {
    s.addText('We are learning to:', {
      x,
      y,
      w: W - x - M,
      h: 0.5,
      fontSize: 22,
      bold: true,
      color: C.amber,
      fontFace: FONT,
      margin: 0,
      isTextBox: true,
    });
    y = addList(s, slide.items, x, y + 0.7, W - x - M, BODY_BOTTOM - y - 0.9, C.cream, where);
  }
  addParagraphs(s, slide.paragraphs, x, y + 0.1, W - x - M, BODY_BOTTOM - y - 0.1, C.cream, where);
  return s;
}

function stepsSlide(pres: Pres, slide: Slide, where: string, picture?: string): PSlide {
  const s = pres.addSlide({ masterName: 'Light' });
  addTitle(s, slide.title, C.ink, where);
  const textW = picture ? 5.0 : W - 2 * M;
  const paraH = slide.paragraphs.length ? heightOf(slide.paragraphs, 20, textW, 0.1) + 0.2 : 0;
  let y = BODY_Y;
  if (slide.items.length)
    y = addList(s, slide.items, M, BODY_Y, textW, BODY_BOTTOM - BODY_Y - paraH, C.ink, where);
  addParagraphs(s, slide.paragraphs, M, y + 0.1, textW, BODY_BOTTOM - y - 0.1, C.muted, where);
  if (picture)
    addPicture(
      s,
      picture,
      M + textW + 0.4,
      BODY_Y,
      W - 2 * M - textW - 0.4,
      BODY_BOTTOM - BODY_Y,
      slide.title,
    );
  return s;
}

function askSlide(pres: Pres, slide: Slide, where: string): PSlide {
  const s = pres.addSlide({ masterName: 'Amber' });
  const hasMore = slide.items.length || slide.paragraphs.length;
  const qh = hasMore ? 2.6 : 4.6;
  const size = fit(where, [slide.title], W - 2 * M, qh, [44, 40, 36, 32]);
  s.addText(slide.title, {
    x: M,
    y: 0.9,
    w: W - 2 * M,
    h: qh,
    fontSize: size,
    bold: true,
    color: C.onAmber,
    fontFace: FONT,
    valign: hasMore ? 'bottom' : 'middle',
    margin: 0,
    isTextBox: true,
  });
  let y = 0.9 + qh + 0.4;
  if (slide.items.length)
    y = addList(s, slide.items, M, y, W - 2 * M, BODY_BOTTOM - y, C.onAmber, where);
  addParagraphs(
    s,
    slide.paragraphs,
    M,
    y,
    W - 2 * M,
    BODY_BOTTOM - y,
    C.onAmber,
    where,
    [24, 22, 20],
  );
  return s;
}

/** Blocks as the Blocks editor draws them: a coloured block each, a loop's or a do together's blocks set inside it. */
function blocksSlide(pres: Pres, slide: Slide, where: string, picture?: string): PSlide {
  const s = pres.addSlide({ masterName: 'Light' });
  addTitle(s, slide.title, C.ink, where);
  const items = slide.items;
  const areaW = picture ? 6.2 : W - 2 * M;
  // The biggest blocks that fit: the first of these sizes whose blocks reach no lower than the body.
  const lastInside = items.map((item, i) => {
    let last = i;
    while (last + 1 < items.length && (items[last + 1] as Item).level > item.level) last++;
    return last;
  });
  // A loop always has a mouth; do together, if and else have one when blocks sit inside them.
  const mouth = (k: number) => {
    const family = (items[k] as Item).family;
    return family === 'loop' || (family === 'control' && (lastInside[k] as number) > k);
  };
  const layout = (rowH: number, gap: number, foot: number) => {
    const top: number[] = [];
    const footY = new Map<number, number>();
    let y = BODY_Y;
    items.forEach((_, i) => {
      top[i] = y;
      y += rowH + gap;
      // Close every loop whose last block this is, innermost first (an empty loop closes at once).
      for (let k = i; k >= 0; k--)
        if (mouth(k) && lastInside[k] === i) {
          footY.set(k, y);
          y += foot + gap;
        }
    });
    return { top, footY, y };
  };
  const sizes = [
    { rowH: 0.8, gap: 0.12, foot: 0.26, size: 26 },
    { rowH: 0.68, gap: 0.1, foot: 0.22, size: 22 },
    { rowH: 0.58, gap: 0.08, foot: 0.18, size: 20 },
  ];
  const chosen = sizes
    .map((z) => ({ ...z, ...layout(z.rowH, z.gap, z.foot) }))
    .find(
      (z) =>
        z.y - z.gap <= BODY_BOTTOM &&
        items.every((i) => lineCount(i.text, z.size, areaW - i.level * 0.6 - 0.3, BOLD) === 1),
    );
  if (!chosen)
    throw new FitError(
      `${where}: too many blocks, or a block too long for one line. Split the slide.`,
    );
  const { rowH, foot, size, top, footY, y } = chosen;

  items.forEach((item, i) => {
    const [fill, text] = BLOCK[item.family ?? 'yours'];
    const x = M + item.level * 0.6;
    const w = Math.min(areaW - item.level * 0.6, 0.6 + (item.text.length * size * BOLD) / 72);
    const by = top[i] as number;
    if (mouth(i)) {
      const fy = footY.get(i) as number;
      s.addShape('rect', {
        x,
        y: by + rowH / 2,
        w: 0.26,
        h: fy - by - rowH / 2 + foot / 2,
        fill: { color: fill },
        line: { type: 'none' },
      });
      s.addShape('roundRect', {
        x,
        y: fy,
        w: 1.6,
        h: foot,
        rectRadius: 0.06,
        fill: { color: fill },
        line: { type: 'none' },
      });
    }
    s.addShape('roundRect', {
      x,
      y: by,
      w,
      h: rowH,
      rectRadius: 0.12,
      fill: { color: fill },
      line: { type: 'none' },
    });
    s.addText(item.text, {
      x: x + 0.18,
      y: by,
      w: w - 0.3,
      h: rowH,
      fontSize: size,
      bold: true,
      color: text,
      fontFace: FONT,
      valign: 'middle',
      margin: 0,
      isTextBox: true,
    });
  });
  if (picture)
    addPicture(
      s,
      picture,
      M + areaW + 0.4,
      BODY_Y,
      W - 2 * M - areaW - 0.4,
      BODY_BOTTOM - BODY_Y,
      slide.title,
    );
  addParagraphs(
    s,
    slide.paragraphs,
    M,
    y + 0.25,
    picture ? areaW : W - 2 * M,
    BODY_BOTTOM - y - 0.25,
    C.muted,
    where,
  );
  return s;
}

function pictureSlide(pres: Pres, slide: Slide, where: string, picture: string): PSlide {
  const s = pres.addSlide({ masterName: 'Light' });
  addTitle(s, slide.title, C.ink, where);
  const capH = slide.paragraphs.length ? heightOf(slide.paragraphs, 18, W - 2 * M, 0.1) + 0.15 : 0;
  addPicture(s, picture, M, BODY_Y, W - 2 * M, BODY_BOTTOM - BODY_Y - capH, slide.title);
  addParagraphs(
    s,
    slide.paragraphs,
    M,
    BODY_BOTTOM - capH + 0.15,
    W - 2 * M,
    capH,
    C.muted,
    where,
    [18],
  );
  return s;
}

function checkSlide(pres: Pres, slide: Slide, where: string): PSlide {
  const s = pres.addSlide({ masterName: 'Light' });
  addTitle(s, slide.title, C.ink, where);
  const box = 0.5;
  const textW = W - 2 * M - box - 0.3;
  const size = fit(
    where,
    slide.items.map((i) => i.text),
    textW,
    BODY_BOTTOM - BODY_Y - slide.items.length * 0.25,
    [28, 26, 24, 22, 20, 18],
    0.25,
  );
  let y = BODY_Y;
  for (const item of slide.items) {
    const ih = Math.max((lineCount(item.text, size, textW) * size * 1.25) / 72, box);
    s.addShape('roundRect', {
      x: M,
      y: y + (ih - box) / 2,
      w: box,
      h: box,
      rectRadius: 0.06,
      fill: { color: C.white },
      line: { color: C.amber, width: 3 },
    });
    s.addText(item.text, {
      x: M + box + 0.3,
      y,
      w: textW,
      h: ih,
      fontSize: size,
      color: C.ink,
      fontFace: FONT,
      valign: 'middle',
      margin: 0,
      isTextBox: true,
    });
    y += ih + 0.25;
  }
  addParagraphs(s, slide.paragraphs, M, y, W - 2 * M, BODY_BOTTOM - y, C.muted, where);
  return s;
}

/** Words to know: each "word: what it means" on its own card. */
function wordsSlide(pres: Pres, slide: Slide, where: string): PSlide {
  const s = pres.addSlide({ masterName: 'Light' });
  addTitle(s, slide.title, C.ink, where);
  const cards = slide.items.map((i) => {
    const m = /^([^:]+):\s*(.+)$/.exec(i.text);
    if (!m) throw new FitError(`${where}: a word is "- word: what it means"`);
    return [m[1] as string, m[2] as string] as const;
  });
  const cols = cards.length > 3 ? 2 : 1;
  const rows = Math.ceil(cards.length / cols);
  const gap = 0.3;
  const cw = (W - 2 * M - gap * (cols - 1)) / cols;
  const ch = (BODY_BOTTOM - BODY_Y - gap * (rows - 1)) / rows;
  // Each card on its own: the word, then what it means.
  const size = [30, 28, 26, 24, 22, 20, 18].find((sz) =>
    cards.every(([w, d]) => heightOf([w, d], sz, cw - 0.5, 0) <= ch - 0.3),
  );
  if (!size) throw new FitError(`${where}: a card's words don't fit at 18 pt. Cut some.`);
  cards.forEach(([word, meaning], k) => {
    const x = M + (k % cols) * (cw + gap);
    const y = BODY_Y + Math.floor(k / cols) * (ch + gap);
    s.addShape('roundRect', {
      x,
      y,
      w: cw,
      h: ch,
      rectRadius: 0.12,
      fill: { color: C.cream },
      line: { type: 'none' },
    });
    s.addText(
      [
        { text: word, options: { bold: true, color: C.ink, breakLine: true } },
        { text: meaning, options: { color: C.ink } },
      ],
      {
        x: x + 0.25,
        y: y + 0.15,
        w: cw - 0.5,
        h: ch - 0.3,
        fontSize: size,
        fontFace: FONT,
        valign: 'middle',
        margin: 0,
        isTextBox: true,
      },
    );
  });
  return s;
}

// ---- The deck ------------------------------------------------------------------------------

export interface BuildOptions {
  /** Finds a picture named on a slide: a path on disk. */
  readonly picture: (name: string) => string;
}

export function buildDeck(deck: Deck, options: BuildOptions): Pres {
  const pres = new PptxGenJS();
  pres.layout = 'LAYOUT_WIDE';
  pres.author = 'StoryStage';
  pres.company = 'Sensonido Limited';
  pres.title = `${nameOf(deck)}: ${deck.title}`;
  pres.subject = 'StoryStage teacher pack, CC BY 4.0';
  pres.theme = { headFontFace: FONT, bodyFontFace: FONT };
  defineLayouts(pres);

  titleSlide(pres, deck);
  for (const slide of deck.slides) {
    const where = `use case ${deck.useCase}, "${slide.title}" (line ${slide.line})`;
    const picture = slide.picture ? options.picture(slide.picture) : undefined;
    const make: Record<Slide['kind'], () => PSlide> = {
      lesson: () => lessonSlide(pres, slide, where),
      steps: () => stepsSlide(pres, slide, where, picture),
      ask: () => askSlide(pres, slide, where),
      blocks: () => blocksSlide(pres, slide, where, picture),
      picture: () => pictureSlide(pres, slide, where, picture as string),
      check: () => checkSlide(pres, slide, where),
      words: () => wordsSlide(pres, slide, where),
    };
    const added = make[slide.kind]();
    if (slide.notes.length) added.addNotes(slide.notes.join('\n'));
  }
  return pres;
}
