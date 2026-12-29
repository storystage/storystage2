import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { openFilm } from './parity/film.ts';
import { twoWays } from './two-ways.ts';

// Linear or interactive (10.12; decision 0097): the choice before the Arc, and the events that
// wait for the viewer, which a linear film's New menu offers only after a switch.

const film = (page: Page) => page.getByRole('radiogroup', { name: 'Kind of production' });
const none = async (page: Page) =>
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

test('a film is linear until the learner makes it interactive, from the menu', async ({ page }) => {
  await page.goto('/?example');
  await expect(film(page).getByRole('radio', { name: 'Linear' })).toBeChecked();
  await none(page);

  await page.getByRole('tab', { name: 'Production stage' }).click();
  const New = page.getByRole('button', { name: /^New/ });
  await New.press('Enter');
  const clicked = page.getByRole('menuitem', { name: 'when the screen is clicked' });
  const makeIt = page.getByRole('menuitem', { name: 'Make this film interactive' });
  await expect(makeIt).toBeVisible();
  await expect(clicked).toHaveCount(0);
  await none(page);
  // Under "When…", above the events, so it's seen without scrolling the menu (D's find, 25 Dec).
  await expect(makeIt).toBeInViewport({ ratio: 1 });
  await expect(page.getByText(/^Clicks, keys and other things the viewer does are/)).toBeInViewport(
    {
      ratio: 1,
    },
  );
  const first = page.getByRole('menuitem', { name: 'every ??? seconds' });
  expect((await makeIt.boundingBox())!.y).toBeLessThan((await first.boundingBox())!.y);
  // By keyboard: its first letters reach it, and then the menu goes to the first event that
  // joined it.
  await page.keyboard.type('Make');
  await expect(makeIt).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(clicked).toBeVisible();
  await expect(makeIt).toHaveCount(0);
  await expect(clicked).toBeFocused();
  await expect(clicked).toBeInViewport();
  await page.keyboard.press('Enter');
  const tab = page.getByRole('tab', { name: 'when the screen is clicked' });
  await expect(tab).toHaveAttribute('aria-selected', 'true');

  // Back to linear: its blocks are kept, and say that they do nothing.
  await page.getByRole('tab', { name: 'Storyboard' }).click();
  await film(page).getByText('Linear').click();
  await expect(page.getByRole('button', { name: /^Undo/ })).toHaveText(/Make the film linear/);
  await page.getByRole('tab', { name: 'Production stage' }).click();
  await tab.click();
  await expect(page.getByText('Does nothing in a linear film')).toBeVisible();
  await none(page);
});

test('a switch to linear first names a scene that may never play', async ({ page }) => {
  await openFilm(page, twoWays(), 'Blocks');
  await page.getByRole('tab', { name: 'Storyboard' }).click();
  await expect(film(page).getByRole('radio', { name: 'Interactive' })).toBeChecked();
  await film(page).getByText('Linear').click();
  const asked = page.getByRole('dialog', { name: 'Make this film linear?' });
  await expect(asked).toContainText('this may never play: scene 2');
  await none(page);
  await asked.getByRole('button', { name: 'Keep it interactive' }).click();
  await expect(film(page).getByRole('radio', { name: 'Interactive' })).toBeChecked();
  await film(page).getByText('Linear').click();
  await asked.getByRole('button', { name: 'Make it linear' }).click();
  await expect(film(page).getByRole('radio', { name: 'Linear', exact: true })).toBeChecked();
  await expect(page.getByText(/those scenes may now play one after another/)).toBeVisible();
});

test('Kind of production is before the Arc, on its row on a laptop, and fits the largest text', async ({
  page,
}) => {
  const boxes = async () => ({
    arc: (await page.locator('.sb-header .sb-arc-button').boundingBox())!,
    kind: (await film(page).boundingBox())!,
  });
  for (const width of [1366, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/?example');
    await expect(film(page)).toBeVisible();
    const { arc, kind } = await boxes();
    expect(arc.x).toBeGreaterThan(kind.x + kind.width);
    expect(Math.abs(arc.y + arc.height / 2 - (kind.y + kind.height / 2))).toBeLessThan(3);
  }

  await page.setViewportSize({ width: 1024, height: 768 });
  await page.evaluate(() =>
    localStorage.setItem('storystage.appearance', JSON.stringify({ theme: 'dark', textSize: 1.5 })),
  );
  await page.reload();
  await expect(film(page)).toBeVisible();
  // Too narrow for both: the Arc goes under it.
  const { arc, kind } = await boxes();
  expect(arc.y).toBeGreaterThan(kind.y + kind.height);
  // Other devices draw the letters a little wider (GitHub's went past the edge, and this PC's not).
  await page.addStyleTag({ content: '.fk-choice { letter-spacing: 0.4px; }' });
  const spills = await page.evaluate(() => {
    const card = document.querySelector('.sb-header')!;
    const style = getComputedStyle(card);
    const edge = card.getBoundingClientRect().right - parseFloat(style.paddingRight);
    return [...card.querySelectorAll('.fk-choice *')]
      .filter((el) => el.getBoundingClientRect().right > edge + 0.5)
      .map((el) => el.className);
  });
  expect(spills).toEqual([]);
  await none(page);
});

// An interactive film's New has the most in it. On a laptop's short window its list hung out of the
// menu, over the button, so letting go of the mouse chose an event (found 25 Dec 2026). By mouse and
// by finger, at the usual size of text and the largest.
test.describe('New only opens its menu, on a short window', () => {
  test.use({ hasTouch: true });
  for (const [by, width, height, size] of [
    ['mouse', 1366, 650, 1],
    ['mouse', 1366, 650, 1.5],
    ['finger', 1366, 650, 1],
    ['finger', 1366, 650, 1.5],
    ['finger', 1180, 820, 1.5],
  ] as const)
    test(`by ${by}, ${width} x ${height}, text at ${size * 100}%`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.addInitScript(
        (textSize) =>
          localStorage.setItem(
            'storystage.appearance',
            JSON.stringify({ theme: 'dark', textSize }),
          ),
        size,
      );
      await page.goto('/?example');
      await film(page).getByText('Interactive').click();
      await page.getByRole('tab', { name: /Production stage/ }).click();
      await expect(page.locator('.pr-workspace[data-ready]')).toBeVisible();
      const add = page.getByRole('button', { name: /^New in scene/ });
      await add.scrollIntoViewIfNeeded();
      const button = (await add.boundingBox())!;
      const at = { x: button.x + button.width / 2, y: button.y + button.height / 2 };
      const before = await page.locator('.pr-workspace').innerText();
      const list = page.locator('.pr-new-popover .sb-menu');
      const clear = () =>
        expect(async () => {
          const box = (await list.boundingBox())!;
          const over = box.y < button.y + button.height && box.y + box.height > button.y;
          expect(over, 'the list is over New').toBe(false);
        }, 'once it has finished opening').toPass({ timeout: 5_000 });
      if (by === 'mouse') {
        await page.mouse.move(at.x, at.y);
        await page.mouse.down();
        await clear();
        await page.mouse.up();
      } else {
        // A child's press: a third of a second, not a script's instant tap.
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
        await page.waitForTimeout(300);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await clear();
      }
      const click = page.getByRole('menuitem', { name: 'when the screen is clicked' });
      await expect(click).toBeVisible();
      await page.waitForTimeout(500);
      await expect(click, 'the menu stays open').toBeVisible();
      await page.keyboard.press('Escape');
      await expect(click).toBeHidden();
      expect(await page.locator('.pr-workspace').innerText(), 'nothing was added').toBe(before);
    });
});
