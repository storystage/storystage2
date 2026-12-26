import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { demoProduction, openProduction } from '@storystage/production';
import { brokenFilm } from './code-guard.film.ts';
import { LOADING, lastLabel, openFilm, savedProgram, switchTo, undoButton } from './parity/film.ts';

// A film that holds a block Blockly refuses (#1385): the code area says so, and the rest of the
// studio goes on. The block is the one S6 found in five of twenty real Alice worlds: a joint that
// moves.

const message = (page: Page) => page.locator('.pr-cant-show');
const blocks = (page: Page) => page.locator('.pr-workspace[data-ready]');
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });
const none = async (page: Page) =>
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
});

test('a part Blocks can’t show says so, and the rest of the film goes on', async ({ page }) => {
  await openFilm(page, brokenFilm(), 'Blocks');
  await tab(page, 'nod').click();
  await expect(message(page)).toHaveText(
    /^Blocks can’t show this part of your code, so none of this film’s code can be changed for now\. Your film is safe, and nothing is lost\. You can still see this part in Tiles\.\s*See it in Tiles$/,
  );
  // A screen reader hears it.
  await expect(page.locator('p[data-live-announcer]')).toHaveText(/^Blocks can’t show this part/);
  await none(page);

  // It can be read as text.
  await page.locator('.pr-text-choice').getByText('Show as text').click();
  await expect(page.locator('.pr-text')).toContainText('head');
  await expect(message(page)).toBeVisible();
  await page.locator('.pr-text-choice').getByText('Show as text').click();

  // Another part shows, and this one says so again after it.
  await tab(page, 'When the scene starts').click();
  await expect(message(page)).toHaveCount(0);
  await expect(blocks(page)).toBeVisible(LOADING);
  await tab(page, 'nod').click();
  await expect(message(page)).toBeVisible();

  // The film changes, goes back and saves, with the block still in it.
  const shadows = page.getByRole('switch', { name: 'Shadows in this scene' });
  await page.locator('.pr-side').getByText('Shadows in this scene').click();
  await expect(shadows).not.toBeChecked();
  await undoButton(page).click();
  await expect(shadows).toBeChecked();
  const opened = openProduction(brokenFilm());
  if (opened.status !== 'ok') throw new Error(opened.status);
  expect(await savedProgram(page)).toEqual(opened.production.program);

  // The storyboard, the stage, and a scene that starts with such a block.
  await page.getByRole('tab', { name: 'Storyboard' }).click();
  await expect(page.locator('.sb-header')).toBeVisible();
  await page.getByRole('tab', { name: 'Production stage' }).click();
  await page.getByRole('option', { name: /^Frame 2\.1/ }).click();
  await expect(message(page)).toBeVisible(LOADING);
  await expect(page.getByRole('button', { name: 'Rehearse', exact: true })).toBeEnabled(LOADING);
  expect(errors).toEqual([]);
});

test('it can be seen in Tiles, by keyboard, and shows in Blocks once it’s put right', async ({
  page,
}) => {
  // One such block only: with two, Tiles can't take either away yet (S6, for the first update).
  await openFilm(page, brokenFilm('storystage', { sceneTwo: false }), 'Blocks');
  await tab(page, 'nod').click();
  const see = page.getByRole('button', { name: 'See it in Tiles' });
  await see.focus();
  await page.keyboard.press('Enter');
  const row = page.locator('.pr-tiles [data-statement]');
  await expect(row).toHaveCount(1, LOADING);
  // Focus isn't lost with the button.
  await expect
    .poll(() => page.evaluate(() => !!document.activeElement?.closest('.pr-tiles')))
    .toBe(true);

  await row.first().click();
  await page.keyboard.press('Delete');
  await expect(row).toHaveCount(0);
  await switchTo(page, 'Blocks');
  await expect(message(page)).toHaveCount(0);

  // Undo brings the block back while Blocks is open, and Redo takes it away again.
  const bar = page.getByRole('toolbar', { name: 'Undo and redo' });
  await bar.getByRole('button', { name: /^Undo/ }).click();
  await expect(message(page)).toBeVisible();
  await bar.getByRole('button', { name: /^Redo/ }).click();
  await expect(message(page)).toHaveCount(0);
  await expect(blocks(page)).toBeVisible(LOADING);

  // Blocks works as it did before it failed: a block deleted there is a step.
  await tab(page, 'When the scene starts').click();
  await expect(blocks(page)).toBeVisible(LOADING);
  const demo = demoProduction();
  const script = demo.scenes.find((x) => x.id === demo.manifest.runningOrder[0]!.scene)!.method;
  const first = demo.program.types.flatMap((t) => t.methods).find((x) => x.id === script)!.body[0]!;
  const block = page.locator(`.pr-workspace .blocklyDraggable[data-id="${first.id}"]`);
  await block.click({ position: { x: 8, y: 14 } });
  await page.keyboard.press('Delete');
  await expect(block).toHaveCount(0);
  expect(await lastLabel(page)).toMatch(/Delete penguin say/);
  expect(errors).toEqual([]);
});

test('a film from Alice says how to put it right', async ({ page }) => {
  await openFilm(page, brokenFilm('alice'), 'Blocks');
  await tab(page, 'nod').click();
  await expect(message(page)).toContainText(
    'This film came from Alice. To put this right, open the Alice world again from the Film menu.',
  );
  await none(page);
});

test('a stage that can’t be shown leaves the rest of the studio going', async ({ page }) => {
  // The Screening room's own code never arrives, so it can't be drawn.
  await page.route(/ScreeningTab/, (route) => route.abort());
  await openFilm(page, demoProduction().program, 'Blocks');
  await page.getByRole('tab', { name: 'Screening room' }).click();
  const said = page.locator('.studio-cant-show');
  await expect(said.getByRole('alert')).toHaveText(
    'Something went wrong, so the Screening room can’t be shown. Your film is still open. Try again, or carry on in the Storyboard.',
  );
  await none(page);
  await page.getByRole('button', { name: 'Try again' }).focus();
  await page.keyboard.press('Enter');
  await expect(said.getByRole('alert')).toContainText('The Screening room still can’t be shown.');
  await none(page);
  await said.getByRole('button', { name: 'Report a problem' }).click();
  const make = page.locator('.st-problem').getByRole('button').first();
  await expect(make).toBeFocused();
  await expect(make).toBeInViewport();

  await page.getByRole('tab', { name: 'Storyboard' }).click();
  await expect(page.locator('.sb-header')).toBeVisible();
  await page.getByRole('tab', { name: 'Production stage' }).click();
  await expect(blocks(page)).toBeVisible(LOADING);
});

test('Undo that doesn’t help takes nothing for good, and the film is saved from another stage', async ({
  page,
}) => {
  await page.route(/ScreeningTab/, (route) => route.abort());
  await page.goto('/');
  const title = page.getByRole('textbox', { name: 'Title' });
  await title.fill('Owl Night');
  await title.press('Tab');
  await page.getByRole('tab', { name: 'Screening room' }).click();
  const said = page.locator('.studio-cant-show');
  await expect(said.getByRole('alert')).toBeVisible();

  // The title wasn't what broke it: Undo tries the stage again, and Redo gives the title back.
  await said.getByRole('button', { name: /^Undo/ }).click();
  await expect(said.getByRole('alert')).toHaveText(
    /^That didn’t help: .* Use Redo to get your change back\./,
  );
  await said.getByRole('button', { name: /^Redo/ }).click();
  await expect(said.getByRole('alert')).toHaveText(
    /^The Screening room still can’t be shown\. You or your teacher can tell us/,
  );

  // However often it breaks, another stage opens, and its changes are saved.
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.getByRole('tab', { name: 'Storyboard' }).click();
  await expect(title).toHaveValue('Owl Night');
  await title.fill('Owl Night Two');
  await title.press('Tab');
  await page.getByRole('tab', { name: 'Screening room' }).click();
  await expect(said.getByRole('alert')).toBeVisible();
  // Saved while the broken stage is the one showing.
  await expect(page.getByText(/^Saved/).first()).toBeVisible();
  await page.waitForTimeout(2000);
  await page.reload();
  await expect(page.getByRole('row', { name: /Owl Night Two/ })).toBeVisible();
});
