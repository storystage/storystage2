import { nodeId } from '@storystage/ast';
import { demoProduction, saveProduction, withFilmKind } from '@storystage/production';
import { expect, test, type Page } from '@playwright/test';
import { openFilm } from './parity/film.ts';

// Full screen in the Screening room (spec 08, section 2). The Google Play version's web view accepts
// the request and drops it at once, so there the player fills the app's own window (the owner's
// report). Edge stands in for it here: a real full screen that the page is thrown out of.

/** The demo film; in scene 1 any key goes to scene 3. */
function film() {
  const p = demoProduction();
  const first = p.scenes.find((s) => s.id === 's1')!.method;
  const listener = {
    id: nodeId('fullkey1'),
    kind: 'listener' as const,
    event: 'keyPress',
    args: {},
    details: {},
    params: [],
    body: [
      {
        id: nodeId('fullgo01'),
        kind: 'call' as const,
        target: { id: nodeId('fullself1'), kind: 'this' as const },
        callee: { kind: 'story' as const, name: 'goToScene' },
        args: { scene: { id: nodeId('fullscene1'), kind: 'text' as const, value: 's3' } },
        details: {},
      },
    ],
  };
  const types = p.program.types.map((t) =>
    t.methods.some((m) => m.id === first) ? { ...t, listeners: [listener] } : t,
  );
  return saveProduction(withFilmKind({ ...p, program: { ...p.program, types } }, 'interactive'));
}

async function screeningRoom(page: Page) {
  await openFilm(page, film(), 'Blocks');
  await page.getByRole('tab', { name: 'Screening room' }).click();
  const room = page.getByRole('region', { name: 'Rough cut' });
  const button = (name: string) => room.getByRole('button', { name, exact: true });
  await expect(button('Full screen')).toBeEnabled({ timeout: 60_000 });
  return { room, button, player: room.locator('.sr-player') };
}

const isFullScreen = (page: Page) => page.evaluate(() => document.fullscreenElement !== null);

test('the player fills the window where full screen is accepted and dropped', async ({ page }) => {
  test.setTimeout(150_000);
  // As on a slow Chromebook: the app's window is smaller than the screen, full screen goes only
  // after 0.7 s, and a page asked to go back takes as long to do it.
  await page.addInitScript(() => {
    const slow = 700;
    for (const [side, size] of [
      ['width', 4_000],
      ['height', 3_000],
    ] as const)
      Object.defineProperty(Screen.prototype, side, { get: () => size });
    const real = Element.prototype.requestFullscreen;
    Element.prototype.requestFullscreen = async function (options) {
      await real.call(this, options);
      setTimeout(() => void document.exitFullscreen(), slow);
    };
    const goBack = History.prototype.back;
    History.prototype.back = function () {
      setTimeout(() => goBack.call(this), slow);
    };
  });
  const { room, button, player } = await screeningRoom(page);
  const leave = button('Leave full screen');
  const size = page.viewportSize()!;
  const filled = async () => {
    // Under GitHub's software drawing the page has been held up for 4.5 s as a stage starts, and the
    // window can't fill until the page draws again.
    await expect(leave).toBeFocused({ timeout: 20_000 });
    await expect.poll(() => isFullScreen(page)).toBe(false);
    expect(await player.boundingBox()).toEqual({ x: 0, y: 0, ...size });
  };
  const back = async () => {
    await expect(leave).toHaveCount(0);
    await expect(button('Full screen')).toBeFocused();
    expect((await player.boundingBox())!.width).toBeLessThan(size.width);
  };

  await button('Play').click();
  await button('Full screen').click();
  await filled();
  // The picture is all there is: what's in the middle of each side is the player.
  const seen = await page.evaluate(
    ([w, h]) =>
      [
        [w! / 2, 2],
        [w! / 2, h! - 2],
        [2, h! / 2],
        [w! - 2, h! / 2],
      ].every(([x, y]) => document.elementFromPoint(x!, y!)?.closest('.sr-player')),
    [size.width, size.height],
  );
  expect(seen).toBe(true);
  // A key goes to the film, as it does beside the play buttons.
  await expect(player.locator('.sr-player-label')).toHaveText(/^Scene 1/);
  await page.keyboard.press('g');
  await expect(player.locator('.sr-player-label')).toHaveText(/^Scene 3/, { timeout: 15_000 });
  // Tab never reaches the page behind.
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    expect(
      await page.evaluate(() => {
        const at = document.activeElement;
        return at === document.body || at?.closest('.sr-player') != null;
      }),
    ).toBe(true);
  }

  await page.keyboard.press('Escape');
  await back();
  await button('Full screen').click();
  await filled();
  // The step back from leaving with Escape has long been taken, and hasn't closed it again.
  await page.waitForTimeout(1_000);
  await filled();
  // Android's Back button goes back in the page's history.
  await page.goBack();
  await back();
  await button('Full screen').click();
  await filled();
  await leave.click();
  await back();
  await expect(room).toBeVisible();
});

test('real full screen is left as it is', async ({ page }) => {
  test.setTimeout(150_000);
  const { button } = await screeningRoom(page);
  await button('Full screen').click();
  await expect.poll(() => isFullScreen(page)).toBe(true);
  await page.waitForTimeout(1_000);
  expect(await isFullScreen(page)).toBe(true);
  await expect(button('Leave full screen')).toHaveCount(0);
  await page.evaluate(() => document.exitFullscreen());
  await expect.poll(() => isFullScreen(page)).toBe(false);
  await page.waitForTimeout(1_000);
  await expect(button('Leave full screen')).toHaveCount(0);
});
