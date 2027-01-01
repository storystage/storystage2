import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { nodeId, type Expression } from '@storystage/ast';
import { demoProduction, saveProduction, type Production } from '@storystage/production';
import { openFilm, savedProgram, switchTo } from './parity/film.ts';
import {
  answerByPointer,
  blocksChip,
  blocksValue,
  inView,
  isFocused,
  pressUntil,
  tilesPill,
} from './parity/ways.ts';

// The Blocks editor's value chips in a browser (docs/spec/14-editors.md sections 2.3 and 3i):
// Blockly's own drop-down on a chip opens and changes the value as one step, and a turn's left
// and right are drawn with Blockly Games' arrows (2.3 item 4) while their names stay plain.

const GESTURE = nodeId('chgest');
const MOVE = nodeId('chmove');
const WAY = nodeId('chwayy');
const PAINT = nodeId('chpain');

/** The demo film with its penguin a person, who starts scene 1 with a gesture, a move, a walk and a paint. */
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
    does('chdddd', 'setPaint', { paint: value(PAINT, 'Color', 'red') }),
  );
  return saveProduction(film);
}

const TRUTH = nodeId('chtrue');

/** The demo film, whose first scene has a true or false on its own: "if true", and in an "and". */
function filmWithATruth(): Uint8Array {
  const film = JSON.parse(JSON.stringify(demoProduction())) as Production;
  const truth = (id: string, value: boolean) => ({ id, kind: 'boolean', value });
  const body = film.program.types
    .flatMap((t) => t.methods)
    .find((m) => m.id === film.scenes[0]!.method)!.body as unknown[];
  const when = (id: string, condition: object) => ({
    id: nodeId(id),
    kind: 'if',
    condition,
    then: [],
    else: [],
  });
  body.unshift(
    when('chifaa', truth(TRUTH, true)),
    when('chifbb', {
      id: nodeId('chands'),
      kind: 'logic',
      op: 'and',
      left: truth('chleft', true),
      right: truth('chrigh', false),
    }),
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

test('a paint’s drop-down takes the paint off with the original colours, in Blocks and Tiles', async ({
  page,
}) => {
  // The owner's choice of 24 Dec 2026 (spec 02): the original colours are a type of their own, which
  // Blockly's drop-down on a colour can't list, so a paint's ▾ opens the menu Tiles has.
  await openFilm(page, filmWithAPerson(), 'Blocks');
  await inView(page);
  const paint = (type: string) =>
    page.locator(`.pr-workspace .ss_enum_${type}:not(.blocklyFlyout *)`).first();
  const menu = page.getByRole('menu', { name: 'paint', exact: true });
  await expect(paint('Color')).toHaveText(/red/);
  await blocksChip(page, PAINT).click();
  await expect(menu.getByRole('menuitemradio', { name: 'red', exact: true })).toBeFocused();
  await answerByPointer(page, 'paint', 'original colours');
  await expect(paint('ModelPaint')).toHaveText(/original\scolours/);
  await expect(undoButton(page)).toHaveText(
    'Undo: Change red to original colours in penguin paint',
  );

  // By keyboard, back to a colour: the chip has the focus, Enter opens the menu on its value.
  await expect(paint('ModelPaint').locator('[aria-label^="dropdown:"]')).toBeFocused();
  await page.keyboard.press('Enter');
  const original = menu.getByRole('menuitemradio', { name: 'original colours', exact: true });
  await expect(original).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(paint('Color')).toHaveText(/brown/);
  await expect(undoButton(page)).toHaveText(
    'Undo: Change original colours to brown in penguin paint',
  );
  await undoButton(page).click();
  await expect(paint('ModelPaint')).toHaveText(/original\scolours/);
  expect(JSON.stringify(await savedProgram(page))).toMatch(
    /"type":"ModelPaint","value":"original"/,
  );
  await undoButton(page).click();
  await expect(paint('Color')).toHaveText(/red/);

  // Tiles has the same menu, and the same step.
  await switchTo(page, 'Tiles');
  await tilesPill(page, PAINT).click();
  await answerByPointer(page, 'paint', 'original colours');
  await expect(undoButton(page)).toHaveText(
    'Undo: Change red to original colours in penguin paint',
  );
});

test('a colour can be set by its code, in both editors (spec 14, 2.3 item 10)', async ({
  page,
}) => {
  await openFilm(page, filmWithAPerson(), 'Blocks');
  await inView(page);
  const box = page.getByRole('dialog', { name: 'paint', exact: true });
  const code = box.getByRole('textbox', { name: 'Colour code (hex)' });
  await blocksChip(page, PAINT).click();
  await answerByPointer(page, 'paint', 'Type a colour code…');
  await expect(code).toBeFocused();
  await expect(code).toHaveValue('#FF0000');
  const { violations } = await new AxeBuilder({ page }).include('.tl-ask').analyze();
  expect(violations.map((v) => v.id)).toEqual([]);

  // A wrong one is refused with a reason, and Escape leaves the colour as it was.
  await page.keyboard.type('bluish');
  await page.keyboard.press('Enter');
  await expect(box.getByRole('alert')).toHaveText(/^That isn’t a colour code\./);
  await expect(code).toHaveValue('bluish');
  await page.keyboard.press('Escape');
  await expect(box).toHaveCount(0);
  await expect(
    page.locator('.pr-workspace .ss_enum_Color:not(.blocklyFlyout *)').first(),
  ).toHaveText(/red/);

  // By keyboard alone: the value has the focus back, and Enter opens the menu on it. The code is
  // below the colours, and the focus is on the value again once it's set.
  const focused = page.locator('.pr-workspace [aria-label^="dropdown:"]:focus');
  await expect(focused).toHaveText(/red/);
  await page.keyboard.press('Enter');
  const menu = page.getByRole('menu', { name: 'paint', exact: true });
  const typed = menu.getByRole('menuitemradio', { name: 'Type a colour code…' });
  await pressUntil(page, 'ArrowDown', () => isFocused(typed));
  await page.keyboard.press('Enter');
  await expect(code).toBeFocused();
  await page.keyboard.type('3a7bd5');
  await page.keyboard.press('Enter');
  await expect(focused).toHaveText(/mixed\sblue/);
  await expect(undoButton(page)).toHaveText(
    'Undo: Change red to mixed blue (#3A7BD5) in penguin paint',
  );
  expect(JSON.stringify(await savedProgram(page))).toContain('"value":"#3a7bd5"');

  // Tiles has the same box, starting with the code there now.
  await switchTo(page, 'Tiles');
  await page.locator('.tl-pill', { hasText: 'mixed blue' }).click();
  await answerByPointer(page, 'paint', 'Type a colour code…');
  await expect(code).toHaveValue('#3A7BD5');
  await expect(code).toBeFocused();
  await page.keyboard.type('#ff0000');
  await page.keyboard.press('Enter');
  await expect(undoButton(page)).toHaveText(
    'Undo: Change mixed blue (#3A7BD5) to red in penguin paint',
  );
});

test('any list can be added to with “add ▾” and taken from, as in Tiles (spec 22, 7.3)', async ({
  page,
}) => {
  // A penguin that says one of two things, at random.
  const film = demoProduction();
  const [LIST, BOO, HI] = [nodeId('chlist'), nodeId('chsboo'), nodeId('chsahi')];
  const scene = film.program.types.find((t) =>
    t.methods.some((m) => m.id === film.scenes[0]!.method),
  )!;
  const text = (id: string, value: string) => ({ id, kind: 'text', value });
  const list = {
    ...{ id: LIST, kind: 'arrayOf', of: { kind: 'story', name: 'Text' } },
    items: [text(BOO, 'Boo!'), text(HI, 'Hi')],
  };
  const body = scene.methods.find((m) => m.id === film.scenes[0]!.method)!.body as unknown[];
  body.unshift({
    id: 'chsays',
    kind: 'call',
    target: {
      id: 'chrefs',
      kind: 'fieldRef',
      target: { id: 'chthis', kind: 'this' },
      field: scene.fields.find((f) => f.name === 'penguin')!.id,
    },
    callee: { kind: 'story', name: 'say' },
    args: { text: { id: 'chrand', kind: 'randomItem', list } },
    details: {},
  });
  await openFilm(page, saveProduction(film), 'Blocks');
  await inView(page);
  const add = page
    .locator('.pr-workspace .blocklyBlockCanvas')
    .getByRole('button', { name: 'add another to list' });
  await expect(add).toHaveText(/add\s▾/);

  // Two more, one after the other, by keyboard: focus waits at "add ▾" each time.
  await add.click();
  for (const words of ['Yo', 'Hey']) {
    await page.getByRole('menuitem', { name: 'Other words…' }).press('Enter');
    const field = page.getByRole('dialog').getByRole('textbox');
    await expect(field).toBeFocused();
    await page.keyboard.type(words);
    await page.keyboard.press('Enter');
    await expect(undoButton(page)).toHaveText(new RegExp(`^Undo: Add ${words} to `));
    await expect(add).toBeFocused();
    if (words === 'Yo') await page.keyboard.press('Enter');
  }
  const items = async () => {
    const program = await savedProgram(page);
    const says = JSON.stringify(program).match(/"kind":"randomItem".*?"items":(\[.*?\])/);
    return (JSON.parse(says![1]!) as { value: string }[]).map((i) => i.value);
  };
  await expect.poll(items).toEqual(['Boo!', 'Hi', 'Yo', 'Hey']);

  // An item's own menu takes it out.
  const chip = blocksValue(page, HI);
  const at = (await chip.boundingBox())!;
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2, { button: 'right' });
  await page.getByRole('menuitem', { name: 'Take Hi out' }).click();
  await expect.poll(items).toEqual(['Boo!', 'Yo', 'Hey']);
});

test('a number typed past its limit goes back to the one before, and says why', async ({
  page,
}) => {
  const FADE = nodeId('chfade');
  const film = JSON.parse(JSON.stringify(demoProduction())) as Production;
  const scene = film.program.types.find((t) =>
    t.methods.some((m) => m.id === film.scenes[0]!.method),
  )!;
  const body = scene.methods.find((m) => m.id === film.scenes[0]!.method)!.body as unknown[];
  body.unshift({
    id: nodeId('cheeee'),
    kind: 'call',
    target: {
      id: nodeId('chrefq'),
      kind: 'fieldRef',
      target: { id: nodeId('chthiq'), kind: 'this' },
      field: scene.fields.find((f) => f.name === 'penguin')!.id,
    },
    callee: { kind: 'story', name: 'setOpacity' },
    args: { opacity: { id: FADE, kind: 'number', value: 0.5 } },
    details: {},
  });
  await openFilm(page, saveProduction(film), 'Blocks');
  await inView(page);
  const chip = page.locator(`.pr-workspace [data-id="${FADE}"] .blocklyField`).first();
  const box = page.locator('.blocklyHtmlInput');
  const note = page.locator('.ss-drop-note');

  await chip.click();
  await box.fill('5');
  await box.press('Enter');
  await expect(note).toHaveText('That change wasn’t made. That needs a number from 0 to 1.');
  await expect(chip).toHaveText('0.5');
  await expect(undoButton(page)).toBeDisabled();

  // Escape from a wrong number is only a change of mind.
  await expect(note).toHaveCount(0, { timeout: 15_000 });
  await chip.click();
  await box.fill('5');
  await box.press('Escape');
  await expect(box).toHaveCount(0);
  await expect(note).toHaveCount(0);
  await expect(chip).toHaveText('0.5');

  // One that will do is one step, as before.
  await chip.click();
  await box.fill('0.25');
  await box.press('Enter');
  await expect(undoButton(page)).toBeEnabled();
  await expect(note).toHaveCount(0);
  expect(JSON.stringify(await savedProgram(page))).toContain('"value":0.25');
});

test('true and false can be read on their white chips, and changed there', async ({ page }) => {
  // They were white on white, as a drop-down's words are for a block in a colour of its own.
  await openFilm(page, filmWithATruth(), 'Blocks');
  await inView(page);
  const choices = page.locator(
    '.pr-workspace .ss-family-value > .blocklyDropdownField > .blocklyDropdownText',
  );
  await expect(blocksChip(page, TRUTH)).toHaveText('true');
  const falses = choices.filter({ hasText: /^false$/ });
  const before = await falses.count();
  const seen = await choices.evaluateAll((all) =>
    all.map((text) => {
      const block = text.parentElement!.parentElement!;
      return {
        says: text.textContent,
        words: getComputedStyle(text).fill,
        chip: getComputedStyle(block.querySelector(':scope > .blocklyPath')!).fill,
      };
    }),
  );
  expect(seen.length).toBeGreaterThanOrEqual(4);
  for (const { says, words, chip } of seen) expect(words, says ?? '').not.toBe(chip);

  const truth = blocksChip(page, TRUTH);
  await truth.click();
  await page.locator('.blocklyDropDownDiv .blocklyMenuItem', { hasText: 'false' }).click();
  // Counted, as Blockly moves the block that's chosen to the end of the page's order.
  await expect(falses).toHaveCount(before + 1);
  await expect(undoButton(page)).toContainText('Change true to false');
});
