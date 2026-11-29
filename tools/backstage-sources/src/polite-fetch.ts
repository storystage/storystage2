/**
 * The sound shelf's fetcher (spec 17 section 2b): one file at a time, a pause between, a User-Agent
 * naming the project (Wikimedia's policy asks clients to say who they are; it names no person),
 * and a server's "too many requests" (429) or any 5xx answered by waiting as long as it asks, up to
 * a limit, rather than retrying at once. On 29 Nov 2026 Wikimedia's file server answered 429 after
 * 24 quick fetches; the models' `httpFetch` retries within seconds.
 *
 * Calls queue behind one another, so even fetches started together (`Promise.all`) go one at a
 * time, each a pause after the last ended (S3's review).
 */
import type { Fetcher } from './fetch.ts';

/** Names the project and what it does, never a person. */
export const SHELF_USER_AGENT =
  'StoryStage-shelf-build/1.0 (https://github.com/storystage/storystage2; school app, non-commercial)';

export interface PoliteOptions {
  /** Between one fetch's end and the next's start. */
  readonly pauseMs?: number;
  /** Tries in all, the first included. */
  readonly tries?: number;
  /** The longest wait a server may ask for. */
  readonly maxWaitMs?: number;
  readonly fetch?: typeof globalThis.fetch;
  readonly sleep?: (ms: number) => Promise<void>;
}

/** How long a Retry-After header asks for, in ms (seconds or an HTTP date), or `fallback`. */
export function retryAfterMs(header: string | null, fallback: number, now = Date.now()): number {
  if (!header) return fallback;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const at = Date.parse(header);
  return Number.isNaN(at) ? fallback : Math.max(0, at - now);
}

export function politeFetcher({
  pauseMs = 2000,
  tries = 4,
  maxWaitMs = 10 * 60 * 1000,
  fetch = globalThis.fetch,
  sleep = (ms) => new Promise((done) => setTimeout(done, ms)),
}: PoliteOptions = {}): Fetcher {
  let first = true;
  let last: Promise<unknown> = Promise.resolve();

  const once = async (url: string): Promise<Uint8Array> => {
    if (!first) await sleep(pauseMs);
    first = false;
    for (let attempt = 1; ; attempt++) {
      let failed: Response;
      try {
        const res = await fetch(url, { headers: { 'User-Agent': SHELF_USER_AGENT } });
        // A body that breaks part-way is a dropped connection too (S3's review).
        if (res.ok) return new Uint8Array(await res.arrayBuffer());
        failed = res;
      } catch (e) {
        if (attempt >= tries)
          throw new Error(`Could not reach ${url}: ${(e as Error).message}`, { cause: e });
        await sleep(2000 * 2 ** (attempt - 1));
        continue;
      }
      const message = `Could not fetch ${url}: ${failed.status} ${failed.statusText}`;
      if ((failed.status !== 429 && failed.status < 500) || attempt >= tries)
        throw new Error(message);
      const fallback = 60_000 * attempt;
      await sleep(Math.min(retryAfterMs(failed.headers.get('retry-after'), fallback), maxWaitMs));
    }
  };

  return (url) => {
    // `last` never rejects, so each call starts once the one before it has ended, either way.
    const next = last.then(() => once(url));
    last = next.catch(() => undefined);
    return next;
  };
}
