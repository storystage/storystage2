import type { TestCase, TestResult } from '@playwright/test/reporter';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SecondTryReporter, { summary, warnings } from './second-try.ts';

const test = (id: string) =>
  ({
    id,
    title: `the ${id} test`,
    expectedStatus: 'passed',
    location: { file: `${process.cwd()}/apps/studio/e2e/${id}.e2e.ts`, line: 12, column: 1 },
  }) as TestCase;
const result = (status: TestResult['status'], message?: string) =>
  ({ status, error: message === undefined ? undefined : { message } }) as TestResult;

describe('Tests that pass only on their second try', () => {
  afterEach(() => vi.restoreAllMocks());

  it('names one that failed and then passed, and no other', () => {
    vi.stubEnv('GITHUB_STEP_SUMMARY', '');
    const said = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const reporter = new SecondTryReporter();
    reporter.onTestEnd(test('steady'), result('passed'));
    reporter.onTestEnd(test('broken'), result('failed', 'no'));
    reporter.onTestEnd(test('broken'), result('failed', 'no'));
    reporter.onTestEnd(
      test('shaky'),
      result('timedOut', '\u001b[31mTimed out: 5 s\u001b[39m\nmore'),
    );
    reporter.onTestEnd(test('shaky'), result('passed'));
    reporter.onEnd();
    expect(said.mock.calls).toEqual([
      [
        '::warning file=apps/studio/e2e/shaky.e2e.ts,line=12,title=Passed only on its second try::the shaky test%0ATimed out: 5 s',
      ],
    ]);
    vi.unstubAllEnvs();
  });

  it('says nothing when every test passed the first time', () => {
    expect(warnings([])).toEqual([]);
    expect(summary([])).toBe('');
  });

  it('keeps a table row whole', () => {
    const page = summary([
      { title: 'a | b', file: 'x.e2e.ts', line: 3, error: 'one\ntwo \\| three' },
    ]);
    expect(page).toContain('| a \\| b | x.e2e.ts:3 | one two \\\\\\| three |');
  });
});
