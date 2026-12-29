import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { applyEdits, nodeId, type Expression, type Statement } from '@storystage/ast';
import { demoProduction, saveProduction } from '@storystage/production';
import { openFilm } from './parity/film.ts';
import { blocklyOption, blocksChip, blocksFocusBlock, inView } from './parity/ways.ts';

// The mark "made with AI" in Blocks, in a browser (7.22; spec 14, section 3j): the badge that's
// saved with a film, and the pencil it gets when a learner changes the block.

const NOTE = nodeId('ainote');
const TURN = nodeId('aiturn');
const WAY = nodeId('aiturw');
const OFF = nodeId('aioffc');
const OFF_WORDS = nodeId('aioffw');

/** The demo film, whose scene 1 starts with a note, a turn and a line that's off, all AI's. */
function film() {
  const p = demoProduction();
  const scene = p.program.types.find((t) => t.methods.some((m) => m.id === p.scenes[0]!.method))!;
  const turn: Statement = {
    id: TURN,
    kind: 'call',
    ai: 'made',
    target: {
      id: nodeId('aiturt'),
      kind: 'fieldRef',
      target: { id: nodeId('aiturs'), kind: 'this' },
      field: scene.fields.find((f) => f.name === 'penguin')!.id,
    },
    callee: { kind: 'story', name: 'turn' },
    args: {
      direction: { id: WAY, kind: 'enum', type: 'TurnDirection', value: 'left' } as Expression,
      amount: { id: nodeId('aitura'), kind: 'number', value: 0.25 },
    },
    details: {},
  };
  const note: Statement = { id: NOTE, kind: 'comment', ai: 'made', text: 'The penguin turns.' };
  const at = { kind: 'insert', parent: p.scenes[0]!.method, slot: 'body', label: '' } as const;
  const off: Statement = {
    id: OFF,
    kind: 'call',
    ai: 'made',
    enabled: false,
    target: {
      id: nodeId('aiofft'),
      kind: 'fieldRef',
      target: { id: nodeId('aioffs'), kind: 'this' },
      field: (turn.target as Expression & { kind: 'fieldRef' }).field,
    },
    callee: { kind: 'story', name: 'say' },
    args: { text: { id: OFF_WORDS, kind: 'text', value: 'Not yet!' } },
    details: {},
  };
  const program = applyEdits(p.program, [
    { ...at, index: 0, node: note },
    { ...at, index: 1, node: turn },
    { ...at, index: 2, node: off },
  ]);
  return saveProduction({ ...p, program });
}

/** What's known of a statement's mark: its spoken kind, badge and pencil. */
const mark = (page: Page, id: string) => {
  const block = page.locator(`.pr-workspace .blocklyBlockCanvas [data-id="${id}"]`);
  const badge = block.locator(':scope > .ss-ai-mark');
  return {
    block,
    badge,
    pencil: badge.locator('.ss-ai-pencil'),
    path: block.locator(':scope > .blocklyPath').first(),
  };
};
const undo = (page: Page) =>
  page.getByRole('toolbar', { name: 'Undo and redo' }).getByRole('button', { name: /^Undo/ });

const MADE = 'statement, Made with AI';
const CHANGED = 'statement, Made with AI, then changed';

test('a note AI made has a pencil once it’s changed, on the same block, and undo takes it off', async ({
  page,
}) => {
  await openFilm(page, film(), 'Blocks');
  await inView(page);
  const note = mark(page, NOTE);
  await expect(note.badge).toHaveText('AI');
  await expect(note.pencil).toHaveCount(0);
  await expect(note.path).toHaveAttribute('aria-roledescription', MADE);
  await expect(mark(page, TURN).badge).toHaveText('AI');
  // Nothing else in the film was AI's.
  await expect(page.locator('.pr-workspace .ss-ai-mark')).toHaveCount(3);
  // Not a button, nor a way to edit: the pointer is the block's own.
  const pointer = (e: Element) => getComputedStyle(e).cursor;
  expect(await note.badge.locator('text').evaluate(pointer)).toBe(
    await note.path.evaluate(pointer),
  );

  // The same elements all through: the block isn't drawn again.
  await note.block.evaluate((g) => ((g as SVGGElement & { kept?: boolean }).kept = true));
  const type = async (words: string) => {
    await note.block.locator(':scope > .blocklyTextInputField').click();
    await page.locator('.ss-note-input').fill(words);
    await page.keyboard.press('Enter');
  };
  await type('She turns round.');
  await expect(note.pencil).toHaveCount(1);
  await expect(note.badge).toHaveText('AI');
  await expect(note.path).toHaveAttribute('aria-roledescription', CHANGED);
  // The pencil is inside the badge's own outline.
  const inside = await note.badge.evaluate((g) => {
    const [box, pencil] = ['rect', '.ss-ai-pencil'].map((q) =>
      g.querySelector(q)!.getBoundingClientRect(),
    );
    return (
      pencil!.left > box!.left &&
      pencil!.right < box!.right &&
      pencil!.top > box!.top &&
      pencil!.bottom < box!.bottom
    );
  });
  expect(inside).toBe(true);

  // Changed again, it isn't put back: the block needn't know that its mark has moved on.
  await type('She turns right round.');
  await expect(note.block).toContainText('She turns right round.');
  expect(await note.block.evaluate((g) => 'kept' in g)).toBe(true);
  const { violations } = await new AxeBuilder({ page }).include('.pr-workspace').analyze();
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

  await undo(page).click();
  await undo(page).click();
  await expect(note.pencil).toHaveCount(0);
  await expect(note.path).toHaveAttribute('aria-roledescription', MADE);
});

test('Learn’s tip says what the mark is, the first time one is seen', async ({ page }) => {
  // A browser that a script drives starts with tips off.
  await page.addInitScript(() => {
    if (!localStorage.getItem('storystage.tips.device'))
      localStorage.setItem('storystage.tips.device', JSON.stringify({ show: true }));
  });
  await openFilm(page, film(), 'Blocks');
  await inView(page);
  const tip = page.getByRole('region', { name: 'Tip · AI' });
  // Another control's tip can be first (Blocks' own): it goes, then this one shows.
  await expect(async () => {
    if (!(await tip.isVisible())) await page.keyboard.press('Escape');
    await expect(tip).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 20_000 });
  await expect(tip).toContainText('A pencil means it’s been changed since.');
  const badge = (await page.locator('.pr-workspace .ss-ai-saved').first().boundingBox())!;
  const box = (await tip.boundingBox())!;
  expect(box.x).toBeLessThan(badge.x + badge.width + 40);
  await tip.getByRole('button', { name: 'Got it' }).click();
  await page.waitForTimeout(2500);
  await expect(tip).toHaveCount(0);
});

test('a value chosen on a block AI made gives it the pencil, and a copy keeps the mark', async ({
  page,
}) => {
  await openFilm(page, film(), 'Blocks');
  await inView(page);
  const turn = mark(page, TURN);
  await blocksFocusBlock(page, TURN);
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  await expect(page.locator('.pr-workspace .blocklyBlockCanvas .ss-ai-mark')).toHaveCount(4);
  await expect(page.locator('.pr-workspace .ss-ai-pencil')).toHaveCount(0);

  await blocksChip(page, WAY).click();
  await blocklyOption(page, 'right').click();
  await expect(turn.pencil).toHaveCount(1);
  await expect(turn.path).toHaveAttribute('aria-roledescription', CHANGED);
  // Only on the one that was changed.
  await expect(page.locator('.pr-workspace .ss-ai-pencil')).toHaveCount(1);
});

for (const theme of ['dark', 'light'] as const)
  test(`a switched-off block’s words can all be read, in the ${theme} theme`, async ({ page }) => {
    await page.addInitScript(
      (t) =>
        window.localStorage.setItem(
          'storystage.appearance',
          JSON.stringify({ theme: t, textSize: 1 }),
        ),
      theme,
    );
    await openFilm(page, film(), 'Blocks');
    const { block, badge } = mark(page, OFF);
    const colour = (e: Element) => getComputedStyle(e).fill;
    // Its own word, "say", is in the quiet colour that Tiles has; the rest are the same.
    const say = await block.locator(':scope > .blocklyLabelField > text').last().evaluate(colour);
    expect(say).toBe(theme === 'dark' ? 'rgb(194, 182, 167)' : 'rgb(102, 90, 78)');
    expect(await badge.locator('text').evaluate(colour)).toBe(say);
    expect(await block.locator(':scope > .ss-add-detail text').evaluate(colour)).toBe(say);
    const words = page.locator(`.pr-workspace [data-id="${OFF_WORDS}"] text`);
    expect(await words.evaluate(colour)).toBe(say);
  });
