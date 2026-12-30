import { expect, test, type Page } from '@playwright/test';

// A list that a scene remembers, made in New's window (spec 22 section 2.2), with as many items
// as one can have, by keyboard alone, on a small laptop with the text at 150%.

/** What has the focus, by name, and whether all of it shows (above the window's buttons). */
const focused = (page: Page) =>
  page.evaluate(() => {
    const control = document.activeElement as HTMLInputElement;
    // A choice's own control is unseen: what somebody looks for is its label.
    const seen = control.type === 'radio' ? control.closest('label')! : control;
    const box = seen.getBoundingClientRect();
    const x = box.x + 6;
    const shows = [box.y + 3, box.bottom - 3].every((y) => {
      const there = document.elementFromPoint(x, y);
      return there !== null && (seen.contains(there) || there.contains(control));
    });
    return { name: control.labels?.[0]?.textContent ?? control.textContent, shows };
  });

for (const kind of ['A whole number', 'True or false'])
  test(`a list of 100 is made by keyboard, and each row shows as it's reached: ${kind}`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1024, height: 700 });
    await page.addInitScript(() =>
      localStorage.setItem(
        'storystage.appearance',
        JSON.stringify({ theme: 'light', textSize: 1.5 }),
      ),
    );
    await page.goto('/?example');
    await page.getByRole('tab', { name: /Production stage/ }).click();
    await expect(page.locator('.pr-workspace[data-ready]')).toBeVisible({ timeout: 40_000 });
    await page.getByRole('button', { name: 'New in scene 1' }).click();
    await page.getByRole('menuitem', { name: 'Scene variable…' }).click();
    const dialog = page.getByRole('dialog', { name: 'New scene variable' });
    await expect(dialog.getByRole('textbox', { name: 'Name' })).toBeFocused();
    await page.keyboard.type('squares');
    await page.keyboard.press('Tab');
    await page.keyboard.press('ArrowRight');
    await expect(dialog.getByRole('radio', { name: 'A list' })).toBeChecked();
    await page.keyboard.press('Tab');
    const holds = dialog.getByRole('radio', { name: kind, exact: true });
    for (let i = 0; i < 3 && !(await holds.isChecked()); i++)
      await page.keyboard.press('ArrowRight');
    await expect(holds).toBeChecked();
    await page.keyboard.press('Tab');
    await expect(dialog.getByRole('textbox', { name: 'How many items?' })).toBeFocused();
    await page.keyboard.press('Control+A');
    await page.keyboard.type('100');
    // Each item starts as, then the fold.
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(dialog.getByRole('button', { name: 'Change single items' })).toBeFocused();
    await page.keyboard.press('Enter');

    const unseen: number[] = [];
    for (let row = 0; row < 100; row++) {
      await page.keyboard.press('Tab');
      if (!(await focused(page)).shows) unseen.push(row);
    }
    expect(unseen, 'rows reached but not shown').toEqual([]);
    await page.keyboard.press('Tab');
    await expect(dialog.getByRole('button', { name: 'Add' })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    expect((await focused(page)).shows, 'the last row, going back up').toBe(true);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(dialog).toHaveCount(0);
    await page.getByRole('button', { name: 'Scene variables in scene 1' }).click();
    await expect(page.getByRole('group', { name: /^squares: a list of 100/ })).toBeVisible();
  });
