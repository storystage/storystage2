import {
  logProblem,
  problemReport,
  startProblemLog,
  stopProblemLog,
} from '@storystage/diagnostics';
import { BROWSER_POLICY } from '@storystage/host';
import { ProductionSession, demoProduction, writeArchive } from '@storystage/production';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// The report leaves films out (problem.help), so it never holds an error's own words: these two
// quote a film's names, with nothing on a class list to take them out by (found by D, 26 Dec).
let log: ReturnType<typeof startProblemLog>;
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  log = startProblemLog();
});
afterEach(() => {
  stopProblemLog();
  vi.restoreAllMocks();
});

const report = () =>
  problemReport({
    when: '2026-12-26T09:00:00.000Z',
    version: null,
    browserVersion: '0.1.3',
    environment: {
      userAgent: 'a browser',
      language: 'en-GB',
      screen: { width: 1366, height: 768, scale: 1 },
      crossOriginIsolated: false,
      webgl2: true,
      webgpu: false,
      encoder: true,
    },
    policy: BROWSER_POLICY,
    selftest: null,
    problems: log.lines(),
  });

const thrownBy = (run: () => unknown): Error => {
  try {
    run();
  } catch (e) {
    return e as Error;
  }
  throw new Error('Nothing was thrown.');
};

it.each([
  [
    'a film whose code names something twice',
    'Marigold',
    () => {
      const p = demoProduction();
      const types = p.program.types.map((type) => ({ ...type, name: 'Marigold' }));
      const program = { ...p.program, types };
      new ProductionSession(p).load({ ...p, program });
    },
  ],
  [
    'a file in a film with a name it can’t have',
    'Marigold',
    () => writeArchive([{ name: '../Marigold.glb', bytes: new Uint8Array() }]),
  ],
])('the report never quotes %s', (_, name, run) => {
  const error = thrownBy(run);
  expect(error.message).toContain(name);
  logProblem('The film could not be opened.', error);
  console.error(error);
  window.dispatchEvent(new ErrorEvent('error', { error, message: error.message }));
  expect(log.lines()).toHaveLength(3);
  expect(report()).toMatch(/error: The film could not be opened\. \(Error at [\w.-]+:\d+:\d+/);
  expect(report()).not.toContain(name);
});
