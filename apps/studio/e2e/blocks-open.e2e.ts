import { expect, test } from '@playwright/test';

// How a method's blocks go into the page. While a screen reader is on, the browser works out
// everything round an element again each time its role changes in the page, and blocks sit inside
// blocks: a method of 320 statements took 25 seconds to open (31 Dec 2026). So everything in the
// code goes in with its role. (The palette's blocks don't, which is Blockly's own; there are few of
// them, one deep.) This looks for the cause, not the time, which depends on the computer.

test('no block, field or connection is given its role once it’s in the page', async ({ page }) => {
  await page.addInitScript(() => {
    const late: string[] = [];
    (window as unknown as { late: string[] }).late = late;
    const set = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name: string, value: string) {
      const was = this.getAttribute('role');
      const inCode = this.closest('.pr-workspace .blocklyBlockCanvas');
      if (name === 'role' && was !== value && inCode && !this.closest('.blocklyFlyout'))
        late.push(`${this.getAttribute('class')}: ${was} to ${value}`);
      set.call(this, name, value);
    };
  });
  await page.goto('/?example');
  await page.getByRole('tab', { name: /Production stage/ }).click();
  await expect(page.locator('.pr-workspace[data-ready]')).toBeVisible({ timeout: 30_000 });
  const blocks = page.locator('.pr-workspace .blocklyBlockCanvas');
  // The roles are there, and one of each kind that was late has been drawn.
  await expect(blocks.locator('.ss-add-detail[role="button"]').first()).toBeAttached();
  await expect(
    blocks.locator('.blocklyHighlightedConnectionPath[role="figure"]').first(),
  ).toBeAttached();
  expect(await page.evaluate(() => (window as unknown as { late: string[] }).late)).toEqual([]);
});
