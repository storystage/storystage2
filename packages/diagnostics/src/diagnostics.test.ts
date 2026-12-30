import { BROWSER_POLICY, type PolicyInForce } from '@storystage/host';
import { afterEach, describe, expect, it } from 'vitest';
import enGB from './strings/en-GB.json' with { type: 'json' };
import {
  LINE_LENGTH,
  LOG_LINES,
  ProblemLog,
  logProblem,
  problemLog,
  startProblemLog,
  stopProblemLog,
  type LogScope,
} from './log.ts';
import { fault } from './fault.ts';
import { problemReport, reportName, type Environment } from './report.ts';
import { scrub } from './scrub.ts';

// Key-shaped strings are made at run time, never written out (CLAUDE.md, the key rule).
const KEY = ['sk', 'ant', 'api03', 'x'.repeat(16) + '9Q'].join('-');
const TOKEN = ['a1B2', 'c3D4'.repeat(9)].join('');

describe('scrub', () => {
  it('takes out keys and key-shaped tokens', () => {
    expect(scrub(`sent ${KEY} to the server`)).toBe('sent (hidden) to the server');
    expect(scrub(`token=${TOKEN}`)).toBe('token=(hidden)');
    expect(scrub('Frame 12 came out empty after 3000 ms')).toBe(
      'Frame 12 came out empty after 3000 ms',
    );
  });

  it('takes out email addresses, user names in paths, and queries', () => {
    expect(scrub('from sam.jones@school.example.org')).toBe('from (an email address)');
    expect(scrub('C:\\Users\\SamJones\\Documents\\film.storystage')).toBe(
      'C:\\Users\\…\\Documents\\film.storystage',
    );
    expect(scrub('/home/sam/x and /Users/ana/y')).toBe('/home/…/x and /Users/…/y');
    expect(scrub('https://studio.test/speech/kokoro/a.bin?sha256=abc#x failed')).toBe(
      'https://studio.test/speech/kokoro/a.bin failed',
    );
  });

  it('takes out pupils’ names, whole words only, longest first, in any case', () => {
    const names = ['Ana', 'Ana Maria', 'Zoë', 'J'];
    expect(scrub('Ana Maria’s film, and ANA’s, and zoë’s', names)).toBe(
      '(a name)’s film, and (a name)’s, and (a name)’s',
    );
    // Not inside other words, and a one-letter name is left.
    expect(scrub('Banana and Jam', names)).toBe('Banana and Jam');
  });
});

describe('the problem log', () => {
  afterEach(() => stopProblemLog());

  it('keeps errors and warnings, scrubbed, the newest 200, each cut to length', () => {
    let now = 0;
    const log = new ProblemLog(() => now);
    now = 1500;
    log.add('error', `key ${KEY} leaked`);
    log.add('warning', 'slow');
    expect(log.lines()).toEqual([
      { at: 1.5, kind: 'error', text: 'key (hidden) leaked' },
      { at: 1.5, kind: 'warning', text: 'slow' },
    ]);
    for (let i = 0; i < LOG_LINES + 5; i++) log.add('error', `line ${i} ${'x'.repeat(600)}`);
    expect(log.lines()).toHaveLength(LOG_LINES);
    expect(log.lines()[0]!.text.startsWith('line 5 ')).toBe(true);
    expect(log.lines()[0]!.text).toHaveLength(LINE_LENGTH);
  });

  /** A page's console and events, with the log started on them. */
  function page() {
    const shown: unknown[][] = [];
    const listeners = new Map<string, (e: unknown) => void>();
    const scope: LogScope = {
      console: {
        error: (...p: unknown[]) => void shown.push(['error', ...p]),
        warn: (...p: unknown[]) => void shown.push(['warn', ...p]),
      },
      addEventListener: (type, l) => void listeners.set(type, l),
      removeEventListener: (type) => void listeners.delete(type),
    };
    const log = startProblemLog(scope);
    const lines = () => log.lines().map((l) => `${l.kind}: ${l.text}`);
    return { shown, listeners, scope, log, lines };
  }
  /** An error with a stack that says no place. */
  const bare = (error: Error) => Object.assign(error, { stack: '' });

  it('hears of our own problems, libraries’ and uncaught ones, and the console shows them whole', () => {
    const { shown, listeners, scope, log, lines } = page();
    expect(problemLog()).toBe(log);
    expect(startProblemLog(scope)).toBe(log);
    const ours = bare(new TypeError('x is undefined'));
    logProblem('The scene view could not make its stage.', ours);
    logProblem('The study log is full.');
    scope.console.error('It broke');
    scope.console.warn('It was slow');
    listeners.get('error')!({ message: 'Script error', error: bare(new TypeError('y')) });
    listeners.get('unhandledrejection')!({ reason: bare(new Error('no WebGL')) });
    expect(shown).toEqual([
      ['error', 'The scene view could not make its stage.', ours],
      ['error', 'The study log is full.'],
      ['error', 'It broke'],
      ['warn', 'It was slow'],
    ]);
    expect(lines()).toEqual([
      'error: The scene view could not make its stage. (TypeError)',
      'error: The study log is full.',
      'error: A library’s error.',
      'warning: A library’s warning.',
      'error: An error nothing caught. (TypeError)',
      'error: A promise nothing caught. (Error)',
    ]);
    stopProblemLog();
    expect(listeners.size).toBe(0);
    expect(problemLog()).toBeNull();
  });

  it('never holds an error’s own words, whichever way they came', () => {
    const { listeners, scope, lines } = page();
    const said = (kind = Error) => new kind('No voice for Marigold\n    at Marigold (the ball)');
    const named = Object.assign(said(), { name: 'Marigold’s error' });
    logProblem('It broke.', said());
    logProblem('It broke.', new Error('It broke', { cause: said(RangeError) }));
    logProblem('It broke.', named);
    logProblem('It broke.', { name: 'Marigold', message: 'Marigold' });
    logProblem('It broke.', 'Marigold');
    scope.console.error('%s broke', 'Marigold', said());
    scope.console.error({ hero: 'Marigold' });
    scope.console.warn('Marigold has no texture');
    listeners.get('error')!({ message: 'Marigold', error: said() });
    listeners.get('error')!({ message: 'Marigold', filename: 'Marigold.js' });
    listeners.get('unhandledrejection')!({ reason: 'Marigold' });
    listeners.get('unhandledrejection')!({ reason: { hero: 'Marigold' } });
    expect(lines()).toHaveLength(12);
    expect(lines().join('\n')).not.toContain('Marigold');
    expect(lines()[1]).toMatch(/^error: It broke\. \(Error at .+; from RangeError at .+\)$/);
    expect(lines()[5]).toMatch(/^error: A library’s error\. \(Error at /);
  });
});

describe('an error’s kind and place', () => {
  /** An error as another browser made it. */
  const made = (stack: string, message = 'Marigold isn’t here', name = 'TypeError') =>
    Object.assign(new Error(message), { name, stack });

  it('is read from Chrome’s and Edge’s stacks, past a message of several lines', () => {
    const message = 'Marigold\n    at Marigold.js:1:2\nisn’t here';
    expect(
      fault(
        made(
          [
            `TypeError: ${message}`,
            '    at draw (https://studio.test/assets/index-B3x_9.js:10:20)',
            '    at async Promise.all (index 0)',
            '    at new Stage (http://tauri.localhost/assets/stage.js?v=1:3:14)',
            '    at C:\\Users\\Sam\\studio\\src\\App.tsx:7:8',
            '    at async file:///home/sam/log.mjs:5:6',
            '    at fifth (https://studio.test/assets/more.js:1:1)',
          ].join('\n'),
          message,
        ),
      ),
    ).toBe('(TypeError at index-B3x_9.js:10:20, stage.js:3:14, App.tsx:7:8, log.mjs:5:6)');
  });

  it('is read from Safari’s and Firefox’s stacks', () => {
    expect(
      fault(
        made(
          [
            'draw@tauri://localhost/assets/index-B3x.js:10:20',
            '[native code]',
            '@https://studio.test/assets/stage.js:3:14',
            'https://studio.test/assets/bare.js:5:6',
            '',
          ].join('\n'),
        ),
      ),
    ).toBe('(TypeError at index-B3x.js:10:20, stage.js:3:14, bare.js:5:6)');
  });

  it('is the kind alone without a stack, and nothing for what isn’t an error', () => {
    expect(fault(made(''))).toBe('(TypeError)');
    expect(fault(made('', '', 'x'.repeat(41)))).toBe('(Error)');
    for (const other of [undefined, null, 'Marigold', 3, { message: 'Marigold' }])
      expect(fault(other)).toBe('');
  });

  it('stops at an error that caused itself, and one that can’t be read', () => {
    const round = made('');
    round.cause = round;
    expect(fault(round)).toBe('(TypeError; from TypeError; from TypeError; from TypeError)');
    const shut = Object.defineProperty(made(''), 'cause', {
      get: () => {
        throw new Error('Marigold');
      },
    });
    expect(fault(shut)).toBe('(TypeError)');
  });

  it('is quick on a long, hostile stack', () => {
    const t0 = performance.now();
    for (const line of [
      'at ' + 'a.'.repeat(100_000),
      ('at ' + 'a.js'.repeat(200) + '\n').repeat(200),
    ])
      fault(made(line));
    expect(performance.now() - t0).toBeLessThan(1_000);
  });
});

describe('the problem report', () => {
  const environment: Environment = {
    userAgent: 'Mozilla/5.0 (X11; CrOS x86_64) Chrome/142.0',
    language: 'en-GB',
    screen: { width: 1366, height: 768, scale: 1 },
    crossOriginIsolated: false,
    webgl2: true,
    webgpu: false,
    encoder: true,
  };

  it('says what it holds, plainly, and ends with the recent problems', () => {
    const text = problemReport({
      when: '2026-11-14T20:00:00.000Z',
      version: null,
      browserVersion: '0.1.3',
      build: 'abc1234',
      environment,
      policy: BROWSER_POLICY,
      selftest: '7 of 7 checks passed (14.0 s).\n\nSELFTEST PASS',
      problems: [{ at: 3.2, kind: 'error', text: 'Speak line was closed.' }],
    });
    expect(text).toMatch(/^StoryStage problem report, made 2026-11-14T20:00:00.000Z\n/);
    for (const line of [
      'StoryStage: the browser version, 0.1.3',
      'Build: abc1234',
      'Can make an MP4 here: yes',
      'Cross-origin isolated (needed for speech): no',
      'prompter.level: off',
      'The school set: nothing',
      'SELFTEST PASS',
      '3.2 s, error: Speak line was closed.',
    ])
      expect(text).toContain(line);
  });

  it('names the school only when the settings are its own (spec 05 section 3.9)', () => {
    const about = (policy: Partial<PolicyInForce>) =>
      problemReport({
        when: '2026-12-29T10:00:00.000Z',
        version: '1.0.0',
        browserVersion: '0.1.3',
        environment,
        policy: { ...BROWSER_POLICY, source: 'file', set: ['editor.locked'], ...policy },
        selftest: null,
        problems: null,
      });
    expect(about({})).toContain('The school set: editor.locked');
    const notTheirs = about({ trusted: false });
    expect(notTheirs).toContain('Settings in use: editor.locked');
    expect(notTheirs).not.toMatch(/school/i);
  });

  it('says whether updates install by themselves, where the school decides', () => {
    const line = (automatic: boolean | null) =>
      problemReport({
        when: '2026-12-26T10:00:00.000Z',
        version: '1.0.0',
        browserVersion: '0.1.3',
        environment,
        policy: { ...BROWSER_POLICY, update: { channel: 'stable', pin: null, automatic } },
        selftest: null,
        problems: null,
      })
        .split('\n')
        .find((l) => l.startsWith('update.automatic'));
    expect([line(true), line(false), line(null)]).toEqual([
      'update.automatic: true',
      'update.automatic: false',
      'update.automatic: not set',
    ]);
  });

  it('holds no key and no pupil’s name, wherever they came from', () => {
    const text = problemReport({
      when: '2026-11-14T20:00:00.000Z',
      version: '2.0.0',
      browserVersion: '0.1.3',
      environment,
      policy: { ...BROWSER_POLICY, diagnostic: `line 3: ${KEY} isn't a setting` },
      selftest: 'Sam’s film opened differently',
      problems: [{ at: 1, kind: 'warning', text: 'Saving Sam’s film' }],
      names: ['Sam'],
    });
    expect(text).not.toContain(KEY);
    expect(text).not.toMatch(/\bSam\b/);
    expect(text).toContain('(a name)’s film opened differently');
  });

  it('says so when nothing was kept, or nothing went wrong, or the self-test wasn’t run', () => {
    const base = {
      when: '2026-11-14T20:00:00.000Z',
      version: null,
      browserVersion: '0.1.3',
      environment,
      policy: BROWSER_POLICY,
    };
    expect(problemReport({ ...base, selftest: null, problems: [] })).toContain(
      'None since StoryStage started.',
    );
    const none = problemReport({ ...base, selftest: null, problems: null });
    expect(none).toContain('Problems aren’t being kept on this page.');
    expect(none).toContain('The self-test wasn’t run.');
  });

  it('gives the start-up timings and memory, saying where the browser doesn’t', () => {
    const base = {
      when: '2026-11-14T20:00:00.000Z',
      version: null,
      browserVersion: '0.1.3',
      policy: BROWSER_POLICY,
      selftest: null,
      problems: [],
    };
    const text = problemReport({
      ...base,
      environment: {
        ...environment,
        timings: { firstPaintMs: 412, interactiveMs: 380, heapMb: null },
      },
    });
    expect(text).toContain('== Timings on this device ==');
    expect(text).toContain('First paint: 412 ms after the page started to load');
    expect(text).toContain('JavaScript memory in use: this browser doesn’t say');
    expect(problemReport({ ...base, environment })).not.toContain('Timings on this device');
  });

  it('names its file by the date only', () => {
    expect(reportName('2026-11-14T20:00:00.000Z')).toBe('StoryStage problem report 2026-11-14.txt');
  });

  it('has no empty phrase, and only plain {name} gaps', () => {
    for (const [key, phrase] of Object.entries(enGB)) {
      expect(phrase.trim(), key).not.toBe('');
      expect(phrase.replace(/\{\w+\}/g, ''), key).not.toMatch(/[{}]/);
    }
  });
});
