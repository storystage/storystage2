import { expect, test, type Page } from '@playwright/test';
import { LOADING } from './parity/film.ts';

// Tracks in the scene view (spec 24, sections 1 and 6; workplan 27.3), on the real stage.

/** The Production stage of the demo film, with its set-up shown. */
async function open(page: Page) {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/?example');
  await page.getByRole('tab', { name: /Production stage/ }).click();
  await expect(page.getByRole('button', { name: 'Add a track' })).toBeEnabled(LOADING);
}
const chosen = (page: Page) => page.getByRole('button', { name: /What to change/ });
const box = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });
const undo = (page: Page) => page.getByRole('button', { name: /^Undo/ });

test('a track is added, changed and undone by the keyboard alone', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Add a track' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Add a track' })).toBeVisible();
  // Circle is chosen to begin with, and the arrow key goes on to Oval.
  await page.getByRole('radio', { name: 'Circle' }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('radio', { name: 'Oval' })).toBeChecked();
  await page.getByRole('button', { name: 'Add track' }).focus();
  await page.keyboard.press('Enter');
  const track = page.getByRole('option', { name: /^track1/ });
  await expect(track).toHaveAttribute('aria-selected', 'true');
  await expect(chosen(page)).toContainText('The whole track');

  await chosen(page).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('option', { name: 'Point 1 of 6' }).press('Enter');
  await page.getByRole('button', { name: 'Add a point after this' }).press('Enter');
  await expect(chosen(page)).toContainText('Point 2 of 7');
  await page.getByRole('button', { name: 'Move up' }).focus();
  await page.keyboard.press('PageUp');
  await page.keyboard.press('PageUp');
  await expect(box(page, 'y (m)')).toHaveValue('0.2');
  const rails = page.getByRole('switch', { name: 'Show the rails' });
  await expect(rails).toBeChecked();
  await rails.press('Space');
  await expect(rails).not.toBeChecked();

  // The rails, two presses, the point, and the track itself.
  for (let n = 0; n < 5; n++) await undo(page).press('Enter');
  await expect(track).toHaveCount(0);
});

test('on the picture, a plus adds a point, and a drag moves it', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Add a track' }).click();
  await page.getByText('Straight line', { exact: true }).click();
  await page.getByText('With rails', { exact: true }).click();
  await page.getByRole('button', { name: 'Add track' }).click();
  await expect(chosen(page)).toContainText('The whole track');

  // It lands across the picture, with its middle, and so its plus, 70% of the way down.
  const picture = page.locator('.pr-canvas');
  await picture.scrollIntoViewIfNeeded();
  const at = (await picture.boundingBox())!;
  const middle = { x: at.x + at.width / 2, y: at.y + at.height * 0.7 };
  await page.mouse.click(middle.x, middle.y);
  await expect(undo(page)).toHaveAccessibleName(/Add a point to track1/);
  await expect(chosen(page)).toContainText('Point 2 of 3');

  const x = Number(await box(page, 'x (m)').inputValue());
  await page.mouse.move(middle.x, middle.y);
  await page.mouse.down();
  await page.mouse.move(middle.x + 60, middle.y, { steps: 5 });
  await page.mouse.up();
  await expect(undo(page)).toHaveAccessibleName(/Move a point of track1/);
  // This camera looks along z, so its right is towards the lower numbers of x.
  expect(Number(await box(page, 'x (m)').inputValue())).toBeLessThan(x - 0.5);
  await undo(page).click();
  await expect(box(page, 'x (m)')).toHaveValue(String(x));

  // The line itself chooses the track again, after a press on the ground has let it go.
  await page.mouse.click(at.x + 20, at.y + at.height * 0.9);
  await expect(chosen(page)).toHaveCount(0);
  await page.mouse.click(middle.x + 60, middle.y);
  await expect(chosen(page)).toContainText('The whole track');
});
