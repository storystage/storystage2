import { describe, expect, it } from 'vitest';
import { layCard, TITLE_LINE_CHARS } from './card.ts';
import { drawPart, type Canvas2D } from './overlay.ts';
import { BYLINE_MAX, TITLE_CARD } from './titles.ts';

/** A 2D context whose letters are each half as wide as the font is high, and an emoji twice that. */
function recorder(letter = 0.5) {
  const text: { text: string; x: number; y: number; px: number; width: number; dir: string }[] = [];
  const pxOf = (font: string) => Number(/(\d+)px/.exec(font)![1]);
  const ctx: Canvas2D = {
    fillStyle: '',
    font: '10px x',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
    direction: 'inherit',
    fillRect() {},
    fillText(t, x, y, maxWidth) {
      const natural = this.measureText(t).width;
      text.push({
        text: t,
        x,
        y,
        px: pxOf(this.font),
        width: Math.min(natural, maxWidth ?? Infinity),
        dir: String(this.direction),
      });
      // Nothing on the card may lean on being squeezed.
      expect(natural).toBeLessThanOrEqual((maxWidth ?? Infinity) + 0.001);
    },
    measureText(t) {
      return { width: [...t].length * pxOf(this.font) * letter };
    },
  };
  return { ctx, text };
}

const SIZES = [
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
  { width: 3840, height: 2160 },
  { width: 1080, height: 1920 },
  { width: 1080, height: 1080 },
  { width: 3840, height: 1080 },
];
const drawn = (title: string, byline: string | null, size = SIZES[0]!, letter?: number) => {
  const r = recorder(letter);
  drawPart(
    r.ctx,
    { kind: 'title', card: { title, byline, duration: TITLE_CARD }, opacity: 1 },
    size,
  );
  return r.text;
};
/** 80 letters: as long as the studio lets a title be. */
const LONGEST = 'The Very Long and Winding Story of the Fox Who Learned to Share His Lunch at Last';

describe('the title card fits the picture (the owner, 27 Dec)', () => {
  it('draws a short title and byline as before, on a line each', () => {
    const [title, byline] = drawn('The Lost Kite', 'A film by Ana');
    expect(title).toMatchObject({ text: 'The Lost Kite', px: 65, x: 640 });
    // Exactly centred now, which moves them up by a few pixels at most.
    expect(Math.abs(title!.y - 720 * 0.45)).toBeLessThan(3);
    expect(byline).toMatchObject({ text: 'A film by Ana', px: 32, x: 640 });
    expect(Math.abs(byline!.y - 720 * 0.58)).toBeLessThan(3);
    expect(drawn('The Lost Kite', null)[0]!.y).toBeCloseTo(360, 0);
  });

  it('breaks a long title between words, at full size, each line within its limit', () => {
    const lines = drawn(LONGEST, null);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.map((l) => l.text).join(' ')).toBe(LONGEST);
    expect(lines.every((l) => l.text.length <= TITLE_LINE_CHARS)).toBe(true);
    expect(lines.every((l) => l.px === 65)).toBe(true);
  });

  it('evens the lines out, so no word is left alone at the end', () => {
    const lines = drawn('The Boy Who Went to Look for the Moon', null).map((l) => l.text);
    expect(lines).toHaveLength(2);
    expect(Math.abs(lines[0]!.length - lines[1]!.length)).toBeLessThan(10);
  });

  it.each(SIZES)('keeps everything on the picture at $width × $height', (size) => {
    const word = 'Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch';
    const titles = [LONGEST, word, 'W'.repeat(80), `${LONGEST} `.repeat(12), '👩‍👩‍👧‍👦'.repeat(20)];
    for (const title of titles)
      for (const byline of [null, `A film by ${'Maximiliana Featherby, '.repeat(12)}and Jo`])
        for (const letter of [0.5, 0.9])
          for (const l of drawn(title, byline, size, letter)) {
            expect(l.x - l.width / 2).toBeGreaterThanOrEqual(size.width * 0.05);
            expect(l.x + l.width / 2).toBeLessThanOrEqual(size.width * 0.95);
            expect(l.y - l.px / 2).toBeGreaterThanOrEqual(size.height * 0.05);
            expect(l.y + l.px / 2).toBeLessThanOrEqual(size.height * 0.95);
          }
  });

  it('never draws one line over another', () => {
    const lines = drawn(`${LONGEST} `.repeat(3), `A film by ${'Ana and Sam, '.repeat(9)}Jo`);
    for (const [i, l] of lines.slice(1).entries())
      expect(l.y - lines[i]!.y).toBeGreaterThanOrEqual((l.px + lines[i]!.px) / 2);
  });

  it('makes a long word smaller before breaking it, and breaks it only if it must', () => {
    const word = 'Supercalifragilisticexpialidocious!';
    const [only, ...rest] = drawn(word, null);
    expect(rest).toEqual([]);
    expect(only!.text).toBe(word);
    expect(only!.px).toBeLessThan(65);
    const broken = drawn('a'.repeat(80), null);
    expect(broken.length).toBeGreaterThan(1);
    expect(broken.map((l) => l.text).join('')).toBe('a'.repeat(80));
    // In even pieces, with no stub of a word at the end.
    const lengths = broken.map((l) => l.text.length);
    expect(Math.max(...lengths) - Math.min(...lengths)).toBeLessThanOrEqual(2);
  });

  it('breaks no other word when it breaks a long one', () => {
    const lines = drawn(`The Unexpected Holiday in ${'Llanfair'.repeat(8)}`, null);
    expect(lines.map((l) => l.text).join(' ')).toMatch(/^The Unexpected Holiday in Llan/);
    expect(lines.length).toBeGreaterThan(1);
  });

  it('uses smaller letters before it cuts, and ends a cut title with an ellipsis', () => {
    const twice = `${LONGEST} ${LONGEST}`;
    const smaller = drawn(twice, null);
    expect(smaller[0]!.px).toBeLessThan(65);
    expect(smaller.map((l) => l.text).join(' ')).toBe(twice);
    const cut = drawn(`${LONGEST} `.repeat(12), null);
    expect(cut.at(-1)!.text.endsWith('…')).toBe(true);
    expect(cut.slice(0, -1).some((l) => l.text.includes('…'))).toBe(false);
  });

  it('keeps an accent and an emoji whole when it breaks a word', () => {
    const family = '👩‍👩‍👧‍👦';
    const e = 'e\u0301';
    for (const one of [family, e]) {
      const lines = drawn(one.repeat(80), null).map((l) => l.text.replace('…', ''));
      expect(lines.length).toBeGreaterThan(1);
      for (const l of lines) expect(l.split(one).join('')).toBe('');
    }
  });

  it('draws a title written from right to left that way, on every line', () => {
    const hebrew = 'הסיפור הארוך מאוד על השועל שלמד לחלוק את ארוחת הצהריים שלו! 2';
    const lines = drawn(hebrew, 'A film by Ana');
    expect(lines.length).toBeGreaterThan(2);
    expect(lines.slice(0, -1).every((l) => l.dir === 'rtl')).toBe(true);
    expect(lines.at(-1)!.dir).toBe('ltr');
    expect(drawn('سيارة', null)[0]!.dir).toBe('rtl');
    expect(drawn('Élan 1', null)[0]!.dir).toBe('ltr');
  });

  it('has room for the longest byline the export dialog takes', () => {
    const byline = `A film by ${'Maximiliana, '.repeat(12)}`.slice(0, BYLINE_MAX - 1) + '.';
    const text = drawn(LONGEST, byline, SIZES[0], 0.6).map((l) => l.text);
    expect(text.join(' ')).toBe(`${LONGEST} ${byline}`);
  });

  it('reads line breaks and runs of spaces in a title as one space', () => {
    expect(drawn('The  Lost\n Kite', null).map((l) => l.text)).toEqual(['The Lost Kite']);
  });

  it('breaks a long byline over lines, under the title', () => {
    const byline = 'A film by Maximiliana, Konstantinos, Bartholomew, Persephone and Wilhelmina';
    const [title, ...rest] = drawn(
      'The Lost Kite',
      `${byline} of Willow Class, with their families`,
    );
    expect(rest.length).toBeGreaterThan(1);
    expect(rest.every((l) => l.y > title!.y)).toBe(true);
    expect(rest.map((l) => l.text).join(' ')).toContain(byline);
  });

  it('is worked out once for a card and a size, not for every frame', () => {
    const { ctx } = recorder();
    const card = { title: LONGEST, byline: null };
    const lines = layCard(ctx, card, SIZES[0]!);
    expect(layCard(ctx, card, { ...SIZES[0]! })).toBe(lines);
    expect(layCard(ctx, card, SIZES[1]!)).not.toBe(lines);
  });

  it('gives the lines without drawing them', () => {
    const { ctx, text } = recorder();
    expect(layCard(ctx, { title: LONGEST, byline: null }, SIZES[0]!).length).toBeGreaterThan(1);
    expect(text).toEqual([]);
  });
});
