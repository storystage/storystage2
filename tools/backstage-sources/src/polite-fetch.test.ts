import { describe, expect, it } from 'vitest';
import { SHELF_USER_AGENT, politeFetcher, retryAfterMs } from './polite-fetch.ts';

/** A fake fetch answering each call with the next status, and the waits asked for. */
function fake(statuses: number[], retryAfter: string | null = null) {
  const calls: { url: string; agent: string | null }[] = [];
  const waits: number[] = [];
  const fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, agent: new Headers(init?.headers).get('User-Agent') });
    const status = statuses.shift() ?? 200;
    return new Response(status === 200 ? 'audio' : null, {
      status,
      headers: retryAfter && status !== 200 ? { 'Retry-After': retryAfter } : {},
    });
  }) as typeof globalThis.fetch;
  const sleep = async (ms: number) => {
    waits.push(ms);
  };
  return { fetch, sleep, calls, waits };
}

describe('the shelf’s polite fetcher', () => {
  it('names the project, never a person, and pauses between files', async () => {
    const f = fake([200, 200]);
    const get = politeFetcher({ fetch: f.fetch, sleep: f.sleep, pauseMs: 2000 });
    expect(new TextDecoder().decode(await get('https://a.example/1.ogg'))).toBe('audio');
    await get('https://a.example/2.ogg');
    expect(f.calls.map((c) => c.agent)).toEqual([SHELF_USER_AGENT, SHELF_USER_AGENT]);
    expect(SHELF_USER_AGENT).toMatch(/github\.com\/storystage\/storystage2/);
    expect(f.waits).toEqual([2000]);
  });

  it('waits as long as a 429 asks, then tries again', async () => {
    const f = fake([429, 200], '30');
    await politeFetcher({ fetch: f.fetch, sleep: f.sleep })('https://upload.example/x.flac');
    expect(f.waits).toEqual([30_000]);
    expect(f.calls).toHaveLength(2);
  });

  it('waits a minute, then two, then three, when a 429 or 5xx gives no time, and gives up after its tries', async () => {
    const f = fake([503, 429, 429, 429]);
    await expect(
      politeFetcher({ fetch: f.fetch, sleep: f.sleep, tries: 4 })('https://upload.example/x.flac'),
    ).rejects.toThrow(/429/);
    expect(f.waits).toEqual([60_000, 120_000, 180_000]);
  });

  it('never waits longer than its limit, and fails at once on a refusal or a missing file', async () => {
    const f = fake([429, 200], '99999');
    await politeFetcher({ fetch: f.fetch, sleep: f.sleep, maxWaitMs: 5000 })('https://u.example/a');
    expect(f.waits).toEqual([5000]);
    for (const status of [403, 404]) {
      const g = fake([status]);
      await expect(
        politeFetcher({ fetch: g.fetch, sleep: g.sleep })('https://u.example/b'),
      ).rejects.toThrow(String(status));
      expect(g.calls).toHaveLength(1);
    }
  });

  it('reads Retry-After as seconds or a date', () => {
    expect(retryAfterMs('12', 1)).toBe(12_000);
    expect(
      retryAfterMs('Sun, 29 Nov 2026 12:00:30 GMT', 1, Date.parse('Sun, 29 Nov 2026 12:00:00 GMT')),
    ).toBe(30_000);
    expect(retryAfterMs('soon', 7)).toBe(7);
    expect(retryAfterMs(null, 7)).toBe(7);
  });

  it('goes one at a time even when fetches start together (S3’s review)', async () => {
    const order: string[] = [];
    const fetch = (async (url: string) => {
      order.push(`start ${url}`);
      await new Promise((r) => setTimeout(r, 5));
      order.push(`end ${url}`);
      return new Response('x');
    }) as typeof globalThis.fetch;
    const get = politeFetcher({ fetch, sleep: async () => {} });
    await Promise.all([get('a'), get('b'), get('c')]);
    expect(order).toEqual(['start a', 'end a', 'start b', 'end b', 'start c', 'end c']);
  });

  it('tries again when a body breaks part-way, and a failure doesn’t stop the next file', async () => {
    let calls = 0;
    const fetch = (async () => {
      calls++;
      if (calls === 1)
        return new Response(
          new ReadableStream({
            pull(c) {
              c.error(new Error('connection reset'));
            },
          }),
        );
      if (calls === 2) return new Response(null, { status: 404 });
      return new Response('audio');
    }) as typeof globalThis.fetch;
    const get = politeFetcher({ fetch, sleep: async () => {} });
    const [first, second] = await Promise.allSettled([
      get('https://u.example/a'),
      get('https://u.example/b'),
    ]);
    expect(first.status).toBe('rejected'); // the retry met the 404
    expect(second).toMatchObject({ status: 'fulfilled' });
  });
});
