import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import { openProduction } from '@storystage/production';

// The story starters in the desktop app itself (WP16e, decision 0081; S5's #953, S1's #956): New
// film lists the bundled starters with their pictures, and one chosen opens as the learner's own
// film, its models read from the app's `backstage` protocol. The browser version's own test is
// ../starters.e2e.ts; this one checks the app serves `starters/` and the CSP lets the studio fetch
// the list and the film and show the picture.
//
// The app is the test build, as for m5-desktop.app.ts (README.md here). With no class list the
// studio opens the device's own folder, so the film is saved there: on a PC with StoryStage 2 in
// use, run it on a spare Windows account.

const PORT = 9223;
const ROOT = resolve(import.meta.dirname, '../../../..');
const APP =
  process.env.STORYSTAGE_APP ??
  join(ROOT, 'apps/desktop/src-tauri/target/debug/storystage-desktop.exe');
const STARTERS = join(ROOT, 'apps/studio/public/starters');
// What the app bundles as its Backstage (tauri.conf.json's resources).
const BACKSTAGE = join(ROOT, '.backstage/backstage.json');

// The first starter. Its film is rebuilt as models arrive, so the test reads it, not its bytes.
const OWL = 'owl-and-the-key';

let app: ChildProcess | undefined;
let browser: Browser | undefined;

/** The app's one page, once its WebView2 answers on the DevTools port. */
async function appPage(): Promise<Page> {
  for (let tries = 0; tries < 240; tries++) {
    try {
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
      const page = browser.contexts()[0]?.pages()[0];
      if (page) {
        // WebView2 is up before the app has loaded the studio: wait for the app's own address.
        await expect.poll(() => page.url(), { timeout: 60_000 }).toMatch(/^https?:\/\//);
        return page;
      }
      await browser.close();
    } catch {
      // Not up yet.
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`The app's page never answered on port ${PORT}.`);
}

/** The starter's title, and the model file of every object in its first scene. */
function owlFilm() {
  const list = JSON.parse(readFileSync(join(STARTERS, 'starters.json'), 'utf8')) as {
    id: string;
    title: string;
  }[];
  const title = list.find((s) => s.id === OWL)?.title;
  if (!title) throw new Error(`starters.json has no ${OWL}.`);
  const opened = openProduction(new Uint8Array(readFileSync(join(STARTERS, `${OWL}.storystage`))));
  if (opened.status === 'broken') throw new Error(`${OWL}.storystage doesn't open.`);
  const { production } = opened;
  const first = production.manifest.runningOrder[0]!.scene;
  const scene = production.scenes.find((s) => s.id === first)!;
  const items = (
    JSON.parse(readFileSync(BACKSTAGE, 'utf8')) as {
      items: { id: string; files: { model: string } }[];
    }
  ).items;
  // A stand-in (`{ standIn }`, as the key is until its model arrives) is drawn by the studio,
  // not read from the Backstage.
  const ids = scene.setup.objects.flatMap((o) => (typeof o.model === 'string' ? [o.model] : []));
  const files = [...new Set(ids)].map((id) => {
    const item = items.find((i) => i.id === id);
    if (!item) throw new Error(`The shipped Backstage has no ${id}, which ${OWL} uses.`);
    return item.files.model;
  });
  return { title, files };
}

test.beforeAll(() => {
  if (!existsSync(APP)) throw new Error(`No test build at ${APP}: see README.md here.`);
  app = spawn(APP, [], { stdio: 'inherit' });
});

test.afterAll(async () => {
  await browser?.close().catch(() => {});
  // The app and its WebView2 processes, so the next run's port is the next app's.
  if (app?.pid && process.platform === 'win32')
    spawnSync('taskkill', ['/PID', String(app.pid), '/T', '/F'], { stdio: 'ignore' });
  else app?.kill();
});

test('In the desktop app, New film lists a story starter with its picture, and it opens with its models', async () => {
  const { title, files } = owlFilm();
  const page = await appPage();
  const origin = new URL(page.url()).origin;
  // A fresh start: the list of starters is fetched as the studio starts.
  await page.goto(`${origin}/`);
  // From here on, what the page complains of, and every answer it has. A request the studio
  // cancels itself (ERR_ABORTED) isn't a failure.
  const problems: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(m.text());
  });
  const answers = new Map<string, number>();
  page.on('response', (r) => answers.set(decodeURIComponent(r.url()), r.status()));
  page.on('requestfailed', (r) => {
    if (!/ERR_ABORTED/.test(r.failure()?.errorText ?? ''))
      answers.set(decodeURIComponent(r.url()), 0);
  });

  // The device's own folder: its first film straight away, or its films (on a second run).
  const film = page.getByRole('button', { name: /^Film: / });
  const films = page.getByRole('heading', { name: 'My films' });
  await expect(film.or(films)).toBeVisible({ timeout: 60_000 });
  const dialog = page.getByRole('dialog', { name: 'New film' });
  const askNewFilm = async () => {
    if (await films.isVisible()) {
      await page.getByRole('button', { name: 'New film' }).click();
    } else {
      await film.click();
      await page.getByRole('menuitem', { name: 'New film' }).click();
    }
  };
  // Before the list arrives, New film opens a blank film instead: then ask again.
  await askNewFilm();
  if (!(await dialog.isVisible({ timeout: 10_000 }).catch(() => false))) await askNewFilm();
  await expect(dialog).toBeVisible();

  // Listed, with its picture drawn from the app's own `starters/`.
  // The row's name starts with the title, then its ages and logline. A title is plain text, not a
  // pattern ("Who Took the Apple?"), so it's matched as a substring.
  const row = dialog.getByRole('row', { name: title, exact: false });
  await expect(row).toBeVisible();
  const picture = row.locator('img');
  await expect(picture).toHaveAttribute('src', new RegExp(`/starters/${OWL}\\.webp$`));
  await expect
    .poll(() => picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
    .toBeGreaterThan(0);

  // Chosen: it opens as the learner's own film, with nothing asked.
  await row.click();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('button', { name: `Film: ${title}` })).toBeVisible({
    timeout: 60_000,
  });
  await expect(dialog).toBeHidden();

  // Its first scene on the stage: every model it uses read from the app's Backstage.
  await page.getByRole('tab', { name: /Production stage/ }).click();
  await expect(page.locator('.pr-workspace[data-ready]')).toBeVisible({ timeout: 60_000 });
  const fromBackstage = (file: string) =>
    [...answers].find(
      ([url]) =>
        /^(https?:\/\/backstage\.localhost|backstage:)/.test(url) && url.endsWith(`/${file}`),
    );
  for (const file of files) {
    await expect.poll(() => fromBackstage(file)?.[1], { message: file, timeout: 60_000 }).toBe(200);
  }

  // Nothing the content security policy refused, and nothing else that failed.
  expect(problems.filter((p) => /Content Security Policy|Refused to/i.test(p))).toEqual([]);
  expect([...answers].filter(([, status]) => status === 0 || status >= 400)).toEqual([]);
});

// 4K films are offered only here (11.10, decision 0103), and only where the web view says how much
// memory the computer has. If it didn't, no computer would be offered 4K, and no other test would
// notice. This test uses the film the one above opened, so it runs after it.
test('In the desktop app, Export film finds out whether the computer can make 4K', async () => {
  const page = await appPage();
  const memory = await page.evaluate(
    () => (navigator as { readonly deviceMemory?: number }).deviceMemory,
  );
  expect(memory, 'navigator.deviceMemory in the app').toBeGreaterThan(0);

  await page.getByRole('tab', { name: /Screening room/ }).click();
  await page.getByRole('button', { name: 'Export film' }).click();
  const dialog = page.getByRole('dialog', { name: 'Export film' });
  // Offered, or refused with the reason: a runner's graphics may not manage 7680 × 4320.
  const offered = dialog.getByRole('radio', { name: '4K', exact: true });
  const refused = dialog.getByText('This computer can’t make films in 4K. Choose 1080p or 720p.');
  await expect(offered.or(refused)).toBeAttached({ timeout: 60_000 });
  console.log(`4K in the app: ${memory} GB, ${(await offered.count()) ? 'offered' : 'refused'}`);
});
