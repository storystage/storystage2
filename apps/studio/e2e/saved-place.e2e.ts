import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { openFilm } from './parity/film.ts';
import { coinsFilm } from './coins-film.ts';

// Somebody's place in a film (spec 22, section 3), the whole way: saved in the browser as a scene
// begins, asked about after a reload, carried on from with what they had, and cleared.

const SAVED = /This browser remembers your place in this story/;
const ASKED =
  'Somebody has played this before in this browser. Carry on from their place, or start again? Starting again clears it.';

/** Opened from a file, a film is in My films once it's saved. */
async function start(page: Page) {
  await openFilm(page, coinsFilm(), 'Blocks');
  await page.keyboard.press('Control+s');
  await expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible();
  return screeningRoom(page);
}

async function screeningRoom(page: Page) {
  await page.getByRole('tab', { name: 'Screening room' }).click();
  const room = page.getByRole('region', { name: 'Rough cut' });
  const button = (name: string) => room.getByRole('button', { name, exact: true });
  await expect(button('Play')).toBeEnabled({ timeout: 60_000 });
  return { room, button };
}

const violations = async (page: Page, part: string) =>
  (await new AxeBuilder({ page }).include(part).analyze()).violations;

test('a place is kept over a reload, carried on from, and cleared by Start again', async ({
  page,
}) => {
  test.setTimeout(180_000);
  let { room, button } = await start(page);
  await button('Play').click();
  await expect(room.getByText('Coins so far: 3')).toBeVisible({ timeout: 30_000 });
  await expect(room.getByText(SAVED)).toBeInViewport({ ratio: 1 });
  expect(await violations(page, '.sr-rough-cut')).toEqual([]);

  // Start again asks first, and keeps the film where it was.
  await button('Start again').click();
  const question = room.getByRole('group', { name: /^Start again from the beginning\?/ });
  await expect(question).toContainText('This clears the saved place.');
  await expect(button('Play')).toBeVisible();
  await question.getByRole('button', { name: 'Keep playing' }).click();
  await expect(question).toHaveCount(0);
  await expect(button('Pause')).toBeVisible({ timeout: 30_000 });
  await room.getByRole('button', { name: 'OK' }).click();
  await expect(room.getByText(SAVED)).toHaveCount(0);

  await page.reload();
  await page
    .getByRole('row', { name: /Lost Penguin/ })
    .first()
    .click();
  ({ room, button } = await screeningRoom(page));
  await button('Play').click();
  const asked = room.getByRole('group', { name: ASKED });
  await expect(asked).toBeVisible();
  await expect(asked.getByText(ASKED)).toBeFocused();
  expect(await violations(page, '.sr-rough-cut')).toEqual([]);
  // Nothing plays until it's answered, and Back leaves it so.
  await page.keyboard.press('Escape');
  await expect(asked).toHaveCount(0);
  await expect(button('Play')).toBeFocused();

  await button('Play').click();
  await asked.getByRole('button', { name: 'Carry on' }).click();
  await expect(room.getByText('Scene 2', { exact: false }).first()).toBeVisible();
  await expect(room.getByText('Coins so far: 3')).toBeVisible({ timeout: 30_000 });

  await button('Start again').click();
  await question.getByRole('button', { name: 'Start again' }).click();
  await expect(room.getByText(/^Scene 1/).first()).toBeVisible();
  await expect(room.getByText('Coins so far: 3')).toBeVisible({ timeout: 30_000 });
});

test('a jump along the bar leaves a saved place as it was', async ({ page }) => {
  test.setTimeout(150_000);
  const { room, button } = await start(page);
  await button('Play').click();
  await expect(room.getByText(SAVED)).toBeVisible({ timeout: 30_000 });
  // To the end, which plays out.
  const bar = room.getByRole('slider', { name: 'Where the film is' });
  await bar.focus();
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowLeft');
  await expect(button('Play')).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press('End');
  await expect(room.getByText(SAVED)).toBeVisible();
  // In a small window, the page has gone down to that line. All of the question comes into sight.
  await page.setViewportSize({ width: 1024, height: 520 });
  await room.getByText(SAVED).scrollIntoViewIfNeeded();
  await button('Play').click();
  const asked = room.getByRole('group', { name: ASKED });
  await expect(asked).toBeInViewport({ ratio: 1 });
  await expect(asked.getByRole('button', { name: 'Back' })).toBeInViewport({ ratio: 1 });
  // It says so itself.
  await expect(room.getByText(SAVED)).toHaveCount(0);
});

test('arrow keys on the bar just after Play leave the film playing', async ({ page }) => {
  test.setTimeout(150_000);
  const { room, button } = await start(page);
  // In the page, so the first keys land while the saved place is still being read, however quick
  // this computer is.
  await button('Play').evaluate(async (play: HTMLElement) => {
    const bar = document.querySelector('.sr-rough-cut [role="slider"]')!;
    play.click();
    for (let n = 0; n < 60; n++) {
      // On and back, so the film never gets to its end.
      for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowRight', 'ArrowLeft'])
        bar.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      await new Promise((done) => setTimeout(done, 5));
    }
  });
  await expect(button('Pause')).toBeVisible({ timeout: 30_000 });
  await expect(room.getByText('Coins so far: 3')).toBeVisible({ timeout: 30_000 });
});

test('a film opened from a file is put in My films, with the place reached', async ({ page }) => {
  test.setTimeout(150_000);
  await openFilm(page, coinsFilm(), 'Blocks');
  let { room, button } = await screeningRoom(page);
  await button('Play').click();
  await expect(room.getByText('This story can’t remember your place yet.')).toBeInViewport({
    ratio: 1,
    timeout: 30_000,
  });
  expect(await violations(page, '.sr-rough-cut')).toEqual([]);
  await button('Save to My films').click();
  await expect(room.getByText(SAVED)).toBeVisible();
  // Saving doesn't stop the film.
  await expect(button('Pause')).toBeVisible();

  await page.reload();
  await page
    .getByRole('row', { name: /Lost Penguin/ })
    .first()
    .click();
  ({ room, button } = await screeningRoom(page));
  await button('Play').click();
  await expect(room.getByRole('group', { name: ASKED })).toBeVisible();
});
