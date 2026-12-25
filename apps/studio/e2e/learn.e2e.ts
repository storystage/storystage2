import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator } from '@playwright/test';

// Learn in a real browser (decision 0077; Direction A 13a and 13b): a guided film started from
// Learn, its step card over the studio, steps checked against the film, and axe on both.

test('a guided film starts from Learn, and its card checks each step against the film', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/?example');
  await page.evaluate(() => localStorage.clear());
  await page.getByRole('button', { name: 'Learn' }).click();
  const films = page.getByRole('list', { name: 'Guided films' });
  await expect(films.getByRole('heading', { name: '1 · Plan your first frame' })).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  await films.getByRole('button', { name: 'Start Plan your first frame' }).click();

  // Learn closes, and the card is over the Storyboard, with the step's words in focus.
  await expect(films).toBeHidden();
  const card = page.getByRole('region', { name: 'Guided film 1: Plan your first frame' });
  await expect(card.getByText('Step 1 of 11')).toBeVisible();
  await expect(card.getByText(/^Open the Storyboard\./)).toBeFocused();

  // The demo is on the Storyboard, with a title: steps 1 and 2 are done.
  await page.getByRole('tab', { name: /Production stage/ }).click();
  await card.getByRole('button', { name: 'Check my step' }).click();
  await expect(card.getByRole('status')).toHaveText('Press the Storyboard tab at the top.');
  await page.getByRole('tab', { name: /Storyboard/ }).click();
  await card.getByRole('button', { name: 'Check my step' }).click();
  await expect(card.getByText('Step 2 of 11')).toBeVisible();
  await card.getByRole('button', { name: 'Check my step' }).click();
  await expect(card.getByText('Step 3 of 11')).toBeVisible();
  const axe = await new AxeBuilder({ page }).include('.ln-card').analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath('learn-card.png') });

  // Closed, it keeps its place: Learn says 2 of 11, and Continue goes back there.
  await card.getByRole('button', { name: 'Close the guided film' }).click();
  await expect(card).toBeHidden();
  await page.getByRole('button', { name: 'Learn' }).click();
  await expect(films.getByRole('listitem').first()).toContainText('2 of 11');
  await films.getByRole('button', { name: 'Continue Plan your first frame' }).click();
  await expect(card.getByText('Step 3 of 11')).toBeVisible();
});

test('films 2 and 3 check what the Code editor shows, and Rehearse', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/?example');
  await page.evaluate(() => localStorage.clear());
  await page.getByRole('button', { name: 'Learn' }).click();
  const films = page.getByRole('list', { name: 'Guided films' });
  await films.getByRole('button', { name: 'Start Make your character speak' }).click();
  const card = page.getByRole('region', { name: 'Guided film 2: Make your character speak' });
  const check = card.getByRole('button', { name: 'Check my step' });

  // The Production stage, on scene 1, where the demo's penguin is placed.
  await page.getByRole('tab', { name: /Production stage/ }).click();
  await expect(page.locator('.pr-workspace[data-ready]')).toBeVisible();
  await check.click();
  await expect(card.getByText('Step 2 of 7')).toBeVisible();
  await check.click();
  await expect(card.getByText('Step 3 of 7')).toBeVisible();

  // Blocks for the scene isn't the penguin's; Blocks for the penguin is.
  await check.click();
  await expect(card.getByRole('status')).toHaveText(
    "Choose your character's name next to Blocks for.",
  );
  await page.getByRole('button', { name: /Blocks for/ }).click();
  await page.locator('.sb-menu-item', { hasText: 'penguin' }).click();
  await check.click();
  await expect(card.getByText('Step 4 of 7')).toBeVisible();
  // The demo's penguin already says its line.
  await check.click();
  await expect(card.getByText('Step 5 of 7')).toBeVisible();

  // Rehearse, since the step began.
  await check.click();
  await expect(card.getByRole('status')).toHaveText('Press Rehearse to see your code run.');
  const view = page.getByRole('region', { name: 'Scene view' });
  const rehearse = view.getByRole('button', { name: 'Rehearse', exact: true });
  await expect(rehearse).toBeEnabled();
  await rehearse.click();
  await check.click();
  await expect(card.getByText('Step 6 of 7')).toBeVisible();
  await view.getByRole('button', { name: 'Stop' }).click();

  // Film 3: Tiles, then the say in Tiles.
  await card.getByRole('button', { name: 'Close the guided film' }).click();
  await page.getByRole('button', { name: 'Learn' }).click();
  await films.getByRole('button', { name: 'Start Same code, new look: Tiles' }).click();
  const card3 = page.getByRole('region', { name: 'Guided film 3: Same code, new look: Tiles' });
  const check3 = card3.getByRole('button', { name: 'Check my step' });
  await check3.click();
  await expect(card3.getByText('Step 2 of 7')).toBeVisible();
  await check3.click();
  await expect(card3.getByRole('status')).toContainText('Press Tiles, then Show me Tiles.');
  await page.locator('.pr-editor-switch .ss-segment', { hasText: 'Tiles' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Show me Tiles' }).click();
  await expect(page.getByRole('region', { name: 'Code for scene 1, in Tiles' })).toBeVisible();
  await check3.click();
  await expect(card3.getByText('Step 3 of 7')).toBeVisible();
  await check3.click();
  await expect(card3.getByText('Step 4 of 7')).toBeVisible();
  // Blocks for is still on the penguin, whose say it is.
  await check3.click();
  await expect(card3.getByText('Step 5 of 7')).toBeVisible();
  // Show me where: the turn tile in the palette, and where it goes, above the say, as Tiles draws it.
  await card3.getByRole('button', { name: 'Show me where' }).click();
  const hint = page.locator('.tl-drop-hint');
  await expect(hint).toBeVisible();
  await expect(hint).toContainText('Drop the turn tile here');
  await expect(card3).not.toContainText('You can’t see it yet.');
  await page.screenshot({ path: testInfo.outputPath('show-me-turn.png') });
});

test('film 4 checks the Screening room: Play since its step began, then the automatic check', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/?example');
  await page.evaluate(() => localStorage.clear());
  await page.getByRole('button', { name: 'Learn' }).click();
  await page
    .getByRole('list', { name: 'Guided films' })
    .getByRole('button', { name: 'Start Check and export your film' })
    .click();
  const card = page.getByRole('region', { name: 'Guided film 4: Check and export your film' });
  const check = card.getByRole('button', { name: 'Check my step' });
  await check.click();
  await expect(card.getByRole('status')).toHaveText('Press the Screening room tab at the top.');
  await page.getByRole('tab', { name: /Screening room/ }).click();
  await check.click();
  await expect(card.getByText('Step 2 of 5')).toBeVisible();

  // Play, since the step began.
  await check.click();
  await expect(card.getByRole('status')).toHaveText('Press Play to watch your film.');
  const play = page.getByRole('button', { name: 'Play', exact: true });
  await expect(play).toBeEnabled();
  await play.click();
  await check.click();
  await expect(card.getByText('Step 3 of 5')).toBeVisible();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();

  // Compare is beside the film: a looking step. Then the demo's frames haven't been checked.
  await check.click();
  await expect(card.getByText('Step 4 of 5')).toBeVisible();
  await check.click();
  await expect(card.getByRole('status')).toContainText('Press Check the whole film.');
});

test('Show me where rings the control a step names, scrolling Blocks’ palette to it', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/?example');
  await page.evaluate(() => localStorage.clear());
  const ring = page.locator('.ln-spot');
  /** The ring is shown, round `target`: the target's middle is inside it. */
  const ringsRound = async (target: Locator) => {
    await expect(ring).toBeVisible();
    await expect(async () => {
      const r = (await ring.boundingBox())!;
      const t = (await target.boundingBox())!;
      const x = t.x + t.width / 2;
      const y = t.y + t.height / 2;
      expect(x > r.x && x < r.x + r.width && y > r.y && y < r.y + r.height).toBe(true);
      expect(y, 'in the window').toBeLessThan(900);
    }).toPass();
  };
  const start = async (name: string) => {
    await page.getByRole('button', { name: 'Learn' }).click();
    await page.getByRole('list', { name: 'Guided films' }).getByRole('button', { name }).click();
  };

  // Film 1, step 1: the Storyboard tab. Pressing anything else takes the ring away.
  await start('Start Plan your first frame');
  let card = page.getByRole('region', { name: /^Guided film 1/ });
  await card.getByRole('button', { name: 'Show me where' }).click();
  await ringsRound(page.getByRole('tab', { name: /Storyboard/ }));
  await page.screenshot({ path: testInfo.outputPath('show-me-tab.png') });
  await page.getByRole('tab', { name: /Production stage/ }).click();
  await expect(ring).toBeHidden();
  await card.getByRole('button', { name: 'Close the guided film' }).click();

  // Film 2: Blocks for, then the say block, low in Blockly's palette until it's scrolled there.
  await expect(page.locator('.pr-workspace[data-ready]')).toBeVisible();
  await start('Start Make your character speak');
  card = page.getByRole('region', { name: /^Guided film 2/ });
  const check = card.getByRole('button', { name: 'Check my step' });
  await check.click();
  await check.click();
  await expect(card.getByText('Step 3 of 7')).toBeVisible();
  await card.getByRole('button', { name: 'Show me where' }).click();
  await ringsRound(page.getByRole('button', { name: /Blocks for/ }));
  await page.getByRole('button', { name: /Blocks for/ }).click();
  await page.locator('.sb-menu-item', { hasText: 'penguin' }).click();
  await check.click();
  await expect(card.getByText('Step 4 of 7')).toBeVisible();
  const say = page.locator('.blocklyFlyout [data-callee="story:say"]');
  await card.getByRole('button', { name: 'Show me where' }).click();
  await ringsRound(say);
  // And where it goes, in the code: at the end of When the scene starts, dashed, with its words,
  // under the method's last block and inside the workspace, not the palette.
  const hint = page.locator('.pr-workspace .ss-drop-hint');
  await expect(hint).toBeVisible();
  await expect(hint).toHaveText('Drop the say block here');
  await expect(page.locator('.blocklyFlyout .ss-drop-hint')).toHaveCount(0);
  await expect(async () => {
    const h = (await hint.boundingBox())!;
    const area = (await page.locator('.pr-workspace .blocklySvg').boundingBox())!;
    const flyout = (await page.locator('.pr-workspace .blocklyFlyout').boundingBox())!;
    expect(h.x).toBeGreaterThan(flyout.x + flyout.width);
    expect(h.y).toBeGreaterThan(area.y);
    expect(h.y + h.height).toBeLessThan(area.y + area.height);
    expect(h.y + h.height, 'in the window').toBeLessThan(900);
  }).toPass();
  await page.screenshot({ path: testInfo.outputPath('show-me-say.png') });
  // It stays while the ring goes, and goes as the film closes.
  await page.getByText('Blocks and Tiles edit the same code.').click();
  await expect(ring).toBeHidden();
  await expect(hint).toBeVisible();
  await card.getByRole('button', { name: 'Close the guided film' }).click();
  await expect(hint).toHaveCount(0);

  // Film 4's automatic check: Check the whole film, under Automatic check.
  await page.getByRole('tab', { name: /Screening room/ }).click();
  await start('Start Check and export your film');
  card = page.getByRole('region', { name: /^Guided film 4/ });
  for (const n of [2, 3]) {
    await card.getByRole('button', { name: 'Check my step' }).click();
    if (n === 3) {
      await page.getByRole('button', { name: 'Play', exact: true }).click();
      await card.getByRole('button', { name: 'Check my step' }).click();
      await page.getByRole('button', { name: 'Pause', exact: true }).click();
    }
    await expect(card.getByText(`Step ${n} of 5`)).toBeVisible();
  }
  await card.getByRole('button', { name: 'Check my step' }).click();
  await expect(card.getByText('Step 4 of 5')).toBeVisible();
  await card.getByRole('button', { name: 'Show me where' }).click();
  await ringsRound(page.getByRole('button', { name: 'Check the whole film' }));
  await page.screenshot({ path: testInfo.outputPath('show-me-check.png') });
});

test('a first-time tip shows once, beside the control just used, with Got it', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/?example');
  await page.evaluate(() => localStorage.clear());
  // A browser a script drives starts with tips off: switched on in Learn, as a learner can.
  await page.getByRole('button', { name: 'Learn' }).click();
  const show = page.getByRole('switch', { name: /^Show tips/ });
  await expect(show).not.toBeChecked();
  // The switch is drawn as its track, which takes the press.
  await page.locator('.ss-toggle', { hasText: 'Show tips' }).click();
  await expect(show).toBeChecked();
  await page.getByRole('button', { name: /^Back to/ }).click();

  // Shot's first use: a shot chosen in the Shot menu (one menu of the six since 9 Dec), then its
  // tip, beside the menu, as the menu closes; focus goes back to the menu's button.
  await page.getByRole('tab', { name: /Storyboard/ }).click();
  const shotButton = page.getByRole('button', { name: /Shot$/ });
  const shot = page.locator('.sb-shot');
  await shotButton.click();
  await page
    .getByRole('listbox', { name: 'Shot' })
    .getByRole('option', { name: 'Close-up' })
    .click();
  const tip = page.getByRole('region', { name: 'Tip · Shot' });
  await expect(tip).toBeVisible();
  await expect(tip).toContainText('Wide shows the whole place.');
  await expect(shotButton).toContainText('Close-up');
  await expect(shotButton).toBeFocused();
  const tipBox = (await tip.boundingBox())!;
  const shotBox = (await shot.boundingBox())!;
  expect(tipBox.y).toBeGreaterThanOrEqual(shotBox.y + shotBox.height);
  // The page doesn't move: the tip's words for a screen reader once made it 17 px too tall.
  expect(
    await page.evaluate(() => [
      window.scrollY,
      document.documentElement.scrollHeight - innerHeight,
    ]),
  ).toEqual([0, 0]);
  const axe = await new AxeBuilder({ page }).include('.ln-tip').analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath('learn-tip.png') });
  await tip.getByRole('button', { name: 'Got it' }).click();
  await expect(tip).toBeHidden();

  // Once only.
  await shotButton.click();
  await page.getByRole('listbox', { name: 'Shot' }).getByRole('option', { name: 'Medium' }).click();
  await expect(shotButton).toContainText('Medium');
  await expect(tip).toBeHidden();

  // Rehearse's, though its button becomes Stop as the run starts; a press elsewhere closes it.
  await page.getByRole('tab', { name: /Production stage/ }).click();
  await expect(page.locator('.pr-workspace[data-ready]')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Rehearse', exact: true }).click();
  const rehearse = page.getByRole('region', { name: 'Tip · Rehearse' });
  await expect(rehearse).toContainText('Watch each block light up');
  await page
    .getByRole('heading', { name: /^Scene 1/ })
    .first()
    .click();
  await expect(rehearse).toBeHidden();
});
