import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  addObject,
  demoProduction,
  saveProduction,
  type Production,
} from '../../../packages/production/src/index.ts';
import { IDENTITY, STARTING_SIZE } from '../../../packages/story-api/src/index.ts';
import { openFilm } from './parity/film.ts';

// A long list in Objects in this scene (07-ux section 7.2), as an Alice world can bring hundreds:
// it has a scroll of its own, so the chosen one's settings stay near the stage.

const demo = demoProduction();

/** The demo with `count` boxes more in its first scene: one over the penguin, the rest far off. */
function withBoxes(count: number): Production {
  const penguin = demo.scenes[0]!.setup.objects[0]!.transform;
  const over = { ...penguin.position, y: penguin.position.y + 1.2 };
  let film: Production = { ...demo, manifest: { ...demo.manifest, filmKind: 'interactive' } };
  for (let i = 1; i <= count; i++) {
    const added = addObject(
      film,
      film.scenes[0]!.id,
      {
        model: { standIn: 'Box', shape: 'box', size: STARTING_SIZE.box },
        class: 'Prop',
        name: `box${i}`,
        transform: { ...IDENTITY, position: i === 1 ? over : { x: 40 + 2 * i, y: 0, z: -40 } },
      },
      'Add',
    );
    if (!added.ok) throw new Error(added.refusal.code);
    film = added.step.production;
  }
  return film;
}

const SIZES = [
  { name: 'a laptop', size: { width: 1366, height: 768 }, look: { theme: 'dark', textSize: 1 } },
  {
    name: 'a small screen with big text',
    size: { width: 1024, height: 700 },
    look: { theme: 'light', textSize: 1.5 },
  },
  // The smallest the studio shows in: under 1,024 wide there's a note instead (decision 0033).
  {
    name: 'a short window',
    size: { width: 1024, height: 500 },
    look: { theme: 'dark', textSize: 1 },
  },
] as const;

async function open(
  page: Page,
  film: Production,
  { size, look }: Omit<(typeof SIZES)[number], 'name'>,
) {
  await page.addInitScript(
    (a) => localStorage.setItem('storystage.appearance', JSON.stringify(a)),
    look,
  );
  await openFilm(page, saveProduction(film), 'Blocks');
  await page.setViewportSize(size);
  await expect(page.getByText(/^In this shot:/)).toBeVisible({ timeout: 20_000 });
  const objects = page.getByRole('region', { name: 'Objects in this scene' });
  const unfold = objects.getByRole('button', { name: /^Unfold/ });
  if (await unfold.isVisible()) await unfold.click();
  return { objects, list: objects.getByRole('listbox') };
}

for (const at of SIZES)
  test(`a long list of objects scrolls by itself on ${at.name}`, async ({ page }) => {
    test.setTimeout(90_000);
    const { objects, list } = await open(page, withBoxes(60), at);
    const options = list.getByRole('option');
    await expect(options).toHaveCount(62);

    // At most half the screen, with a row cut by its bottom edge, so it doesn't look complete.
    const { y, height } = (await list.boundingBox())!;
    expect(height).toBeLessThan(at.size.height / 2);
    const rows = await options.evaluateAll((all) =>
      all.map((o) => o.getBoundingClientRect()).map(({ top, bottom }) => ({ top, bottom })),
    );
    const cut = rows.find((r) => r.top < y + height && r.bottom > y + height)!;
    expect(y + height - cut.top).toBeGreaterThan(8);
    expect(cut.bottom - (y + height)).toBeGreaterThan(8);

    // By keyboard, the row with the focus comes into view.
    const shown = (name: string) =>
      expect
        .poll(() =>
          list.evaluate((l, called) => {
            const row = [...l.querySelectorAll('[role=option]')].find((o) =>
              o.textContent!.startsWith(called),
            )!;
            const [a, b] = [l.getBoundingClientRect(), row.getBoundingClientRect()];
            return b.top >= a.top - 1 && b.bottom <= a.bottom + 1;
          }, name),
        )
        .toBe(true);
    await options.first().click();
    await page.keyboard.press('End');
    await shown('box60');
    await options.last().click();
    await expect(objects.getByRole('group', { name: 'Where box60 is' })).toBeVisible();

    // One chosen on the stage comes into view, and the page stays where it is.
    const canvas = page.locator('.pr-scene canvas').first();
    await canvas.scrollIntoViewIfNeeded();
    const pageAt = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('*')]
          .filter((e) => e.scrollTop > 0 && e.getAttribute('role') !== 'listbox')
          .map((e) => Math.round(e.scrollTop)),
      );
    const before = await pageAt();
    const box = (await canvas.boundingBox())!;
    const box1 = list.getByRole('option', { name: 'box1 Box', exact: true });
    // Where it is depends on the window's shape: above the buttons that move the view, until found.
    const spots = [0.42, 0.3].flatMap((x) => [0.5, 0.35].map((y) => ({ x, y })));
    for (const { x, y } of spots) {
      await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
      if ((await box1.getAttribute('aria-selected')) === 'true') break;
    }
    await expect(box1).toHaveAttribute('aria-selected', 'true');
    await shown('box1Box');
    expect(await pageAt()).toEqual(before);

    // Scrolled by hand, it's left alone.
    await list.evaluate((l) => (l.scrollTop = 400));
    await page.waitForTimeout(500);
    expect(await list.evaluate((l) => l.scrollTop)).toBe(400);

    const { violations } = await new AxeBuilder({ page })
      .include('.pr-objects')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
  });

test('a short list of objects shows every row, with nothing to scroll', async ({ page }) => {
  const { list } = await open(page, withBoxes(5), SIZES[0]);
  await expect(list.getByRole('option')).toHaveCount(7);
  expect(await list.evaluate((l) => l.scrollHeight - l.clientHeight)).toBe(0);
});
