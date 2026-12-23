/**
 * Spike 11.5 in Google Chrome on Linux (no AAC of its own, as on the Chromebook) and WebKit: the
 * fallback loads and its file reads back as the sound's length of AAC.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

interface Result {
  error?: string;
  nativeAac?: boolean;
  runs?: {
    encoder: string;
    seconds: number;
    codec: string | null;
    decodedSeconds: number | null;
  }[];
}

test('the AAC fallback encodes 10 s of sound', async ({ page }, info) => {
  test.setTimeout(120_000);
  await page.goto('/?short');
  await page.click('#run');
  const handle = await page.waitForFunction(
    () => (window as unknown as { spikeResult?: unknown }).spikeResult,
    undefined,
    { timeout: 110_000 },
  );
  const result = (await handle.jsonValue()) as Result;
  mkdirSync('test-results', { recursive: true });
  writeFileSync(
    `test-results/spike-11.5-${info.project.name}.json`,
    JSON.stringify(result, null, 2),
  );
  console.log(info.project.name, JSON.stringify(result));
  expect(result.error).toBeUndefined();
  // Chrome has AAC of its own on Windows and macOS, not on Linux (spike 1.8).
  if (info.project.name === 'chrome' && process.platform === 'linux')
    expect(result.nativeAac).toBe(false);
  const wasm = result.runs?.find((r) => r.encoder === 'wasm');
  expect(wasm?.codec).toBe('aac');
  expect(Math.abs((wasm?.decodedSeconds ?? 0) - 10)).toBeLessThan(0.1);
  await expect(page.locator('#out')).toContainText('real time');
});

test('the page carries the LGPL that FFmpeg asks for', async ({ page, request }) => {
  await page.goto('/?short');
  const link = await page.getByRole('link', { name: 'LGPL-2.1' }).getAttribute('href');
  const licence = await request.get(`/${link}`);
  expect(await licence.text()).toContain('GNU LESSER GENERAL PUBLIC LICENSE');
});
