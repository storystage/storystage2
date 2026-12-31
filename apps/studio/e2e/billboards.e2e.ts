import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  addObject,
  demoProduction,
  saveProduction,
} from '../../../packages/production/src/index.ts';
import { IDENTITY, STARTING_SIZE } from '../../../packages/story-api/src/index.ts';
import { openSettings } from './openSettings.ts';
import { openFilm, savedBytes, savedFilm } from './parity/film.ts';

// Pictures on a billboard (07-ux section 7.2), with the browser's own drawing of them: in a linear
// film, by keyboard, at the sizes a school's screens have.

const film = saveProduction(demoProduction());

const SIZES = [
  { name: 'a laptop', size: { width: 1366, height: 768 }, look: { theme: 'dark', textSize: 1 } },
  {
    name: 'a small screen with big text',
    size: { width: 1024, height: 700 },
    look: { theme: 'light', textSize: 1.5 },
  },
] as const;

async function jpeg(page: Page, width: number, height: number): Promise<Buffer> {
  const url = await page.evaluate(
    ([w, h]) => {
      const canvas = document.createElement('canvas');
      canvas.width = w!;
      canvas.height = h!;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#3a8fb7';
      ctx.fillRect(0, 0, w!, h!);
      ctx.fillStyle = '#f7b32b';
      ctx.fillRect(0, 0, w! / 2, h! / 2);
      return canvas.toDataURL('image/jpeg');
    },
    [width, height],
  );
  return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
}

/** A photo as a camera makes it: a JPEG with words of the camera's own beside the picture. */
async function photo(page: Page, width: number, height: number): Promise<Buffer> {
  const made = await jpeg(page, width, height);
  const words = Buffer.from('Exif\0\0TAKEN-AT-HOME');
  const length = Buffer.alloc(2);
  length.writeUInt16BE(words.length + 2);
  return Buffer.concat([
    made.subarray(0, 2),
    Buffer.from([0xff, 0xe1]),
    length,
    words,
    made.subarray(2),
  ]);
}

const faults = async (page: Page, part: string) =>
  (
    await new AxeBuilder({ page })
      .include(part)
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
  ).violations.map((v) => v.id);

for (const { name, size, look } of SIZES)
  test(`a picture goes on a billboard by keyboard on ${name}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.addInitScript(
      (a) => localStorage.setItem('storystage.appearance', JSON.stringify(a)),
      look,
    );
    await openFilm(page, film, 'Blocks');
    await page.setViewportSize(size);
    await expect(page.getByText(/^In this shot:/)).toBeVisible({ timeout: 20_000 });

    await page
      .getByRole('navigation', { name: 'Backstage' })
      .getByRole('button', { name: 'Set' })
      .press('Enter');
    const add = page.getByRole('button', { name: 'Add a billboard to the scene' });
    await expect(add).toBeInViewport({ ratio: 1 });
    expect(await faults(page, '.pr-backstage')).toEqual([]);
    await add.press('Enter');
    await page.getByRole('button', { name: 'Close Backstage' }).press('Enter');

    const objects = page.getByRole('region', { name: 'Objects in this scene' });
    const unfold = objects.getByRole('button', { name: /^Unfold/ });
    if (await unfold.isVisible()) await unfold.press('Enter');
    const front = objects.getByRole('group', { name: 'Front picture' });
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      front.getByRole('button', { name: 'Add a picture to the front of billboard' }).press('Enter'),
    ]);
    await chooser.setFiles({
      name: 'Aisha Khan 7B.jpg',
      mimeType: 'image/jpeg',
      buffer: await photo(page, 3000, 1500),
    });
    const dialog = page.getByRole('dialog', { name: 'Where the picture came from' });
    await expect(dialog.getByText(/so StoryStage made it smaller/)).toBeVisible();
    await dialog.getByRole('radio', { name: /^Made it myself/ }).focus();
    await page.keyboard.press('Space');
    expect(await faults(page, '[role=dialog]')).toEqual([]);
    await dialog.getByRole('button', { name: 'Add picture' }).press('Enter');
    await expect(dialog).toHaveCount(0);
    const thumb = front.getByRole('img', { name: 'A picture' });
    await expect(thumb).toBeVisible();
    await expect(
      front.getByRole('button', { name: 'Change the picture on the front of billboard' }),
    ).toBeFocused();
    const what = front.getByRole('textbox', { name: /What’s in the picture/ });
    await what.fill('A yellow door');
    await what.press('Tab');
    await expect(objects.getByRole('textbox', { name: 'Width (m)' })).toHaveValue('2');
    expect(await faults(page, '.pr-objects')).toEqual([]);

    // In the film: our own picture, with none of the file's words, nor its name.
    const { manifest } = await savedFilm(page);
    expect(manifest.pictures).toMatchObject([
      { label: 'A yellow door', width: 2048, height: 1024, licence: 'own-work' },
    ]);
    const bytes = await savedBytes(page);
    expect(Buffer.from(bytes).includes('TAKEN-AT-HOME')).toBe(false);
    expect(JSON.stringify(manifest)).not.toContain('Aisha');

    // Opened again, it's still there, and it comes off.
    await openFilm(page, bytes, 'Blocks');
    if (await unfold.isVisible()) await unfold.press('Enter');
    await objects.getByRole('option', { name: /^billboard/ }).click();
    await expect(front.getByRole('img', { name: 'A yellow door' })).toBeVisible();
    await front.getByRole('button', { name: /^Remove picture/ }).press('Enter');
    await expect(front.getByRole('button', { name: /^Add a picture/ })).toBeFocused();
    expect((await savedFilm(page)).manifest.pictures).toBeUndefined();
    await page.getByRole('button', { name: 'Undo' }).first().click();
    await expect(front.getByRole('img', { name: 'A yellow door' })).toBeVisible();
    expect((await savedFilm(page)).manifest.pictures).toHaveLength(1);
  });

/** Pictures made from a film's own bytes, wherever they show: none is ever a list's or a frame's. */
const filmPictures = (page: Page) => page.locator('img[src^="blob:"]:visible').count();

test('a picture shows in its billboard’s settings, never on a frame, in My films or in the bin', async ({
  page,
}) => {
  test.setTimeout(90_000);
  // With no class list, the studio starts a film in the device's own folder.
  await page.goto('/');
  for (const name of ['Title', 'Logline', 'Synopsis'])
    await page.getByRole('textbox', { name, exact: true }).fill('The Gallery');
  await page.getByRole('button', { name: 'Add a scene' }).click();
  await page.getByRole('button', { name: 'Add a frame' }).click();
  await page.getByRole('button', { name: 'Set', exact: true }).click();
  await page.getByRole('button', { name: 'Add a billboard to scene 1’s cast' }).click();
  await page.getByRole('button', { name: 'Close Backstage' }).click();
  await page.getByRole('row', { name: /^Add Billboard to frame/ }).press('Enter');

  await page.getByRole('tab', { name: /Production stage/i }).click();
  await page.getByRole('button', { name: 'Set', exact: true }).click();
  await page.getByRole('button', { name: 'Add a billboard to the scene' }).click();
  await page.getByRole('button', { name: 'Close Backstage' }).click();
  const objects = page.getByRole('region', { name: 'Objects in this scene' });
  const unfold = objects.getByRole('button', { name: /^Unfold/ });
  if (await unfold.isVisible()) await unfold.click();
  await page.getByTestId('picture-front').setInputFiles({
    name: 'photo.jpg',
    mimeType: 'image/jpeg',
    buffer: await photo(page, 400, 300),
  });
  const dialog = page.getByRole('dialog', { name: 'Where the picture came from' });
  await dialog.getByText('Made it myself', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Add picture' }).click();
  await expect(objects.getByRole('img', { name: 'A picture' })).toBeVisible();
  expect(await filmPictures(page)).toBe(1);

  await page.getByRole('tab', { name: /Storyboard/ }).click();
  // On the frame it's a plain drawn board.
  await expect(page.locator('.sb-sketch-art svg[viewBox="0 0 64 64"]').first()).toBeVisible();
  expect(await filmPictures(page)).toBe(0);

  await page.keyboard.press('Control+s');
  await expect(page.getByRole('status')).toHaveText('Saved', { timeout: 10_000 });
  await page.reload();
  const films = page.getByRole('grid', { name: 'My films' });
  await expect(films.getByRole('row', { name: /The Gallery/ })).toBeVisible();
  expect(await filmPictures(page)).toBe(0);
  // Its picture was saved with it.
  await films.getByRole('row', { name: /The Gallery/ }).click();
  await page.getByRole('tab', { name: /Production stage/i }).click();
  if (await unfold.isVisible()) await unfold.click();
  await objects.getByRole('option', { name: /^billboard/ }).click();
  await expect(objects.getByRole('img', { name: 'A picture' })).toBeVisible();

  await page.getByRole('button', { name: 'Film: The Gallery' }).click();
  await page.getByRole('menuitem', { name: 'My films' }).click();
  await films.getByRole('button', { name: 'Move to the bin: The Gallery' }).click();
  await expect(films.getByRole('row', { name: /The Gallery/ })).toHaveCount(0);
  await films.getByRole('row', { name: 'New film' }).click();
  await page
    .getByRole('dialog', { name: 'New film' })
    .getByRole('row', { name: 'A blank linear film' })
    .click();
  await openSettings(page, 'Class set-up');
  await expect(page.getByRole('region', { name: 'The bin' })).toContainText('The Gallery');
  expect(await filmPictures(page)).toBe(0);
});

test('a shape takes a picture and gives it back, by keyboard', async ({ page }) => {
  test.setTimeout(90_000);
  const start = demoProduction();
  const added = addObject(
    start,
    start.scenes[0]!.id,
    {
      model: { standIn: 'Ball', shape: 'ball', size: STARTING_SIZE.ball },
      class: 'Prop',
      name: 'ball',
      transform: IDENTITY,
    },
    'Add',
  );
  if (!added.ok) throw new Error(added.refusal.code);
  await openFilm(page, saveProduction(added.step.production), 'Blocks');
  await page.setViewportSize({ width: 1024, height: 700 });
  const objects = page.getByRole('region', { name: 'Objects in this scene' });
  const unfold = objects.getByRole('button', { name: /^Unfold/ });
  if (await unfold.isVisible()) await unfold.click();
  await objects.getByRole('option', { name: /^ball/ }).click();

  const row = objects.getByRole('group', { name: 'Picture', exact: true });
  const add = row.getByRole('button', { name: 'Add a picture to ball' });
  const picking = page.waitForEvent('filechooser');
  await add.press('Enter');
  const file = { name: 'Ball.jpg', mimeType: 'image/jpeg', buffer: await photo(page, 400, 300) };
  await (await picking).setFiles(file);
  const asked = page.getByRole('dialog', { name: 'Where the picture came from' });
  await asked.getByRole('radio', { name: /^Made it myself/ }).press('Space');
  await asked.getByRole('button', { name: 'Add picture' }).press('Enter');
  await expect(row.getByRole('img', { name: 'A picture' })).toBeVisible();
  await row.scrollIntoViewIfNeeded();
  expect(await faults(page, '.pr-objects')).toEqual([]);

  // Dimmer at night, by its own two choices.
  const light = row.getByRole('radiogroup', { name: 'Picture’s brightness' });
  await light.getByRole('radio', { name: 'The same day and night' }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(light.getByRole('radio', { name: 'Dimmer at night' })).toBeChecked();
  expect(await faults(page, '.pr-objects')).toEqual([]);

  // The film holds it on the ball, drawn afresh.
  const kept = await savedFilm(page);
  const ball = kept.scenes[0]!.setup.objects.find((o) => o.id === 'ball')!;
  expect(kept.manifest.pictures!.map((c) => c.id)).toEqual([ball.frontPicture]);
  expect(ball.pictureLight).toBe('scene');
  expect(Buffer.from(await savedBytes(page)).includes('TAKEN-AT-HOME')).toBe(false);

  await row.getByRole('button', { name: 'Remove picture from ball' }).press('Enter');
  await expect(add).toBeFocused();
  await page.keyboard.press('Control+z');
  await expect(row.getByRole('img', { name: 'A picture' })).toBeVisible();
});
