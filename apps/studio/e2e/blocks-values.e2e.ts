import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { nodeId, type Expression } from '@storystage/ast';
import { demoProduction, saveProduction, type Production } from '@storystage/production';
import { openFilm } from './parity/film.ts';
import { blocksChip, inView } from './parity/ways.ts';

// The Blocks editor's value chips in a browser (docs/spec/14-editors.md sections 2.3 and 3i):
// Blockly's own drop-down on a chip opens and changes the value as one step, and a turn's left
// and right are drawn with Blockly Games' arrows (2.3 item 4) while their names stay plain.

const GESTURE = nodeId('chgest');
const MOVE = nodeId('chmove');
const WAY = nodeId('chwayy');

/** The demo film with its penguin a person, who starts scene 1 with a gesture, a move and a walk. */
function filmWithAPerson(): Uint8Array {
  const film = JSON.parse(
    JSON.stringify(demoProduction()).replaceAll('"Flyer"', '"Biped"'),
  ) as Production;
  const scene = film.program.types.find((t) =>
    t.methods.some((m) => m.id === film.scenes[0]!.method),
  )!;
  const thing = (field: string, id: string): Expression => ({
    id: nodeId(`chref${id}`),
    kind: 'fieldRef',
    target: { id: nodeId(`chthi${id}`), kind: 'this' },
    field: scene.fields.find((f) => f.name === field)!.id,
  });
  const does = (id: string, name: string, args: object, details: object = {}) => ({
    id: nodeId(id),
    kind: 'call',
    target: thing('penguin', id[2]!),
    callee: { kind: 'story', name },
    args,
    details,
  });
  const value = (id: string, type: string, v: string) => ({ id, kind: 'enum', type, value: v });
  const body = scene.methods.find((m) => m.id === film.scenes[0]!.method)!.body as unknown[];
  body.unshift(
    does('chaaaa', 'gesture', { gesture: value(GESTURE, 'Gesture', 'wave') }),
    does('chbbbb', 'doMove', { move: value(MOVE, 'BodyMove', 'chop') }),
    does('chcccc', 'walkTo', { target: thing('fox', 'z') }, { way: value(WAY, 'Way', 'usual') }),
  );
  return saveProduction(film);
}

const undoButton = (page: Page) =>
  page.getByRole('toolbar', { name: 'Undo and redo' }).getByRole('button', { name: /^Undo/ });

test('a turn’s direction chip shows its arrow, and its drop-down changes it as one step', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/?example');
  await page.getByRole('tab', { name: /Production stage/ }).click();
  await expect(page.locator('.pr-workspace[data-ready]')).toBeVisible();
  await page.locator('.pr-workspace').scrollIntoViewIfNeeded();
  // A turn for the penguin, added by keyboard: down the palette to it, Enter picks it up
  // (Blockly's move), a down arrow chooses the method's first place, Enter puts it there.
  await page.getByRole('button', { name: /Blocks for/ }).click();
  await page.locator('.sb-menu-item', { hasText: 'penguin' }).click();
  await page.getByRole('button', { name: 'New in scene 1' }).focus();
  await page.keyboard.press('Tab');
  await expect
    .poll(
      async () => {
        await page.keyboard.press('ArrowDown');
        return page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '');
      },
      { intervals: [50], timeout: 30_000 },
    )
    .toMatch(/turn, /);
  for (const key of ['Enter', 'ArrowDown', 'Enter']) {
    await page.keyboard.press(key);
    await page.waitForTimeout(150);
  }
  // The cascade asks which way, with the arrows (S6's shared menu), then how far.
  const which = page.getByRole('menu').last();
  await expect(which.getByRole('menuitemradio', { name: /^left/ })).toBeVisible();
  await which.getByRole('menuitemradio', { name: /^left/ }).click();
  await page.getByRole('menu').last().getByRole('menuitemradio').first().click();
  await expect(undoButton(page)).toHaveText(/^Undo: Make penguin turn left /);
  // The chip draws the arrow; its name is the plain word.
  const chip = page.locator('.pr-workspace .ss_enum_TurnDirection:not(.blocklyFlyout *)').first();
  await expect(chip).toHaveText(/left\s↺/);
  await expect(chip.locator('[aria-label="dropdown: left"]').first()).toBeAttached();
  const before = await chip.getAttribute('data-id');
  // Blockly's drop-down opens on the chip, its options named in plain words too.
  await chip.click();
  const right = page.locator('.blocklyDropDownDiv .blocklyMenuItem', { hasText: 'right' });
  await expect(right).toBeVisible();
  await expect(right).toHaveAttribute('aria-label', 'right');
  await right.click();
  await expect(chip).toHaveText(/right\s↻/);
  await expect(undoButton(page)).toHaveText('Undo: Change left to right in penguin turn');
  // A value chosen is a new value node, as the shared model's answers are (2.3, 5.3).
  const after = await chip.getAttribute('data-id');
  expect(after).not.toBe(before);
  // Changed again: one more step, from the new node.
  await chip.click();
  await page.locator('.blocklyDropDownDiv .blocklyMenuItem', { hasText: 'left' }).click();
  await expect(chip).toHaveText(/left\s↺/);
  await expect(undoButton(page)).toHaveText('Undo: Change right to left in penguin turn');
  await undoButton(page).click();
  await expect(chip).toHaveText(/right\s↻/);
  await expect(undoButton(page)).toHaveText('Undo: Change left to right in penguin turn');
});

test('a gesture’s drop-down shows its pictures, moving only on the choice in focus (#1187)', async ({
  page,
}) => {
  // 14-editors 2.3 item 7: the words stay, the picture beside them is a still until its choice
  // has the focus, and each change is still one step.
  await openFilm(page, filmWithAPerson(), 'Blocks');
  await inView(page);
  const menu = page.getByRole('menu', { name: 'gesture', exact: true });
  const chip = page.locator('.pr-workspace .ss_enum_Gesture:not(.blocklyFlyout *)').first();
  await expect(chip).toHaveText(/wave/);
  await chip.click();
  await expect(page.locator('.blocklyDropDownDiv .blocklyMenuItem')).toHaveCount(0);
  const wave = menu.getByRole('menuitemradio', { name: 'wave', exact: true });
  const nod = menu.getByRole('menuitemradio', { name: 'nod', exact: true });
  await expect(wave).toHaveAttribute('aria-checked', 'true');
  await expect(wave).toBeFocused();
  const shown = (item: Locator) =>
    item.locator('img').evaluate((i) => (i as HTMLImageElement).currentSrc);
  await expect.poll(() => shown(wave)).toMatch(/Gesture\.wave\.webp$/);
  await expect.poll(() => shown(nod)).toMatch(/Gesture\.nod\.still\.webp$/);
  await expect(nod.locator('img')).toHaveAttribute('alt', '');
  await expect(nod.locator('img')).toHaveCSS('width', '48px');
  const { violations } = await new AxeBuilder({ page }).include('.tl-popover').analyze();
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

  // Escape changes nothing, and focus is back on the chip.
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(blocksChip(page, GESTURE)).toBeFocused();
  await expect(chip).toHaveText(/wave/);

  // By keyboard from there: Enter opens it, an arrow moves the moving picture on, Enter chooses.
  await page.keyboard.press('Enter');
  await expect(wave).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(nod).toBeFocused();
  await expect.poll(() => shown(nod)).toMatch(/Gesture\.nod\.webp$/);
  await expect.poll(() => shown(wave)).toMatch(/Gesture\.wave\.still\.webp$/);
  await page.keyboard.press('Enter');
  await expect(chip).toHaveText(/nod/);
  await expect(undoButton(page)).toHaveText('Undo: Change wave to nod in penguin gesture');
  // The new value has the focus, as after Blockly's own drop-down.
  await expect(chip.locator('[aria-label="dropdown: nod"]')).toBeFocused();

  // With reduced motion, always the still.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.keyboard.press('Enter');
  await expect(nod).toBeFocused();
  await expect.poll(() => shown(nod)).toMatch(/Gesture\.nod\.still\.webp$/);
  await page.keyboard.press('Escape');
  await undoButton(page).click();
  await expect(chip).toHaveText(/wave/);

  // A move's ▾ has its groups, and a way's its own menu, both with pictures.
  await blocksChip(page, MOVE).click();
  // It opens on the group that holds the move there now, and the group on the move (S6's #1209).
  await expect(page.getByRole('menuitem', { name: 'work and tools' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  const chop = page.getByRole('menuitemradio', { name: 'chop', exact: true });
  await expect(chop).toBeFocused();
  await expect(chop).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('ArrowLeft');
  await expect(chop).toBeHidden();
  await page
    .getByRole('menu', { name: 'move', exact: true })
    .getByRole('menuitem', { name: 'jumps' })
    .click();
  const jump = page.getByRole('menu', { name: 'jumps' }).getByRole('menuitem').first();
  await expect(jump.locator('img')).toBeVisible();
  await jump.click();
  await expect(undoButton(page)).toHaveText(/^Undo: Change chop to /);
  await blocksChip(page, WAY).click();
  const crawling = page.getByRole('menuitemradio', { name: 'crawling', exact: true });
  await expect(crawling.locator('img')).toBeVisible();
  await crawling.click();
  await expect(undoButton(page)).toHaveText(/^Undo: Change the usual way to crawling/);
});
