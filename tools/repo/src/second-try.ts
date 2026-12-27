import { appendFileSync } from 'node:fs';
import { relative } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import type { Reporter, TestCase, TestResult } from '@playwright/test/reporter';

/** A browser test that failed, then passed when it was tried again. */
export interface SecondTry {
  title: string;
  file: string;
  line: number;
  /** The first line of what went wrong. */
  error: string;
}

/** GitHub's own escapes for the text and the settings of a workflow command. */
const inText = (text: string) =>
  text.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
const inSetting = (text: string) => inText(text).replace(/:/g, '%3A').replace(/,/g, '%2C');

/** One warning for each test, which GitHub shows on the run and beside the test's own line. */
export function warnings(tests: readonly SecondTry[]): string[] {
  return tests.map(
    ({ title, file, line, error }) =>
      `::warning file=${inSetting(file)},line=${line},title=Passed only on its second try::${inText(`${title}\n${error}`)}`,
  );
}

/** The list for the run's summary page. */
export function summary(tests: readonly SecondTry[]): string {
  if (tests.length === 0) return '';
  const cell = (text: string) => text.replace(/[\\|]/g, '\\$&').replace(/\s+/g, ' ');
  return [
    '### Passed only on the second try',
    '',
    'The check is green, but these failed the first time. The fault may be real: find out why.',
    '',
    '| Test | Where | What went wrong |',
    '|---|---|---|',
    ...tests.map((t) => `| ${cell(t.title)} | ${cell(t.file)}:${t.line} | ${cell(t.error)} |`),
    '',
  ].join('\n');
}

/**
 * Names every browser test that passed only when it was tried again. GitHub counts such a run as
 * passed, so a real fault hid that way for a day: Full screen, 27 Dec 2026 (#1491).
 */
export default class SecondTryReporter implements Reporter {
  private readonly failed = new Map<string, string>();
  private readonly found: SecondTry[] = [];

  onTestEnd(test: TestCase, result: TestResult): void {
    if (result.status !== test.expectedStatus) {
      const error = stripVTControlCharacters(result.error?.message ?? result.status)
        .trim()
        .split('\n')[0]!;
      if (!this.failed.has(test.id)) this.failed.set(test.id, error);
      return;
    }
    const error = this.failed.get(test.id);
    if (error === undefined) return;
    this.found.push({
      title: test.title,
      file: relative(process.cwd(), test.location.file).replaceAll('\\', '/'),
      line: test.location.line,
      error,
    });
  }

  onEnd(): void {
    for (const line of warnings(this.found)) console.log(line);
    const page = process.env.GITHUB_STEP_SUMMARY;
    if (page && this.found.length > 0) appendFileSync(page, summary(this.found));
  }

  printsToStdio(): boolean {
    return false;
  }
}
