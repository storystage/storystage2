import { expect, test, type Page } from '@playwright/test';
import type { Expression, NodeId } from '@storystage/ast';
import { exampleProduction } from '@storystage/production';
import { CONTROL_KINDS, palette, paletteKey, type PaletteTab } from '@storystage/story-api/editing';
import { paletteLines } from '../src/production/scriptLines.ts';
import { openSettings } from './openSettings.ts';

// The Blocks editor's palette in a browser (docs/spec/14-editors.md sections 2.1, 3i.2 and 5.6):
// each block Blockly draws in the flyout names its entry (`data-callee`), in the shared palette's
// order and then the control group's, for the scene and for an object, on both tabs. Section 5.6's
// parity test reads the same attribute to compare Blocks' palette with Tiles'.

const example = exampleProduction();
const scene = example.program.types.find((t) =>
  t.methods.some((m) => m.id === example.scenes[0]!.method),
)!;
const penguin = scene.fields.find((f) => f.name === 'penguin')!;
const self: Expression = { id: 'palself' as NodeId, kind: 'this' };
// Scene 1's dialogue lines, which the studio gives the palette for "from the script" (spec 06, 4.1).
const lines = paletteLines(example.script, example.scenes[0]!.id);
const TAB_WORDS: Record<PaletteTab, RegExp> = { actions: /^Actions/, questions: /^Questions/ };

function expected(target: Expression, tab: PaletteTab) {
  const entries = palette(example.program, target, scene.id, tab, { lines }).flatMap((g) =>
    g.items.map((i) => paletteKey(i)),
  );
  // Then the control group, in Tiles' control bar's order: variable and set before the note.
  if (tab === 'actions')
    entries.push(
      ...CONTROL_KINDS.filter((k) => k !== 'comment').map((k) => `control:${k}`),
      'control:variable',
      'control:assign',
      'control:comment',
    );
  return entries;
}

const drawn = (page: Page) =>
  page
    .locator('.pr-workspace .blocklyFlyout [data-callee]')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-callee')));

async function chooseTab(page: Page, tab: PaletteTab) {
  await page
    .getByRole('radiogroup', { name: 'Kind of block' })
    .locator('.ss-segment', { hasText: TAB_WORDS[tab] })
    .click();
}

test('the flyout names each block’s entry, in the shared palette’s order', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/?example');
  await page.getByRole('tab', { name: /Production stage/ }).click();
  await expect(page.locator('.pr-workspace[data-ready]')).toBeVisible();
  const objectRef: Expression = {
    id: 'palobj' as NodeId,
    kind: 'fieldRef',
    target: self,
    field: penguin.id,
  };
  // The scene's own blocks first, then the penguin's, on both tabs.
  await expect.poll(() => drawn(page)).toEqual(expected(self, 'actions'));
  await chooseTab(page, 'questions');
  await expect.poll(() => drawn(page)).toEqual(expected(self, 'questions'));
  await page.getByRole('button', { name: /Blocks for/ }).click();
  await page.locator('.sb-menu-item', { hasText: 'penguin' }).click();
  await expect.poll(() => drawn(page)).toEqual(expected(objectRef, 'questions'));
  await chooseTab(page, 'actions');
  await expect.poll(() => drawn(page)).toEqual(expected(objectRef, 'actions'));
});

test('the palette stays as chosen when the blocks are drawn again at a new text size', async ({
  page,
}) => {
  // A new text size makes the Blocks editor again (BlocksPanel); the new one must be given the
  // object and kind of block the learner chose, not start on the scene's actions.
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/?example');
  await page.getByRole('tab', { name: /Production stage/ }).click();
  await expect(page.locator('.pr-workspace[data-ready]')).toBeVisible();
  await chooseTab(page, 'questions');
  await expect.poll(() => drawn(page)).toEqual(expected(self, 'questions'));
  await openSettings(page, 'Accessibility');
  await page.getByRole('radiogroup', { name: 'Text size' }).getByText('125%').click();
  await page.getByRole('button', { name: 'Back to Production stage' }).click();
  await expect(
    page.getByRole('radiogroup', { name: 'Kind of block' }).getByRole('radio', { checked: true }),
  ).toHaveAccessibleName(TAB_WORDS.questions);
  await expect.poll(() => drawn(page)).toEqual(expected(self, 'questions'));
});

test('a choice inside a maths, test or chance block can be read on its white block', async ({
  page,
}) => {
  // Zelos draws the words of these drop-downs white, for a coloured block (production.css).
  await page.goto('/?example');
  await page.getByRole('tab', { name: /Production stage/ }).click();
  await expect(page.locator('.pr-workspace[data-ready]')).toBeVisible();
  await chooseTab(page, 'questions');
  const choices = page.locator('.blocklyFlyout .blocklyDropdownField > .blocklyDropdownText');
  await expect.poll(() => choices.count()).toBeGreaterThan(3);
  const unread = await choices.evaluateAll((all) =>
    all.flatMap((words) => {
      const block = words.closest('.blocklyDraggable')!;
      const under = getComputedStyle(block.querySelector(':scope > .blocklyPath')!).fill;
      return getComputedStyle(words).fill === under ? [words.textContent] : [];
    }),
  );
  expect(unread).toEqual([]);
});
