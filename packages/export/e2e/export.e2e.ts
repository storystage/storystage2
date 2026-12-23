/**
 * WP11a end to end: real MP4s made in the browser (H.264, with sound), read back and checked;
 * cancel stops. WP11.5: AAC, the film's default, is made by every browser, with the fallback's
 * worker where the browser has no AAC of its own, as CI's Chromium on Linux hasn't, like the
 * Chromebook (decision 0094); and by another copy of that file, put in its place.
 */
import { expect, test, type Page } from '@playwright/test';

type File = {
  duration: number;
  video: { codec: string; width: number; height: number; frames: number } | null;
  audio: { codec: string; channels: number } | null;
};
type Result = {
  error?: string;
  aacNative: boolean;
  probe: { video: boolean; audioCodec: string | null };
  withSound: { audioCodec: string | null; progressSteps: number; file: File };
  rawFrames: { file: File };
  aacOnly: { made: boolean; code?: string; audioCodec?: string; file?: File };
  aacHits: { 'aac-encoder': number; replaced: number };
  cancel: { stopped: boolean; code?: string };
};

async function run(page: Page, query = ''): Promise<Result> {
  await page.goto(`http://localhost:4180/${query}`);
  const handle = await page.waitForFunction(
    () => (window as unknown as { exportResult?: unknown }).exportResult,
    undefined,
    { timeout: 170_000 },
  );
  const r = (await handle.jsonValue()) as Result;
  console.log(JSON.stringify(r, null, 2));
  expect(r.error).toBeUndefined();
  return r;
}

test('exports real MP4s, checked by reading them back', async ({ page }) => {
  test.setTimeout(180_000);
  const r = await run(page);
  expect(r.probe.video).toBe(true);
  // The fallback is for a browser without AAC: CI's Chromium on Linux is one (spike 1.8).
  if (process.platform === 'linux') expect(r.aacNative).toBe(false);

  // Two seconds from canvas frames, with sound.
  expect(r.withSound.file.video).toEqual({ codec: 'avc', width: 1280, height: 720, frames: 60 });
  expect(r.withSound.file.duration).toBeGreaterThanOrEqual(1.99);
  expect(r.withSound.file.duration).toBeLessThanOrEqual(2.1);
  expect(r.withSound.progressSteps).toBe(60);
  expect(r.withSound.audioCodec).toBe('aac');
  expect(r.withSound.file.audio?.codec).toBe('aac');
  expect(r.withSound.file.audio?.channels).toBe(2);

  // One second from raw RGBA frames, as the stage gives them.
  expect(r.rawFrames.file.video).toEqual({ codec: 'avc', width: 1280, height: 720, frames: 30 });

  // AAC only, the film's default: made, with sound, on every browser.
  expect(r.aacOnly).toMatchObject({ made: true, audioCodec: 'aac' });
  expect(r.aacOnly.file?.audio?.codec).toBe('aac');
  expect(r.aacOnly.file?.duration).toBeGreaterThanOrEqual(0.99);
  // Without AAC of its own, the browser fetched the fallback's worker, the one served.
  if (!r.aacNative) expect(r.aacHits['aac-encoder']).toBeGreaterThan(0);
  expect(r.aacHits.replaced).toBe(0);

  expect(r.cancel).toEqual({ stopped: true, code: 'cancelled' });
});

test('uses another copy of the AAC worker put in its place (LGPL, decision 0094)', async ({
  page,
}) => {
  test.setTimeout(180_000);
  // As on a browser without AAC (`?noNativeAac`), so this runs the fallback on every machine.
  const r = await run(page, '?noNativeAac&aacWorker=/replaced/mediabunny-aac-encoder.worker.js');
  expect(r.aacNative).toBe(false);
  expect(r.aacOnly).toMatchObject({ made: true, audioCodec: 'aac' });
  expect(r.aacOnly.file?.audio?.codec).toBe('aac');
  expect(r.withSound.file.audio).toMatchObject({ codec: 'aac', channels: 2 });
  expect(r.aacHits.replaced).toBeGreaterThan(0);
});
