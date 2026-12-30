import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { DEV_STUDIO } from './devStudio.ts';
import { SETTINGS_TABS, openSettings, settingsTab } from './openSettings.ts';

// WP12.5 and WP12's done-when: axe reports no serious issues on any screen, in both themes, at the
// three sizes (docs/spec/07-ux.md, section 5). The component page shows every component in both
// themes side by side, so one page covers both. The three tabs join this file as they are built.

const COMPONENT_PAGE = `${DEV_STUDIO}/components.html`;

const SIZES = [
  { name: 'laptop', width: 1536, height: 864 },
  { name: 'Chromebook', width: 1366, height: 768 },
  { name: 'iPad', width: 1180, height: 820 },
] as const;

const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function seriousIssues(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  return violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

async function openComponents(page: Page) {
  await page.goto(COMPONENT_PAGE);
  await expect(page.getByRole('main', { name: 'Light theme' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

for (const size of SIZES) {
  test.describe(`at ${size.name} size`, () => {
    test.use({ viewport: { width: size.width, height: size.height } });

    test('axe finds no serious issues on the components, in either theme', async ({ page }) => {
      await openComponents(page);
      expect(await seriousIssues(page)).toEqual([]);
    });

    for (const theme of ['Dark', 'Light']) {
      test(`axe finds no serious issues in an open ${theme} dialog`, async ({ page }) => {
        await openComponents(page);
        await page
          .getByRole('main', { name: `${theme} theme` })
          .getByRole('button', { name: 'Open the export dialog' })
          .click();
        await expect(page.getByRole('dialog', { name: 'Export film' })).toBeVisible();
        expect(await seriousIssues(page)).toEqual([]);
      });
    }
  });
}

// The studio itself: the shell at each size, with Settings open, and the note in a narrow window.
for (const size of SIZES) {
  test(`axe finds no serious issues in the studio at ${size.name} size`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.goto('/');
    await expect(page.getByRole('tab', { name: 'Storyboard' })).toBeVisible();
    expect(await seriousIssues(page)).toEqual([]);
    await openSettings(page, 'Class set-up');
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
    for (const name of SETTINGS_TABS) {
      await settingsTab(page, name);
      expect(await seriousIssues(page), name).toEqual([]);
    }
  });
}

// The owner's seven tabs (07-ux section 9.3a): every name in full, never off the side. The
// studio itself asks for more room below 1024 px.
for (const [width, height] of [
  [1366, 768],
  [1024, 768],
] as const)
  for (const textSize of [1, 1.5])
    test(`Settings’ tabs are all in view at ${width} px, with text at ${textSize}`, async ({
      page,
    }) => {
      await page.addInitScript(
        (size) =>
          localStorage.setItem(
            'storystage.appearance',
            JSON.stringify({ theme: 'light', textSize: size }),
          ),
        textSize,
      );
      await page.setViewportSize({ width, height });
      await page.goto('/');
      await openSettings(page, 'Class set-up');
      const tabs = page.getByRole('tablist', { name: 'Settings' }).getByRole('tab');
      await expect(tabs).toHaveCount(SETTINGS_TABS.length);
      for (const tab of await tabs.all()) {
        await expect(tab).toBeInViewport({ ratio: 1 });
        expect(await tab.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
      }
    });

test('below 1024 px the studio asks for more room (decision 0033)', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 768 });
  await page.goto('/');
  await expect(page.getByRole('note')).toHaveText(
    'Turn your tablet sideways, or make the window larger. If you’ve zoomed in, zoom out a little. This app will not work on a mobile phone.',
  );
  await expect(page.getByRole('tab', { name: 'Storyboard' })).toBeHidden();
  expect(await seriousIssues(page)).toEqual([]);
});

// From 1024 × 768, the narrowest the studio opens (an older iPad, landscape), to an iPad's 1180 × 820,
// each tab's toolbar keeps its buttons apart and their words inside them.
for (const [width, height] of [
  [1024, 768],
  [1180, 820],
] as const)
  test(`at ${width} px the toolbars’ buttons neither overlap nor spill their words`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(page.getByRole('tab', { name: 'Storyboard' })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const problems = [...(await toolbarProblems(page))];
    await page.getByRole('tab', { name: 'Production stage' }).click();
    await expect(page.getByRole('toolbar').first()).toBeVisible();
    problems.push(...(await toolbarProblems(page)));
    expect(problems).toEqual([]);
  });

// At the narrowest the studio opens, the storyboard's title, logline and synopsis boxes stay inside
// their card. (Safari sized a text box by its own default width, past the card, until 5 Dec.)
test('at 1024 px the storyboard’s Logline and Synopsis boxes stay inside their card', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('/');
  await expect(page.getByRole('tab', { name: 'Storyboard' })).toBeVisible();
  const spills = await page.evaluate(() => {
    const card = document.querySelector('.sb-header')!.getBoundingClientRect();
    return [
      ...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
        '.sb-header input, .sb-header textarea',
      ),
    ]
      .filter((el) => el.getBoundingClientRect().right > card.right + 0.5)
      .map(
        (el) =>
          `${el.getAttribute('aria-label') ?? el.labels?.[0]?.textContent}: ${Math.round(el.getBoundingClientRect().right - card.right)} px past`,
      );
  });
  expect(spills).toEqual([]);
});

// The Arc and a scene's Part of the arc are menus (the owner's choice of 5 Dec), so the longest
// arc's parts fit at the narrowest size; as buttons, 5-part's ran 249 px past the panel.
test('at 1024 px the Arc and Part of the arc stay inside their panels, whichever arc', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('/?example');
  await expect(page.getByRole('tab', { name: 'Storyboard' })).toBeVisible();
  const spills: string[] = [];
  for (const arc of ['5-part', 'Traditional tale', 'Explain how it works']) {
    await page.getByRole('button', { name: /Arc$/ }).click();
    await page.getByRole('option', { name: arc }).click();
    const part = page.getByRole('button', { name: /Part of the arc$/ });
    await part.click();
    await page.getByRole('option').last().click();
    spills.push(
      ...(await page.evaluate(
        (arc) =>
          [...document.querySelectorAll<HTMLElement>('.sb-arc, .sb-details-row')]
            .filter((row) => row.scrollWidth > row.clientWidth + 1)
            .map((row) => `${arc}: ${row.textContent?.slice(0, 30)}`),
        arc,
      )),
    );
  }
  expect(spills).toEqual([]);
});

// The film's card and a scene's card roll up from a button at their bottom right (the owner's ask
// of 9 Dec). Rolled up at the narrowest size, nothing spills and the heading keeps its width; on a
// wide screen, a scene's Ends with shares Part of the arc's row.
test('the Storyboard’s cards roll up at 1024 px, and Ends with sits beside Part of the arc when wide', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('/?example');
  await expect(page.getByRole('tab', { name: 'Storyboard' })).toBeVisible();
  await page.getByRole('button', { name: 'Roll up your film’s details' }).click();
  await page.getByRole('button', { name: 'Roll up scene 1' }).click();
  await expect(page.getByRole('button', { name: 'Unfold scene 1' })).toBeFocused();
  const laidOut = await page.evaluate(() =>
    ['.sb-header', '.sb-details'].map((sel) => {
      const card = document.querySelector(sel)!.getBoundingClientRect();
      const button = document.querySelector(`${sel} > .sb-fold`)!.getBoundingClientRect();
      const spills = [...document.querySelectorAll(`${sel} *`)].filter(
        (el) => el.getBoundingClientRect().right > card.right + 0.5,
      ).length;
      const field = document.querySelector(`${sel} input`)!.getBoundingClientRect().width;
      return {
        spills,
        wideField: field > card.width / 2,
        bottomRight: card.right - button.right < 24 && card.bottom - button.bottom < 24,
      };
    }),
  );
  expect(laidOut).toEqual([
    { spills: 0, wideField: true, bottomRight: true },
    { spills: 0, wideField: true, bottomRight: true },
  ]);
  const { violations } = await new AxeBuilder({ page })
    .include('.sb-header')
    .include('.sb-details')
    .withTags(WCAG_22_AA)
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);

  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.getByRole('button', { name: 'Unfold scene 1' }).click();
  const part = await page.getByRole('button', { name: /Part of the arc$/ }).boundingBox();
  const ends = await page.getByRole('radiogroup', { name: 'Ends with' }).boundingBox();
  expect(Math.abs(part!.y + part!.height / 2 - (ends!.y + ends!.height / 2))).toBeLessThan(4);
  expect(ends!.x).toBeGreaterThan(part!.x + part!.width);
});

async function toolbarProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    for (const bar of document.querySelectorAll('[role=toolbar]')) {
      const buttons = [...bar.querySelectorAll('button')].filter((b) => b.offsetParent !== null);
      const boxes = buttons.map((b) => ({ b, r: b.getBoundingClientRect() }));
      for (const { b, r } of boxes) {
        const name = b.textContent?.trim() ?? '';
        if (b.scrollWidth > b.clientWidth + 1) found.push(`"${name}" spills its words`);
        for (const { b: c, r: q } of boxes)
          if (
            b !== c &&
            r.left < q.left &&
            r.right > q.left + 1 &&
            r.top < q.bottom &&
            q.top < r.bottom
          )
            found.push(`"${name}" overlaps "${c.textContent?.trim()}"`);
      }
    }
    return found;
  });
}

// 07-ux §1.3 and §4: every control is at least 44 × 44 px, more than the 24 px axe checks for.
test('every control is at least 44 × 44 px', async ({ page }) => {
  await openComponents(page);
  const tooSmall = await page.evaluate(() => {
    const controls = document.querySelectorAll(
      'button, [role=tab], [role=option], input:not([type=radio], [type=checkbox]), .ss-segment, .ss-radio-card, .ss-toggle, .ss-checkbox',
    );
    return [...controls]
      .map((el) => ({ el, box: el.getBoundingClientRect() }))
      .filter(({ box }) => box.width < 44 || box.height < 44)
      .map(({ el, box }) => {
        const name = el.getAttribute('aria-label') ?? el.textContent?.trim();
        return `${el.className || el.tagName} "${name}": ${box.width} × ${box.height}`;
      });
  });
  expect(tooSmall).toEqual([]);
});

test('a keyboard user can reach the controls and sees where they are', async ({ page }) => {
  await openComponents(page);
  await page.keyboard.press('Tab');
  const focused = page.locator(':focus');
  await expect(focused).toHaveText('Rehearse');
  const ring = await focused.evaluate((el) => getComputedStyle(el).boxShadow);
  expect(ring).not.toBe('none');
});

// The browser draws scroll bars itself: bright white ones showed on the dark theme (the owner's
// screenshot, 25 Dec 2026).
for (const theme of ['dark', 'light'] as const)
  test(`scroll bars are drawn for the ${theme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme === 'dark' ? 'light' : 'dark' });
    await page.addInitScript(
      (theme) =>
        localStorage.setItem('storystage.appearance', JSON.stringify({ theme, textSize: 1 })),
      theme,
    );
    await page.goto('/?example');
    await page.getByRole('tab', { name: 'Production stage' }).click();
    const side = page.locator('.pr-side');
    await expect(side).toBeVisible();
    const scheme = (el: Element) => getComputedStyle(el).colorScheme;
    expect(await side.evaluate(scheme)).toBe(theme);
    expect(await page.locator('html').evaluate(scheme)).toBe(theme === 'dark' ? 'dark' : 'normal');
  });
