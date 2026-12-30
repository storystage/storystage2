import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { DEV_STUDIO } from './devStudio.ts';

/** The version that's built, as the page says it. */
const { version: VERSION } = JSON.parse(
  readFileSync(new URL('../../desktop/src-tauri/tauri.conf.json', import.meta.url), 'utf8'),
) as { version: string };

// Settings › Class set-up in a real browser (docs/spec/07-ux.md section 9.4): reached from the
// name page's corner, pupils added and imported into the browser's own storage, a film moved to
// the bin and back, and axe on the page.

async function seriousIssues(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

/** A class of `names`, written on `?example`, which skips the start of a lesson (see lesson.e2e). */
async function startWithClass(page: Page, names: string[]) {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/?example');
  await page.evaluate(async (pupils) => {
    window.localStorage.clear();
    const root = await navigator.storage.getDirectory();
    for await (const name of (root as unknown as { keys(): AsyncIterable<string> }).keys())
      await root.removeEntry(name, { recursive: true });
    const classes = await root.getDirectoryHandle('classes', { create: true });
    const file = await classes.getFileHandle('class.json', { create: true });
    const writable = await file.createWritable();
    await writable.write(
      JSON.stringify({
        version: 1,
        pupils: pupils.map((name) => ({ id: name.toLowerCase(), name, picture: null })),
      }),
    );
    await writable.close();
  }, names);
  await page.goto('/');
}

test('the teacher sets up the class from the name page', async ({ page }) => {
  await startWithClass(page, ['Sam']);
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('heading', { name: 'Class set-up' })).toBeVisible();
  expect(await seriousIssues(page)).toEqual([]);

  await page.getByRole('button', { name: 'Add pupil' }).click();
  await page.getByRole('dialog').getByRole('textbox', { name: 'Name' }).fill('Ana');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('row', { name: 'Open Ana’s folder' })).toBeVisible();

  await page.getByRole('button', { name: 'Import class list' }).click();
  await page.getByRole('textbox', { name: 'Names, one a line' }).fill('Pip\nana\nLeila');
  await expect(page.getByRole('button', { name: 'Add 2 pupils' })).toBeEnabled();
  expect(await seriousIssues(page)).toEqual([]);
  await page.getByRole('button', { name: 'Add 2 pupils' }).click();
  await expect(page.getByText('4 pupils')).toBeVisible();

  await page.getByRole('button', { name: 'Back to the names' }).click();
  const names = page.getByRole('grid', { name: 'Names' });
  await expect(names.getByRole('row')).toHaveText(['Ana', 'Leila', 'Pip', 'Sam']);
});

test('a film goes to the bin and back, from Settings in the studio', async ({ page }) => {
  // New film offers the story starters (WP16e): one is served here, so the dialog shows whether
  // or not the build carries them, and A blank linear film is chosen, as a learner would.
  await page.route('**/starters/starters.json', (route) =>
    route.fulfill({
      json: [
        {
          id: 'owl-and-the-key',
          title: 'The Owl and the Key',
          ages: [6, 8],
          logline: 'An owl finds a key.',
          picture: 'owl-and-the-key.webp',
        },
      ],
    }),
  );
  await startWithClass(page, ['Sam']);
  await page.getByRole('row', { name: 'Sam' }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill('Kite');
  await page.keyboard.press('Control+s');
  await expect(page.getByRole('status')).toHaveText('Saved');
  // A second film, so the first can go to the bin: the open one can't.
  await page.getByRole('button', { name: 'Film: Kite · Sam' }).click();
  await page.getByRole('menuitem', { name: 'New film' }).click();
  await page
    .getByRole('dialog', { name: 'New film' })
    .getByRole('row', { name: 'A blank linear film' })
    .click();
  await expect(page.getByRole('button', { name: 'Film: Untitled film · Sam' })).toBeVisible();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('row', { name: 'Open Sam’s folder' }).click();
  await page.getByRole('button', { name: 'Move to the bin: Kite' }).click();
  const bin = page.getByRole('region', { name: 'The bin' });
  await expect(bin.getByText('Kite')).toBeVisible();
  expect(await seriousIssues(page)).toEqual([]);
  await bin.getByRole('button', { name: 'Restore Kite' }).click();
  await expect(bin.getByText('The bin is empty.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Move to the bin: Kite' })).toBeVisible();
});

test('the teacher imports a model through the real worker, and it joins the class', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const { box, glbFromMesh } = await import('@storystage/sketches/testing');
  const glb = await glbFromMesh(box([0, 0, 0], [1, 1, 1]));
  await startWithClass(page, ['Sam']);
  await page.getByRole('button', { name: 'Settings' }).click();
  const models = page.getByRole('region', { name: 'Class models' });
  await models.getByRole('button', { name: 'Import a model…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Import a model' });
  await dialog.locator('input[type="file"]').setInputFiles({
    name: 'wooden_crate.glb',
    mimeType: 'model/gltf-binary',
    buffer: Buffer.from(glb),
  });
  await expect(dialog.getByRole('textbox', { name: 'Name' })).toHaveValue('Wooden crate');
  await dialog.getByText('A prop', { exact: true }).click();
  await dialog.getByText('Made it myself', { exact: true }).click();
  expect(await seriousIssues(page)).toEqual([]);
  await dialog.getByRole('button', { name: 'Check model' }).click();
  await expect(dialog.getByRole('heading', { name: 'What Backstage did' })).toBeVisible({
    timeout: 60_000,
  });
  await expect(dialog.getByText('Wooden crate, made by our class', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('img', { name: 'Wooden crate, in colour' })).toBeVisible();
  expect(await seriousIssues(page)).toEqual([]);
  await dialog.getByRole('button', { name: 'Add to class models' }).click();
  await expect(models.getByText('Wooden crate', { exact: true })).toBeVisible();

  // In Props as soon as Settings closes: it used to take a restart (S8, 27 Dec).
  await page.getByRole('button', { name: 'Back to the names' }).click();
  await page.getByRole('row', { name: 'Sam' }).click();
  for (const name of ['Title', 'Logline', 'Synopsis'])
    await page.getByRole('textbox', { name, exact: true }).fill('The lost crate');
  await page.getByRole('button', { name: 'Add a scene' }).click();
  await page.getByRole('tab', { name: /Production stage/ }).click();
  await page.getByRole('button', { name: 'Props', exact: true }).click();
  // With its own picture, before any film uses it (it was a plain icon until then).
  const picture = page.getByRole('row', { name: 'Wooden crate' }).locator('img');
  await expect(picture).toHaveAttribute('src', /^blob:/);
  await expect
    .poll(() => picture.evaluate((i) => (i as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  const add = page.getByRole('button', { name: 'Add Wooden crate to the scene' });
  await add.click();
  const objects = page.getByRole('listbox', { name: 'Objects in this scene' });
  const crate = objects.getByRole('option', { name: /^woodenCrate/ });
  await expect(crate).toBeVisible();

  // Moved to the bin, it leaves Props, and the film open now keeps its own.
  await page.getByRole('button', { name: 'Settings' }).click();
  const toBin = page.getByRole('button', { name: 'Move to the bin: Wooden crate' });
  await toBin.click();
  await expect(toBin).toBeHidden();
  await page.getByRole('button', { name: 'Back to Production stage' }).click();
  await expect(crate).toBeVisible();
  await expect(add).toBeHidden();
});

test('About StoryStage gives the version and every shipped credit, with its links', async ({
  page,
}) => {
  // The owner's choice of 29 Nov: credits in Settings › About StoryStage. Backstage here has no
  // models and two sounds on its shelf, one CC BY with its page and one CC0.
  const sound = (id: string, displayName: string, licence: string, credit: string) => ({
    id,
    displayName,
    themes: [],
    files: { sound: `sounds/${id.split('/').at(-1)}.mp3` },
    length: 2,
    bytes: 3,
    licence,
    credit,
    source: { url: `https://sounds.example.org/${id.split('/').at(-1)}` },
    origin: 'shipped',
  });
  await page.route(
    (url) => url.pathname.startsWith('/backstage/'),
    (route) =>
      route.request().url().endsWith('/backstage/backstage.json')
        ? route.fulfill({
            json: {
              manifestVersion: '2.5.0',
              items: [],
              sounds: [
                sound(
                  'macleod/Music/waves',
                  'Waves',
                  'CC-BY-4.0',
                  'Waves by Kevin MacLeod (CC BY 4.0)',
                ),
                sound(
                  'kenney/Effect/door-creak',
                  'Door creak',
                  'CC0-1.0',
                  'Door creak from Kenney (CC0)',
                ),
              ],
            },
          })
        : route.fulfill({ status: 404 }),
  );
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/?example');
  await page.getByRole('button', { name: 'Settings' }).click();
  const about = page.getByRole('region', { name: 'About StoryStage' });
  await expect(about.getByText(`The browser version, ${VERSION}`, { exact: true })).toBeVisible();
  // The stores ask for the privacy notice inside the app (#993): a link out, never a page in it.
  await expect(about.getByRole('link', { name: 'Privacy notice' })).toHaveAttribute(
    'href',
    'https://storystage.org/privacy-policy/',
  );
  await about.getByRole('button', { name: 'Credits…' }).click();
  const credits = page.getByRole('dialog', { name: 'Credits' });
  await expect(credits.getByRole('heading', { name: 'Music' })).toBeVisible();
  await expect(credits.getByRole('heading', { name: 'Sound effects' })).toBeVisible();
  const music = credits.getByRole('list', { name: 'Music' });
  await expect(music.getByText('Waves by Kevin MacLeod (CC BY 4.0)')).toBeVisible();
  await expect(music.getByRole('link', { name: 'CC BY 4.0', exact: true })).toHaveAttribute(
    'href',
    'https://creativecommons.org/licenses/by/4.0/',
  );
  await expect(
    music.getByRole('link', { name: 'Where it came from: Waves by Kevin MacLeod (CC BY 4.0)' }),
  ).toHaveAttribute('href', 'https://sounds.example.org/waves');
  // A CC0 line has no licence link, but still its page.
  const effects = credits.getByRole('list', { name: 'Sound effects' });
  await expect(effects.getByRole('link')).toHaveCount(1);
  // The browser version credits the encoder it carries (decision 0094), and its source is there.
  const encoder = credits.getByRole('list', { name: 'Sound in exported films' });
  const source = encoder.getByRole('link', {
    name: 'Where it came from: FFmpeg’s AAC encoder, by the FFmpeg developers',
  });
  await source.scrollIntoViewIfNeeded();
  await expect(source).toBeVisible();
  const at = new URL((await source.getAttribute('href')) ?? '');
  expect(at.origin).toBe('https://app.storystage.org');
  const text = await (await page.request.get(at.pathname)).text();
  expect(text).toContain('aac-encoder-source-v1.66.8');
  expect(await seriousIssues(page)).toEqual([]);
  await credits.getByRole('button', { name: 'Close' }).click();
  await expect(credits).toBeHidden();
  await expect(about.getByRole('button', { name: 'Credits…' })).toBeFocused();
});

test('Help and guides links to the teacher guide and the teacher pack, in a new tab', async ({
  page,
  context,
}) => {
  // Decision 0077, workplan 12.6. The pages are stood in for: nothing goes to storystage.org.
  await context.route('https://storystage.org/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>A guide</title>' }),
  );
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/?example');
  await page.getByRole('button', { name: 'Settings' }).click();
  const help = page.getByRole('region', { name: 'Help and guides' });
  await expect(help.getByText(/open in your web browser/)).toBeVisible();
  const guide = help.getByRole('link', { name: 'Open the teacher guide' });
  const pack = help.getByRole('link', { name: 'Open the teacher pack' });
  await expect(guide).toHaveAttribute('href', 'https://storystage.org/teacher-guide/');
  await expect(pack).toHaveAttribute('href', 'https://storystage.org/teacher-pack/');
  // In the browser version the guide opens in a new tab, and the studio stays where it is.
  const [tab] = await Promise.all([context.waitForEvent('page'), guide.click()]);
  await expect(tab).toHaveURL('https://storystage.org/teacher-guide/');
  await tab.close();
  await expect(help).toBeVisible();
  expect(await seriousIssues(page)).toEqual([]);
});

test('films StoryStage can’t open are counted before a pupil or the bin goes', async ({ page }) => {
  await startWithClass(page, ['Sam', 'Ana']);
  // Issue 1496: a record cut off part-way, and one from a newer StoryStage, in the browser's store.
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const put = async (path: string[], text: string) => {
      let folder = root;
      for (const part of path.slice(0, -1))
        folder = await folder.getDirectoryHandle(part, { create: true });
      const file = await folder.getFileHandle(path.at(-1)!, { create: true });
      const writable = await file.createWritable();
      await writable.write(text);
      await writable.close();
    };
    await put(['classes', 'pupils', 'sam', 'lost', 'meta.json'], '{"layout":1,"na');
    await put(['classes', 'bin', 'ana', 'ahead', 'meta.json'], '{"layout":99}');
  });
  await page.reload();
  await page.getByRole('button', { name: 'Settings' }).click();
  const bin = page.getByRole('region', { name: 'The bin' });
  await expect(bin.getByText('A film made with a newer StoryStage')).toBeVisible();

  const sam = page.getByRole('row', { name: 'Open Sam’s folder' });
  await expect(sam).toContainText('1 film');
  await sam.click();
  await expect(page.getByText('A film StoryStage can’t open', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Remove' }).click();
  const remove = page.getByRole('dialog', { name: 'Remove Sam?' });
  await expect(remove).toContainText(
    'StoryStage can’t open their film, but it goes to the bin too.',
  );
  await remove.getByRole('button', { name: 'Remove' }).click();
  await expect(bin.getByText('1 film · Removed this minute')).toBeVisible();

  await bin.getByRole('button', { name: 'Empty the bin' }).click();
  const empty = page.getByRole('dialog', { name: 'Empty the bin?' });
  await expect(empty).toContainText('2 films that StoryStage can’t open will be deleted.');
  await expect(empty).toContainText('Some were made with a newer StoryStage.');
  expect(await seriousIssues(page)).toEqual([]);
  await empty.getByRole('button', { name: 'Empty the bin' }).click();
  await expect(bin.getByText('The bin is empty.')).toBeVisible();
});

// Spec 05 section 3.9: a settings file that no administrator made, as a learner's would be. The
// browser version has no settings of its own, so a test gives them on the development server.
test('Settings says why something is off when a school didn’t choose it', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 700 });
  await page.addInitScript(() => {
    const storage = window.localStorage;
    storage.setItem('storystage.appearance', JSON.stringify({ theme: 'light', textSize: 1.5 }));
    window.__storystagePrompter = { level: 'off', replies: [] };
    window.__storystagePolicy = {
      source: 'file',
      trusted: false,
      diagnostic: 'Line 2: unknown setting, ignored.',
      set: ['editor.locked'],
      editor: { default: 'blocks', locked: true },
    };
  });
  await page.goto(`${DEV_STUDIO}/?example`);
  await page.getByRole('tab', { name: /Production stage/ }).click();
  await expect(page.getByText('Set to Blocks on this device. Settings says why.')).toBeVisible();
  await expect(page.getByText('The Prompter is off on this device.')).toBeVisible();

  await page.getByRole('button', { name: 'Settings' }).click();
  const card = page.getByRole('region', {
    name: 'An administrator didn’t make the settings file on this device',
  });
  // The first thing there, as that's what sent people here.
  await expect(card.getByRole('heading').first()).toBeInViewport();
  await expect(card.getByText('Line 2: unknown setting, ignored.')).toBeVisible();
  await expect(card.getByRole('listitem')).toHaveText(['editor.locked']);
  await expect(page.getByText(/your school/i)).toHaveCount(0);
  expect(await seriousIssues(page)).toEqual([]);
});
