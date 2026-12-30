import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { DEV_STUDIO } from './devStudio.ts';
import { openSettings } from './openSettings.ts';

// Closing the window of a desktop app keeps the last change (spec 05 section 6.7), with a stand-in
// for the app: `desktop/closing.app.ts` closes a real one. Here each kind of box is left half-way,
// on the development server, as a release build has no way to reach the stand-in.

/** The person's X, and the studio's answer. */
const ask = (page: Page) => page.evaluate(() => window.__storystagePretendClosing!.press());
const closed = (page: Page) => page.evaluate(() => window.__storystagePretendClosing!.closed());

async function start(page: Page, address: string) {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.addInitScript(() => {
    window.__storystageClosing = true;
  });
  await page.goto(`${DEV_STUDIO}${address}`);
  await expect(page.getByRole('tab', { name: /Storyboard/ })).toBeVisible();
}

test('words typed just before the window closes are in the film', async ({ page }) => {
  await start(page, '/');
  await page.getByRole('textbox', { name: 'Title' }).fill('Owl Night');
  expect(await ask(page)).toBe('close');
  await page.reload();
  await expect(page.getByRole('row', { name: /Owl Night/ })).toBeVisible();
});

test('words still in a block’s box reach the film first', async ({ page }) => {
  await start(page, '/?example');
  await page.getByRole('tab', { name: /Production stage/ }).click();
  const say = page.locator('.blocklyBlockCanvas .blocklyDraggable').filter({ hasText: /say/ });
  const box = say.locator('.blocklyEditableField:not(.ss-add-detail)').last();
  await box.click();
  await page.locator('.blocklyHtmlInput').fill('Nearly lost');
  // Still in the box: the film doesn't have them yet.
  const undo = page.getByRole('button', { name: /^Undo/ }).first();
  await expect(undo).not.toHaveText(/Change/);
  expect(await ask(page)).toBe('close');
  // Read at once: nothing may still be on its way when the app closes.
  expect(await undo.textContent()).toMatch(/^Undo: Change .* in /);
});

test('a film that can’t be saved keeps the window open, and asks', async ({ page }) => {
  await start(page, '/');
  const title = page.getByRole('textbox', { name: 'Title' });
  await title.fill('Owl Night');
  await page.evaluate(() => {
    const file = FileSystemFileHandle.prototype as { createWritable: unknown; kept?: unknown };
    file.kept = file.createWritable;
    file.createWritable = () => Promise.reject(new DOMException('full', 'QuotaExceededError'));
  });
  expect(await ask(page)).toBe('stay');
  const question = page.getByRole('dialog', { name: 'Your film isn’t saved' });
  await expect(question).toContainText('choose Save a copy… in the Film menu');
  await expect(question.getByRole('button', { name: 'Go back to my film' })).toBeFocused();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await page.keyboard.press('Enter');
  await expect(question).toHaveCount(0);
  await expect(title).toHaveValue('Owl Night');
  expect(await closed(page)).toBe(false);

  // Closed again, and the person has had enough.
  expect(await ask(page)).toBe('stay');
  await question.getByRole('button', { name: 'Close anyway' }).click();
  expect(await closed(page)).toBe(true);
  await page.keyboard.press('Escape');

  // With room again, the same words save, and it closes.
  await page.evaluate(() => {
    const file = FileSystemFileHandle.prototype as { createWritable: unknown; kept?: unknown };
    file.createWritable = file.kept;
  });
  expect(await ask(page)).toBe('close');
  await page.reload();
  await expect(page.getByRole('row', { name: /Owl Night/ })).toBeVisible();
});

test('the window still closes while StoryStage is getting ready to update', async ({ page }) => {
  await page.addInitScript(() => {
    window.__storystageUpdates = {
      phase: 'ready',
      offer: {
        kind: 'newer',
        version: '1.1.0',
        notes: '',
        bytes: 615_000_000,
        reason: '',
        afterSmall: false,
      },
    };
  });
  await start(page, '/');
  await page.getByRole('textbox', { name: 'Title' }).fill('Owl Night');
  await openSettings(page, 'Checks & updates');
  await page.getByRole('button', { name: 'Close and update now' }).click();
  // The pretend update never closes the app, as if it hung.
  await expect
    .poll(() => page.evaluate(() => window.__storystagePretendUpdates!.asked))
    .toEqual(['installNow']);
  const cover = page.getByRole('dialog', { name: 'Getting ready to update' });
  await expect(cover).toBeVisible();
  expect(await ask(page)).toBe('close');
  // Nor does the close take the cover away, in the moment before the app goes.
  await expect(cover).toBeVisible();
  await page.reload();
  await expect(page.getByRole('row', { name: /Owl Night/ })).toBeVisible();
});
