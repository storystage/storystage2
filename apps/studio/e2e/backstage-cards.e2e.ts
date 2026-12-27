import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';

// Backstage draws only the cards near the ones on screen (spec 07 section 7.1), so everything that
// reaches a card further down is tried here, in a section of 300. Their models don't matter.

const NAMES = Array.from({ length: 300 }, (_, i) =>
  i === 200
    ? 'Zebra finch'
    : i === 120
      ? 'A very long name for one crate, on three lines'
      : `Crate ${i + 1}`,
);
const props = NAMES.map((displayName, i) => ({
  id: `storystage/Prop/crate-${i + 1}`,
  section: 'props',
  class: 'Prop',
  displayName,
  description: i % 100 === 0 ? 'a blue crate' : 'a crate',
  themes: [],
  files: { model: 'models/crate.glb', thumbnail: 'thumbs/crate.webp' },
  joints: 'prop-only',
  defaultSize: { height: 0.5 },
  budget: { triangles: 100, textureMaxPx: 16 },
  licence: 'CC0-1.0',
  credit: `${displayName} by StoryStage (CC0)`,
  source: { url: 'https://storystage.org', retrieved: '2026-12-24' },
  origin: 'shipped',
  sketches: [],
}));

const items = [
  ...props,
  ...['Beach', 'Space'].map((displayName) => ({
    ...props[1]!,
    id: `storystage/Prop/${displayName.toLowerCase()}`,
    section: 'backdrops',
    displayName,
    description: 'a sky',
  })),
];

// Carnegie Mellon's models come in looks, up to this many (0096).
const LOOKS = Array.from({ length: 120 }, (_, i) => ({
  ...items[0]!,
  id: `alice/Prop/terrain-${i + 1}`,
  displayName: `Terrain, ${i === 90 ? 'beach' : `hill ${i + 1}`}`,
  licence: 'permission',
  permission: 'docs/legal/permissions/cmu-alice-models.md',
  credit: 'Terrain by the Alice Project, Carnegie Mellon University (used with permission)',
  alice: { key: 'Prop/Terrain', variant: `T${i + 1}` },
}));

async function openProps(page: Page, size = { width: 1366, height: 768 }, models = items) {
  await page.route(
    (url) => url.pathname.startsWith('/backstage/'),
    (route) =>
      route.request().url().endsWith('/backstage/backstage.json')
        ? route.fulfill({ json: { manifestVersion: '2.5.0', items: models, sounds: [] } })
        : route.fulfill({ status: 404 }),
  );
  await page.setViewportSize(size);
  await page.goto('/?example');
  await page.getByRole('tab', { name: /Production stage/ }).click();
  await expect(page.getByText(/^In this shot:/)).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Props', exact: true }).click();
  const list = page.getByRole('grid', { name: 'Props' });
  await expect(list.getByRole('row').first()).toBeVisible();
  return list;
}

const focused = (page: Page) =>
  page.evaluate(() => {
    const e = document.activeElement?.closest('[role=row]');
    const list = e?.closest('[role=grid]');
    if (!e || !list) return null;
    const [r, l] = [e.getBoundingClientRect(), list.getBoundingClientRect()];
    return {
      name: e.querySelector('.pr-backstage-name')?.textContent,
      inView: r.bottom > l.top + 20 && r.top < l.bottom - 20,
    };
  });

test('few cards are drawn, and a screen reader is told there are 300', async ({ page }) => {
  const list = await openProps(page);
  expect(await list.getByRole('row').count()).toBeLessThan(30);
  await expect(list).toHaveAttribute('aria-rowcount', '300');
  await expect(list.getByRole('row').first()).toHaveAttribute('aria-rowindex', '1');
  const { violations } = await new AxeBuilder({ page })
    .include('.pr-backstage')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
});

test('the keys reach cards that aren’t drawn yet', async ({ page }) => {
  const list = await openProps(page);
  await page.getByRole('searchbox', { name: 'Search Backstage' }).focus();
  await page.keyboard.press('Tab');
  if (!(await focused(page))) await page.keyboard.press('Tab');
  await expect.poll(() => focused(page)).toEqual({ name: 'Crate 1', inView: true });
  await page.keyboard.press('End');
  await expect.poll(() => focused(page)).toEqual({ name: 'Crate 300', inView: true });
  await page.keyboard.press('Home');
  await expect.poll(() => focused(page)).toEqual({ name: 'Crate 1', inView: true });
  // Two across, so 30 rows down is card 61.
  for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowDown');
  await expect.poll(() => focused(page)).toEqual({ name: 'Crate 61', inView: true });
  await page.keyboard.type('zeb');
  await expect.poll(() => focused(page)).toEqual({ name: 'Zebra finch', inView: true });
  await page.keyboard.press('Enter');
  await expect(
    page
      .getByRole('region', { name: 'Objects in this scene' })
      .getByRole('option', { name: /finch/i }),
  ).toBeVisible();
  // Scrolled out of view, the card with focus is still there to come back to.
  await list.evaluate((l) => l.scrollTo(0, 0));
  await page.waitForTimeout(300);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => focused(page)).toEqual({ name: 'Crate 202', inView: true });
});

test('a card scrolled to is dragged onto the scene view', async ({ page }) => {
  const list = await openProps(page);
  await list.evaluate((l) => l.scrollTo(0, l.scrollHeight / 2));
  const row = list.getByRole('row', { name: 'Crate 151', exact: true });
  await expect(row).toBeVisible();
  // For a moment after a scroll the list takes no presses, so that scrolling can't start a drag.
  await expect.poll(() => row.evaluate((r) => getComputedStyle(r).pointerEvents)).toBe('auto');
  const from = (await row.boundingBox())!;
  const view = (await page.locator('.pr-scene-view').boundingBox())!;
  // By its picture: its middle is its own Drag button.
  await page.mouse.move(from.x + 40, from.y + 40);
  await page.mouse.down();
  await page.mouse.move(from.x + 60, from.y + 60, { steps: 4 });
  await page.mouse.move(view.x + view.width * 0.85, view.y + view.height * 0.8, { steps: 10 });
  await page.mouse.up();
  await expect(page.getByRole('button', { name: /^Undo/ })).toHaveText('Undo: Add crate151');
});

test('typing in Find shows what matches, however far down it was', async ({ page }) => {
  const list = await openProps(page);
  await list.evaluate((l) => l.scrollTo(0, l.scrollHeight));
  await page.getByRole('searchbox', { name: 'Search Backstage' }).fill('blue');
  await expect(list).toHaveAttribute('aria-rowcount', '3');
  await expect(list.locator('.pr-backstage-name')).toHaveText([
    'Crate 1',
    'Crate 101',
    'Zebra finch',
  ]);
});

/** What's wrong with the cards drawn: any over another, or with words outside it. */
const untidy = (list: Locator) =>
  list.evaluate((l) => {
    const cards = [...l.querySelectorAll<HTMLElement>('[role=row]')].map((e) => ({
      name: e.querySelector('.pr-backstage-name')!.textContent,
      spills: e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1,
      box: e.getBoundingClientRect(),
    }));
    const over = (a: DOMRect, b: DOMRect) =>
      a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    return [
      ...cards.filter((c) => c.spills).map((c) => `${c.name} spills`),
      ...cards.flatMap((a, i) =>
        cards.slice(i + 1).flatMap((b) => (over(a.box, b.box) ? [`${a.name} over ${b.name}`] : [])),
      ),
      ...(l.scrollWidth > l.clientWidth + 1 ? ['the list scrolls sideways'] : []),
      ...(cards.length === 0 ? ['no cards'] : []),
    ];
  });

for (const [what, size, change] of [
  ['at 200% zoom', { width: 1024, height: 768 }, () => (document.documentElement.style.zoom = '2')],
  ['in a narrow window', { width: 1024, height: 600 }, () => ''],
  [
    'when the text is made larger with the panel open',
    { width: 1366, height: 768 },
    () => {
      for (const root of document.querySelectorAll<HTMLElement>('.ss-root'))
        root.style.setProperty('--ss-text-size', '1.5');
      return '';
    },
  ],
] as const)
  test(`cards neither overlap nor spill ${what}`, async ({ page }) => {
    const list = await openProps(page, size);
    const height = () =>
      list
        .getByRole('row')
        .first()
        .evaluate((r) => r.getBoundingClientRect().height);
    const before = await height();
    await page.evaluate(change);
    if (what.includes('text')) await expect.poll(height).toBeGreaterThan(before);
    for (const at of [0, 0.4, 1]) {
      await list.evaluate((l, at) => l.scrollTo(0, l.scrollHeight * at), at);
      await expect.poll(() => untidy(list)).toEqual([]);
    }
  });

test('a card further down is put on the stage by keys alone', async ({ page }) => {
  const list = await openProps(page);
  await list.getByRole('row').first().focus();
  await page.keyboard.type('zeb');
  await expect.poll(() => focused(page)).toEqual({ name: 'Zebra finch', inView: true });
  // Tab goes into the card, to its Drag button; Enter picks it up, and Enter again drops it.
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Drag Zebra finch onto the scene' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: /^The scene view: drop a model/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: /^Undo/ })).toHaveText(/^Undo: Add zebra/);
});

test('moving from card to card without a keyboard, as VoiceOver does, meets each in turn', async ({
  page,
}) => {
  const list = await openProps(page);
  // Each card is brought into view, and the one beside it on the page is the next: a quick swipe
  // at a time, down the list and then back up it.
  const met = await list.evaluate(async (l) => {
    const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
    const rows = () => [...l.querySelectorAll<HTMLElement>('[role=row]')];
    const swipe = async (row: HTMLElement | undefined, by: 1 | -1) => {
      const met: number[] = [];
      while (row && met.length < 40) {
        met.push(Number(row.getAttribute('aria-rowindex')));
        row.scrollIntoView({ block: 'nearest' });
        await wait(250);
        const now = rows();
        row = now[now.indexOf(row) + by];
      }
      return met;
    };
    const down = await swipe(rows()[0], 1);
    // Further down, and at rest: the cards above are there to go back to.
    l.scrollTop = 6000;
    await wait(600);
    const top = l.getBoundingClientRect().top;
    const first = rows().find((r) => r.getBoundingClientRect().top >= top);
    return { down, up: await swipe(first, -1) };
  });
  const from = (first: number, by: 1 | -1) => Array.from({ length: 40 }, (_, i) => first + i * by);
  expect(met.down).toEqual(from(1, 1));
  expect(met.up).toEqual(from(met.up[0]!, -1));
});

test('a line before the list says how many there are, and how to find one', async ({ page }) => {
  const list = await openProps(page);
  const line = page.locator('.pr-backstage-count');
  const all = '300 models. To find one, use Search Backstage.';
  await expect(line).toHaveText(all);
  await expect(list).toHaveAccessibleDescription(all);
  const search = page.getByRole('searchbox', { name: 'Search Backstage' });
  await search.fill('crate');
  await expect(line).toHaveText('300 models match. Type more to find fewer.');
  await search.fill('blue');
  await expect(line).toHaveText('3 models match.');
  await search.fill('zebra');
  await expect(list.getByRole('row')).toHaveCount(1);
  await expect(line).toHaveCount(0);
  await page.getByRole('button', { name: 'Backdrops', exact: true }).click();
  await expect(line).toHaveText('2 backdrops. To find one, use Search Backstage.');
});

test('a model’s looks open by keys, are found, added, and give focus back', async ({ page }) => {
  const size = { width: 1024, height: 600 };
  const list = await openProps(page, size, [...items, ...LOOKS]);
  await expect(list).toHaveAttribute('aria-rowcount', '301');
  await list.getByRole('row').first().focus();
  await page.keyboard.press('End');
  await expect.poll(() => focused(page)).toEqual({ name: 'Terrain', inView: true });
  const button = page.getByRole('button', { name: '120 looks for Terrain' });
  for (let i = 0; i < 4 && !(await button.evaluate((b) => b === document.activeElement)); i++)
    await page.keyboard.press('Tab');
  await expect(button).toBeFocused();
  await page.keyboard.press('Enter');
  const looks = page.getByRole('dialog', { name: 'Terrain: 120 looks' });
  // Closed with nothing chosen, focus goes back to the button (D).
  await expect(looks).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(looks).toBeHidden();
  await expect(button).toBeFocused();
  await page.keyboard.press('Enter');
  const grid = looks.getByRole('grid');
  await expect(grid).toHaveAttribute('aria-rowcount', '120');
  expect(await grid.getByRole('row').count()).toBeLessThan(40);
  await expect(grid).toHaveAccessibleDescription('120 looks. To find one, use Find a look.');
  const { violations } = await new AxeBuilder({ page })
    .include('.ss-dialog')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  // Close, then Find, then the pictures.
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(looks.getByRole('searchbox', { name: 'Find a look' })).toBeFocused();
  await page.keyboard.type('1');
  await expect(grid).toHaveAccessibleDescription(/^\d+ looks match\. Type more to find fewer\.$/);
  await page.keyboard.press('Backspace');
  await page.keyboard.type('hill 10');
  await expect(grid).toHaveAccessibleDescription('11 looks match.');
  await expect(grid.getByRole('row')).toHaveCount(11);
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('beach');
  await expect(grid.getByRole('row')).toHaveCount(1);
  await page.keyboard.press('Tab');
  await expect(looks.getByRole('row', { name: 'Add Terrain, beach to the scene' })).toBeFocused();
  // The panel behind is scrolled away meanwhile: focus still comes back to the card, in view.
  await page.locator('.pr-backstage .pr-backstage-items').evaluate((l) => l.scrollTo(0, 0));
  await page.waitForTimeout(500);
  await page.keyboard.press('Enter');
  await expect(looks).toBeHidden();
  await expect(page.getByRole('button', { name: /^Undo/ })).toHaveText(/^Undo: Add terrain/);
  // The card shows the look picked, by name too (the owner, 27 Dec).
  await expect.poll(() => focused(page)).toEqual({ name: 'Terrain, beach', inView: true });
  await expect(list.getByRole('button', { name: 'Add Terrain, beach to the scene' })).toBeVisible();
});

// Focus comes back on a drawn frame, which on a slow computer can take longer than any fixed wait:
// main's checks found the card focused and out of sight (25 Dec 2026).
test('a card is brought into view when focus comes back late from its looks', async ({ page }) => {
  const list = await openProps(page, { width: 1024, height: 600 }, [...items, ...LOOKS]);
  await list.getByRole('row').first().focus();
  await page.keyboard.press('End');
  await expect.poll(() => focused(page)).toEqual({ name: 'Terrain', inView: true });
  const button = page.getByRole('button', { name: '120 looks for Terrain' });
  const looks = page.getByRole('dialog', { name: 'Terrain: 120 looks' });
  for (const [how, close] of [
    ['closed', () => page.keyboard.press('Escape')],
    [
      'added',
      () => looks.getByRole('row', { name: 'Add Terrain, beach to the scene' }).press('Enter'),
    ],
  ] as const) {
    await button.press('Enter');
    await looks.getByRole('searchbox', { name: 'Find a look' }).fill('beach');
    await expect(looks.getByRole('row')).toHaveCount(1);
    await page.locator('.pr-backstage .pr-backstage-items').evaluate((l) => l.scrollTo(0, 0));
    await page.waitForTimeout(500);
    await page.evaluate(() => {
      const frame = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (draw) => {
        setTimeout(() => frame(draw), 600);
        return 0;
      };
      Object.assign(window, { frame });
    });
    await close();
    await expect(looks).toBeHidden();
    const name = how === 'added' ? 'Terrain, beach' : 'Terrain';
    await expect.poll(() => focused(page), how).toEqual({ name, inView: true });
    await page.evaluate(() => {
      const { frame } = window as unknown as { frame: typeof requestAnimationFrame };
      window.requestAnimationFrame = frame;
    });
  }
});
