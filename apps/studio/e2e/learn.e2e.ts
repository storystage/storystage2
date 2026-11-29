import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// Learn in a real browser (decision 0077; Direction A 13a and 13b): a guided film started from
// Learn, its step card over the studio, steps checked against the film, and axe on both.

test('a guided film starts from Learn, and its card checks each step against the film', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/?example');
  await page.evaluate(() => localStorage.clear());
  await page.getByRole('button', { name: 'Learn' }).click();
  const films = page.getByRole('list', { name: 'Guided films' });
  await expect(films.getByRole('heading', { name: '1 · Plan your first frame' })).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  await films.getByRole('button', { name: 'Start Plan your first frame' }).click();

  // Learn closes, and the card is over the Storyboard, with the step's words in focus.
  await expect(films).toBeHidden();
  const card = page.getByRole('region', { name: 'Guided film 1: Plan your first frame' });
  await expect(card.getByText('Step 1 of 11')).toBeVisible();
  await expect(card.getByText(/^Open the Storyboard\./)).toBeFocused();

  // The demo is on the Storyboard, with a title: steps 1 and 2 are done.
  await page.getByRole('tab', { name: /Production stage/ }).click();
  await card.getByRole('button', { name: 'Check my step' }).click();
  await expect(card.getByRole('status')).toHaveText('Press the Storyboard tab at the top.');
  await page.getByRole('tab', { name: /Storyboard/ }).click();
  await card.getByRole('button', { name: 'Check my step' }).click();
  await expect(card.getByText('Step 2 of 11')).toBeVisible();
  await card.getByRole('button', { name: 'Check my step' }).click();
  await expect(card.getByText('Step 3 of 11')).toBeVisible();
  const axe = await new AxeBuilder({ page }).include('.ln-card').analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath('learn-card.png') });

  // Closed, it keeps its place: Learn says 2 of 11, and Continue goes back there.
  await card.getByRole('button', { name: 'Close the guided film' }).click();
  await expect(card).toBeHidden();
  await page.getByRole('button', { name: 'Learn' }).click();
  await expect(films.getByRole('listitem')).toContainText('2 of 11');
  await films.getByRole('button', { name: 'Continue Plan your first frame' }).click();
  await expect(card.getByText('Step 3 of 11')).toBeVisible();
});
