import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { openSettings } from './openSettings.ts';

/** The version that's built, as the page says it. */
const { version: VERSION } = JSON.parse(
  readFileSync(new URL('../../desktop/src-tauri/tauri.conf.json', import.meta.url), 'utf8'),
) as { version: string };

// Settings › Report a problem (WP18.5) in a real browser: the report is made on the device with
// the self-test on the real stage, shown in full, and saved as a text file. What went wrong shows
// in the report without the words it came with, which could hold a key or quote a film.

// Key-shaped strings are made at run time, never written out (CLAUDE.md, the key rule).
const KEY = ['sk', 'ant', 'api03', 'x'.repeat(16) + '9Q'].join('-');

test('Settings › Report a problem makes the report here, quoting no error, and saves it as a file', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/?example');
  // Three things go wrong after StoryStage starts, with a key-shaped string or a name in them.
  await page.evaluate((key) => {
    console.error(`The request with ${key} failed`);
    setTimeout(() => {
      throw new TypeError('Marigold isn’t here');
    });
    void Promise.reject(new RangeError('Marigold is too big'));
  }, KEY);
  await openSettings(page, 'Checks & updates');
  const card = page.getByRole('region', { name: 'Report a problem' });
  await card.getByRole('button', { name: 'Make the report' }).click();
  const report = card.getByLabel('Problem report');
  await expect(report).toBeVisible({ timeout: 200_000 });
  const text = (await report.textContent()) ?? '';
  expect(text).toMatch(/^StoryStage problem report, made /);
  expect(text).toContain(`StoryStage: the browser version, ${VERSION}\n`);
  expect(text).toContain('SELFTEST PASS');
  expect(text).toMatch(/s, error: A library’s error\.$/m);
  expect(text).toMatch(/s, error: An error nothing caught\. \(TypeError/);
  expect(text).toMatch(/s, error: A promise nothing caught\. \(RangeError/);
  expect(text).not.toContain(KEY);
  expect(text).not.toContain('Marigold');

  const download = page.waitForEvent('download');
  await card.getByRole('button', { name: 'Save the report' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^StoryStage problem report \d{4}-\d{2}-\d{2}\.txt$/);
  await expect(card.getByText(/^Saved as “StoryStage problem report/)).toBeVisible();
});
