import { expect, test, type Locator, type Page } from '@playwright/test';
import { chooseObjectByPointer, flyoutBlock } from './parity/ways.ts';

// Learn's guided films, each finished by the clicks a learner makes (the owner, 25 Dec 2026):
// every step's Show me where rings something, the step is done as its words say, and Check my step
// moves on, to the film's last words. Film 4 couldn't be finished until then, as its tests stopped
// a step short.

const cardOf = (page: Page, n: number) =>
  page.getByRole('region', { name: new RegExp(`^Guided film ${n}: `) });

async function start(page: Page, name: string) {
  await page.getByRole('button', { name: 'Learn' }).click();
  await page
    .getByRole('list', { name: 'Guided films' })
    .getByRole('button', { name: `Start ${name}` })
    .click();
}

/** One step: Show me where rings its control, `act` does it, and Check my step passes it. */
async function step(page: Page, card: Locator, n: number, total: number, act: () => Promise<void>) {
  await test.step(`step ${n} of ${total}`, async () => {
    await expect(card.getByText(`Step ${n} of ${total}`)).toBeVisible();
    await expect(async () => {
      await card.getByRole('button', { name: 'Show me where' }).click();
      await expect(page.locator('.ln-spot')).toBeVisible({ timeout: 1_000 });
    }, 'Show me where rings its control').toPass({ timeout: 30_000 });
    await expect(card.getByRole('status')).toHaveText('');
    // The middle of what it rings isn't under the card, where a learner couldn't press it.
    await expect(async () => {
      const ring = (await page.locator('.ln-spot').boundingBox())!;
      const own = (await card.boundingBox())!;
      const [x, y] = [ring.x + ring.width / 2, ring.y + ring.height / 2];
      const over = x > own.x && x < own.x + own.width && y > own.y && y < own.y + own.height;
      expect(over).toBe(false);
    }, 'the card is clear of what it rings').toPass({ timeout: 5_000 });
    await act();
    await card.getByRole('button', { name: 'Check my step' }).click();
    await expect(
      n < total
        ? card.getByText(`Step ${n + 1} of ${total}`)
        : card.getByRole('button', { name: 'Finish' }),
      `step ${n} passes: ${await card.getByRole('status').textContent()}`,
    ).toBeVisible();
  });
}

const finish = async (card: Locator) => {
  await card.getByRole('button', { name: 'Finish' }).click();
  await expect(card).toBeHidden();
};

/** Into a text box, a key at a time. */
const type = (page: Page, name: string, text: string) => async () => {
  const box = page.getByRole('textbox', { name, exact: true });
  await box.click();
  await box.pressSequentially(text);
};

/**
 * A smooth scroll begins half a second late, as on a busy computer. The page sliding after Show me
 * where had shown its marks put the block below under the pointer (27 Dec 2026).
 */
async function lateSmoothScrolls(page: Page) {
  await page.addInitScript(() => {
    const scroll = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element, how) {
      if (typeof how !== 'object' || how.behavior !== 'smooth') return scroll.call(this, how);
      setTimeout(() => scroll.call(this, { ...how, behavior: 'auto' }), 500);
    };
  });
}

/** Drags a block by its middle, as a child does, and lets go on the mark's words. */
async function dragToMark(page: Page, from: Locator, mark: Locator, carried = true) {
  await expect(mark).toBeVisible();
  // Show me where scrolls the palette and the page to them.
  let was = '';
  await expect(async () => {
    const at = JSON.stringify([await from.boundingBox(), await mark.boundingBox()]);
    const still = at === was;
    was = at;
    expect(still).toBe(true);
  }).toPass({ intervals: [200] });
  const block = (await from.boundingBox())!;
  const to = (await mark.boundingBox())!;
  await page.mouse.move(block.x + block.width / 2, block.y + 8);
  await page.mouse.down();
  await page.mouse.move(block.x + block.width / 2 + 30, block.y + 30, { steps: 5 });
  // Tiles draws its own drop line all the way instead.
  if (carried) await expect(mark, 'the mark stays as the block is carried').toBeVisible();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 10 });
  await page.mouse.up();
}

/** Words for a dropped block, as the film says: Other words…, then Use it. */
async function otherWords(page: Page, card: Locator, text: string) {
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  // The card's own buttons leave the menu open: closing it would lose the block.
  await card.getByRole('button', { name: 'Check my step' }).click();
  await expect(card.getByRole('status')).toContainText('choose Other words…', { ignoreCase: true });
  await expect(menu).toBeVisible();
  await menu.getByRole('menuitem', { name: 'Other words…' }).click();
  await page.keyboard.type(text);
  await page.getByRole('button', { name: 'Use it' }).click();
}

/** Drags a block from the palette to the mark, and gives it its words. */
const dropBlock = (page: Page, card: Locator, name: string, text: string) => async () => {
  await dragToMark(
    page,
    flyoutBlock(page, name),
    page.locator('.pr-workspace .ss-drop-hint .ss-drop-label'),
  );
  await otherWords(page, card, text);
};

const rehearse = (page: Page) => async () => {
  const button = page
    .getByRole('region', { name: 'Scene view' })
    .getByRole('button', { name: 'Rehearse', exact: true });
  await expect(button).toBeEnabled({ timeout: 30_000 });
  await button.click();
};

test('films 1, 2 and 3, one after the other from a new film', async ({ page }) => {
  test.setTimeout(240_000);
  page.setDefaultTimeout(30_000);
  await page.setViewportSize({ width: 1366, height: 650 });
  await lateSmoothScrolls(page);
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  const tab = (name: RegExp) => page.getByRole('tab', { name });
  await tab(/Production stage/).click();

  await start(page, 'Plan your first frame');
  let card = cardOf(page, 1);
  const one = (n: number, act: () => Promise<void>) => step(page, card, n, 11, act);
  await one(1, () => tab(/Storyboard/).click());
  await one(2, type(page, 'Title', 'The Lost Key'));
  // Rolled up, the film's card hides the logline: Show me where rings Unfold and says so.
  // (By keyboard: no step asks for it, and the card may lie over it until the page is scrolled.)
  await page.getByRole('button', { name: 'Roll up your film’s details' }).press('Enter');
  await card.getByRole('button', { name: 'Show me where' }).click();
  await expect(card.getByRole('status')).toContainText('Press Unfold to see it.');
  await expect(page.locator('.ln-spot')).toBeVisible();
  await page.getByRole('button', { name: 'Unfold your film’s details' }).click();
  await one(3, type(page, 'Logline', 'A shy owl must find a lost key.'));
  await one(4, type(page, 'Synopsis', 'The owl finds the key, and home.'));
  await one(5, () => page.getByRole('button', { name: 'Add a scene' }).click());
  await one(6, type(page, 'Heading', 'Forest, night'));
  await one(7, async () => {
    await page.getByRole('button', { name: 'Cast', exact: true }).click();
    await page.getByRole('textbox', { name: 'What is it?' }).fill('Owl');
    await page.getByRole('button', { name: 'Stand it in for scene 1' }).click();
    await page.getByRole('button', { name: 'Close Backstage' }).click();
  });
  await one(8, () => page.getByRole('button', { name: 'Add a frame' }).click());
  await one(9, () => page.getByRole('row', { name: 'Add Owl to frame 1.1' }).click());
  await one(10, async () => {
    await page.getByRole('button', { name: /Shot$/ }).click();
    await page
      .getByRole('listbox', { name: 'Shot' })
      .getByRole('option', { name: 'Close-up' })
      .click();
  });
  await one(11, type(page, 'Caption', 'The owl lands by the gate.'));
  await finish(card);

  await start(page, 'Make your character speak');
  card = cardOf(page, 2);
  const two = (n: number, act: () => Promise<void>) => step(page, card, n, 7, act);
  await two(1, () => tab(/Production stage/).click());
  await two(2, () => page.getByRole('button', { name: 'Place everything' }).click());
  await expect(page.locator('.pr-workspace[data-ready]')).toBeVisible({ timeout: 30_000 });
  await two(3, () => chooseObjectByPointer(page, 'owl'));
  await two(4, dropBlock(page, card, 'say', 'Who has my key?'));
  await two(5, rehearse(page));
  await two(6, dropBlock(page, card, 'speakLine', 'I can hear it!'));
  await two(7, rehearse(page));
  await finish(card);

  await start(page, 'Same code, new look: Tiles');
  card = cardOf(page, 3);
  const three = (n: number, act: () => Promise<void>) => step(page, card, n, 7, act);
  await three(1, async () => {});
  await three(2, async () => {
    await page.locator('.pr-editor-switch .ss-segment', { hasText: 'Tiles' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Show me Tiles' }).click();
  });
  await three(3, async () => {});
  // On the scene's own tiles there's no turn, as when a film has just been opened.
  await chooseObjectByPointer(page, 'the scene');
  await card.getByRole('button', { name: 'Check my step' }).click();
  await expect(card.getByRole('status')).toHaveText(
    "Choose your character's name next to Blocks for.",
  );
  await chooseObjectByPointer(page, 'owl');
  await card.getByRole('button', { name: 'Check my step' }).click();
  await three(5, async () => {
    const turn = page.locator('.pr-tiles [data-callee="story:turn"]').first();
    await dragToMark(page, turn, page.locator('.tl-drop-hint .tl-drop-label'), false);
    await page.getByRole('menu').getByRole('menuitemradio', { name: 'left', exact: true }).click();
    await page.getByRole('menu').getByRole('menuitemradio', { name: '0.25', exact: true }).click();
  });
  await three(6, rehearse(page));
  await three(7, async () => {
    await page.locator('.pr-editor-switch .ss-segment', { hasText: 'Blocks' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Show me Blocks' }).click();
  });
  await finish(card);
});

test('film 4, to a film saved in a folder', async ({ page }) => {
  test.setTimeout(240_000);
  // The browser's folder picker, which a test can't drive: a folder that takes the files.
  await page.addInitScript(() => {
    const file = { createWritable: async () => ({ write: async () => {}, close: async () => {} }) };
    (window as unknown as Record<string, unknown>).showDirectoryPicker = async () => ({
      getFileHandle: async () => file,
    });
  });
  await page.setViewportSize({ width: 1366, height: 650 });
  await page.goto('/?example');
  await page.evaluate(() => localStorage.clear());
  await start(page, 'Check and export your film');
  const card = cardOf(page, 4);
  const four = (n: number, act: () => Promise<void>) => step(page, card, n, 5, act);
  await four(1, () => page.getByRole('tab', { name: /Screening room/ }).click());
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled({
    timeout: 30_000,
  });
  await four(2, () => page.getByRole('button', { name: 'Play', exact: true }).click());
  await four(3, async () => {});
  await four(4, async () => {
    await page.getByRole('button', { name: 'Check the whole film' }).click();
    await expect(page.getByText('Every frame matches its storyboard.')).toBeVisible({
      timeout: 60_000,
    });
  });
  await four(5, async () => {
    await page.getByRole('button', { name: 'Export film' }).click();
    const dialog = page.getByRole('dialog', { name: 'Export film' });
    await dialog.getByRole('textbox', { name: 'Under the title' }).fill('A film by Willow Class');
    await dialog.getByRole('button', { name: 'Export film' }).click();
    await dialog.getByRole('button', { name: 'Choose a folder…' }).click({ timeout: 150_000 });
    await expect(dialog.getByText(/is saved, with its captions beside it\./)).toBeVisible();
    await dialog.getByRole('button', { name: 'Close' }).first().click();
  });
  await finish(card);
});

test('film 5, to a click that the character answers', async ({ page }) => {
  test.setTimeout(240_000);
  page.setDefaultTimeout(30_000);
  // What a 1366 x 768 laptop leaves for the page, under the browser's own bars.
  await page.setViewportSize({ width: 1366, height: 650 });
  await page.goto('/?example');
  await page.evaluate(() => localStorage.clear());
  await page.getByRole('tab', { name: /Production stage/ }).click();
  await start(page, 'Make your film interactive');
  const card = cardOf(page, 5);
  const five = (n: number, act: () => Promise<void>) => step(page, card, n, 8, act);
  await five(1, () => page.getByRole('tab', { name: /Storyboard/ }).click());
  await five(2, () =>
    page.getByRole('radiogroup', { name: 'Kind of production' }).getByText('Interactive').click(),
  );
  await five(3, () => page.getByRole('tab', { name: /Production stage/ }).click());
  await expect(page.locator('.pr-workspace[data-ready]')).toBeVisible();
  await five(4, async () => {
    await page.getByRole('button', { name: /^New in scene/ }).click();
    await page.getByRole('menuitem', { name: 'when the screen is clicked' }).click();
  });
  await five(5, () => chooseObjectByPointer(page, 'penguin'));
  await five(6, dropBlock(page, card, 'speakLine', 'You found me!'));
  const room = page.getByRole('region', { name: 'Rough cut' });
  const note = room.getByText(/^This scene is waiting for the viewer/);
  await five(7, async () => {
    await page.getByRole('tab', { name: /Screening room/ }).click();
    const play = room.getByRole('button', { name: 'Play', exact: true });
    await expect(play).toBeEnabled({ timeout: 60_000 });
    await play.click();
    await expect(note).toBeVisible({ timeout: 60_000 });
  });
  // The scene has waited all this time, the card isn't over the note, and a click is answered.
  await expect(note).toBeInViewport({ ratio: 1 });
  const under = (await note.boundingBox())!;
  const over = (await card.boundingBox())!;
  expect(under.x + under.width < over.x || under.y + under.height < over.y).toBe(true);
  await five(8, async () => {
    await room.locator('canvas').click({ position: { x: 60, y: 60 } });
    await expect(room.locator('.sr-captions')).toContainText('You found me!');
  });
  await finish(card);
});

test('film 6, to a character walking to a marker', async ({ page }) => {
  test.setTimeout(240_000);
  page.setDefaultTimeout(30_000);
  await page.setViewportSize({ width: 1366, height: 650 });
  await page.goto('/?example');
  await page.evaluate(() => localStorage.clear());
  await start(page, 'Mark the spot');
  const card = cardOf(page, 6);
  const six = (n: number, act: () => Promise<void>) => step(page, card, n, 10, act);
  const view = page.getByRole('radiogroup', { name: 'View' });
  await six(1, () => page.getByRole('tab', { name: /Production stage/ }).click());
  await expect(page.locator('.pr-workspace[data-ready]')).toBeVisible();
  await six(2, async () => {
    await view.getByText('Look around').click();
    // Look around alone isn't enough: the marker would go where the camera is.
    await card.getByRole('button', { name: 'Check my step' }).click();
    await expect(card.getByRole('status')).toContainText('Then hold down Circle round');
    // Twelve presses are half a turn: the stage from the back.
    const round = page.getByRole('button', { name: 'Circle round to the right', exact: true });
    for (let i = 0; i < 12; i++) await round.click();
  });
  await six(3, async () => {
    const zoom = page.getByRole('button', { name: 'Zoom in', exact: true });
    for (let i = 0; i < 4; i++) await zoom.click();
  });
  await six(4, () => page.getByRole('button', { name: 'Add a marker here' }).click());
  // Rolled up, the card hides the marker: Show me where rings Unfold and says so.
  const unfold = page.getByRole('button', { name: 'Unfold the objects in this scene' });
  const rollUp = page.getByRole('button', { name: 'Roll up the objects in this scene' });
  await expect(rollUp.or(unfold)).toBeVisible();
  if (await rollUp.isVisible()) await rollUp.press('Enter');
  await card.getByRole('button', { name: 'Show me where' }).click();
  await expect(card.getByRole('status')).toContainText('Press Unfold to see it.');
  await unfold.click();
  await six(5, () => page.getByRole('button', { name: 'Put on the ground' }).click());
  await six(6, () => view.getByText('Camera view').click());
  await six(7, async () => {
    await page.getByRole('button', { name: 'Rename', exact: true }).click();
    const box = page.getByRole('textbox', { name: 'Name for this marker' });
    await box.fill('by the tree');
    await page.getByRole('dialog').getByRole('button', { name: 'Rename', exact: true }).click();
    await expect(box).toBeHidden();
  });
  await six(8, () => chooseObjectByPointer(page, 'penguin'));
  await six(9, async () => {
    await dragToMark(
      page,
      flyoutBlock(page, 'walkTo'),
      page.locator('.pr-workspace .ss-drop-hint .ss-drop-label'),
    );
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    await menu.getByRole('menuitem', { name: 'byTheTree', exact: true }).click();
  });
  await six(10, rehearse(page));
  await finish(card);
});
