/**
 * The report on an Alice world as a text file (the owner's ask, 31 Dec 2026): it can't be opened
 * again once the film is, so a learner can keep it. It says what the dialog says (`AliceReport`),
 * in the same order and words.
 */
import type { GapKind, ImportReport } from '@storystage/a3p-import';
import { walkProgram, type Program } from '@storystage/ast';
import { fitName, plainName, type FilmKind } from '@storystage/production';
import { words, type WordKey } from '../strings.ts';

/** The order the report's groups are shown in. */
export const KINDS: readonly GapKind[] = [
  'model',
  'setUp',
  'class',
  'block',
  'value',
  'event',
  'unknown',
];

export interface AliceReportContent {
  title: string;
  /** Which kind of film the import made of it, by its blocks. */
  filmKind: FilmKind;
  /** Whether anybody says or thinks something: it shows as captions, not Alice's bubbles. */
  captions?: boolean;
  report: ImportReport;
  /** The names of the models that came in with the world. */
  models?: readonly string[];
  /** The names of its sounds that came in. */
  sounds?: readonly string[];
  /** How many pictures came in, on its billboards and shapes. They have no names. */
  pictures?: number;
}

/** Whether a program has a say or a think anywhere. */
export function hasCaptions(program: Program): boolean {
  let found = false;
  walkProgram(program, (node) => {
    found ||=
      node.kind === 'call' &&
      node.callee.kind === 'story' &&
      (node.callee.name === 'say' || node.callee.name === 'think');
  });
  return found;
}

/** Each swap once, with how many objects had it. */
export function swapLines(swaps: ImportReport['swaps']): string[] {
  const lines = new Map<string, { what: string; model: string; count: number }>();
  for (const { what, model } of swaps) {
    const key = JSON.stringify([what, model]);
    lines.set(key, { what, model, count: (lines.get(key)?.count ?? 0) + 1 });
  }
  return [...lines.values()].map(({ what, model, count }) =>
    count === 1
      ? words.t('alice.swap', { what, model })
      : words.t('alice.swapMany', { what, model, count: String(count) }),
  );
}

/** Where a short wait was added, each script once. */
export function waitLines(where: readonly string[]): string[] {
  const scripts = new Map<string, number>();
  for (const script of where) scripts.set(script, (scripts.get(script) ?? 0) + 1);
  return [...scripts].map(([script, count]) =>
    count === 1
      ? words.t('alice.waitIn', { where: script })
      : words.t('alice.waitsIn', { where: script, count: String(count) }),
  );
}

/** The report's file name, from the world's title: "Moon walk - Alice report.txt". */
export const reportFileName = (title: string): string =>
  fitName(
    plainName(title, words.t('alice.export.world')),
    ` - ${words.t('alice.export.file')}.txt`,
  );

/**
 * The report as a file. It starts with a byte order mark, so Word reads it as UTF-8, and its lines
 * end as Windows's do, which every other device reads too.
 */
export const reportFile = (content: AliceReportContent): Uint8Array =>
  new TextEncoder().encode(`\uFEFF${reportText(content).replaceAll('\n', '\r\n')}`);

/** The report as plain text. */
export function reportText({
  title,
  filmKind,
  captions = false,
  report,
  models = [],
  sounds = [],
  pictures = 0,
}: AliceReportContent): string {
  const heading = words.t('alice.reportTitle', { title });
  const parts: string[] = [
    `${heading}\n${'='.repeat([...heading].length)}`,
    `${words.t(`alice.${filmKind}`)} ${words.t('alice.changeKind')}`,
    ...(captions ? [words.t('alice.captions')] : []),
  ];
  const list = (name: string, items: readonly string[], why?: string) => {
    if (items.length > 0)
      parts.push([name, ...(why ? [why] : []), ...items.map((item) => `- ${item}`)].join('\n'));
  };
  const kinds = KINDS.filter((k) => report.counts[k] > 0);
  if (kinds.length > 0) parts.push(words.plural('alice.gaps', report.gaps.length));
  else if (report.swaps.length === 0) parts.push(words.t('alice.allCame'));
  for (const kind of kinds)
    list(
      `${words.t(`alice.kind.${kind}` as WordKey)} (${report.counts[kind]})`,
      report.gaps.filter((g) => g.kind === kind).map((g) => `${g.what} (${g.where})\n  ${g.why}`),
    );
  list(
    words.t('alice.swaps', { count: String(report.swaps.length) }),
    swapLines(report.swaps),
    words.t('alice.swapsWhy'),
  );
  if (kinds.length === 0 && report.swaps.length > 0) parts.push(words.t('alice.restCame'));
  list(
    words.t('alice.waits', { count: String(report.waits.length) }),
    waitLines(report.waits),
    words.t('alice.waitsWhy'),
  );
  list(words.t('alice.came.models', { count: String(models.length) }), models);
  list(words.t('alice.came.sounds', { count: String(sounds.length) }), sounds);
  if (pictures > 0) parts.push(words.plural('alice.came.pictures', pictures));
  return `${parts.join('\n\n')}\n`;
}
