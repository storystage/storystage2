import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseDeck, SlidesError } from './parse.ts';

const ROOT = resolve(import.meta.dirname, '../../..');
const SLIDES = join(ROOT, 'docs/curriculum/teacher-pack/slides');
const decks = readdirSync(SLIDES).filter((f) => f.endsWith('.md') && f !== 'README.md');

describe('the teacher pack’s slides', () => {
  it('has a deck for each of the nine use cases', () => {
    const cases = decks
      .map((f) => parseDeck(readFileSync(join(SLIDES, f), 'utf8'), f))
      .filter((deck) => !deck.label)
      .map((deck) => deck.useCase);
    expect(cases.sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('calls a lesson that isn’t a use case by its own label', () => {
    const file = '10-mark-the-spot.md';
    expect(parseDeck(readFileSync(join(SLIDES, file), 'utf8'), file).label).toBe('Extra lesson');
  });

  it.each(decks)('%s reads, and its pictures are there', (file) => {
    const deck = parseDeck(readFileSync(join(SLIDES, file), 'utf8'), file);
    expect(file.startsWith(String(deck.useCase).padStart(2, '0'))).toBe(true);
    for (const slide of deck.slides)
      if (slide.picture)
        expect(
          existsSync(join(ROOT, 'website/screenshots', slide.picture)) ||
            existsSync(join(SLIDES, 'pictures', slide.picture)),
          `${file}: ${slide.picture}`,
        ).toBe(true);
  });
});

describe('parseDeck', () => {
  const head = '---\ncase: 2\ntitle: A test\nages: 7–9\n---\n';

  it('reads slides, items, blocks, pictures and notes', () => {
    const deck = parseDeck(
      `${head}\n# A test\n\nThe summary.\n> Before the lesson.\n\n## blocks | Three hops\n\n- loop | count up to 3\n  - yours | rabbit hop\n\nThe words.\npicture: blocks.png\n> A note.\n`,
    );
    expect(deck).toMatchObject({
      useCase: 2,
      title: 'A test',
      ages: '7–9',
      summary: 'The summary.',
      notes: ['Before the lesson.'],
    });
    expect(deck.slides).toEqual([
      {
        kind: 'blocks',
        title: 'Three hops',
        items: [
          { text: 'count up to 3', level: 0, numbered: false, family: 'loop' },
          { text: 'rabbit hop', level: 1, numbered: false, family: 'yours' },
        ],
        paragraphs: ['The words.'],
        picture: 'blocks.png',
        notes: ['A note.'],
        line: 12,
      },
    ]);
  });

  it('names the line of a mistake', () => {
    expect(() => parseDeck(`${head}\n## slide | Oops\n`)).toThrow(SlidesError);
    expect(() => parseDeck(`${head}\n## slide | Oops\n`)).toThrow(/line 7: "slide" is not a kind/);
    expect(() => parseDeck(`${head}\n## blocks | B\n- jump | rabbit\n`)).toThrow(
      /not a block family/,
    );
    expect(() => parseDeck('## steps | No header\n')).toThrow(/no case/);
    expect(() => parseDeck(`${head}\n## ask | Why?\n> Say: "Think."\n`)).toThrow(
      /needs its answer/,
    );
    expect(() => parseDeck(`${head}\n## steps | S\n- a\n> Ask: "Why?"\n`)).toThrow(
      /needs its answer/,
    );
    expect(() => parseDeck(`${head}\n## ask | Why?\n> Answer: because.\n`)).not.toThrow();
  });
});
