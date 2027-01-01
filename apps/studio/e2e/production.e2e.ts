import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { exampleProduction } from '@storystage/production';
import { contrastRatio } from '../../../packages/ui/src/contrast.ts';
import {
  blocklyKey,
  blocksDragBelow,
  blocksFocusBlock,
  flyoutBlock,
  flyoutScrolledTo,
  focusedOn,
  paletteTab,
} from './parity/ways.ts';

// The Production stage's Code editor with the real Blocks editor (Blockly), in a browser
// (docs/spec/07-ux.md section 7.3; 14-editors.md section 3i): the example production's scene 1,
// a value changed in a block as one undo step, and a block dropped outside the method put back.

const example = exampleProduction();
const main = example.program.types
  .flatMap((t) => t.methods)
  .find((m) => m.id === example.scenes[0]!.method)!;
const block = (page: Page, id: string) =>
  page.locator(`.blocklyDraggable[data-id="${id}"]`).first();

async function openCode(page: Page) {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/?example');
  await page.getByRole('tab', { name: /Production stage/ }).click();
  await expect(page.locator('.pr-workspace[data-ready]')).toBeVisible();
  // The whole workspace in the window: the code sits below the scene view, and the rows'
  // height can put the first block at the window's edge, where a drag can't start.
  await page.locator('.pr-workspace').scrollIntoViewIfNeeded();
  await expect(block(page, main.body[0]!.id)).toBeInViewport({ ratio: 1 });
}

/** Drags a block by a point near its top left to (x, y) on the page. */
async function drag(page: Page, from: Locator, to: { x: number; y: number }) {
  const box = (await from.boundingBox())!;
  const view = page.viewportSize()!;
  expect(box.y + 8, 'the block to drag is in the window').toBeLessThan(view.height);
  expect(to.y, 'where it goes is in the window').toBeLessThan(view.height);
  await page.mouse.move(box.x + 8, box.y + 8);
  await page.mouse.down();
  await page.mouse.move(box.x + 40, box.y + 40, { steps: 5 });
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.mouse.up();
}

/** The block keyboard focus is in, by its node id. */
const focusedBlock = (page: Page) =>
  page.evaluate(() => document.activeElement?.closest('[data-id]')?.getAttribute('data-id'));

/** The stage's own Undo (07-ux section 7.5), named for its step. */
const undoButton = (page: Page) =>
  page.getByRole('toolbar', { name: 'Undo and redo' }).getByRole('button', { name: /^Undo/ });

test('the scene’s method opens in the Blocks editor, one tab per method', async ({ page }) => {
  await openCode(page);
  const tabs = page.getByRole('tablist', { name: 'Methods in scene 1' }).getByRole('tab');
  // The scene's script method reads "When the scene starts" (the owner, 21 Nov); its code keeps
  // Alice's name, `myFirstMethod`.
  await expect(tabs.first()).toHaveText('When the scene starts');
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
  // The header block can't be moved, so it isn't one of Blockly's draggable ones.
  const header = page.locator(`.blocklyWorkspace [data-id="${main.id}"]`).first();
  await expect(header).toContainText('When the scene starts');
  await expect(header).not.toContainText(main.name);
  for (const s of main.body) await expect(block(page, s.id)).toBeVisible();
});

const learn = (page: Page) => page.getByRole('button', { name: 'Learn' }).click();
const stage = (page: Page) => page.getByRole('tab', { name: /Production stage/ }).click();
/** Two frames: the editor hears of its size after the first. */
const frames = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

// Learn hides the stage but keeps it, so the editor has no size for a while. Fitting the code to
// that left its start under the palette.
for (const [how, away, back] of [
  ['a look at Learn', learn, stage],
  // Blockly measures its space whenever the window changes, shown or not (S6's find, 26 Dec 2026).
  [
    'the window changes under Learn',
    async (page: Page) => {
      await learn(page);
      await page.setViewportSize({ width: 1180, height: 820 });
      await page.setViewportSize({ width: 1366, height: 900 });
    },
    stage,
  ],
  // As a tablet turned upright, where the studio asks for more room, and back.
  [
    'the window is narrow for a while',
    (page: Page) => page.setViewportSize({ width: 820, height: 1180 }),
    (page: Page) => page.setViewportSize({ width: 1366, height: 900 }),
  ],
] as const)
  test(`the code is where it was after ${how}`, async ({ page }) => {
    await openCode(page);
    const first = block(page, main.body[0]!.id);
    const area = page.locator('.pr-workspace');
    // Where the block is in the editor, however far down the page the editor is.
    const place = async () => {
      const [at, box] = [(await first.boundingBox())!, (await area.boundingBox())!];
      return [Math.round(at.x - box.x), Math.round(at.y - box.y)];
    };
    const before = await place();
    await away(page);
    await expect(area).toBeHidden();
    await frames(page);
    await back(page);
    await expect(area).toBeVisible();
    await frames(page);
    expect(await place()).toEqual(before);
  });

test('a value changed in a block is one undo step in the studio’s history', async ({ page }) => {
  await openCode(page);
  const say = block(page, main.body[0]!.id);
  const words = say.locator('.blocklyEditableField:not(.ss-add-detail)').last();
  await words.click();
  const input = page.locator('.blocklyHtmlInput');
  await expect(input).toBeVisible();
  await input.fill('Hello there');
  await input.press('Enter');
  await expect(say).toContainText('Hello there');
  // Named as Tiles names it (spec 14, section 2.4).
  await expect(undoButton(page)).toHaveText(/^Undo: Change .* in /);
  // Ctrl+Z with focus in Blockly is the studio's undo, not Blockly's own: the words go back.
  expect(await page.evaluate(() => !!document.activeElement?.closest('.pr-workspace'))).toBe(true);
  await page.keyboard.press('Control+z');
  await expect(block(page, main.body[0]!.id)).not.toContainText('Hello there');
  // The studio's history went back a step, so it can be redone (Blockly's would be a new step).
  await expect(
    page.getByRole('toolbar', { name: 'Undo and redo' }).getByRole('button', { name: /^Redo/ }),
  ).toHaveText(/^Redo: Change .* in /);
  await page.keyboard.press('Control+Shift+z');
  await expect(block(page, main.body[0]!.id)).toContainText('Hello there');
});

// The browser draws a box's colours where we set none: dark words on dark grey, once it was told the
// theme was dark (S6's find, 25 Dec 2026).
for (const theme of ['dark', 'light'] as const)
  test(`words typed into a block or a tile can be read in the ${theme} theme`, async ({ page }) => {
    await page.addInitScript(
      (theme) =>
        localStorage.setItem('storystage.appearance', JSON.stringify({ theme, textSize: 1 })),
      theme,
    );
    await openCode(page);
    const contrast = async (box: Locator) => {
      await expect(box).toBeVisible();
      const [words, behind] = await box.evaluate((el) => {
        const { color, backgroundColor } = getComputedStyle(el);
        // Both solid, or there's nothing here to compare.
        return [color, backgroundColor].map((c) =>
          c.match(/^rgb\((\d+), (\d+), (\d+)\)$/)!.slice(1),
        );
      });
      const hex = (rgb: string[]) =>
        `#${rgb.map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
      return contrastRatio(hex(words!), hex(behind!));
    };
    await block(page, main.body[0]!.id)
      .locator('.blocklyEditableField:not(.ss-add-detail)')
      .last()
      .click();
    expect(await contrast(page.locator('.blocklyHtmlInput'))).toBeGreaterThan(4.5);
    await page.keyboard.press('Escape');

    await page.locator('.pr-editor-switch .ss-segment', { hasText: 'Tiles' }).click();
    await page.getByRole('button', { name: 'Show me Tiles' }).click();
    await page.locator('.pr-tiles [data-statement]').getByText('Oh no').first().click();
    await page.getByRole('menuitem', { name: /Other words/ }).click();
    expect(await contrast(page.locator('.tl-ask-input'))).toBeGreaterThan(4.5);
  });

test('a block from the palette asks for its words, then is one undo step', async ({ page }) => {
  await openCode(page);
  // Blocks for the penguin.
  await page.getByRole('button', { name: /Blocks for/ }).click();
  await page.locator('.sb-menu-item', { hasText: 'penguin' }).click();
  const say = page.locator('.blocklyFlyout .blocklyDraggable').filter({ hasText: /say/ }).first();
  await expect(say).toBeVisible();
  const last = (await block(page, main.body.at(-1)!.id).boundingBox())!;
  await drag(page, say, { x: last.x + 8, y: last.y + last.height + 6 });
  // The shared cascade asks for the words.
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  await menu.getByRole('menuitem', { name: /Other words/ }).click();
  const field = page.getByRole('textbox').last();
  await field.fill('Hello from the palette');
  await field.press('Enter');
  await expect(page.locator('.pr-workspace')).toContainText('Hello from the palette');
  await expect(undoButton(page)).toHaveText(/^Undo: .*say Hello from the palette/);
  // The stage's Undo takes the new block away again.
  await undoButton(page).click();
  await expect(page.locator('.pr-workspace')).not.toContainText('Hello from the palette');
});

test('a script line from the palette goes in whole, as one undo step (spec 06, 4.1)', async ({
  page,
}) => {
  await openCode(page);
  // The penguin's palette has scene 1's line "from the script", after "say, think".
  await page.getByRole('button', { name: /Blocks for/ }).click();
  await page.locator('.sb-menu-item', { hasText: 'penguin' }).click();
  const flyout = page.locator('.blocklyFlyout');
  await expect(flyout).toContainText('from the script');
  const line = flyout.locator('[data-callee="line:l2"]');
  await expect(line).toBeVisible();
  const last = (await block(page, main.body.at(-1)!.id).boundingBox())!;
  await drag(page, line, { x: last.x + 8, y: last.y + last.height + 6 });
  // Nothing to ask: its words and its line come with it.
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(undoButton(page)).toHaveText(/^Undo: .*speak line Oh no, the ice is moving!/);
  await expect(
    page.locator('.pr-workspace .blocklyBlock:not(.blocklyFlyout .blocklyBlock)', {
      hasText: 'Oh no, the ice is moving!',
    }),
  ).not.toHaveCount(0);
  await undoButton(page).click();
  await expect(undoButton(page)).not.toHaveText(/speak line/);
});

test('a block dropped outside the method goes back, and the learner hears why', async ({
  page,
}) => {
  await openCode(page);
  const first = block(page, main.body[0]!.id);
  // Back where it was is checked by what holds it, not where it's drawn: the workspace may
  // scroll as the block goes back. Blockly draws a block joined to another inside that block's
  // group, and the method's first statement directly inside the method's.
  const inMethod = page.locator(
    `.pr-workspace .blocklyBlock[data-id="${main.id}"] > .blocklyBlock[data-id="${main.body[0]!.id}"]`,
  );
  await expect(inMethod).toHaveCount(1);
  const area = (await page.locator('.pr-workspace').boundingBox())!;
  await drag(page, first, { x: area.x + area.width - 60, y: area.y + area.height - 40 });
  // The studio's live region (Blockly has one of its own too).
  await expect(page.locator('.pr > p[aria-live="polite"]')).toHaveText(
    'Blocks go inside a method.',
  );
  await expect(inMethod).toHaveCount(1);
  await expect(undoButton(page)).toHaveText('Undo');
});

test('a question dragged from the palette marks the values it fits, and a miss says why', async ({
  page,
}) => {
  // The owner's choice of 30 Nov (spec 14, 3i.4), as in Tiles: while it's dragged every value it
  // fits is marked, and dropped anywhere else it goes back, shown over the code and said.
  await openCode(page);
  const say = main.body[0]!.id;
  const live = page.locator('.pr > p[aria-live="polite"]');
  const note = page.locator('.pr-workspace .ss-drop-note');
  const marked = page.locator('.pr-workspace .ss-drop-fits');
  // A number for a distance to go into: the say's "how long".
  await block(page, say).getByRole('button', { name: 'add detail' }).click();
  await page
    .getByRole('menu', { name: 'add detail' })
    .getByRole('menuitem', { name: 'how long' })
    .click();
  await page
    .getByRole('menu', { name: 'how long' })
    .getByRole('menuitemradio', { name: '2', exact: true })
    .click();
  await expect(undoButton(page)).toHaveText(/^Undo: Add how long to /);
  await page.getByRole('button', { name: /Blocks for/ }).click();
  await page.locator('.sb-menu-item', { hasText: 'penguin' }).click();
  await paletteTab(page, 'Questions', 'pointer');
  const area = (await page.locator('.pr-workspace').boundingBox())!;
  const away = { x: area.x + area.width - 60, y: area.y + area.height - 40 };

  /** Picks a question up and holds it at `to`. */
  async function pickUp(name: string, to: { x: number; y: number }) {
    const question = flyoutBlock(page, name);
    await flyoutScrolledTo(page, question);
    const box = (await question.boundingBox())!;
    const grab = box.height / 2;
    await page.mouse.move(box.x + grab, box.y + grab);
    await page.mouse.down();
    await page.mouse.move(box.x + grab + 30, box.y + grab + 20, { steps: 5 });
    await page.mouse.move(to.x, to.y, { steps: 10 });
  }

  // A distance fits the say's "how long", and not its words or who says it.
  await pickUp('getDistanceTo', away);
  await expect(marked).toHaveCount(1);
  await expect(block(page, say).locator('.ss-drop-fits')).toHaveCount(1);
  await expect(block(page, say).locator('.ss-drop-fits')).toContainText('2');
  await expect(page.locator('.pr-workspace .ss-drop-ring')).toHaveCount(1);
  await page.mouse.up();
  const here = 'A question goes into a value: drop it on one of the marked values.';
  await expect(note).toHaveText(here);
  await expect(note).toHaveAttribute('aria-hidden', 'true');
  await expect(note).toBeInViewport();
  await expect(live).toHaveText(here);
  await expect(page.locator('.pr-workspace :is(.ss-drop-fits, .ss-drop-ring)')).toHaveCount(0);
  await expect(undoButton(page)).toHaveText(/^Undo: Add how long to /);

  // True or false fits no value here: the next drag puts the note away, and the miss says no
  // value here can take it.
  await pickUp('isFacing', away);
  await expect(note).toHaveCount(0);
  await page.waitForTimeout(100);
  await expect(marked).toHaveCount(0);
  await page.mouse.up();
  const nowhere = 'A question goes into a value, and no value here can take this one.';
  await expect(note).toHaveText(nowhere);
  await expect(live).toHaveText(nowhere);
  await expect(undoButton(page)).toHaveText(/^Undo: Add how long to /);
});

test('a timer reads “every … seconds” in Blocks, and a question goes in it', async ({ page }) => {
  await openCode(page);
  await page.getByRole('button', { name: 'New in scene 1' }).press('Enter');
  await page.getByRole('menuitem', { name: /^every .* seconds$/ }).click();
  const timer = page.locator('.pr-workspace .ss_listener');
  await expect(timer).toBeVisible();
  // Its words were "every {seconds} seconds", with the value after them.
  const x = async (at: Locator) => (await at.boundingBox())!.x;
  const word = (name: string) =>
    timer.locator(':scope > .blocklyLabelField').filter({ hasText: new RegExp(`^${name}$`) });
  const seconds = timer.locator('.ss_none');
  expect(await x(word('every'))).toBeLessThan(await x(seconds));
  expect(await x(seconds)).toBeLessThan(await x(word('seconds')));

  await page.getByRole('button', { name: /Blocks for/ }).click();
  await page.locator('.sb-menu-item', { hasText: 'penguin' }).click();
  await paletteTab(page, 'Questions', 'pointer');
  await page.locator('.pr-workspace').scrollIntoViewIfNeeded();
  const question = flyoutBlock(page, 'getHeight');
  await flyoutScrolledTo(page, question);
  const from = (await question.boundingBox())!;
  const to = (await seconds.boundingBox())!;
  await page.mouse.move(from.x + from.height / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y + from.height / 2 + 20, { steps: 5 });
  await page.mouse.move(to.x + to.height / 2, to.y + to.height / 2, { steps: 10 });
  await page.mouse.up();
  await expect(timer.locator('.ss_storyfn_getHeight')).toBeVisible();
  await expect(undoButton(page)).toHaveText(/height/);
});

test('a question to the viewer won’t go into how often a timer goes, and says so (27.6)', async ({
  page,
}) => {
  // S6: it's read before the scene starts, when nobody can answer yet.
  await openCode(page);
  await page.getByRole('button', { name: 'New in scene 1' }).press('Enter');
  await page.getByRole('menuitem', { name: /^every .* seconds$/ }).click();
  await expect(undoButton(page)).toHaveText(/^Undo: Add /);
  const added = await undoButton(page).textContent();
  await page.getByRole('button', { name: /Blocks for/ }).click();
  await page.locator('.sb-menu-item', { hasText: 'penguin' }).click();
  await paletteTab(page, 'Questions', 'pointer');
  await page.locator('.pr-workspace').scrollIntoViewIfNeeded();
  const seconds = page.locator('.pr-workspace .ss_listener .ss_none');
  const question = flyoutBlock(page, 'getDoubleFromUser');
  await flyoutScrolledTo(page, question);
  const from = (await question.boundingBox())!;
  const to = (await seconds.boundingBox())!;
  await page.mouse.move(from.x + 12, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y + from.height / 2 + 20, { steps: 5 });
  await page.mouse.move(to.x + 14, to.y + to.height / 2, { steps: 10 });
  await page.mouse.up();
  await expect(page.locator('.pr-workspace .ss-drop-note')).toContainText(
    'A question can’t go here, because StoryStage works this out before the scene starts. Ask it inside the event instead.',
  );
  await expect(undoButton(page)).toHaveText(added!);
  // Still empty, and still asking to be chosen.
  await expect(seconds).toHaveText(/^\?\?\?choose/);
});

test('New adds a procedure in its own tab, offered in the palette, one undo step', async ({
  page,
}) => {
  await openCode(page);
  // From the keyboard: the page may still move as the stage loads, which can spoil a click.
  await page.getByRole('button', { name: 'New in scene 1' }).press('Enter');
  await page.getByRole('menuitem', { name: 'Action (procedure)…' }).click();
  const dialog = page.getByRole('dialog', { name: 'New procedure' });
  await dialog.getByRole('textbox', { name: 'Name' }).fill('walkToTheDoor');
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  const tab = page.getByRole('tab', { name: 'walkToTheDoor' });
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.pr-workspace[data-ready]')).toBeVisible();
  await expect(
    page.locator('.blocklyFlyout .blocklyDraggable').filter({ hasText: 'walkToTheDoor' }),
  ).toBeVisible();
  await expect(undoButton(page)).toHaveText('Undo: Add procedure walkToTheDoor');
  await undoButton(page).click();
  await expect(tab).toBeHidden();
  await expect(page.getByRole('tab', { name: 'When the scene starts' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

test('a procedure gets an input in New, shown on its block and its calls, with an Inputs menu (7.14)', async ({
  page,
}) => {
  await openCode(page);
  await page.getByRole('button', { name: 'New in scene 1' }).press('Enter');
  await page.getByRole('menuitem', { name: 'Action (procedure)…' }).click();
  const dialog = page.getByRole('dialog', { name: 'New procedure' });
  await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('waddle');
  await dialog.getByRole('button', { name: 'Add an input (parameter)…' }).click();
  await dialog.getByRole('textbox', { name: 'Name of input 1' }).fill('steps');
  await dialog
    .getByRole('radiogroup', { name: 'What input 1 holds' })
    .getByRole('radio', { name: 'A whole number' })
    .click({ force: true });
  const { violations } = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('tab', { name: 'waddle' })).toHaveAttribute('aria-selected', 'true');
  await expect(undoButton(page)).toHaveText('Undo: Add procedure waddle with steps');
  // The method's own block names its input; a call from the palette has a slot for it.
  await expect(page.locator('.pr-workspace[data-ready]')).toBeVisible();
  await expect(
    page.locator('.pr-workspace').getByText('waddle (steps: whole number)', { exact: true }),
  ).toBeVisible();
  await expect(
    page.locator('.blocklyFlyout .blocklyDraggable').filter({ hasText: 'waddle' }).first(),
  ).toContainText('steps');
  // The Inputs menu lists it, with Rename and Remove.
  await page.getByRole('button', { name: 'Inputs of waddle' }).press('Enter');
  const steps = page.getByRole('group', { name: 'steps: whole number' });
  await expect(steps.getByRole('menuitem', { name: 'Rename input…' })).toBeVisible();
  await expect(steps.getByRole('menuitem', { name: 'Remove input…' })).toBeVisible();
  await page.keyboard.press('Escape');
  await undoButton(page).click();
  await expect(page.getByRole('tab', { name: 'waddle' })).toBeHidden();
});

test('the penguin learns a move from New, with a tab of its own, and the scene can call it (7.14)', async ({
  page,
}) => {
  await openCode(page);
  const blocksFor = async (name: string) => {
    await page.getByRole('button', { name: /Blocks for/ }).click();
    await page.locator('.sb-popover').getByRole('option', { name, exact: true }).click();
  };
  await blocksFor('penguin');
  await page.getByRole('button', { name: 'New in scene 1' }).press('Enter');
  await page.getByRole('menuitem', { name: 'Move for penguin…' }).click();
  const dialog = page.getByRole('dialog', { name: 'New move for penguin' });
  await expect(dialog).toContainText('Every penguin in every scene can use it.');
  await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('waddle');
  const { violations } = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(dialog).toBeHidden();
  const tab = page.getByRole('tab', { name: 'penguin: waddle' });
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  await expect(undoButton(page)).toHaveText('Undo: Add move waddle for penguin');
  // Its own blocks are the penguin's, for "this penguin" only.
  await expect(page.locator('.pr-workspace[data-ready]')).toBeVisible();
  await expect(page.getByRole('button', { name: /Blocks for/ })).toContainText('this penguin');
  await expect(page.locator('.blocklyFlyout .blocklyDraggable').first()).toBeVisible();
  // Back in the scene's script, with the penguin chosen, "your own" offers it.
  await page.getByRole('tab', { name: 'When the scene starts' }).click();
  await expect(page.locator('.pr-workspace[data-ready]')).toBeVisible();
  await blocksFor('penguin');
  await expect(
    page.locator('.blocklyFlyout .blocklyDraggable').filter({ hasText: 'waddle' }).first(),
  ).toBeVisible();
  await undoButton(page).click();
  await expect(tab).toBeHidden();
});

test('Ctrl+Z changes nothing behind a dialog, and undoes again once it closes', async ({
  page,
}) => {
  await openCode(page);
  await page.getByRole('button', { name: 'Add a marker here' }).click();
  // Added, it's chosen, and its card unfolds to show it.
  const marker = page.locator('[role="option"]').filter({ hasText: 'marker1' });
  await expect(marker).toHaveCount(1);
  await page.getByRole('button', { name: 'New in scene 1' }).press('Enter');
  await page.getByRole('menuitem', { name: 'Action (procedure)…' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Close' }).focus();
  await page.keyboard.press('Control+z');
  await expect(marker).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.keyboard.press('Control+z');
  await expect(marker).toHaveCount(0);
});

test('a marker is put on the ground and named, and the penguin turns to face it (7.21)', async ({
  page,
}) => {
  // 23 to 26 s on GitHub, most of it two accessibility checks and a rehearsal: a slower machine
  // passed the usual 30 s.
  test.setTimeout(90_000);
  await openCode(page);
  await page.getByRole('button', { name: 'Add a marker here' }).click();
  const fields = page.getByRole('group', { name: 'Where marker1 is' });
  await fields.getByRole('button', { name: 'Put on the ground' }).click();
  await expect(fields.getByRole('textbox', { name: 'y (m)' })).toHaveValue('0');
  await fields.getByRole('button', { name: 'Put on the ground' }).click();
  await expect(fields.getByRole('status')).toHaveText('marker1 is already on the ground.');
  await expect(fields.getByRole('status')).toBeInViewport();
  await fields.getByRole('button', { name: 'Rename' }).click();
  const box = page.getByRole('textbox', { name: 'Name for this marker' });
  await expect(box).toBeFocused();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  // The old name is selected, so typing takes its place.
  await page.keyboard.type('by the door');
  await page.keyboard.press('Enter');
  await expect(page.locator('p[data-live-announcer]')).toHaveText(
    'marker1 is now called byTheDoor.',
  );
  await expect(
    page.getByRole('group', { name: 'Where byTheDoor is' }).getByRole('button', { name: 'Rename' }),
  ).toBeFocused();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  // Nothing is done by a marker, so it isn't in Blocks for.
  await page.getByRole('button', { name: /Blocks for/ }).click();
  const whose = page.locator('.sb-popover').getByRole('option');
  await expect(whose.filter({ hasText: 'fox' })).toHaveCount(1);
  await expect(whose.filter({ hasText: 'byTheDoor' })).toHaveCount(0);
  await whose.filter({ hasText: 'penguin' }).click();

  // A block goes to it by its name.
  const turn = flyoutBlock(page, 'turnToFace');
  await flyoutScrolledTo(page, turn);
  await blocksDragBelow(page, turn, block(page, main.body.at(-1)!.id));
  await page.getByRole('menuitem', { name: 'byTheDoor', exact: true }).click();
  await expect(undoButton(page)).toHaveText(/turn to face byTheDoor/);

  // It can't be removed while the block faces it.
  await page.getByRole('button', { name: 'Remove byTheDoor from the scene' }).click();
  await expect(page.getByText('byTheDoor stays: one block in the code uses it.')).toBeVisible();

  // It plays. Rehearse to here leaves the block marked. A whole rehearsal marks it for a moment,
  // which a machine that froze for the 3 s scene never saw (27 Dec 2026). By its id, as a block's
  // text has every block below it too.
  const view = page.getByRole('region', { name: 'Scene view' });
  const turned = page.locator(
    '.pr-workspace .blocklyBlockCanvas:not(.blocklyFlyout *) .ss_story_turnToFace',
  );
  await turned.click({ position: { x: 8, y: 8 } });
  await view.getByRole('button', { name: 'Rehearse to here' }).click();
  await expect(view.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  const marked = page.locator('.pr-workspace .ss-highlight-rehearse');
  await expect(marked).toHaveCount(1);
  await expect(marked).toHaveAttribute('data-id', (await turned.getAttribute('data-id'))!);
  await view.getByRole('button', { name: 'Stop' }).click();
  await expect(view.getByRole('button', { name: 'Rehearse', exact: true })).toBeVisible();
});

test('the Code editor is as tall as what it holds, however short the window', async ({ page }) => {
  await openCode(page);
  const code = async () =>
    page.locator('.pr-code').evaluate((el) => ({
      height: el.getBoundingClientRect().height,
      holds: el.scrollHeight,
      workspace: el.querySelector('.pr-workspace-frame')!.getBoundingClientRect().height,
    }));
  await page.setViewportSize({ width: 1180, height: 820 });
  await expect
    .poll(async () => {
      const { height, holds } = await code();
      return holds - height;
    })
    .toBeLessThan(2);
  // A taller window, then a short one again: the workspace gives back any room it took.
  const short = (await code()).workspace;
  await page.setViewportSize({ width: 1180, height: 1500 });
  await page.waitForTimeout(500);
  await page.setViewportSize({ width: 1180, height: 820 });
  await expect.poll(async () => (await code()).workspace).toBeLessThan(short + 2);
});

test('a block’s menu and keys switch it off, add a detail and duplicate, each one step', async ({
  page,
}) => {
  await openCode(page);
  const id = main.body[0]!.id;
  const said = page.locator('.pr > p[aria-live="polite"]');
  await block(page, id).click({ button: 'right', position: { x: 8, y: 8 } });
  const menu = page.locator('.blocklyContextMenu');
  await expect(menu).toBeVisible();
  // Ours, in place of Blockly's own.
  await expect(menu).toContainText('Switch off');
  await expect(menu).toContainText('Add detail: how long');
  await expect(menu).toContainText('Duplicate');
  for (const blockly of ['Comment', 'Collapse', 'Inline', 'Help', 'Disable'])
    await expect(menu).not.toContainText(blockly);
  const { violations } = await new AxeBuilder({ page }).include('.blocklyWidgetDiv').analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await menu.getByText('Switch off', { exact: true }).click();
  await expect(block(page, id)).toHaveClass(/blocklyDisabledPattern/);
  await expect(undoButton(page)).toHaveText(/^Undo: Switch off /);
  await expect(said).toHaveText(/^Switch off /);
  // Ctrl+/ on the block in focus switches it on again, as in Tiles.
  await expect.poll(() => focusedBlock(page)).toBe(id);
  await page.keyboard.press('Control+/');
  await expect(block(page, id)).not.toHaveClass(/blocklyDisabledPattern/);
  await expect(undoButton(page)).toHaveText(/^Undo: Switch on /);
  // Ctrl+D duplicates it just after itself, in the method (not loose, as Blockly's D would).
  const says = page.locator('.pr-workspace .ss_story_say');
  const before = await says.count();
  await expect.poll(() => focusedBlock(page)).toBe(id);
  await page.keyboard.press('Control+d');
  await expect(says).toHaveCount(before + 1);
  await expect(undoButton(page)).toHaveText(/^Undo: Make /);
  await undoButton(page).click();
  await expect(says).toHaveCount(before);

  // Ctrl+V before anything is copied says so; Ctrl+C then Ctrl+V pastes a copy just after it,
  // with an id of its own, as one undo step (spec 14, 3d; the owner, 21 Nov), as in Tiles.
  await block(page, id).click({ position: { x: 8, y: 8 } });
  await expect.poll(() => focusedBlock(page)).toBe(id);
  await page.keyboard.press('Control+v');
  await expect(said).toHaveText('Copy a block first, then paste it.');
  await expect(says).toHaveCount(before);
  await page.keyboard.press('Control+c');
  await expect(said).toHaveText(/^Copied /);
  await page.keyboard.press('Control+v');
  await expect(says).toHaveCount(before + 1);
  await expect(says.nth(1)).not.toHaveAttribute('data-id', id);
  await expect(undoButton(page)).toHaveText(/^Undo: Make /);
  // Blockly's own Ctrl+X, which would take the block out of the program, does nothing here.
  await page.keyboard.press('Control+x');
  await expect(says).toHaveCount(before + 1);
  await undoButton(page).click();
  await expect(says).toHaveCount(before);

  // Add detail asks for the value through the cascade, then it's in the block.
  await block(page, id).click({ button: 'right', position: { x: 8, y: 8 } });
  await page.locator('.blocklyContextMenu').getByText('Add detail: how long').click();
  const cascade = page.getByRole('menu', { name: 'how long' });
  await expect(cascade).toBeVisible();
  await cascade.getByRole('menuitemradio', { name: '2', exact: true }).click();
  await expect(block(page, id)).toContainText('how long');
  await expect(undoButton(page)).toHaveText(/^Undo: Add how long to /);
  await undoButton(page).click();
  await expect(block(page, id)).not.toContainText('how long');
});

test('“add detail ▾” at the end of a row adds a detail, by pointer and by keyboard', async ({
  page,
}) => {
  await openCode(page);
  const id = main.body[0]!.id;
  const button = block(page, id).getByRole('button', { name: 'add detail' });
  await expect(button).toBeVisible();
  // By pointer: Tiles' detail menu, then the cascade for its value, as one step.
  await button.click();
  await page
    .getByRole('menu', { name: 'add detail' })
    .getByRole('menuitem', { name: 'how long' })
    .click();
  await page
    .getByRole('menu', { name: 'how long' })
    .getByRole('menuitemradio', { name: '2', exact: true })
    .click();
  await expect(block(page, id)).toContainText('how long');
  await expect(undoButton(page)).toHaveText(/^Undo: Add how long to /);
  // By keyboard: along the row to it, then Enter; Escape adds nothing.
  await block(page, id).click({ position: { x: 20, y: 20 } });
  await expect
    .poll(async () => {
      await page.keyboard.press('ArrowRight');
      return button.evaluate((b) => b === document.activeElement);
    })
    .toBe(true);
  await page.keyboard.press('Enter');
  const menu = page.getByRole('menu', { name: 'add detail' });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'how long' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(undoButton(page)).toHaveText(/^Undo: Add how long to /);
});

test('a detail can be maths: "??? + ???" asks for both sides, as one step (7.18)', async ({
  page,
}) => {
  await openCode(page);
  const id = main.body[0]!.id;
  await block(page, id).getByRole('button', { name: 'add detail' }).click();
  await page
    .getByRole('menu', { name: 'add detail' })
    .getByRole('menuitem', { name: 'how long' })
    .click();
  // The value menu offers the maths, as Tiles' does; each side is asked for in turn.
  await page
    .getByRole('menu', { name: 'how long' })
    .getByRole('menuitem', { name: 'maths' })
    .click();
  await page
    .getByRole('menu', { name: 'maths' })
    .getByRole('menuitem', { name: '??? + ???' })
    .click();
  await page.getByRole('menu', { name: 'first value' }).getByText('2', { exact: true }).click();
  await page.getByRole('menu', { name: 'second value' }).getByText('1', { exact: true }).click();
  await expect(block(page, id)).toContainText('how long');
  await expect(block(page, id)).toContainText('+');
  await expect(undoButton(page)).toHaveText(/^Undo: Add how long to /);
  await undoButton(page).click();
  await expect(block(page, id)).not.toContainText('how long');
});

test('the Blocks editor by keyboard alone: add, answer, move and delete, each said (7.5)', async ({
  page,
}) => {
  await openCode(page);
  const said = page.locator('.pr > p[aria-live="polite"]');
  const where = () =>
    page.evaluate(() => document.activeElement?.closest('[data-id]')?.getAttribute('data-id'));
  const says = page.locator('.pr-workspace .ss_story_say');
  // Blockly's move, by keyboard: it says how, and an insertion marker shows each place.
  const hint = page.getByText('Use the arrow keys to move').first();
  const marker = page.locator('.pr-workspace .blocklyInsertionMarker');
  // Tab from New to the palette; down to "wait", Enter picks it up (Blockly's move), a down
  // arrow puts it at the method's first place, Enter puts it there; then the cascade asks.
  const toWait = async () => {
    await page.getByRole('button', { name: 'New in scene 1' }).focus();
    await page.keyboard.press('Tab');
    await expect
      .poll(async () => {
        await page.keyboard.press('ArrowDown');
        return page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '');
      })
      .toMatch(/^this, wait/);
    await page.keyboard.press('Enter');
    await expect(hint).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await expect(marker.first()).toBeAttached();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menu')).toBeVisible();
  };
  // Escape asks no more and adds nothing, and focus stays in the method.
  await toWait();
  await page.keyboard.press('Escape');
  await expect(undoButton(page)).toHaveText('Undo');
  await expect.poll(where).toBe(main.id);
  // Answered, it's one step, said, with focus on the new block.
  await toWait();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(undoButton(page)).toHaveText(/^Undo: Make the scene wait /);
  await expect(said).toHaveText(/^Make the scene wait /);
  // Focus is in the new block.
  const wait = page.locator('.pr-workspace .ss_story_delay:not(.blocklyFlyout .ss_story_delay)');
  const inWait = () => page.evaluate(() => !!document.activeElement?.closest('.ss_story_delay'));
  await expect.poll(inWait).toBe(true);
  // Alt+↑ or Alt+↓ moves it one place past the say, as in Tiles: one step, said, focus kept.
  const above = async () => (await wait.boundingBox())!.y < (await says.first().boundingBox())!.y;
  const wasAbove = await above();
  await page.keyboard.press(wasAbove ? 'Alt+ArrowDown' : 'Alt+ArrowUp');
  await expect(undoButton(page)).toHaveText(/^Undo: Move the scene wait /);
  await expect(said).toHaveText(/^Move the scene wait /);
  await expect.poll(above).toBe(!wasAbove);
  await expect.poll(inWait).toBe(true);
  // At the end of the list, a move that can't go says why, and changes nothing.
  await page.keyboard.press(wasAbove ? 'Alt+ArrowDown' : 'Alt+ArrowUp');
  await expect(said).toHaveText(
    wasAbove ? 'It’s already at the bottom.' : 'It’s already at the top.',
  );
  await expect(undoButton(page)).toHaveText(/^Undo: Move the scene wait /);
  // Blockly's own move works too (M, an arrow, Enter, at a person's pace). Wherever the arrow
  // takes it, a place in the method or outside it, where it goes back with the reason said,
  // focus stays on the block.
  const moving = page.locator('.pr-workspace .blocklyDragging');
  await blocklyKey(page, 'm');
  await expect(moving.first()).toBeAttached();
  await blocklyKey(page, wasAbove ? 'ArrowUp' : 'ArrowDown');
  await blocklyKey(page, 'Enter');
  await expect(moving).toHaveCount(0);
  // The words of what has focus, not only yes or no, so a failure says where it went.
  await expect.poll(() => focusedOn(page)).toContain('ss_story_delay');
  // Delete takes it out: one step, said.
  await expect.poll(where).toBe(await wait.getAttribute('data-id'));
  await page.keyboard.press('Delete');
  await expect(undoButton(page)).toHaveText(/^Undo: Delete the scene wait /);
  await expect(said).toHaveText(/^Delete the scene wait /);
  await expect(says).toHaveCount(1);
});

test('a block keeps the focus when Enter puts it down before the next frame', async ({ page }) => {
  // Blockly shows where a moving block will join, and a frame later puts that mark on top of the
  // others there. Put down by then, the block is moved in the page with them, which takes its
  // focus: on a slow device, or for someone quick. Here the frames wait until after Enter.
  await page.addInitScript(() => {
    const w = window as unknown as { holdFrames: boolean; letFramesGo: () => void };
    const next = window.requestAnimationFrame.bind(window);
    let held: FrameRequestCallback[] = [];
    w.holdFrames = false;
    window.requestAnimationFrame = (f) => (w.holdFrames ? held.push(f) : next(f));
    w.letFramesGo = () => {
      w.holdFrames = false;
      const all = held;
      held = [];
      next((t) => all.forEach((f) => f(t)));
    };
  });
  const hold = () =>
    page.evaluate(() => void ((window as unknown as { holdFrames: boolean }).holdFrames = true));
  const letGo = () =>
    page.evaluate(() => (window as unknown as { letFramesGo: () => void }).letFramesGo());
  await openCode(page);
  // A copy of the say under it, so there's a block to move past. Pasted, it has the focus.
  const say = main.body[0]!.id;
  await blocksFocusBlock(page, say);
  await page.keyboard.press('ControlOrMeta+c');
  await page.keyboard.press('ControlOrMeta+v');
  await expect(page.locator('.pr-workspace .ss_story_say')).toHaveCount(2);
  await expect.poll(() => focusedOn(page)).toContain('ss_story_say');
  await expect.poll(() => focusedOn(page)).not.toContain(say);
  const id = (await focusedOn(page)).split(' | ').at(-1)!;
  for (const arrow of ['ArrowUp', 'ArrowDown', 'ArrowUp']) {
    await blocklyKey(page, 'm');
    await expect(page.locator('.pr-workspace .blocklyDragging').first()).toBeAttached();
    await hold();
    await page.keyboard.press(arrow);
    await page.keyboard.press('Enter');
    await letGo();
    // Past the frame, and what Blockly and the editor do on timers after it.
    await page.waitForTimeout(500);
    expect(await focusedOn(page), arrow).toContain(id);
  }
});

test('axe finds no serious issues with the Code editor open', async ({ page }) => {
  await openCode(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const serious = violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
  expect(serious).toEqual([]);
});

test('a scene variable is added from New and kept in its own menu (7.18)', async ({ page }) => {
  await openCode(page);
  await page.getByRole('button', { name: 'New in scene 1' }).click();
  await page.getByRole('menuitem', { name: 'Scene variable…' }).click();
  const dialog = page.getByRole('dialog', { name: 'New scene variable' });
  await dialog.getByRole('textbox', { name: 'Name' }).fill('guesses');
  await dialog
    .getByRole('radiogroup', { name: 'What it holds' })
    .getByText('A whole number')
    .click();
  await expect(dialog.getByRole('textbox', { name: 'What it starts as' })).toHaveValue('0');
  const axe = async (include: string) =>
    (
      await new AxeBuilder({ page })
        .include(include)
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze()
    ).violations.map((v) => `${v.id}: ${v.help}`);
  expect(await axe('.ss-dialog')).toEqual([]);
  await dialog.getByRole('button', { name: 'Add' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole('toolbar', { name: 'Undo and redo' }).getByRole('button', { name: /^Undo/ }),
  ).toContainText('Add scene variable guesses');
  await page.getByRole('button', { name: 'Scene variables in scene 1' }).click();
  await expect(
    page.getByRole('group', { name: 'guesses: whole number, starts as 0' }),
  ).toBeVisible();
  expect(await axe('.pr-new-popover')).toEqual([]);
  await page.keyboard.press('Escape');
});

test('Rehearse plays the scene on the scene view, highlights the blocks running, and stops', async ({
  page,
}) => {
  await openCode(page);
  const view = page.getByRole('region', { name: 'Scene view' });
  await expect(view.locator('canvas')).toBeVisible();
  const rehearse = view.getByRole('button', { name: 'Rehearse', exact: true });
  await expect(rehearse).toBeEnabled();
  await rehearse.click();
  await expect(view.getByRole('button', { name: 'Stop' })).toBeVisible();
  // A block running is marked in the Blocks editor (14-editors 3i.10), and the caption names who
  // says it, as the film's do: Pip's script line (spec 06 section 4.4). The stage can take a while
  // to start the run under software drawing on a busy machine (only Stop shows meanwhile), and the
  // say lasts about half a second, so it's looked for on every frame, not by a slowing poll.
  const said = await page.waitForFunction(
    () => {
      const running = document.querySelector('.ss-highlight-rehearse > .blocklyPath');
      const caption = document.querySelector('.pr-caption')?.textContent;
      return running && caption && [caption, getComputedStyle(running).strokeWidth];
    },
    null,
    { polling: 'raf', timeout: 30_000 },
  );
  // Outlined for the eye too, not only by its class: the block's own outline once outranked it.
  expect(await said.jsonValue()).toEqual(['PIP: Oh no, the ice is moving!', '4px']);
  // The frame the run reached is Rehearsed on the strip (07-ux 2.3, 7.1).
  const strip = page.getByRole('listbox', { name: 'Frames' });
  await expect(strip.getByRole('option').first()).toContainText('Rehearsed', { timeout: 10_000 });
  await view.getByRole('button', { name: 'Stop' }).click();
  await expect(rehearse).toBeVisible();
  await expect(page.locator('.ss-highlight-rehearse')).toHaveCount(0);
  expect(
    (await new AxeBuilder({ page }).include('.pr-scene').analyze()).violations.map((v) => v.id),
  ).toEqual([]);
});

test('with Show as text, Rehearse keeps the scene view in sight: only the text scrolls', async ({
  page,
}) => {
  // The owner's report (9 Dec): the page jumped down to the code as Rehearse played, as the text
  // view brought each running line into view. An iPad-sized window, where the code is below.
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto('/?example');
  await page.getByRole('tab', { name: /Production stage/ }).click();
  await expect(page.locator('.pr-workspace[data-ready]')).toBeVisible();
  // Frame 1.1 links the penguin's line: unlinked, nothing is marked until Rehearse runs it.
  const linked = example.frames[0]!.links![0]!;
  await page.locator('.pr-workspace').scrollIntoViewIfNeeded();
  await block(page, linked).click({ position: { x: 8, y: 8 } });
  await page.getByRole('button', { name: 'Unlink from frame 1.1' }).click();
  await page.getByText('Show as text', { exact: true }).click();
  const text = page.locator('.tv');
  await expect(text).toBeVisible();
  await expect(text.locator('.tv-hl-link')).toHaveCount(0);
  // The learner scrolls back up to watch.
  const main = page.locator('.pr-main');
  await main.evaluate((m) => (m.scrollTop = 0));
  const view = page.getByRole('region', { name: 'Scene view' });
  await view.getByRole('button', { name: 'Rehearse', exact: true }).click();
  // The running line is marked in the text, which happens only for a moment: looked for on every frame.
  await page.waitForFunction(() => document.querySelector('.tv .tv-hl-rehearse'), null, {
    polling: 'raf',
    timeout: 30_000,
  });
  await expect(view.getByRole('button', { name: 'Restart' })).toBeVisible();
  expect(await main.evaluate((m) => m.scrollTop)).toBe(0);
  await expect(view.locator('canvas')).toBeInViewport({ ratio: 1 });
});

// The controls took another line as the scene started, and one fewer as it ended, so the picture
// went down by 58 px and then up by 93 under the eyes of whoever was watching it (27 Dec 2026).
test('nothing on the page moves as a scene is rehearsed (07-ux 7.4)', async ({ page }) => {
  test.setTimeout(90_000);
  await openCode(page);
  const view = page.getByRole('region', { name: 'Scene view' });
  const press = (name: string) => view.getByRole('button', { name, exact: true }).click();
  const shows = (name: string) =>
    expect(view.getByRole('button', { name, exact: true })).toBeVisible({ timeout: 15_000 });
  // From the scene view's own top, as a press can scroll the page.
  const places = () =>
    page.evaluate(() => {
      const top = (selector: string) =>
        document.querySelector(selector)!.getBoundingClientRect().top;
      return ['.pr-scene-view', '.pr-scene-tools', '.pr-code'].map((selector) =>
        Math.round(top(selector) - top('.pr-scene')),
      );
    });
  await expect(view.getByRole('button', { name: 'Rehearse to here' })).toBeEnabled();
  // At a small laptop's height the cards beside the picture are what the code starts below.
  for (const [width, height] of [
    [1366, 768],
    [1024, 900],
    [1180, 900],
    [1366, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    await shows('Rehearse');
    const before = await places();
    const still = (when: string) =>
      expect.poll(places, `${when} at ${width} × ${height}`).toEqual(before);
    await press('Rehearse');
    await shows('Pause');
    await still('playing');
    // Ended: Restart and Stop, and no Pause.
    await expect(view.getByRole('button', { name: 'Pause' })).toHaveCount(0, { timeout: 15_000 });
    await still('ended');
    await press('Stop');
    await shows('Rehearse');
    await still('stopped');
  }
});

// Blockly lets go of the chosen block as focus leaves it for the button, so this said "Choose a
// block in the code first" to anyone who had (27 Dec 2026).
for (const how of ['mouse', 'keyboard'] as const)
  test(`Rehearse to here stops at the block chosen in Blocks, by ${how} (07-ux 7.4)`, async ({
    page,
  }) => {
    await openCode(page);
    const view = page.getByRole('region', { name: 'Scene view' });
    const toHere = view.getByRole('button', { name: 'Rehearse to here' });
    await expect(toHere).toBeEnabled();
    const chosen = main.body[0]!.id;
    await block(page, chosen).click({ position: { x: 8, y: 8 } });
    if (how === 'mouse') await toHere.click();
    else await toHere.press('Enter');
    await expect(view.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
    await expect(view.getByText(/^Choose a block in the code first/)).toHaveCount(0);
    const marked = page.locator('.pr-workspace .ss-highlight-rehearse');
    await expect(marked).toHaveCount(1);
    await expect(marked).toHaveAttribute('data-id', chosen);
    await view.getByRole('button', { name: 'Stop' }).click();

    // Nothing is chosen once the empty part of the code is pressed.
    const empty = page.locator('.pr-workspace .blocklyMainBackground');
    const { width } = (await empty.boundingBox())!;
    await empty.click({ position: { x: width - 40, y: 40 } });
    await toHere.click();
    await expect(view.getByText(/^Choose a block in the code first/)).toBeVisible();
  });

test('Rehearse to here stops at the statement chosen in Tiles (07-ux 7.4)', async ({ page }) => {
  await openCode(page);
  await page.locator('.pr-editor-switch .ss-segment', { hasText: 'Tiles' }).click();
  await page.getByRole('button', { name: 'Show me Tiles' }).click();
  await page.locator('.pr-tiles [data-statement]').first().focus();
  const view = page.getByRole('region', { name: 'Scene view' });
  await view.getByRole('button', { name: 'Rehearse to here' }).click();
  await expect(view.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await expect(page.locator('.pr-tiles .tl-hl-rehearse')).toHaveCount(1);
});

test('Rehearse pauses, plays on at half speed and starts again (07-ux 7.4)', async ({ page }) => {
  await openCode(page);
  const view = page.getByRole('region', { name: 'Scene view' });
  await expect(view.locator('canvas')).toBeVisible();
  // The example scene is short: on a busy machine it can end before Pause is pressed, so start
  // it again until Pause is caught while it plays.
  const pause = view.getByRole('button', { name: 'Pause' });
  await expect(async () => {
    if (!(await pause.isVisible()))
      await view.getByRole('button', { name: /^(Rehearse|Restart)$/ }).click();
    await pause.click({ timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
  const play = view.getByRole('button', { name: 'Play' });
  await expect(play).toBeVisible();
  // Half speed while paused, so the short example scene is still running for what follows.
  const speed = view.getByRole('radiogroup', { name: 'Speed' });
  await speed.getByText('Half').click();
  await expect(speed.getByRole('radio', { name: 'Half' })).toBeChecked();
  await play.click();
  await expect(view.getByRole('button', { name: 'Pause' })).toBeVisible();
  // Restart starts again from the set-up, playing.
  await view.getByRole('button', { name: 'Restart' }).click();
  await expect(view.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect(page.locator('.ss-highlight-rehearse').first()).toBeAttached({ timeout: 10_000 });
  await view.getByRole('button', { name: 'Stop' }).click();
  await expect(view.getByRole('button', { name: 'Rehearse', exact: true })).toBeVisible();
});

test('Check this frame plays the scene on a hidden stage and lists what it found', async ({
  page,
}) => {
  await openCode(page);
  const card = page.getByRole('region', { name: /^Automatic check: frame 1\.1/ });
  // Rolled up at first (the owner's ask of 25 Dec): Check this frame stays, and unfolds the card.
  await expect(card.getByRole('button')).toHaveText([/Check this frame/, 'Unfold']);
  await expect(page.getByRole('listbox', { name: 'Objects in this scene' })).toHaveCount(0);
  await card.getByRole('button', { name: 'Check this frame' }).click();
  await expect(card.getByRole('button', { name: 'Check this scene' })).toBeVisible();
  await expect(card.getByRole('listitem').first()).toBeVisible({ timeout: 30_000 });
  await expect(card.getByText(/^Not checked yet/)).toHaveCount(0);
  // The strip shows the check's status for frame 1.1.
  const first = page.getByRole('listbox', { name: 'Frames' }).getByRole('option').first();
  await expect(first).toContainText(/Checked|Look at/);
  expect(
    (await new AxeBuilder({ page }).include('.pr-check').analyze()).violations.map((v) => v.id),
  ).toEqual([]);
});

test('the view moves by its buttons: Look around’s own, and the scene’s camera as undo steps', async ({
  page,
}) => {
  // 07-ux 7.2 (the owner, 24 Nov and 29 Dec 2026): slide, circle round, tilt and zoom, as arrows
  // over the foot of the picture.
  await openCode(page);
  const pad = page.getByRole('toolbar', { name: 'Move the view' });
  await expect(pad.getByRole('button')).toHaveCount(10);
  const { violations } = await new AxeBuilder({ page }).include('.pr-view-pad').analyze();
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

  // Camera view: a click is one undo step, named for it.
  await pad.getByRole('button', { name: 'Zoom in' }).click();
  await expect(undoButton(page)).toHaveText('Undo: Zoom the camera in');
  // A hold is one step too, however many times it repeats.
  const circle = pad.getByRole('button', { name: 'Circle round to the left' });
  const at = (await circle.boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1200);
  await page.mouse.up();
  await expect(undoButton(page)).toHaveText('Undo: Circle the camera round to the left');
  await undoButton(page).click();
  await expect(undoButton(page)).toHaveText('Undo: Zoom the camera in');

  // Look around: the buttons move its view, and nothing is written.
  await page.getByRole('radiogroup', { name: 'View' }).getByText('Look around').click();
  for (const name of ['Slide left', 'Rise and look down', 'Zoom out'])
    await pad.getByRole('button', { name }).click();
  await expect(undoButton(page)).toHaveText('Undo: Zoom the camera in');

  // On the picture, each 44 px or more to press, right to a quarter's corner.
  const picture = (await page.locator('.pr-canvas').boundingBox())!;
  for (const button of await pad.getByRole('button').all()) {
    const it = (await button.boundingBox())!;
    expect(Math.min(it.width, it.height)).toBeGreaterThanOrEqual(44);
    expect(it.y).toBeGreaterThan(picture.y);
    expect(it.y + it.height).toBeLessThanOrEqual(picture.y + picture.height + 1);
  }
  const up = (await pad.getByRole('button', { name: 'Slide up' }).boundingBox())!;
  const under = await page.evaluate(
    ([x, y]) => document.elementFromPoint(x!, y!)?.closest('button')?.ariaLabel,
    [up.x + 8, up.y + 3],
  );
  expect(under).toBe('Slide up');

  // The film has the whole picture while it plays.
  await page.getByRole('button', { name: 'Rehearse', exact: true }).click();
  await expect(pad).toBeHidden();
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(pad).toBeVisible();
});

test('the Shadows switch takes the scene’s shadows off the view, one undo step each way', async ({
  page,
}) => {
  // Spec 21 section 3 (WP26.3): on unless turned off, and the view shows it at once.
  await openCode(page);
  await expect(page.getByText(/^In this shot: /)).toBeVisible();
  const shadows = page.getByRole('switch', { name: 'Shadows in this scene' });
  const view = page.locator('.pr-canvas');
  await expect(shadows).toBeChecked();
  const { violations } = await new AxeBuilder({ page }).include('.pr-scene-settings').analyze();
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

  const withShadows = await view.screenshot();
  await shadows.focus();
  await page.keyboard.press('Space');
  await expect(shadows).not.toBeChecked();
  await expect(undoButton(page)).toHaveText('Undo: Turn shadows off in scene 1');
  await expect.poll(async () => (await view.screenshot()).equals(withShadows)).toBe(false);
  await undoButton(page).click();
  await expect(shadows).toBeChecked();
});

test('an arrow key listener’s keys are chosen one at a time, added with “or ▾” and taken out', async ({
  page,
}) => {
  // The owner's choice of 24 Nov 2026, as Tiles has it (spec 14, 2.3 item 5).
  await openCode(page);
  await page.getByRole('button', { name: 'New in scene 1' }).press('Enter');
  // Keys are for interactive films (10.12).
  await page.getByRole('menuitem', { name: 'Make this film interactive' }).click();
  await page.getByRole('menuitem', { name: 'when an arrow key is pressed' }).click();
  await expect(page.locator('.pr-workspace[data-ready]')).toBeVisible();
  // The listener's own block, which Blockly names "Begin stack, …".
  const header = () => page.getByRole('figure', { name: /^Begin stack, when/ });

  // The listener's own menu: which keys, then the key itself, making a list of one.
  const box = (await header().boundingBox())!;
  await page.mouse.click(box.x + 40, box.y + 12, { button: 'right' });
  await page.getByRole('menuitem', { name: /which keys/ }).click();
  let menu = page.getByRole('menu').last();
  await expect(menu.getByRole('menuitem', { name: 'A new, empty list' })).toHaveCount(0);
  await menu.getByRole('menuitem', { name: 'up arrow' }).click();
  await expect(header()).toHaveAccessibleName(/^Begin stack, when, up arrow, .*is pressed/);
  await expect(page.getByRole('tab', { name: 'when up arrow is pressed' })).toBeVisible();

  // "or ▾" adds another, offering only the arrow keys not chosen yet.
  await page.getByRole('button', { name: 'or, add another to which keys' }).click();
  menu = page.getByRole('menu').last();
  await expect(menu.getByRole('menuitem', { name: 'up arrow' })).toHaveCount(0);
  await menu.getByRole('menuitem', { name: 'left arrow' }).click();
  await expect(undoButton(page)).toHaveText(/^Undo: Add left arrow to /);
  await expect(
    page.getByRole('tab', { name: 'when up arrow or left arrow is pressed' }),
  ).toBeVisible();
  // A key's words are in the chip's words colour, not zelos's white on our white chip.
  const colours = await page
    .locator('.pr-workspace .blocklyBlockCanvas [class*="ss_enum_Key"]')
    .first()
    .evaluate((chip) => ({
      words: getComputedStyle(chip.querySelector('.blocklyDropdownText')!).fill,
      chip: getComputedStyle(chip.querySelector(':scope > .blocklyPath')!).fill,
    }));
  expect(colours.words).not.toBe(colours.chip);

  // Each key's menu takes it out; the last one takes "which keys" out with it.
  const chip = (words: string) =>
    page.locator('.pr-workspace .blocklyBlockCanvas .blocklyDraggable', { hasText: words }).last();
  for (const key of ['up arrow', 'left arrow']) {
    const at = (await chip(key).boundingBox())!;
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2, { button: 'right' });
    await page.getByRole('menuitem', { name: `Take ${key} out` }).click();
    await expect(undoButton(page)).toHaveText(new RegExp(`^Undo: Take ${key} out of `));
  }
  await expect(page.getByRole('tab', { name: 'when an arrow key is pressed' })).toBeVisible();
  await expect(header()).toHaveAccessibleName(/^Begin stack, when an arrow key is pressed,/);
  // Focus goes to the listener, not lost with the list (S6's review).
  await expect.poll(() => focusedBlock(page)).toBeTruthy();
});

test('what the viewer moves is chosen in Blocks, one after another, with no place for blocks', async ({
  page,
}) => {
  // Spec 23, sections 3 and 6.
  await openCode(page);
  await page.getByRole('button', { name: 'New in scene 1' }).press('Enter');
  await page.getByRole('menuitem', { name: 'Make this film interactive' }).click();
  await page.getByRole('menuitem', { name: /^let the viewer move/ }).click();
  await expect(page.locator('.pr-workspace[data-ready]')).toBeVisible();
  const header = () => page.getByRole('figure', { name: /^Begin stack, let the viewer move/ });
  await expect(header()).toHaveAccessibleName(/let the viewer move, \?\?\?/);
  await page.getByRole('button', { name: 'choose what the viewer moves' }).click();
  await page.getByRole('menuitem', { name: 'penguin' }).click();
  await page.getByRole('button', { name: 'and, add another to what the viewer moves' }).click();
  await expect(page.getByRole('menuitem', { name: 'penguin' })).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'fox' }).click();
  await expect(
    page.getByRole('tab', { name: 'let the viewer move penguin and fox' }),
  ).toBeVisible();
  await expect(header()).toHaveAccessibleName(/let the viewer move, .*penguin, and, .*fox/);

  await undoButton(page).click();
  await expect(page.getByRole('tab', { name: 'let the viewer move penguin' })).toBeVisible();

  // A drop that nothing in the scene can cause says so, until the viewer can move the thing.
  await page.getByRole('button', { name: 'New in scene 1' }).press('Enter');
  await page.getByRole('menuitem', { name: /is dropped on/ }).click();
  await page.getByRole('button', { name: 'choose what the viewer moves' }).click();
  await page.getByRole('menuitem', { name: 'fox' }).click();
  await page.getByRole('button', { name: 'choose what it’s dropped on' }).click();
  await page.getByRole('menuitem', { name: 'penguin' }).click();
  await expect(page.getByRole('tab', { name: 'when fox is dropped on penguin' })).toBeVisible();
  const never = page.getByText('The viewer can’t move fox, so this never runs.');
  await expect(never).toBeVisible();
  await page.getByRole('button', { name: 'or, add another to what the viewer moves' }).click();
  await page.getByRole('menuitem', { name: 'penguin' }).click();
  await expect(never).toHaveCount(0);
});

test('Use on a sky sets it, with its light, and Undo puts the old one back', async ({ page }) => {
  // CI has no Backstage, so this one holds only the Night, as the build ships it: a sky is of the
  // class Scene. Its picture isn't here, so the stage draws the colour it has for it.
  const night = {
    id: 'storystage/Sky/night',
    section: 'backdrops',
    class: 'Scene',
    displayName: 'Night',
    themes: ['night'],
    files: { model: 'models/night.glb', thumbnail: 'thumbs/night.webp' },
    joints: 'prop-only',
    defaultSize: { height: 400 },
    budget: { triangles: 960, textureMaxPx: 2048 },
    licence: 'CC0-1.0',
    credit: 'Night by StoryStage (CC0)',
    source: { url: 'https://storystage.org', retrieved: '2026-12-24' },
    origin: 'shipped',
    sketches: [],
  };
  await page.route(
    (url) => url.pathname.startsWith('/backstage/'),
    (route) =>
      route.request().url().endsWith('/backstage/backstage.json')
        ? route.fulfill({ json: { manifestVersion: '2.5.0', items: [night], sounds: [] } })
        : route.fulfill({ status: 404 }),
  );
  await openCode(page);
  await expect(page.locator('.pr-in-shot')).toHaveText(/^In this shot: /);
  /** The colour near the view's top right corner: sky, and clear of Backstage's panel. */
  const sky = async () => {
    const picture = (await page.locator('.pr-canvas canvas').screenshot()).toString('base64');
    return page.evaluate(async (png) => {
      const image = new Image();
      image.src = `data:image/png;base64,${png}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      const on = canvas.getContext('2d')!;
      on.drawImage(image, 20 - image.width, -20);
      return on.getImageData(0, 0, 1, 1).data.slice(0, 3).join(' ');
    }, picture);
  };
  const before = await sky();

  await page.getByRole('button', { name: 'Backdrops', exact: true }).click();
  await page.getByRole('button', { name: 'Use Night in this scene' }).click();
  await expect(undoButton(page)).toHaveText('Undo: Use Night as the sky');
  // The night's own colour, not only a change: `PICTURE_SKIES` in the stage.
  await expect.poll(sky).toBe('28 38 71');
  await undoButton(page).click();
  await expect.poll(sky).toBe(before);
});

test('rain and snow in the Room backdrop say under the view why they aren’t seen (#1242)', async ({
  page,
}) => {
  // CI has no Backstage, so this one holds only the Room. Its floor's picture doesn't matter here.
  const room = {
    id: 'storystage/Ground/room',
    section: 'backdrops',
    class: 'Ground',
    displayName: 'Room',
    themes: [],
    files: { model: 'models/room.glb', thumbnail: 'thumbs/room.webp' },
    joints: 'prop-only',
    defaultSize: { height: 1 },
    budget: { triangles: 2, textureMaxPx: 16 },
    licence: 'CC0-1.0',
    credit: 'Room by StoryStage (CC0)',
    source: { url: 'https://storystage.org', retrieved: '2026-12-24' },
    origin: 'shipped',
    sketches: [],
  };
  await page.route(
    (url) => url.pathname.startsWith('/backstage/'),
    (route) =>
      route.request().url().endsWith('/backstage/backstage.json')
        ? route.fulfill({ json: { manifestVersion: '2.5.0', items: [room], sounds: [] } })
        : route.fulfill({ status: 404 }),
  );
  await openCode(page);
  const line = page.locator('.pr-in-shot');
  await expect(line).toHaveText(/^In this shot: /);
  const outside = line.getByRole('status');
  const height = (await line.boundingBox())!.height;

  const change = flyoutBlock(page, 'setWeather');
  for (const weather of ['snow', 'rain']) {
    // Each goes straight after the scene's own line, so rain comes before snow.
    await flyoutScrolledTo(page, change);
    const row = (await block(page, main.body.at(-1)!.id)
      .locator(':scope > .blocklyPath')
      .first()
      .boundingBox())!;
    await drag(page, change, { x: row.x + 8, y: row.y + row.height + 6 });
    await page.getByRole('menu').getByRole('menuitem', { name: weather, exact: true }).click();
    await expect(undoButton(page)).toHaveText(new RegExp(`^Undo: .*${weather}`));
  }
  await expect(outside).toHaveText('');

  await page.getByRole('button', { name: 'Backdrops', exact: true }).click();
  await page.getByRole('button', { name: 'Use Room in this scene' }).click();
  await expect(outside).toHaveText('Rain and snow stay outside. You won’t see them in this room.');
  // It fits beside what's in the shot, so nothing below moves.
  expect((await line.boundingBox())!.height).toBe(height);

  // Where it and the names need two lines, as on a tablet, both are kept from the start: the
  // names come only once the stage is ready, and mustn't push the Code switch down (#739).
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.getByRole('tab', { name: 'Storyboard' }).click();
  await page.evaluate(() => {
    const heights = new Set<string>();
    (window as unknown as { heights: Set<string> }).heights = heights;
    const frame = () => {
      const p = document.querySelector('.pr-in-shot:has([role="status"])');
      if (p) heights.add(`${/^In/.test(p.textContent) ? 'names' : 'waiting'} ${p.clientHeight}`);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  await page.getByRole('tab', { name: /Production stage/ }).click();
  await expect(line).toHaveText(/^In this shot: penguin Rain and snow stay outside/);
  const heights = await page.evaluate(() => [
    ...(window as unknown as { heights: Set<string> }).heights,
  ]);
  expect(heights.map((h) => h.split(' ')[0])).toEqual(['waiting', 'names']);
  expect(new Set(heights.map((h) => h.split(' ')[1])).size, heights.join(', ')).toBe(1);
  expect(Number(heights[0]!.split(' ')[1])).toBeGreaterThan(height * 1.5);
  await page.setViewportSize({ width: 1366, height: 900 });

  await undoButton(page).click();
  await expect(outside).toHaveText('');
});

test('nothing below the scene view moves as its stage gets ready', async ({ page }) => {
  // A click on the Code switch was lost in CI when In this shot appeared and pushed it down
  // (#739): where the switch is, every frame from the page's start.
  await page.addInitScript(() => {
    const tops: number[] = [];
    (window as unknown as { switchTops: number[] }).switchTops = tops;
    const frame = () => {
      const at = document.querySelector('.pr-editor-switch')?.getBoundingClientRect();
      if (at) tops.push(Math.round(at.top + window.scrollY));
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/?example');
  await page.getByRole('tab', { name: /Production stage/ }).click();
  await expect(page.getByText(/^In this shot:/)).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.pr-workspace[data-ready]')).toBeVisible();
  const tops = await page.evaluate(
    () => (window as unknown as { switchTops: number[] }).switchTops,
  );
  expect(tops.length).toBeGreaterThan(0);
  expect([...new Set(tops)]).toEqual([tops[0]]);
});
