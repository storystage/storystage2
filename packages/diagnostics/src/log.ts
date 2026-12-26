/**
 * The studio's recent problems, for Report a problem (WP18.5): StoryStage's own (`logProblem`),
 * what libraries wrote to `console.error` and `console.warn`, and errors nothing caught, since
 * StoryStage started. Kept in memory only, the newest 200. Nothing is written to the device or
 * sent anywhere.
 *
 * The report leaves films out, so no line holds an error's own words, which may quote one: only
 * our own fixed sentences, and each error's kind and place (`fault.ts`).
 */
import { fault } from './fault.ts';
import { scrub } from './scrub.ts';
import { t } from './strings.ts';

export const LOG_LINES = 200;
export const LINE_LENGTH = 500;

export interface LogLine {
  /** Seconds since the log started. */
  readonly at: number;
  readonly kind: 'error' | 'warning';
  readonly text: string;
}

/** What `startProblemLog` watches: `window` and `console` in the studio, fakes in tests. */
export interface LogScope {
  readonly console: Pick<Console, 'error' | 'warn'>;
  addEventListener(type: 'error' | 'unhandledrejection', listener: (e: unknown) => void): void;
  removeEventListener(type: 'error' | 'unhandledrejection', listener: (e: unknown) => void): void;
}

export class ProblemLog {
  readonly #lines: LogLine[] = [];
  readonly #started: number;
  readonly #now: () => number;

  constructor(now: () => number = () => performance.now()) {
    this.#now = now;
    this.#started = now();
  }

  /**
   * Keeps one line, scrubbed and cut to length; the oldest goes once there are 200. `sentence`
   * is one of ours, whole and fixed: of `error`, only its kind and place are kept.
   */
  add(kind: LogLine['kind'], sentence: string, error?: unknown): void {
    const text = scrub(`${sentence} ${fault(error)}`).trim();
    this.#lines.push({
      at: Math.round((this.#now() - this.#started) / 100) / 10,
      kind,
      text: text.length > LINE_LENGTH ? `${text.slice(0, LINE_LENGTH - 1)}…` : text,
    });
    if (this.#lines.length > LOG_LINES) this.#lines.shift();
  }

  lines(): readonly LogLine[] {
    return [...this.#lines];
  }
}

/** The studio's log, once `startProblemLog` has run. */
let started: { log: ProblemLog; error: Console['error']; stop: () => void } | null = null;

/** The first error among what a library wrote. */
const errorIn = (parts: readonly unknown[]) => parts.find((p) => fault(p) !== '');

/**
 * Something of StoryStage's own went wrong: `sentence` for the problem report, with the error's
 * kind and place. The console shows the error whole, for whoever is building it. `sentence` is
 * written out where it's called, never put together from values (eslint.config.js refuses that).
 */
export function logProblem(sentence: string, error?: unknown): void {
  started?.log.add('error', sentence, error);
  const show = started?.error ?? console.error;
  show.call(console, sentence, ...(error === undefined ? [] : [error]));
}

/**
 * Starts keeping the studio's problems, once, as early as possible: `main.tsx` calls it before
 * the studio draws. The console still shows everything as before.
 */
export function startProblemLog(scope: LogScope = globalThis as unknown as LogScope): ProblemLog {
  if (started) return started.log;
  const log = new ProblemLog();
  const { error, warn } = scope.console;
  const c = scope.console as { error: Console['error']; warn: Console['warn'] };
  c.error = (...parts: unknown[]) => {
    log.add('error', t('log.libraryError'), errorIn(parts));
    error.apply(scope.console, parts);
  };
  c.warn = (...parts: unknown[]) => {
    log.add('warning', t('log.libraryWarning'), errorIn(parts));
    warn.apply(scope.console, parts);
  };
  const onError = (e: unknown) => {
    log.add('error', t('log.uncaught'), (e as { error?: unknown }).error);
  };
  const onRejection = (e: unknown) =>
    log.add('error', t('log.unhandled'), (e as { reason?: unknown }).reason);
  scope.addEventListener('error', onError);
  scope.addEventListener('unhandledrejection', onRejection);
  started = {
    log,
    error,
    stop: () => {
      c.error = error;
      c.warn = warn;
      scope.removeEventListener('error', onError);
      scope.removeEventListener('unhandledrejection', onRejection);
      started = null;
    },
  };
  return log;
}

/** The studio's log, or `null` if it was never started (tests, the component page). */
export const problemLog = (): ProblemLog | null => started?.log ?? null;

/** For tests: puts `console` and the listeners back as they were. */
export function stopProblemLog(): void {
  started?.stop();
}
