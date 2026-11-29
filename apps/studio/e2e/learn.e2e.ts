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
  await expect(films.getByRole('listitem').first()).toContainText('2 of 11');
  await films.getByRole('button', { name: 'Continue Plan your first frame' }).click();
  await expect(card.getByText('Step 3 of 11')).toBeVisible();
});

test('films 2 and 3 check what the Code editor shows, and Rehearse', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/?example');
  await page.evaluate(() => localStorage.clear());
  await page.getByRole('button', { name: 'Learn' }).click();
  const films = page.getByRole('list', { name: 'Guided films' });
  await films.getByRole('button', { name: 'Start Make your character speak' }).click();
  const card = page.getByRole('region', { name: 'Guided film 2: Make your character speak' });
  const check = card.getByRole('button', { name: 'Check my step' });

  // The Production stage, on scene 1, where the demo's penguin is placed.
  await page.getByRole('tab', { name: /Production stage/ }).click();
  await expect(page.locator('.pr-workspace[data-ready]')).toBeVisible();
  await check.click();
  await expect(card.getByText('Step 2 of 9')).toBeVisible();
  await check.click();
  await expect(card.getByText('Step 3 of 9')).toBeVisible();

  // Blocks for the scene isn't the penguin's; Blocks for the penguin is.
  await check.click();
  await expect(card.getByRole('status')).toHaveText(
    "Choose your character's name next to Blocks for.",
  );
  await page.getByRole('button', { name: /Blocks for/ }).click();
  await page.locator('.sb-menu-item', { hasText: 'penguin' }).click();
  await check.click();
  await expect(card.getByText('Step 4 of 9')).toBeVisible();
  // The demo's penguin already says its line.
  await check.click();
  await check.click();
  await expect(card.getByText('Step 6 of 9')).toBeVisible();

  // Rehearse, since the step began.
  await check.click();
  await expect(card.getByRole('status')).toHaveText('Press Rehearse to see your code run.');
  const view = page.getByRole('region', { name: 'Scene view' });
  const rehearse = view.getByRole('button', { name: 'Rehearse', exact: true });
  await expect(rehearse).toBeEnabled();
  await rehearse.click();
  await check.click();
  await expect(card.getByText('Step 7 of 9')).toBeVisible();
  await view.getByRole('button', { name: 'Stop' }).click();

  // Film 3: Tiles, then the say in Tiles.
  await card.getByRole('button', { name: 'Close the guided film' }).click();
  await page.getByRole('button', { name: 'Learn' }).click();
  await films.getByRole('button', { name: 'Start Same code, new look: Tiles' }).click();
  const card3 = page.getByRole('region', { name: 'Guided film 3: Same code, new look: Tiles' });
  const check3 = card3.getByRole('button', { name: 'Check my step' });
  await check3.click();
  await expect(card3.getByText('Step 2 of 6')).toBeVisible();
  await check3.click();
  await expect(card3.getByRole('status')).toContainText('Press Tiles, then Show me Tiles.');
  await page.locator('.pr-editor-switch .ss-segment', { hasText: 'Tiles' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Show me Tiles' }).click();
  await expect(page.getByRole('region', { name: 'Code for scene 1, in Tiles' })).toBeVisible();
  await check3.click();
  await expect(card3.getByText('Step 3 of 6')).toBeVisible();
  await check3.click();
  await expect(card3.getByText('Step 4 of 6')).toBeVisible();
});

test('film 4 checks the Screening room: Play since its step began, then the automatic check', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/?example');
  await page.evaluate(() => localStorage.clear());
  await page.getByRole('button', { name: 'Learn' }).click();
  await page
    .getByRole('list', { name: 'Guided films' })
    .getByRole('button', { name: 'Start Check and export your film' })
    .click();
  const card = page.getByRole('region', { name: 'Guided film 4: Check and export your film' });
  const check = card.getByRole('button', { name: 'Check my step' });
  await check.click();
  await expect(card.getByRole('status')).toHaveText('Press the Screening room tab at the top.');
  await page.getByRole('tab', { name: /Screening room/ }).click();
  await check.click();
  await expect(card.getByText('Step 2 of 6')).toBeVisible();

  // Play, since the step began.
  await check.click();
  await expect(card.getByRole('status')).toHaveText('Press Play to watch your film.');
  const play = page.getByRole('button', { name: 'Play', exact: true });
  await expect(play).toBeEnabled();
  await play.click();
  await check.click();
  await expect(card.getByText('Step 3 of 6')).toBeVisible();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();

  // Compare is beside the film: a looking step. Then the demo's frames haven't been checked.
  await check.click();
  await expect(card.getByText('Step 4 of 6')).toBeVisible();
  await check.click();
  await expect(card.getByRole('status')).toContainText('Press Check the whole film.');
});
