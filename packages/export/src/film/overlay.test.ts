import { micros } from '@storystage/story-api';
import { describe, expect, it, vi } from 'vitest';
import type { Caption } from './captions.ts';
import type { CreditBlock } from './credits.ts';
import {
  CREDIT_LINE_CHARS,
  CREDIT_SCREEN_SECONDS,
  creditsLength,
  creditsScreens,
  drawPart,
  filmPlan,
  loadOverlayFonts,
  partAt,
  type Canvas2D,
} from './overlay.ts';
import { TITLE_CARD } from './titles.ts';

const blocks: CreditBlock[] = [
  { heading: 'Story and code', lines: [{ text: 'Ana' }, { text: 'Sam' }] },
  { heading: null, lines: [{ text: 'Made with StoryStage 2' }] },
];
const captions: Caption[] = [{ start: micros(5), end: micros(7), text: 'PIP: Hello.' }];
const card = { title: 'The Lost Kite', byline: 'A film by Ana', duration: TITLE_CARD };

describe('filmPlan and partAt', () => {
  const plan = filmPlan({ title: card, filmLength: micros(10), credits: blocks, captions });

  it('puts the title card first, then the film, then the credits', () => {
    expect(plan.filmStart).toBe(micros(4));
    expect(plan.creditsStart).toBe(micros(14));
    expect(plan.total).toBe(micros(14) + creditsLength(blocks));
    expect(partAt(plan, 0).kind).toBe('title');
    expect(partAt(plan, micros(4))).toEqual({ kind: 'film', at: 0, captions: [] });
    expect(partAt(plan, micros(5.5))).toEqual({
      kind: 'film',
      at: micros(1.5),
      captions: [{ text: 'PIP: Hello.' }],
    });
    expect(partAt(plan, micros(14)).kind).toBe('credits');
  });

  it('fades the title card in from black and out into the film', () => {
    const opacity = (t: number) => {
      const part = partAt(plan, micros(t));
      return part.kind === 'title' ? part.opacity : null;
    };
    expect(opacity(0)).toBe(0);
    expect(opacity(0.25)).toBeCloseTo(0.5);
    expect(opacity(2)).toBe(1);
    expect(opacity(3.75)).toBeCloseTo(0.5);
  });

  it('starts with the film when there is no title card', () => {
    const none = filmPlan({ title: null, filmLength: micros(10), credits: blocks, captions });
    expect(none.filmStart).toBe(0);
    expect(partAt(none, 0)).toEqual({ kind: 'film', at: 0, captions: [] });
  });

  it('leaves the captions off the picture when asked', () => {
    const off = filmPlan({
      title: card,
      filmLength: micros(10),
      credits: blocks,
      captions,
      captionsOnPicture: false,
    });
    expect(partAt(off, micros(5.5))).toEqual({ kind: 'film', at: micros(1.5), captions: [] });
  });

  it('rolls the credits from below the picture to above it', () => {
    const at = (fraction: number) => {
      const part = partAt(plan, plan.creditsStart + Math.round(fraction * creditsLength(blocks)));
      return part.kind === 'credits' ? part.progress : null;
    };
    expect(at(0)).toBe(0);
    expect(at(0.5)).toBeCloseTo(0.5);
  });
});

describe('creditsLength', () => {
  it('is about 3 seconds a screenful, and one screen to clear', () => {
    expect(CREDIT_SCREEN_SECONDS).toBe(3);
    // 6 rows (2 headings and gaps, 3 lines... ) is half a screen, plus the screen to clear.
    expect(creditsLength(blocks)).toBeGreaterThanOrEqual(micros(3));
    const many: CreditBlock[] = [
      { heading: 'Cast', lines: Array.from({ length: 48 }, (_, i) => ({ text: `${i}` })) },
    ];
    expect(creditsLength(many)).toBeGreaterThan(creditsLength(blocks));
  });
});

describe('creditsScreens (WP11.8)', () => {
  const size = { width: 1280, height: 720 };
  /** The words wholly on the picture with the roll at `progress`. */
  const seen = (all: readonly CreditBlock[], progress: number) => {
    const r = recorder();
    drawPart(r.ctx, { kind: 'credits', blocks: all, progress }, size);
    return r.text.filter((t) => t.y > 0 && t.y < size.height).map((t) => t.text);
  };

  it('shows every line once, a full screen at a time, in order', () => {
    const names = Array.from({ length: 30 }, (_, i) => `Name ${i + 1}`);
    const many: CreditBlock[] = [{ heading: 'Class 5', lines: names.map((text) => ({ text })) }];
    const screens = creditsScreens(many);
    expect(screens).toHaveLength(3);
    expect(screens.flatMap((s) => seen(many, s))).toEqual(['Class 5', ...names]);
  });

  it('is one screen for a short roll, in the middle of the picture', () => {
    expect(creditsScreens(blocks)).toEqual([0.5]);
    expect(seen(blocks, creditsScreens(blocks)[0]!)).toEqual([
      'Story and code',
      'Ana',
      'Sam',
      'Made with StoryStage 2',
    ]);
  });
});

/** A 2D context that records the words drawn and where. */
function recorder() {
  const text: {
    text: string;
    x: number;
    y: number;
    alpha: number;
    font: string;
    maxWidth?: number | undefined;
  }[] = [];
  const rects: { x: number; y: number; w: number; h: number; fill: string }[] = [];
  const ctx: Canvas2D = {
    fillStyle: '',
    font: '',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
    fillRect(x, y, w, h) {
      rects.push({ x, y, w, h, fill: String(this.fillStyle) });
    },
    fillText(t, x, y, maxWidth) {
      text.push({ text: t, x, y, alpha: this.globalAlpha, font: this.font, maxWidth });
    },
    measureText: (t) => ({ width: t.length * 10 }),
  };
  return { ctx, text, rects };
}

describe('drawPart', () => {
  const size = { width: 1280, height: 720 };

  it('draws the title and the byline on black, at the card opacity', () => {
    const { ctx, text, rects } = recorder();
    drawPart(ctx, { kind: 'title', card, opacity: 0.5 }, size);
    expect(rects[0]).toMatchObject({ x: 0, y: 0, w: 1280, h: 720, fill: '#000000' });
    expect(text.map((t) => t.text)).toEqual(['The Lost Kite', 'A film by Ana']);
    expect(text.every((t) => t.alpha === 0.5)).toBe(true);
  });

  it('draws captions centred near the bottom on a dark panel, earliest above', () => {
    const { ctx, text, rects } = recorder();
    drawPart(
      ctx,
      { kind: 'film', at: 0, captions: [{ text: 'PIP: Hello.' }, { text: 'FOX: Hi.' }] },
      size,
    );
    expect(text.map((t) => t.text)).toEqual(['PIP: Hello.', 'FOX: Hi.']);
    expect(text[0]!.y).toBeLessThan(text[1]!.y);
    expect(text.every((t) => t.x === 640 && t.y > 720 * 0.7)).toBe(true);
    expect(text[0]!.font).toContain('Atkinson Hyperlegible');
    expect(rects).toHaveLength(2);
  });

  it("draws a thought's words in italics, its name and marker upright, centred (the owner, D)", () => {
    const { ctx, text } = recorder();
    const captions = [{ text: 'PIP: Hi.' }, { text: 'OWL (thinks): Hmm.', thoughtFrom: 14 }];
    drawPart(ctx, { kind: 'film', at: 0, captions }, size);
    expect(text.map((t) => t.text)).toEqual(['PIP: Hi.', 'OWL (thinks): ', 'Hmm.']);
    expect(text.map((t) => t.font.startsWith('italic '))).toEqual([false, false, true]);
    // 18 letters of 10 px, centred on 640: the marker from 550, the words after its 140 px.
    expect([text[1]!.x, text[2]!.x]).toEqual([550, 690]);
    expect(text[1]!.y).toBe(text[2]!.y);
  });

  it("wraps a long thought, keeping its words in italics on every line they're on", () => {
    const { ctx, text } = recorder();
    const words = 'Cats scare me. '.repeat(8).trim();
    drawPart(
      ctx,
      { kind: 'film', at: 0, captions: [{ text: `OWL (thinks): ${words}`, thoughtFrom: 14 }] },
      size,
    );
    const italic = text.filter((t) => t.font.startsWith('italic '));
    expect(text[0]!.text).toBe('OWL (thinks): ');
    expect(italic.map((t) => t.text).join(' ')).toBe(words);
    expect(new Set(italic.map((t) => t.y)).size).toBeGreaterThan(1);
  });

  it('draws nothing over a film frame with no captions', () => {
    const { ctx, text, rects } = recorder();
    drawPart(ctx, { kind: 'film', at: 0, captions: [] }, size);
    expect(text).toEqual([]);
    expect(rects).toEqual([]);
  });

  it('rolls the credits upwards as they go on', () => {
    const first = recorder();
    drawPart(first.ctx, { kind: 'credits', blocks, progress: 0.1 }, size);
    const later = recorder();
    drawPart(later.ctx, { kind: 'credits', blocks, progress: 0.4 }, size);
    const y = (r: ReturnType<typeof recorder>, t: string) => r.text.find((x) => x.text === t)?.y;
    expect(first.text.map((t) => t.text)).toContain('Story and code');
    expect(y(later, 'Story and code')!).toBeLessThan(y(first, 'Story and code')!);
  });

  it('writes a licence beside its credit line, and marks an imported model', () => {
    const { ctx, text } = recorder();
    drawPart(
      ctx,
      {
        kind: 'credits',
        blocks: [
          {
            heading: 'Cast',
            lines: [
              {
                text: 'Knight by Kay (CC BY 4.0)',
                licence: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
              },
              { text: 'Gran (CC0)', imported: true },
            ],
          },
        ],
        progress: 0.3,
      },
      size,
    );
    const words = text.map((t) => t.text);
    expect(words).toContain('creativecommons.org/licenses/by/4.0');
    expect(words).toContain('Gran (CC0) · Imported');
  });
});

describe('long lines wrap to the picture (S1, 3 Dec)', () => {
  const size = { width: 1280, height: 720 };
  // Backstage's own credits for two Sketchfab models, as Granny's Visitor has them.
  const RED =
    'Capuchinho Vermelho (Little Red Riding Hood) by Rafasilart, CC BY 4.0, via Sketchfab; rigged and reduced for StoryStage, changed for StoryStage';
  const GRANNY =
    'Old Village Granny by Imagine, CC BY 4.0, via Sketchfab; rigged and reduced for StoryStage, changed for StoryStage';
  const cast: CreditBlock[] = [{ heading: 'Cast', lines: [{ text: RED }, { text: GRANNY }] }];

  it('gives each credit its own rows, wrapped between words, each within the picture', () => {
    const { ctx, text } = recorder();
    drawPart(ctx, { kind: 'credits', blocks: cast, progress: 0.25 }, size);
    const lines = text.filter((t) => t.text !== 'Cast');
    expect(lines.every((t) => t.text.length <= CREDIT_LINE_CHARS)).toBe(true);
    expect(lines.every((t) => t.maxWidth !== undefined && t.maxWidth <= 1280 * 0.9)).toBe(true);
    // Read in order, the rows are the two credits, word for word, neither joined to the other.
    const words = lines.map((t) => t.text).join(' ');
    expect(words).toBe(`${RED} ${GRANNY}`);
    const starts = lines.findIndex((t) => t.text.startsWith('Old Village Granny'));
    expect(starts).toBeGreaterThan(0);
    expect(lines[starts - 1]!.text.endsWith('changed for StoryStage')).toBe(true);
  });

  it('takes longer to roll, since the wrapped rows are more', () => {
    const short: CreditBlock[] = [
      { heading: 'Cast', lines: [{ text: 'Red' }, { text: 'Granny' }] },
    ];
    expect(creditsLength(cast)).toBeGreaterThan(creditsLength(short));
  });

  it('wraps a long caption over lines on its panel, within the picture', () => {
    const { ctx, text, rects } = recorder();
    const long = `GRANNY: ${'Come in, come in, my dear, and sit by the fire. '.repeat(3).trim()}`;
    drawPart(ctx, { kind: 'film', at: 0, captions: [{ text: long }] }, size);
    expect(text.length).toBeGreaterThan(1);
    // The recorder's letters are 10 px wide.
    expect(text.every((t) => t.text.length * 10 <= 1280 * 0.86)).toBe(true);
    expect(text.map((t) => t.text).join(' ')).toBe(long);
    expect(rects.every((r) => r.w <= 1280 * 0.9)).toBe(true);
  });
});

describe('credits and captions fit any shape of picture (the owner, 27 Dec)', () => {
  const credits = (text: string, size = { width: 1280, height: 720 }) => {
    const r = recorder();
    const cast: CreditBlock[] = [{ heading: null, lines: [{ text }] }];
    drawPart(r.ctx, { kind: 'credits', blocks: cast, progress: 0.5 }, size);
    return r.text;
  };
  const px = (font: string) => Number(/(\d+)px/.exec(font)![1]);

  it('breaks a credit that is one very long word, instead of squeezing it', () => {
    const word = 'x'.repeat(150);
    const lines = credits(word).map((t) => t.text);
    expect(lines).toHaveLength(3);
    expect(lines.every((l) => l.length <= CREDIT_LINE_CHARS)).toBe(true);
    expect(lines.join('')).toBe(word);
  });

  it('gives letters twice as wide, as Chinese has, half as many to a row', () => {
    const lines = credits('猫'.repeat(70)).map((t) => t.text);
    expect(lines.map((l) => l.length)).toEqual([30, 30, 10]);
  });

  it('sizes the letters by the width of an upright picture', () => {
    expect(px(credits('Ana')[0]!.font)).toBe(29);
    // 60 letters of about half their height, in 90% of the picture.
    const upright = px(credits('Ana', { width: 1080, height: 1920 })[0]!.font);
    expect(upright * 0.6 * CREDIT_LINE_CHARS).toBeLessThanOrEqual(1080 * 0.9);
    const { ctx, text } = recorder();
    drawPart(
      ctx,
      { kind: 'film', at: 0, captions: [{ text: 'PIP: Hello.' }] },
      { width: 1080, height: 1920 },
    );
    expect(px(text[0]!.font)).toBe(Math.round(1080 * 0.045));
  });
});

describe('loadOverlayFonts', () => {
  it('loads the captions’ upright and italic faces and the title’s, before the first frame', async () => {
    const load = vi.fn(() => Promise.resolve([]));
    vi.stubGlobal('document', { fonts: { load } });
    try {
      await loadOverlayFonts();
      const fonts = load.mock.calls.map((c) => String((c as unknown[])[0]));
      expect(fonts).toContainEqual(expect.stringMatching(/^italic .*Atkinson Hyperlegible/));
      expect(fonts).toContainEqual(expect.stringMatching(/^\d+px .*Atkinson Hyperlegible/));
      expect(fonts).toContainEqual(expect.stringMatching(/Bricolage Grotesque/));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('loads them in a worker too, from its own fonts', async () => {
    const load = vi.fn(() => Promise.resolve([]));
    vi.stubGlobal('document', undefined);
    vi.stubGlobal('fonts', { load });
    try {
      await loadOverlayFonts();
      expect(load).toHaveBeenCalledTimes(3);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('goes on without them where there are no web fonts, or one fails', async () => {
    vi.stubGlobal('document', undefined);
    try {
      await expect(loadOverlayFonts()).resolves.toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
    vi.stubGlobal('document', { fonts: { load: () => Promise.reject(new Error('offline')) } });
    try {
      await expect(loadOverlayFonts()).resolves.toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
