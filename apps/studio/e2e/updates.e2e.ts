import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { DEV_STUDIO } from './devStudio.ts';
import { openSettings } from './openSettings.ts';

// Updates people choose, in the desktop apps (15.10; spec 05 section 4.8), against S8's pretend
// updater: the browser version has none, so a test asks for it before the page loads, on the
// development server, as a release build has no way to reach it.
const OFFER = {
  version: '1.1.0',
  kind: 'newer' as const,
  bytes: 615_000_000,
  notes: 'Four new animals.',
  reason: '',
  afterSmall: false,
};

const set = (page: Page, state: object) =>
  page.evaluate((next) => window.__storystagePretendUpdates!.set(next), state);
const asked = (page: Page) => page.evaluate(() => window.__storystagePretendUpdates!.asked);
const issues = async (page: Page) =>
  (await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id);

test('an update is chosen on My films, and waits in Settings during a film', async ({ page }) => {
  await page.addInitScript(() => {
    window.__storystageUpdates = {};
  });
  // The first film is made and saved, so the next start is My films.
  await page.goto(`${DEV_STUDIO}/`);
  await expect(page.getByRole('tab', { name: 'Storyboard' })).toBeVisible();
  await page.keyboard.press('Control+s');
  await expect(page.getByText(/^Saved/).first()).toBeVisible();
  await page.goto(`${DEV_STUDIO}/`);
  const film = page.getByRole('grid', { name: 'My films' }).getByRole('row').nth(1);
  await expect(film).toBeVisible();

  const before = await film.boundingBox();
  await set(page, { phase: 'available', offer: OFFER, notice: true });
  const updates = page.getByRole('region', { name: 'Updates' });
  await expect(updates.getByText('There’s a new version: StoryStage 1.1.0.')).toBeInViewport();
  // It moves no film from under a finger.
  expect(await film.boundingBox()).toEqual(before);
  expect(await issues(page)).toEqual([]);

  // By keyboard, from Download to the button that comes next.
  await updates.getByRole('button', { name: 'Download' }).focus();
  await page.keyboard.press('Enter');
  await set(page, { phase: 'downloading', received: 200_000_000 });
  await expect(updates.getByText('200 MB of 615 MB')).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(updates.getByRole('button', { name: 'Cancel' })).toBeFocused();

  // Nothing about it while someone works on a film, but Settings has it, first in its tab.
  await film.click();
  await expect(page.getByRole('tab', { name: 'Storyboard' })).toBeVisible();
  await set(page, { phase: 'ready' });
  await expect(updates).toHaveCount(0);
  await openSettings(page, 'Checks & updates');
  await expect(updates).toBeInViewport();
  expect(await issues(page)).toEqual([]);

  // When it can't go ahead, the focus goes to the reason, so a screen reader says it.
  await page.evaluate(() => window.__storystagePretendUpdates!.refuseNext('other_copy'));
  await updates.getByRole('button', { name: 'Close and update now' }).press('Enter');
  await expect(updates.getByText(/^Another copy of StoryStage is open/)).toBeFocused();
  await page.waitForTimeout(300);
  await expect(updates.getByText(/^Another copy of StoryStage is open/)).toBeFocused();
  await updates.getByRole('button', { name: 'Close and update now' }).click();
  await expect.poll(() => asked(page)).toEqual(['download', 'installNow', 'installNow']);
  // Covered until it closes: nothing can be changed after the save.
  const cover = page.getByRole('dialog', { name: 'Getting ready to update' });
  await page.keyboard.press('Escape');
  await expect(cover).toBeFocused();
  expect(await issues(page)).toEqual([]);
});
