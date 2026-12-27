import { expect, test, type Page } from '@playwright/test';

// Blocks' list of blocks rolls up, so the code has its room (07-ux 7.3): at large text in a narrow
// window the list took most of the editor. It comes back by its button, by choosing whose blocks
// or which tab it shows, and by Blockly's own key for it, T.

const list = (page: Page) => page.locator('.pr-workspace .blocklyFlyout').first();
const rollUp = (page: Page) => page.getByRole('button', { name: 'Roll up the list of blocks' });
const unfold = (page: Page) => page.getByRole('button', { name: 'Unfold the list of blocks' });
/** Where the code starts across the editor, and how wide the editor is. */
const code = (page: Page) =>
  page.evaluate(() => {
    const editor = document.querySelector('.pr-workspace')!.getBoundingClientRect();
    const first = document
      .querySelector('.pr-workspace .blocklyBlockCanvas:not(.blocklyFlyout *) .blocklyBlock')!
      .getBoundingClientRect();
    return { from: first.left - editor.left, width: editor.width };
  });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 1000 });
  await page.goto('/?example');
  await page.evaluate(() =>
    localStorage.setItem('storystage.appearance', JSON.stringify({ theme: 'dark', textSize: 1.5 })),
  );
  await page.goto('/?example');
  await page.getByRole('tab', { name: /Production stage/ }).click();
  await expect(page.locator('.pr-workspace[data-ready]')).toBeVisible();
});

test('the list rolls up, the code takes its room, and Unfold brings it back', async ({ page }) => {
  await expect(list(page)).toBeVisible();
  const before = await code(page);
  expect(before.from).toBeGreaterThan(before.width / 2);

  await rollUp(page).click();
  await expect(list(page)).toBeHidden();
  await expect(unfold(page)).toBeFocused();
  await expect(unfold(page)).toHaveAttribute('aria-expanded', 'false');
  await expect.poll(async () => (await code(page)).from).toBeLessThan(60);

  // It stays rolled up as the window changes size.
  await page.setViewportSize({ width: 1180, height: 1000 });
  await expect(list(page)).toBeHidden();
  await page.setViewportSize({ width: 1024, height: 1000 });
  await expect.poll(async () => (await code(page)).from).toBeLessThan(60);

  await unfold(page).click();
  await expect(list(page)).toBeVisible();
  await expect.poll(async () => (await code(page)).from).toBeCloseTo(before.from, 0);
  await expect(rollUp(page)).toBeFocused();
});

test('choosing what the list shows unfolds it', async ({ page }) => {
  // A place on the page for a screen reader, before and after (S6).
  const roles = () =>
    page.evaluate(() => {
      const found: (string | null)[] = [];
      let at = document.querySelector('.pr-workspace .blocklyFlyout .blocklyBlockCanvas');
      for (; at && !at.classList.contains('pr-workspace'); at = at.parentElement)
        if (at.hasAttribute('role')) found.push(at.getAttribute('role'));
      return found;
    });
  const before = await roles();
  expect(before).toContain('region');
  await rollUp(page).click();
  await expect(list(page)).toBeHidden();
  await page.locator('.pr-palette-bar .ss-segment', { hasText: 'Questions' }).click();
  await expect(list(page)).toBeVisible();
  await expect(rollUp(page)).toBeVisible();
  expect(await roles()).toEqual(before);
});

test('T goes to the list, unfolding it, and a click in the code doesn’t bring it', async ({
  page,
}) => {
  await rollUp(page).click();
  const block = page
    .locator('.pr-workspace .blocklyBlockCanvas:not(.blocklyFlyout *) .ss-family-speech')
    .first();
  await block.click({ position: { x: 12, y: 20 } });
  await expect(list(page)).toBeHidden();
  await page.keyboard.press('t');
  await expect(list(page)).toBeVisible();
  await expect(rollUp(page)).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => !!document.activeElement?.closest('.blocklyFlyout')))
    .toBe(true);
});

test('Tiles has no such button, and Blocks keeps its list rolled up', async ({ page }) => {
  await rollUp(page).click();
  const side = (name: string) => page.locator('.pr-editor-switch .ss-segment', { hasText: name });
  await side('Tiles').click();
  await page.getByRole('button', { name: 'Show me Tiles' }).click();
  await expect(page.locator('.pr-tiles [data-statement]').first()).toBeVisible();
  await expect(unfold(page)).toHaveCount(0);
  await side('Blocks').click();
  await page
    .getByRole('button', { name: 'Show me Blocks' })
    .click({ timeout: 3000 })
    .catch(() => undefined);
  await expect(unfold(page)).toBeVisible();
  await expect(list(page)).toBeHidden();
});
