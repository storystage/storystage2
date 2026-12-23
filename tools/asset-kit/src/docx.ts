/**
 * Reads the words out of a Word file (.docx), paragraph by paragraph, with what helps to tell a
 * scene heading from a speech: its style, whether it's in a table, and its line breaks.
 * Deleted text (tracked changes), comments, headers and footers are left out.
 */
import { unzipSync } from 'fflate';

export interface Para {
  /** Its words. A line break typed with Shift+Enter is a newline. */
  text: string;
  /** Its Word style's name, in lower case ("heading 1", "character"), or ''. */
  style: string;
  /** A table row's cells, where the paragraph is a whole row. */
  cells?: string[];
}

export interface DocxText {
  paras: Para[];
  /** What the file holds that isn't in `paras`, in plain words. */
  notes: string[];
}

const MAX_XML = 40 * 1024 * 1024;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescapeXml = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, e: string) => {
    if (e[0] === '#') {
      const n = e[1]!.toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    }
    return ENTITIES[e] ?? all;
  });

const attribute = (tag: string, name: string) =>
  new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? '';

/** Style ids to names: Word in another language keeps the English name here. */
function styleNames(xml: string): Map<string, string> {
  const names = new Map<string, string>();
  for (const m of xml.matchAll(/<w:style\s[^>]*>[\s\S]*?<\/w:style>/g)) {
    const id = attribute(m[0].slice(0, m[0].indexOf('>') + 1), 'w:styleId');
    const name = /<w:name\s[^>]*w:val="([^"]*)"/.exec(m[0])?.[1] ?? id;
    if (id) names.set(id, unescapeXml(name).toLowerCase());
  }
  return names;
}

interface Row {
  cells: string[];
}

export function readDocx(bytes: Uint8Array): DocxText {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (f) =>
        /^word\/(document|styles|comments|footnotes)\.xml$/.test(f.name) &&
        f.originalSize < MAX_XML,
    });
  } catch {
    throw new Error(
      "This file isn't a Word .docx file, or it's damaged. In Word, choose File, Save As, Word Document (.docx).",
    );
  }
  const document = files['word/document.xml'];
  if (!document)
    throw new Error(
      "This file isn't a Word .docx file. In Word, choose File, Save As, Word Document (.docx).",
    );
  const decode = (b: Uint8Array) => new TextDecoder('utf-8').decode(b);
  const xml = decode(document);
  const styles = files['word/styles.xml']
    ? styleNames(decode(files['word/styles.xml']))
    : new Map();
  const notes: string[] = [];

  const out: Para[] = [];
  /** Paragraphs being read: a text box's paragraph sits inside another. */
  const open: { text: string; style: string }[] = [];
  const tables: { row: Row | null; cell: string[] | null }[] = [];
  let skip = 0; // inside deleted text, a moved-away passage, or a second copy of a text box
  let inText = false;
  let pictures = 0;
  let deleted = 0;
  const SKIPPED = new Set(['w:del', 'w:moveFrom', 'mc:Fallback', 'w:instrText']);

  const finish = (p: { text: string; style: string }) => {
    const text = p.text
      .replace(/\u00a0/g, ' ')
      .replace(/[ \t]+\n/g, '\n')
      .trim();
    const cell = tables.at(-1)?.cell;
    if (cell) {
      if (text) cell.push(text);
      return;
    }
    out.push({ text, style: p.style });
  };

  for (const m of xml.matchAll(/<(\/?)([\w:]+)([^>]*?)(\/?)>|([^<]+)/g)) {
    if (m[5] !== undefined) {
      if (inText && skip === 0 && open.length) open.at(-1)!.text += unescapeXml(m[5]);
      continue;
    }
    const [tag, closing, name, , selfClosing] = m;
    if (SKIPPED.has(name!)) {
      if (selfClosing) continue;
      if (!closing && name === 'w:del') deleted++;
      skip += closing ? -1 : 1;
      continue;
    }
    if (skip > 0) continue;
    const p = open.at(-1);
    switch (name) {
      case 'w:p':
        if (selfClosing) finish({ text: '', style: '' });
        else if (closing) finish(open.pop() ?? { text: '', style: '' });
        else open.push({ text: '', style: '' });
        break;
      case 'w:pStyle':
        if (p)
          p.style = styles.get(attribute(tag, 'w:val')) ?? attribute(tag, 'w:val').toLowerCase();
        break;
      case 'w:t':
        inText = !closing && !selfClosing;
        break;
      case 'w:tab':
        // A tab stop's setting is a w:tab too, but it has a value.
        if (p && !attribute(tag, 'w:val')) p.text += '\t';
        break;
      case 'w:br':
      case 'w:cr':
        if (p && !closing && attribute(tag, 'w:type') !== 'page') p.text += '\n';
        break;
      case 'w:noBreakHyphen':
        if (p) p.text += '-';
        break;
      case 'w:drawing':
      case 'w:pict':
        if (!closing) pictures++;
        break;
      case 'w:tbl':
        if (closing) tables.pop();
        else tables.push({ row: null, cell: null });
        break;
      case 'w:tr': {
        const t = tables.at(-1);
        if (!t) break;
        if (!closing) t.row = { cells: [] };
        else if (t.row) {
          const cells = t.row.cells;
          t.row = null;
          const outer = tables.at(-2)?.cell;
          if (outer) outer.push(...cells.filter(Boolean));
          else if (cells.some(Boolean))
            out.push({ text: cells.filter(Boolean).join('\t'), style: '', cells });
        }
        break;
      }
      case 'w:tc': {
        const t = tables.at(-1);
        if (!t) break;
        if (!closing) t.cell = [];
        else {
          t.row?.cells.push((t.cell ?? []).join('\n'));
          t.cell = null;
        }
        break;
      }
    }
  }
  if (deleted)
    notes.push(
      'It has tracked changes: text marked as deleted is left out, and added text is kept.',
    );
  if (files['word/comments.xml']) notes.push("It has comments, which aren't part of the script.");
  if (files['word/footnotes.xml'] && /<w:footnoteReference/.test(xml))
    notes.push("It has footnotes, which aren't part of the script.");
  if (pictures)
    notes.push(
      `It has ${pictures} picture${pictures === 1 ? '' : 's'}, which a script can't hold.`,
    );
  return { paras: out, notes };
}
