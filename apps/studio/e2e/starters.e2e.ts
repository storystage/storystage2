import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { demoProduction, saveProduction } from '@storystage/production';

// The story starters in New film (WP16e, decision 0081), in a real browser: the list and the film
// are served here as the bundled `starters/` files will be, until S1's and S3's six land. One is
// opened as a copy in a pupil's films, and is there after a reload.

const OWL = {
  id: 'owl-and-the-key',
  title: 'The Owl and the Key',
  ages: [6, 8],
  logline: 'An owl finds a key, and has to find the door it opens.',
  picture: 'owl-and-the-key.webp',
};
const SPLASH = {
  id: 'splashdown',
  title: 'Splashdown',
  ages: [9, 13],
  logline: 'A space capsule comes home to the sea, and the crew wait to be found.',
  picture: 'splashdown.webp',
};

async function serveStarters(page: Page) {
  const p = demoProduction();
  const owl = saveProduction({ ...p, manifest: { ...p.manifest, title: OWL.title } });
  await page.route('**/starters/starters.json', (route) => route.fulfill({ json: [OWL, SPLASH] }));
  await page.route('**/starters/owl-and-the-key.storystage', (route) =>
    route.fulfill({ body: Buffer.from(owl), contentType: 'application/octet-stream' }),
  );
}

async function seriousIssues(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

/** A class of one, Sam, written where the browser host keeps it (as lesson.e2e.ts does). */
async function startWithSam(page: Page) {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/?example');
  await page.evaluate(async () => {
    window.localStorage.clear();
    const root = await navigator.storage.getDirectory();
    for await (const name of (root as unknown as { keys(): AsyncIterable<string> }).keys())
      await root.removeEntry(name, { recursive: true });
    const classes = await root.getDirectoryHandle('classes', { create: true });
    const file = await classes.getFileHandle('class.json', { create: true });
    const writable = await file.createWritable();
    await writable.write(
      JSON.stringify({ version: 1, pupils: [{ id: 'sam', name: 'Sam', picture: null }] }),
    );
    await writable.close();
  });
  await page.goto('/');
}

test('New film offers the story starters, and one opens as a copy in the pupil’s films', async ({
  page,
}) => {
  await serveStarters(page);
  await startWithSam(page);
  await page.getByRole('row', { name: 'Sam' }).click();
  await page.getByRole('button', { name: 'Film: Untitled film · Sam' }).click();
  await page.getByRole('menuitem', { name: 'New film' }).click();

  const dialog = page.getByRole('dialog', { name: 'New film' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('row')).toHaveText([
    /A blank linear film/,
    /A blank interactive experience/,
    /The Owl and the Key/,
    /Splashdown/,
  ]);
  await expect(dialog.getByRole('row', { name: /The Owl and the Key/ })).toContainText(
    'Ages 6 to 8',
  );
  expect(await seriousIssues(page)).toEqual([]);

  await dialog.getByRole('row', { name: /The Owl and the Key/ }).click();
  await expect(page.getByRole('button', { name: 'Film: The Owl and the Key · Sam' })).toBeVisible();
  await expect(dialog).toBeHidden();

  // Saved at once: it's in Sam's films after a reload.
  await page.reload();
  await page.getByRole('row', { name: 'Sam' }).click();
  await expect(page.getByRole('heading', { name: 'Sam’s films' })).toBeVisible();
  await expect(page.getByRole('row', { name: /The Owl and the Key/ })).toBeVisible();
});

test('New film by keyboard: arrows to a card, Enter opens it; Escape leaves the film as it was', async ({
  page,
}) => {
  await serveStarters(page);
  await startWithSam(page);
  await page.getByRole('row', { name: 'Sam' }).click();
  const film = page.getByRole('button', { name: 'Film: Untitled film · Sam' });
  await film.click();
  await page.getByRole('menuitem', { name: 'New film' }).click();
  const dialog = page.getByRole('dialog', { name: 'New film' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(film).toBeVisible();

  await film.click();
  await page.getByRole('menuitem', { name: 'New film' }).click();
  await expect(dialog).toBeVisible();
  // Focus starts on the first card.
  await expect(dialog.getByRole('row', { name: 'A blank linear film' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(dialog.getByRole('row', { name: 'A blank interactive experience' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(dialog.getByRole('row', { name: /The Owl and the Key/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Film: The Owl and the Key · Sam' })).toBeVisible();
});
