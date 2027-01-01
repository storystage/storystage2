import { expect, test, type Page } from '@playwright/test';
import { answerFolder, inFolder, standInFolder } from './filmFolder.ts';

// A film written to the disk as it's made (11.11), in Chrome and Edge: the folder is chosen before
// it starts, and everything that can go wrong there. The film read back is the M6 gate's.

const TITLE = 'The Lost Penguin (demo)';

/** Export film, open on the example, once its check has finished. */
async function openExport(page: Page) {
  await standInFolder(page);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/?example');
  await page.getByRole('tab', { name: /Screening room/ }).click();
  await page.getByRole('button', { name: 'Export film' }).click();
  const dialog = page.getByRole('dialog', { name: 'Export film' });
  await expect(dialog.getByText('Checking the film against its storyboard…')).toHaveCount(0, {
    timeout: 60_000,
  });
  return { dialog, start: dialog.getByRole('button', { name: 'Export film' }) };
}

const LONG = { timeout: 150_000 };

test('a folder is chosen before the film is made, and a second film never replaces the first', async ({
  page,
}) => {
  test.setTimeout(360_000);
  const { dialog, start } = await openExport(page);
  await expect(
    dialog.getByText(/^When you press Export film, the browser asks where/),
  ).toBeVisible();

  // Backing out leaves everything as it was.
  await answerFolder(page, { cancel: true });
  await start.click();
  await expect(start).toBeEnabled();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  expect(await inFolder(page)).toEqual({});

  // Stopped part-way, it leaves nothing behind.
  await answerFolder(page, {});
  await start.click();
  await expect(dialog.getByText(/^Keep StoryStage where you can see it/)).toBeVisible();
  await expect(dialog.getByText(/^Keep StoryStage open and the computer awake/)).toBeVisible();
  // Leaving the page now would lose it, so the browser asks first.
  const asked = page.waitForEvent('dialog');
  // Not `page.reload()`, which never ends once the question is answered no.
  await page.evaluate(() => void setTimeout(() => location.reload()));
  const question = await asked;
  expect(question.type()).toBe('beforeunload');
  await question.dismiss();
  await dialog.getByRole('button', { name: 'Stop export' }).click();
  await expect(start).toBeEnabled();
  await expect.poll(() => inFolder(page)).toEqual({});

  await start.click();
  await expect(dialog.getByText(`${TITLE} is saved, with its captions beside it.`)).toBeVisible(
    LONG,
  );
  const first = await inFolder(page);
  expect(first[`${TITLE}.mp4`]).toBeGreaterThan(10_000);

  await start.click();
  await expect(dialog.getByText(`${TITLE} (2) is saved, with its captions beside it.`)).toBeVisible(
    LONG,
  );
  const both = await inFolder(page);
  expect(both).toMatchObject(first);
  expect(Object.keys(both).sort()).toEqual(
    [TITLE, `${TITLE} (2)`]
      .flatMap((name) => ['.mp4', '.srt', '.vtt'].map((end) => name + end))
      .sort(),
  );
});

test('a full disk and a place that’s gone say so, and leave nothing behind', async ({ page }) => {
  test.setTimeout(360_000);
  const { dialog, start } = await openExport(page);
  await answerFolder(page, { fail: 'QuotaExceededError' });
  await start.click();
  await expect(dialog.getByRole('alert')).toHaveText(
    'There’s no room left there, so the export stopped and the film wasn’t saved. Choose another place, then export again.',
    LONG,
  );
  expect(await inFolder(page)).toEqual({});

  await answerFolder(page, { fail: 'NotAllowedError' });
  await dialog.getByRole('button', { name: 'Try again' }).click();
  await expect(dialog.getByRole('alert')).toHaveText(
    /^The film couldn’t be saved there, so the export stopped\./,
    LONG,
  );
  expect(await inFolder(page)).toEqual({});
});

test('captions that couldn’t be saved are saved by themselves', async ({ page }) => {
  test.setTimeout(240_000);
  const { dialog, start } = await openExport(page);
  await answerFolder(page, { noCaptions: true });
  await start.click();
  await expect(dialog.getByRole('alert')).toHaveText(
    `${TITLE} is saved, but its caption files aren’t.`,
    LONG,
  );
  const film = await inFolder(page);
  expect(Object.keys(film)).toEqual([`${TITLE}.mp4`]);
  await answerFolder(page, {});
  await dialog.getByRole('button', { name: 'Save the captions' }).click();
  await expect(dialog.getByText(`${TITLE} is saved, with its captions beside it.`)).toBeVisible();
  const all = await inFolder(page);
  expect(all).toMatchObject(film);
  expect(Object.keys(all)).toHaveLength(3);
});
