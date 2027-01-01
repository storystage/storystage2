import { expect, test, type Locator, type Page } from '@playwright/test';
import { inFolder, standInFolder } from './filmFolder.ts';

// A device's graphics can go while the studio is open: a busy or old one drops them, and a fault in
// its graphics takes them from every page. The tab stays, the learner is told, and one button brings
// the picture back with the film as it was. A crash of the browser's graphics process, which used to
// close the tab, can't be made here: it's tried by hand in Edge (the pull request has the counts).

/** Keeps each device and WebGL context the page makes, so a test can take them away for good. */
const keepGraphics = (page: Page) =>
  page.addInitScript(() => {
    const kept: (() => void)[] = [];
    (window as unknown as { loseGraphics(): void }).loseGraphics = () => {
      for (const lose of kept.splice(0)) lose();
    };
    type Ask = (this: unknown, ...a: unknown[]) => Promise<{ destroy(): void }>;
    const adapter = (window as unknown as { GPUAdapter?: { prototype: { requestDevice: Ask } } })
      .GPUAdapter?.prototype;
    if (adapter) {
      const ask = adapter.requestDevice;
      adapter.requestDevice = async function (...a) {
        const device = await ask.apply(this, a);
        kept.push(() => device.destroy());
        return device;
      };
    }
    const canvas = HTMLCanvasElement.prototype as unknown as {
      getContext(kind: string, ...a: unknown[]): unknown;
    };
    const get = canvas.getContext;
    canvas.getContext = function (kind, ...a) {
      const context = get.call(this, kind, ...a);
      if (context && kind.startsWith('webgl')) {
        const gl = context as WebGL2RenderingContext;
        const taking = gl.getExtension('WEBGL_lose_context');
        kept.push(() => {
          if (!gl.isContextLost()) taking?.loseContext();
        });
      }
      return context;
    };
  });

const loseGraphics = (page: Page) =>
  page.evaluate(() => (window as unknown as { loseGraphics(): void }).loseGraphics());

/** The picture as it shows, 64 × 36, for telling whether it came back. */
async function picture(page: Page, canvas: Locator): Promise<number[]> {
  const png = (await canvas.screenshot()).toString('base64');
  return page.evaluate(async (b64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${b64}`;
    await image.decode();
    const small = document.createElement('canvas');
    small.width = 64;
    small.height = 36;
    const draw = small.getContext('2d')!;
    draw.drawImage(image, 0, 0, 64, 36);
    return [...draw.getImageData(0, 0, 64, 36).data];
  }, png);
}

/** Whether something is drawn: a picture that never came is one colour. */
const drawn = (a: readonly number[]) => new Set(a).size > 20;

const apart = (a: readonly number[], b: readonly number[]) =>
  a.reduce((sum, v, i) => sum + Math.abs(v - b[i]!), 0) / a.length;

const LOST = /^The picture stopped working, but your film is still open\./;

test.beforeEach(async ({ page }) => {
  test.setTimeout(180_000);
  await keepGraphics(page);
  await standInFolder(page);
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/?example');
});

test('the Production stage says so, and shows the stage again as it was', async ({ page }) => {
  await page.getByRole('tab', { name: 'Production stage' }).click();
  const rehearse = page.getByRole('button', { name: 'Rehearse', exact: true });
  await expect(page.getByText(/^In this shot:/)).toBeVisible({ timeout: 60_000 });
  await expect(rehearse).toBeEnabled();
  const canvas = page.locator('.pr-canvas canvas');
  const before = await picture(page, canvas);
  expect(drawn(before)).toBe(true);

  await loseGraphics(page);
  await expect(page.getByText(LOST)).toBeVisible({ timeout: 20_000 });
  await expect(rehearse).toBeDisabled();
  await page.getByRole('button', { name: 'Show the stage again' }).click();
  await expect(page.getByText(LOST)).toBeHidden({ timeout: 60_000 });
  await expect(rehearse).toBeFocused();
  await expect.poll(async () => apart(before, await picture(page, canvas))).toBeLessThan(4);
  // Nothing in the film changed.
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();

  await rehearse.click();
  await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
});

/**
 * Without WebGPU, as Safari was on the reference iPad once its graphics had gone (1 Jan 2027): each
 * WebGL made from now on is lost as it's made, and comes back after `ms`, or never with `null`.
 */
const loseWebglAsItIsMade = (page: Page, ms: number | null) =>
  page.evaluate((ms) => {
    const canvas = HTMLCanvasElement.prototype as unknown as {
      getContext(kind: string, ...a: unknown[]): unknown;
    };
    const get = canvas.getContext;
    const seen = new WeakSet<object>();
    canvas.getContext = function (kind, ...a) {
      const context = get.call(this, kind, ...a);
      if (context && kind.startsWith('webgl') && !seen.has(context)) {
        seen.add(context);
        const taking = (context as WebGL2RenderingContext).getExtension('WEBGL_lose_context');
        taking?.loseContext();
        if (ms !== null) setTimeout(() => taking?.restoreContext(), ms);
      }
      return context;
    };
    (window as unknown as { webglIsWell(): void }).webglIsWell = () =>
      void (canvas.getContext = get);
  }, ms);

test.describe('on a device whose new WebGL is lost as it is made', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      delete (Navigator.prototype as { gpu?: unknown }).gpu;
    });
    await page.goto('/?example');
    await page.getByRole('tab', { name: 'Production stage' }).click();
    await expect(page.getByText(/^In this shot:/)).toBeVisible({ timeout: 60_000 });
  });
  const again = (page: Page) => page.getByRole('button', { name: 'Show the stage again' });

  test('the stage waits for it to come back, and shows the picture', async ({ page }) => {
    const canvas = page.locator('.pr-canvas canvas');
    const before = await picture(page, canvas);
    expect(drawn(before)).toBe(true);
    await loseGraphics(page);
    await expect(page.getByText(LOST)).toBeVisible({ timeout: 20_000 });
    await loseWebglAsItIsMade(page, 2000);
    await again(page).click();
    await expect(page.getByText(LOST)).toBeHidden({ timeout: 60_000 });
    await expect.poll(async () => apart(before, await picture(page, canvas))).toBeLessThan(4);
  });

  test('if it never does, the learner is told, and can ask again', async ({ page }) => {
    const canvas = page.locator('.pr-canvas canvas');
    const before = await picture(page, canvas);
    await loseGraphics(page);
    await expect(page.getByText(LOST)).toBeVisible({ timeout: 20_000 });
    await loseWebglAsItIsMade(page, null);
    await again(page).click();
    await expect(page.getByText('The picture still can’t be shown.')).toBeVisible({
      timeout: 20_000,
    });
    await page.evaluate(() => (window as unknown as { webglIsWell(): void }).webglIsWell());
    await again(page).click();
    await expect(page.getByText('The picture still can’t be shown.')).toBeHidden({
      timeout: 60_000,
    });
    await expect.poll(async () => apart(before, await picture(page, canvas))).toBeLessThan(4);
  });
});

test('the Screening room goes back to where the film was', async ({ page }) => {
  await page.getByRole('tab', { name: 'Screening room' }).click();
  const play = page.getByRole('button', { name: 'Play', exact: true });
  await expect(play).toBeVisible({ timeout: 60_000 });
  const bar = page.getByRole('slider', { name: 'Where the film is' });
  await bar.focus();
  await page.keyboard.press('ArrowRight');
  await expect(bar).not.toHaveAttribute('aria-valuenow', '0');
  const at = (await bar.getAttribute('aria-valuenow'))!;
  const canvas = page.locator('.sr-canvas canvas');
  // The picture there, once it has come.
  await page.waitForTimeout(1500);
  const before = await picture(page, canvas);
  expect(drawn(before)).toBe(true);

  await loseGraphics(page);
  await expect(page.getByText(LOST)).toBeVisible({ timeout: 20_000 });
  await expect(bar).toHaveAttribute('aria-valuenow', at);
  await page.getByRole('button', { name: 'Show the film again' }).click();
  await expect(page.getByText(LOST)).toBeHidden({ timeout: 60_000 });
  await expect(bar).toHaveAttribute('aria-valuenow', at);
  await expect(play).toBeFocused();
  await expect.poll(async () => apart(before, await picture(page, canvas))).toBeLessThan(4);

  await play.click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
});

test('an export that loses them makes no film and says so, and the picture comes back', async ({
  page,
}) => {
  await page.getByRole('tab', { name: 'Screening room' }).click();
  await page.getByRole('button', { name: 'Export film' }).click();
  const dialog = page.getByRole('dialog', { name: 'Export film' });
  await expect(dialog.getByText('Checking the film against its storyboard…')).toHaveCount(0, {
    timeout: 60_000,
  });
  await dialog.getByRole('button', { name: 'Export film' }).click();
  const progress = dialog.getByRole('progressbar').first();
  await expect
    .poll(async () => Number(await progress.getAttribute('aria-valuenow')), {
      timeout: 60_000,
      intervals: [50],
    })
    .toBeGreaterThan(3);
  await loseGraphics(page);
  await expect(dialog.getByText(/^Something went wrong making the video file/)).toBeVisible({
    timeout: 60_000,
  });
  // Nor is there part of one in the folder.
  await expect.poll(() => inFolder(page)).toEqual({});
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Show the film again' }).click({ timeout: 20_000 });
  await expect(page.getByText('The picture is back.')).toBeAttached({ timeout: 60_000 });
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});
