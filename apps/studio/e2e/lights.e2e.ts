import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// A placed light on the real stage (spec 21 section 5): added from Backstage, then set up in
// Objects in this scene. Backstage here has only two lights, whose models don't matter: a light
// isn't seen in the film.

const light = (name: string, look: object) => ({
  id: `storystage/Light/${name.toLowerCase()}`,
  section: 'props',
  class: 'Light',
  displayName: name,
  themes: [],
  files: { model: 'models/lamp.glb', thumbnail: 'thumbs/lamp.webp' },
  joints: 'prop-only',
  defaultSize: { height: 0.2 },
  budget: { triangles: 100, textureMaxPx: 16 },
  licence: 'CC0-1.0',
  credit: `${name} by StoryStage (CC0)`,
  source: { url: 'https://storystage.org', retrieved: '2026-12-23' },
  origin: 'shipped',
  light: look,
  sketches: [],
});

async function openStage(page: Page) {
  await page.route(
    (url) => url.pathname.startsWith('/backstage/'),
    (route) =>
      route.request().url().endsWith('/backstage/backstage.json')
        ? route.fulfill({
            json: {
              manifestVersion: '2.5.0',
              items: [
                light('Lamplight', { kind: 'point', colour: '#ffd9a0', brightness: 0.8, reach: 5 }),
                light('Spotlight', { kind: 'spot', colour: '#fff4e0', brightness: 1, reach: 8 }),
              ],
              sounds: [],
            },
          })
        : route.fulfill({ status: 404 }),
  );
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/?example');
  await page.getByRole('tab', { name: /Production stage/ }).click();
  await expect(page.getByText(/^In this shot:/)).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Unfold the objects in this scene' }).click();
  await page.getByRole('button', { name: 'Props', exact: true }).click();
}

const add = (page: Page, name: string) =>
  page.getByRole('button', { name: `Add ${name} to the scene` }).click();

test('a spotlight is added, aimed and coloured, each change one step to undo', async ({ page }) => {
  await openStage(page);
  await add(page, 'Spotlight');
  const objects = page.getByRole('region', { name: 'Objects in this scene' });
  const box = (name: string) => objects.getByRole('textbox', { name });
  // 2 m up, tipped 45° down, with its item's values and no size.
  await expect(box('y (m)')).toHaveValue('2');
  await expect(box('Tilt (° down)')).toHaveValue('45');
  await expect(box('Reach (m)')).toHaveValue('8');
  await expect(box('Beam width (°)')).toHaveValue('40');
  await expect(box('Size')).toHaveCount(0);

  const undo = page.getByRole('button', { name: /^Undo/ });
  await box('Turn (turns)').fill('0.25');
  await box('Turn (turns)').press('Enter');
  await expect(undo).toHaveText('Undo: Turn spotlight');
  await expect(box('Tilt (° down)')).toHaveValue('45');

  await objects.getByRole('button', { name: /Colour/ }).click();
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id),
  ).toEqual([]);
  await page.getByRole('option', { name: 'light blue' }).click();
  await expect(undo).toHaveText('Undo: Change spotlight’s colour');
  await expect(objects.getByRole('button', { name: /Colour/ })).toContainText('light blue');
  await undo.click();
  await expect(objects.getByRole('button', { name: /Colour/ })).toContainText('Its own colour');
});

test('a fourth light says it doesn’t shine', async ({ page }) => {
  await openStage(page);
  for (let i = 0; i < 4; i++) await add(page, 'Lamplight');
  const rows = page.getByRole('listbox', { name: 'Objects in this scene' }).getByRole('option');
  await expect(rows.filter({ hasText: 'only the first three lights do' })).toHaveCount(1);
  await expect(rows.last()).toContainText('Doesn’t shine: only the first three lights do.');
});
