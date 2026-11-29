/**
 * The sound shelf's fetcher (spec 17 section 2b): one file at a time, a pause between, a User-Agent
 * naming the project (Wikimedia's policy asks clients to say who they are; it names no person),
 * and a server's "too many requests" (429) or "unavailable" (503) answered by waiting as long as
 * it asks, up to a limit, rather than retrying at once. On 29 Nov 2026 Wikimedia's file server
 * answered 429 after 24 quick fetches; the models' `httpFetch` retries within seconds.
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
  return async (url) => {
    if (!first) await sleep(pauseMs);
    first = false;
    for (let attempt = 1; ; attempt++) {
      let res: Response;
      try {
        res = await fetch(url, { headers: { 'User-Agent': SHELF_USER_AGENT } });
      } catch (e) {
        if (attempt >= tries)
          throw new Error(`Could not reach ${url}: ${(e as Error).message}`, { cause: e });
        await sleep(2000 * 2 ** (attempt - 1));
        continue;
      }
      if (res.ok) return new Uint8Array(await res.arrayBuffer());
      const message = `Could not fetch ${url}: ${res.status} ${res.statusText}`;
      if ((res.status !== 429 && res.status < 500) || attempt >= tries) throw new Error(message);
      const fallback = 60_000 * attempt;
      await sleep(Math.min(retryAfterMs(res.headers.get('retry-after'), fallback), maxWaitMs));
    }
  };
}
