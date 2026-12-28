/**
 * Reads one use case's slides, written as Markdown (`docs/curriculum/teacher-pack/slides/*.md`).
 *
 * ```
 * ---
 * case: 1
 * title: A traditional tale in scenes
 * ages: 6–8
 * ---
 *
 * ## lesson | Lesson 1: the story in parts
 * - retell the tale in order        (a bullet; two more spaces for each level in)
 * 1. a numbered step
 * picture: storyboard.png          (from website/screenshots)
 * Any other line is a paragraph.
 * > What the teacher says or does (the speaker notes)
 * ```
 *
 * Each `## kind | title` starts a slide. The kinds are in `KINDS`.
 */

export const KINDS = ['lesson', 'steps', 'ask', 'blocks', 'picture', 'check', 'words'] as const;
export type Kind = (typeof KINDS)[number];

/** A block's family: its colour in the Blocks editor (packages/ui tokens.ts). */
export const FAMILIES = [
  'move',
  'speech',
  'camera',
  'look',
  'sound',
  'question',
  'yours',
  'loop',
  'control',
  'event',
] as const;
export type Family = (typeof FAMILIES)[number];

export interface Item {
  readonly text: string;
  /** 0 for the outermost, 1 for one level in, and so on. */
  readonly level: number;
  readonly numbered: boolean;
  /** A block's family, on a `blocks` slide: `- loop | count up to 3`. */
  readonly family?: Family;
}

export interface Slide {
  readonly kind: Kind;
  readonly title: string;
  readonly items: readonly Item[];
  readonly paragraphs: readonly string[];
  readonly picture?: string;
  readonly notes: readonly string[];
  /** The Markdown line the slide starts on, for messages. */
  readonly line: number;
}

export interface Deck {
  /** The number its file starts with: the use case's, or the next one for an extra lesson. */
  readonly useCase: number;
  /** What the title slide calls it, when it isn't a use case: `label: Extra lesson`. */
  readonly label?: string;
  readonly title: string;
  readonly ages: string;
  /** The title slide's words under the title. */
  readonly summary: string;
  /** The title slide's speaker notes: `>` lines before the first slide. */
  readonly notes: readonly string[];
  readonly slides: readonly Slide[];
}

export class SlidesError extends Error {}

export function parseDeck(markdown: string, file = 'slides'): Deck {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const fail = (line: number, why: string): never => {
    throw new SlidesError(`${file}, line ${line}: ${why}`);
  };

  const head: Record<string, string> = {};
  let at = 0;
  if (lines[0]?.trim() === '---') {
    at = 1;
    while (at < lines.length && lines[at]?.trim() !== '---') {
      const m = /^([a-z]+):\s*(.*)$/.exec(lines[at] ?? '');
      if (!m) fail(at + 1, 'the header has a line that is not "name: value"');
      else head[m[1] as string] = (m[2] as string).trim();
      at++;
    }
    if (at >= lines.length) fail(1, 'the header has no closing ---');
    at++;
  }
  for (const name of ['case', 'title', 'ages'])
    if (!head[name]) fail(1, `the header has no ${name}`);
  const useCase = Number(head.case);
  if (!Number.isInteger(useCase)) fail(1, 'case is not a whole number');

  const summary: string[] = [];
  const titleNotes: string[] = [];
  const slides: Slide[] = [];
  let current: {
    kind: Kind;
    title: string;
    items: Item[];
    paragraphs: string[];
    picture?: string;
    notes: string[];
    line: number;
  } | null = null;

  for (; at < lines.length; at++) {
    const raw = lines[at] ?? '';
    const n = at + 1;
    if (raw.trim() === '' || raw.startsWith('# ')) continue;

    const slide = /^## +([a-z]+) *\| *(.+)$/.exec(raw);
    if (slide) {
      const kind = slide[1] as Kind;
      if (!KINDS.includes(kind)) fail(n, `"${kind}" is not a kind of slide (${KINDS.join(', ')})`);
      current = {
        kind,
        title: (slide[2] as string).trim(),
        items: [],
        paragraphs: [],
        notes: [],
        line: n,
      };
      slides.push(current);
      continue;
    }
    if (raw.startsWith('##')) fail(n, 'a slide heading is "## kind | title"');

    const note = /^> ?(.*)$/.exec(raw);
    if (note) {
      (current ? current.notes : titleNotes).push((note[1] as string).trim());
      continue;
    }
    if (!current) {
      summary.push(raw.trim());
      continue;
    }
    const picture = /^picture: *(.+)$/.exec(raw);
    if (picture) {
      if (current.picture) fail(n, 'a slide has one picture');
      current.picture = (picture[1] as string).trim();
      continue;
    }
    const item = /^( *)(-|\d+\.) +(.+)$/.exec(raw);
    if (item) {
      const indent = (item[1] as string).length;
      if (indent % 2) fail(n, 'indent a bullet by two spaces for each level');
      let text = (item[3] as string).trim();
      let family: Family | undefined;
      const block = /^([a-z]+) *\| *(.+)$/.exec(text);
      if (current.kind === 'blocks') {
        if (!block) fail(n, 'a block is "- family | words"');
        else {
          if (!FAMILIES.includes(block[1] as Family))
            fail(n, `"${block[1]}" is not a block family (${FAMILIES.join(', ')})`);
          family = block[1] as Family;
          text = (block[2] as string).trim();
        }
      }
      current.items.push({ text, level: indent / 2, numbered: item[2] !== '-', family });
      continue;
    }
    current.paragraphs.push(raw.trim());
  }

  if (!slides.length) fail(1, 'there are no slides');
  for (const s of slides) {
    if (s.kind === 'picture' && !s.picture) fail(s.line, 'a picture slide needs a picture');
    if (s.kind === 'blocks' && !s.items.length) fail(s.line, 'a blocks slide needs blocks');
    // Every question or challenge set for the class has its answer in the notes, for the teacher.
    const asks = s.kind === 'ask' || s.notes.some((n) => /^(Ask|Stretch|Challenge)\b/.test(n));
    if (asks && !s.notes.some((n) => /^Answers?\b/.test(n)))
      fail(s.line, 'a question or challenge needs its answer in the notes ("> Answer: …")');
  }
  return {
    useCase,
    ...(head.label ? { label: head.label } : {}),
    title: head.title as string,
    ages: head.ages as string,
    summary: summary.join(' '),
    notes: titleNotes,
    slides,
  };
}
