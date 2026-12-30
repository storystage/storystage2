import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { openSettings } from './openSettings.ts';

// The start of a lesson in a real browser (docs/spec/07-ux.md section 9): the name page, a film
// saved into the browser's own storage, and found again after a reload. The class list is written
// where the browser host keeps it (`classes/class.json` in the Origin Private File System), as
// Settings will once it is built.

async function seriousIssues(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

async function startWithClass(page: Page, names: string[]) {
  await page.setViewportSize({ width: 1366, height: 768 });
  // The class list is written on `?example`, which skips the start of a lesson. On `/` with no
  // class list yet, the studio would open the device's own folder, start a film there and show
  // the browser's one note, all while the list is being written.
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

test('a pupil finds their name, makes a film, and finds it again after a reload', async ({
  page,
}) => {
  await startWithClass(page, ['Sam', 'Ana', 'Pip']);
  await expect(page.getByRole('heading', { name: 'Who’s making films today?' })).toBeVisible();
  expect(await seriousIssues(page)).toEqual([]);

  await page.getByRole('row', { name: 'Sam' }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill('The Lost Kite');
  await expect(page.getByRole('status')).toHaveText('Saved', { timeout: 10_000 });
  await expect(page.getByText(/kept in this browser on this device/)).toBeVisible();

  await page.reload();
  await page.getByRole('row', { name: 'Sam' }).click();
  await expect(page.getByRole('heading', { name: 'Sam’s films' })).toBeVisible();
  expect(await seriousIssues(page)).toEqual([]);
  await page.getByRole('row', { name: /The Lost Kite/ }).click();
  await expect(page.getByRole('button', { name: 'Film: The Lost Kite · Sam' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('The Lost Kite');
  // The browser's note shows once only.
  await expect(page.getByText(/kept in this browser on this device/)).toHaveCount(0);
});

test('Ctrl+S saves at once, and the Film menu leads back to the names', async ({ page }) => {
  await startWithClass(page, ['Sam', 'Ana']);
  await page.getByRole('row', { name: 'Ana' }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill('Moon Garden');
  await page.keyboard.press('Control+s');
  await expect(page.getByRole('status')).toHaveText('Saved');
  await page.getByRole('button', { name: 'Film: Moon Garden · Ana' }).click();
  await page.getByRole('menuitem', { name: 'Switch pupil' }).click();
  await expect(page.getByRole('heading', { name: 'Who’s making films today?' })).toBeVisible();
});

test('without a class list, films are kept in the device’s own folder', async ({ page }) => {
  await startWithClass(page, []);
  await page.getByRole('textbox', { name: 'Title' }).fill('Owl Night');
  await expect(page.getByRole('status')).toHaveText('Saved', { timeout: 10_000 });
  await page.reload();
  // No name page: the device's films, then the film itself.
  await expect(page.getByRole('heading', { name: 'My films' })).toBeVisible();
  await page.getByRole('row', { name: /Owl Night/ }).click();
  await expect(page.getByRole('button', { name: 'Film: Owl Night' })).toBeVisible();
  await page.getByRole('button', { name: 'Film: Owl Night' }).click();
  await expect(page.getByRole('menuitem', { name: 'My films' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Switch pupil' })).toHaveCount(0);
});

/** Starts writing the class list, then leaves the page before it's closed. */
async function leaveWhileWriting(page: Page, fresh: boolean) {
  await page.goto('/?example');
  await page.evaluate(async (first) => {
    const root = await navigator.storage.getDirectory();
    const classes = await root.getDirectoryHandle('classes');
    if (first) await classes.removeEntry('class.json');
    const file = await classes.getFileHandle('class.json', { create: true });
    await (await file.createWritable()).write('{"version":1,"pupils":[]}');
  }, fresh);
  await page.goto('/');
}

/** Every file kept on the device but the class list, by its path, with its bytes as text. */
function filmFiles(page: Page): Promise<Record<string, string>> {
  return page.evaluate(async () => {
    const found: Record<string, string> = {};
    const look = async (folder: FileSystemDirectoryHandle, path: string) => {
      const all = folder as unknown as {
        values(): AsyncIterable<FileSystemFileHandle | FileSystemDirectoryHandle>;
      };
      for await (const each of all.values()) {
        if (each.kind === 'directory') await look(each, `${path}${each.name}/`);
        else if (each.name !== 'class.json') {
          const bytes = new Uint8Array(await (await each.getFile()).arrayBuffer());
          found[path + each.name] = bytes.join(',');
        }
      }
    };
    await look(await navigator.storage.getDirectory(), '');
    return found;
  });
}

const classListBytes = (page: Page) =>
  page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const classes = await root.getDirectoryHandle('classes');
    return (await (await classes.getFileHandle('class.json')).getFile()).size;
  });

test('a page closed during the class list’s first save leaves the films there to open', async ({
  page,
}) => {
  await startWithClass(page, []);
  await page.getByRole('textbox', { name: 'Title' }).fill('Owl Night');
  await expect(page.getByRole('status')).toHaveText('Saved', { timeout: 10_000 });
  const before = await filmFiles(page);
  expect(Object.keys(before).some((name) => name.endsWith('.storystage'))).toBe(true);

  await leaveWhileWriting(page, true);
  expect(await classListBytes(page)).toBe(0);
  await expect(page.getByRole('heading', { name: 'My films' })).toBeVisible();
  await page.getByRole('row', { name: /Owl Night/ }).click();
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('Owl Night');
  expect(await filmFiles(page)).toEqual(before);
});

test('a page closed during a later save of the class list leaves the names as they were', async ({
  page,
}) => {
  await startWithClass(page, ['Sam', 'Ana']);
  await expect(page.getByRole('row', { name: 'Sam' })).toBeVisible();
  await leaveWhileWriting(page, false);
  await expect(page.getByRole('grid', { name: 'Names' }).getByRole('row')).toHaveCount(2);
});

// The owner's choice of 8 Dec (#1105): with no class list, My films moves a film to the bin, and
// it comes back from Settings' bin. In a class only the teacher bins films (PS1).
test('without a class list, a film goes to the bin from My films, and comes back', async ({
  page,
}) => {
  await startWithClass(page, []);
  await page.getByRole('textbox', { name: 'Title' }).fill('Owl Night');
  await page.keyboard.press('Control+s');
  await expect(page.getByRole('status')).toHaveText('Saved', { timeout: 10_000 });
  await page.getByRole('button', { name: 'Film: Owl Night' }).click();
  await page.getByRole('menuitem', { name: 'New film' }).click();
  await page
    .getByRole('dialog', { name: 'New film' })
    .getByRole('row', { name: 'A blank linear film' })
    .click();
  await page.getByRole('textbox', { name: 'Title' }).fill('Kite');
  await page.keyboard.press('Control+s');
  await expect(page.getByRole('status')).toHaveText('Saved', { timeout: 10_000 });
  await page.getByRole('button', { name: 'Film: Kite' }).click();
  await page.getByRole('menuitem', { name: 'My films' }).click();
  const films = page.getByRole('grid', { name: 'My films' });
  await films.getByRole('button', { name: 'Move to the bin: Owl Night' }).click();
  await expect(films.getByRole('row', { name: /Owl Night/ })).toHaveCount(0);
  await expect(page.getByRole('status')).toHaveText(
    'Owl Night is in the bin. You can restore it from The bin, in Settings under Class set-up.',
  );
  expect(await seriousIssues(page)).toEqual([]);
  // Back from the bin, in Settings.
  await films.getByRole('row', { name: /Kite/ }).click();
  await openSettings(page, 'Class set-up');
  const bin = page.getByRole('region', { name: 'The bin' });
  await bin.getByRole('button', { name: 'Restore Owl Night' }).click();
  await expect(bin.getByText('The bin is empty.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('row', { name: /Owl Night/ })).toBeVisible();
});

test('Open an Alice world… runs S6’s worker, which refuses a file that isn’t a world', async ({
  page,
}) => {
  await startWithClass(page, ['Sam']);
  await page.getByRole('row', { name: 'Sam' }).click();
  await page.getByRole('button', { name: /^Film:/ }).click();
  await page.getByRole('menuitem', { name: 'Open an Alice world…' }).click();
  await page.getByLabel('An Alice world to open').setInputFiles({
    name: 'notes.a3p',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('not a zip'),
  });
  await expect(page.getByText('This isn’t a file StoryStage can open.')).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('button', { name: 'Film: Untitled film · Sam' })).toBeVisible();
});

test('an Alice Player export opens with its own models and sounds (decision 0095)', async ({
  page,
}) => {
  const { smallPlayerWorld } = await import('@storystage/a3p-import/testing-a3w');
  await startWithClass(page, ['Sam']);
  await page.getByRole('row', { name: 'Sam' }).click();
  const buffer = Buffer.from(await smallPlayerWorld());
  const openWorld = async () => {
    await page.getByRole('button', { name: /^Film:/ }).click();
    await page.getByRole('menuitem', { name: 'Open an Alice world…' }).click();
    await page
      .getByLabel('An Alice world to open')
      .setInputFiles({ name: 'player.a3w', mimeType: 'application/octet-stream', buffer });
  };
  await openWorld();
  // The world's own sound and the learner's own model need a licence before the film opens.
  const asks = page.getByRole('dialog', { name: 'Where did these come from?' });
  await expect(asks).toBeVisible({ timeout: 60_000 });
  await asks.getByRole('button', { name: 'Not sure about the rest' }).click();
  // Cancelled, then opened again: it's all still answered (9.8).
  await asks.getByRole('button', { name: 'Cancel' }).click();
  await expect(asks).toHaveCount(0);
  await openWorld();
  await expect(asks).toBeVisible({ timeout: 60_000 });
  await expect(asks.getByText('Not answered yet')).toHaveCount(0);
  await asks.getByRole('button', { name: 'Open the film' }).click();
  // The real worker, picture tools and sound decoder: nothing is left out.
  const report = page.getByRole('dialog', { name: 'From Alice: player' });
  await expect(report).toBeVisible({ timeout: 60_000 });
  await expect(report.getByText('Everything in this world came across.')).toBeVisible();
  const models = report.getByRole('region', { name: 'Models that came across (2)' });
  for (const name of ['Tiger', 'Robot']) await expect(models.getByText(name)).toBeVisible();
  await expect(report.getByRole('region', { name: /^Sounds that came across/ })).toBeVisible();
  await report.getByRole('button', { name: 'Start working' }).click();
  await expect(page.getByRole('button', { name: 'Film: player · Sam' })).toBeVisible();
  // Something to write over, and a first frame with the world's own models drawn on it.
  await expect(page.getByLabel('Logline', { exact: true })).toHaveValue(
    'Who wants what and what stands in their way?',
  );
  await expect(page.getByLabel('Synopsis', { exact: true })).toHaveValue(
    'What happens, from the beginning to the end?',
  );
  for (const name of ['Tiger', 'Robot'])
    await expect(page.getByRole('option', { name: new RegExp(`^${name}, `) })).toBeVisible();
  // Saved with its models and sound: it opens whole after a reload.
  await page.reload();
  await page.getByRole('row', { name: 'Sam' }).click();
  await page.getByRole('row', { name: /player/ }).click();
  await expect(page.getByRole('button', { name: 'Film: player · Sam' })).toBeVisible();
  const cast = page.getByRole('grid', { name: 'Cast and props' });
  for (const name of ['Tiger', 'Robot'])
    await expect(cast.getByRole('row', { name })).toBeVisible();
  await expect(page.getByText(/shown as outlines|Missing sound/)).toHaveCount(0);

  // Where the learner's own models came from can still be changed, not Alice's, and it's saved.
  const whereModels = async () => {
    await page.getByRole('button', { name: /^Film:/ }).click();
    await page.getByRole('menuitem', { name: 'Where the models came from…' }).click();
    return page.getByRole('dialog', { name: 'Where the models came from' });
  };
  let list = await whereModels();
  await expect(list.getByRole('button', { name: /Tiger/ })).toHaveCount(0);
  await expect(list.getByRole('button', { name: /Robot/ })).toContainText('Not sure');
  await list.getByText('Made it myself').click();
  expect(await seriousIssues(page)).toEqual([]);
  await list.getByRole('button', { name: 'Save' }).click();
  await expect(list).toBeHidden();
  await expect(page.getByRole('button', { name: /^Undo/ })).toBeEnabled();
  await page.keyboard.press('Control+s');
  await expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible();
  await page.reload();
  await page.getByRole('row', { name: 'Sam' }).click();
  await page.getByRole('row', { name: /player/ }).click();
  list = await whereModels();
  await expect(list.getByRole('button', { name: /Robot/ })).toContainText('Made it myself');
});

test('an Alice Player export with The Sims 2’s models opens with others in their place', async ({
  page,
}) => {
  const { modelClass, playerArchive, resourceClass } =
    await import('@storystage/a3p-import/testing-a3w');
  await startWithClass(page, ['Sam']);
  await page.getByRole('row', { name: 'Sam' }).click();
  await page.getByRole('button', { name: /^Film:/ }).click();
  await page.getByRole('menuitem', { name: 'Open an Alice world…' }).click();
  await page.getByLabel('An Alice world to open').setInputFiles({
    name: 'garden.a3w',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(
      playerArchive({
        scene: {
          fields: ['Sofa', 'GardenGnome']
            .map((name) => `  ${name} u_${name} <- new ${name}(resource: ${name}Resource.DEFAULT);`)
            .join('\n'),
        },
        classes: Object.fromEntries(
          ['Sofa', 'GardenGnome'].flatMap((name) => [
            [name, modelClass(name, 'SProp')],
            [`${name}Resource`, resourceClass(name, 'Prop')],
          ]),
        ),
      }),
    ),
  });
  // Backstage has a sofa, and nothing close to a garden gnome.
  const report = page.getByRole('dialog', { name: 'From Alice: garden' });
  await expect(report).toBeVisible({ timeout: 30_000 });
  await expect(report.getByText('the garden gnome')).toBeVisible();
  await report.getByRole('button', { name: 'Start working' }).click();
  await expect(page.getByRole('button', { name: 'Film: garden · Sam' })).toBeVisible();
  const cast = page.getByRole('grid', { name: 'Cast and props' });
  for (const name of ['Sofa', 'Garden gnome'])
    await expect(cast.getByRole('row', { name })).toBeVisible();
});

test('an Alice world opens as a new film, with what didn’t come across', async ({ page }) => {
  const { smallAliceWorld } = await import('@storystage/a3p-import/testing');
  await startWithClass(page, ['Sam']);
  await page.getByRole('row', { name: 'Sam' }).click();
  await page.getByRole('button', { name: /^Film:/ }).click();
  await page.getByRole('menuitem', { name: 'Open an Alice world…' }).click();
  await page.getByLabel('An Alice world to open').setInputFiles({
    name: 'small.a3p',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(smallAliceWorld()),
  });
  const report = page.getByRole('dialog', { name: 'From Alice: small' });
  await expect(report).toBeVisible({ timeout: 30_000 });
  for (const heading of ['Models (1)', 'Values (1)', 'Blocks (1)'])
    await expect(report.getByRole('heading', { name: heading })).toBeVisible();
  expect(await seriousIssues(page)).toEqual([]);
  if (process.env.S5_SHOT) await page.screenshot({ path: process.env.S5_SHOT });
  await report.getByRole('button', { name: 'Start working' }).click();
  await expect(page.getByRole('button', { name: 'Film: small · Sam' })).toBeVisible();
  // In My films straight away.
  await page.getByRole('button', { name: 'Film: small · Sam' }).click();
  await page.getByRole('menuitem', { name: 'My films' }).click();
  await expect(page.getByRole('row', { name: /small/ })).toBeVisible();
});

test('a film whose record is damaged can be looked at, and kept as a new film', async ({
  page,
}) => {
  await startWithClass(page, ['Sam']);
  await page.getByRole('row', { name: 'Sam' }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill('The Lost Kite');
  await expect(page.getByRole('status')).toHaveText('Saved', { timeout: 10_000 });
  // The record cut off part-way, as a failing disk leaves it (issue 1496).
  await page.goto('/?example');
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const pupils = await (await root.getDirectoryHandle('classes')).getDirectoryHandle('pupils');
    const sam = await pupils.getDirectoryHandle('sam');
    for await (const key of (sam as unknown as { keys(): AsyncIterable<string> }).keys()) {
      const film = await sam.getDirectoryHandle(key);
      const writable = await (await film.getFileHandle('meta.json')).createWritable();
      await writable.write('{"layout":1,"na');
      await writable.close();
    }
  });
  await page.goto('/');
  await page.getByRole('row', { name: 'Sam' }).click();
  await expect(page.getByRole('heading', { name: 'Sam’s films' })).toBeVisible();
  await page.getByRole('row', { name: 'A film StoryStage can’t open' }).click();
  await expect(
    page.getByRole('heading', { name: 'StoryStage can’t open this film' }),
  ).toBeFocused();
  expect(await seriousIssues(page)).toEqual([]);

  await page
    .getByRole('button', { name: /^Look at the version saved/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { name: 'The Lost Kite' })).toBeFocused();
  await expect(page.getByText(/goes to the bin/)).toBeInViewport();
  expect(await seriousIssues(page)).toEqual([]);
  await page.getByRole('button', { name: 'Keep this version' }).click();
  await expect(page.getByRole('button', { name: 'Film: The Lost Kite · Sam' })).toBeVisible();
  await expect(page.getByText(/^This is your new film/)).toBeVisible();

  // Next time it's an ordinary film, and the damaged one isn't there.
  await page.reload();
  await page.getByRole('row', { name: 'Sam' }).click();
  await expect(page.getByRole('row')).toHaveCount(2);
  await page.getByRole('row', { name: /The Lost Kite/ }).click();
  await expect(page.getByRole('button', { name: 'Film: The Lost Kite · Sam' })).toBeVisible();
});

// With no class list a film's card has Move to the bin on it, and a damaged film's was in the middle
// of the card: a press on the card put away the film somebody wanted to look at (S8's Windows run).
test('a press on a damaged film’s card opens its page, never its bin button', async ({ page }) => {
  await startWithClass(page, []);
  await page.getByRole('textbox', { name: 'Title' }).fill('The Lost Kite');
  await expect(page.getByRole('status')).toHaveText('Saved', { timeout: 10_000 });
  await page.goto('/?example');
  await page.evaluate(async () => {
    const damage = async (folder: FileSystemDirectoryHandle): Promise<void> => {
      const inside = folder as unknown as { values(): AsyncIterable<FileSystemHandle> };
      for await (const handle of inside.values()) {
        if (handle.kind === 'directory') await damage(handle as FileSystemDirectoryHandle);
        else if (handle.name === 'meta.json') {
          const writable = await (handle as FileSystemFileHandle).createWritable();
          await writable.write('{"layout":1,"na');
          await writable.close();
        }
      }
    };
    await damage(await navigator.storage.getDirectory());
  });
  const card = page.getByRole('row', { name: 'A film StoryStage can’t open' });
  const bin = card.getByRole('button', { name: /^Move to the bin/ });
  for (const textSize of [1, 1.25, 1.5]) {
    await page.evaluate(
      (size) =>
        localStorage.setItem(
          'storystage.appearance',
          JSON.stringify({ theme: 'dark', textSize: size }),
        ),
      textSize,
    );
    await page.goto('/');
    await expect(bin).toBeVisible();
    // The narrowest a card can be, a usual one, and one alone on its row.
    for (const width of [240, 297, 450, 916]) {
      await card.evaluate((el, w) => (el.style.width = `${w}px`), width);
      const [whole, button] = [(await card.boundingBox())!, (await bin.boundingBox())!];
      const middle = { x: whole.x + whole.width / 2, y: whole.y + whole.height / 2 };
      const over =
        middle.x >= button.x - 4 &&
        middle.x <= button.x + button.width + 4 &&
        middle.y >= button.y - 4 &&
        middle.y <= button.y + button.height + 4;
      expect.soft(over, `${width}px at ${textSize}`).toBe(false);
    }
  }
  await page.reload();
  await expect(bin).toBeVisible();
  await card.click();
  await expect(
    page.getByRole('heading', { name: 'StoryStage can’t open this film' }),
  ).toBeFocused();
  await expect(page.getByRole('button', { name: /^Look at the version saved/ })).not.toHaveCount(0);
});

test('a loop that would stop an Alice world gets a short wait, and the film plays on (9.8)', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const { playerArchive } = await import('@storystage/a3p-import/testing-a3w');
  const code = `    while (true) {
    }`;
  await startWithClass(page, ['Sam']);
  await page.getByRole('row', { name: 'Sam' }).click();
  await page.getByRole('button', { name: /^Film:/ }).click();
  await page.getByRole('menuitem', { name: 'Open an Alice world…' }).click();
  await page.getByLabel('An Alice world to open').setInputFiles({
    name: 'endless.a3w',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(
      playerArchive({ scene: { fields: '  SSphere ball <- new SSphere();', code } }),
    ),
  });
  const report = page.getByRole('dialog', { name: 'From Alice: endless' });
  await expect(report).toBeVisible({ timeout: 60_000 });
  const add = report.getByRole('button', { name: 'Add a short wait' });
  await add.focus();
  await page.keyboard.press('Enter');
  const said = report.getByText(/^StoryStage added a wait of 0\.1 seconds/);
  await expect(said).toBeFocused();
  await expect(add).toHaveCount(0);
  expect(await seriousIssues(page)).toEqual([]);
  await report.getByRole('button', { name: 'Start working' }).click();

  const stops = page.getByText(/^This loop goes round and round/);
  await page.getByRole('tab', { name: 'Production stage' }).click();
  await page.getByRole('button', { name: 'Rehearse', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await page.waitForTimeout(3_000);
  await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  await expect(stops).toHaveCount(0);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  // Without the wait it stops, so the test would notice.
  await page.getByRole('button', { name: /^Undo/ }).click();
  await expect(page.getByText('Undone: Add a short wait to a loop')).toBeAttached();
  await page.getByRole('button', { name: 'Rehearse', exact: true }).click();
  await expect(stops.first()).toBeVisible({ timeout: 30_000 });
});
