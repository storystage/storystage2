import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { demoProduction, saveProduction } from '../../../packages/production/src/index.ts';
import { openFilm } from './parity/film.ts';

// 3D text and 3D shapes in Backstage, in an interactive film (07-ux section 7.1): by keyboard, at
// the sizes a school's screens have, on the Production stage and the Storyboard.

const demo = demoProduction();
const film = saveProduction({ ...demo, manifest: { ...demo.manifest, filmKind: 'interactive' } });

const SIZES = [
  { name: 'a laptop', size: { width: 1366, height: 768 }, look: { theme: 'dark', textSize: 1 } },
  {
    name: 'a big screen',
    size: { width: 1920, height: 1080 },
    look: { theme: 'dark', textSize: 1 },
  },
  {
    name: 'a small screen with big text',
    size: { width: 1024, height: 700 },
    look: { theme: 'light', textSize: 1.5 },
  },
] as const;

async function open(page: Page, { size, look }: (typeof SIZES)[number]) {
  await page.addInitScript(
    (a) => localStorage.setItem('storystage.appearance', JSON.stringify(a)),
    look,
  );
  await openFilm(page, film, 'Blocks');
  await page.setViewportSize(size);
  await expect(page.getByText(/^In this shot:/)).toBeVisible({ timeout: 20_000 });
}

const faults = async (page: Page, part: string) =>
  (
    await new AxeBuilder({ page })
      .include(part)
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
  ).violations.map((v) => v.id);

for (const at of SIZES)
  test(`text and shapes go in by keyboard on ${at.name}`, async ({ page }) => {
    await open(page, at);
    const rail = page.getByRole('navigation', { name: 'Backstage' });
    const view = page.locator('.pr-scene');
    const below = async () => (await view.boundingBox())!.height;
    const tall = await below();
    expect((await rail.boundingBox())!.height).toBeLessThanOrEqual(tall);

    await rail.getByRole('button', { name: '3D shapes' }).focus();
    await page.keyboard.press('Enter');
    expect(await faults(page, '.pr-backstage')).toEqual([]);
    const ring = page.getByRole('button', { name: 'Add a ring to the scene' });
    await ring.focus();
    await expect(ring).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Enter');
    await expect(page.getByText(/^In this shot:.*ring/)).toBeVisible();

    await rail.getByRole('button', { name: '3D text' }).focus();
    await page.keyboard.press('Enter');
    expect(await faults(page, '.pr-backstage')).toEqual([]);
    await page.getByRole('textbox', { name: 'What should it say?' }).focus();
    await page.keyboard.type('Find the key');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(page.getByText(/^In this shot:.*text/)).toBeVisible();
    await page.getByRole('button', { name: 'Close Backstage' }).press('Enter');
    expect(await below()).toBe(tall);

    // What's new is chosen, and its words are in Objects in this scene.
    const objects = page.getByRole('region', { name: 'Objects in this scene' });
    const unfold = objects.getByRole('button', { name: /^Unfold/ });
    if (await unfold.isVisible()) await unfold.press('Enter');
    await expect(
      objects.getByRole('textbox', { name: 'What it says when the scene starts' }),
    ).toHaveValue('Find the key');
    expect(await faults(page, '.pr-objects')).toEqual([]);
  });

test('a shape goes on a frame as its picture', async ({ page }) => {
  await open(page, SIZES[0]);
  await page.getByRole('tab', { name: /Storyboard/ }).click();
  await page.getByRole('button', { name: '3D shapes' }).click();
  await page.getByRole('button', { name: 'Add a cone to scene 1’s cast' }).click();
  await page.getByRole('button', { name: 'Close Backstage' }).click();
  await page.getByRole('row', { name: /^Add Cone to frame/ }).press('Enter');
  const cone = page.locator('.sb-sketch-art svg[viewBox="0 0 64 64"]');
  await expect(cone.first()).toBeVisible();
});
