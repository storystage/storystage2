import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  applyEdits,
  indexProgram,
  isStatement,
  markAll,
  nodeId,
  type NodeId,
  type Statement,
} from '@storystage/ast';
import { ids, sampleProgram } from '@storystage/ast/testing';
import { oneSceneFilm, openFilm, savedProgram, switchTo, undoButton } from './parity/film.ts';
import { answerByPointer, block, tilesPill, tilesRow } from './parity/ways.ts';

// The mark "made with AI" in Tiles, and the same in both editors (7.22; spec 14, section 3j), on
// a scene with every kind of statement, all AI's. Blocks' own tests are in `ai-mark.e2e.ts`.

const OFF = nodeId('aioffc');
const off: Statement = {
  id: OFF,
  kind: 'call',
  enabled: false,
  target: {
    id: nodeId('aiofft'),
    kind: 'fieldRef',
    target: { id: nodeId('aioffs'), kind: 'this' },
    field: ids.cat,
  },
  callee: { kind: 'story', name: 'say' },
  args: { text: { id: nodeId('aioffw'), kind: 'text', value: 'Not yet!' } },
  details: {},
};
const program = markAll(
  applyEdits(sampleProgram(), [
    { kind: 'insert', label: '', parent: ids.main, slot: 'body', index: 0, node: off },
  ]),
);
const FILM = oneSceneFilm(program, ids.main, [{ name: 'cat', class: 'Quadruped' }]);
const nodes = indexProgram(program);
const inMain = (id: NodeId): boolean => {
  const parent = nodes.get(id)?.parent;
  return parent === ids.main || (!!parent && inMain(parent));
};
/** The scene's script and every statement in it: one badge each. */
const MARKED = [
  ids.main,
  ...[...nodes.values()].map((l) => l.node).filter((n) => isStatement(n) && inMain(n.id)),
].length;

const turn = nodes.get(ids.turn)!.node as Statement & { kind: 'call' };
const WAY = turn.args['direction']!.id;

const tilesBadges = (page: Page) => page.locator('.pr-tiles .tl-ai-badge');
const tilesPencils = (page: Page) => page.locator('.pr-tiles .tl-ai-pencil');
const name = (page: Page, id: string) =>
  tilesRow(page, id).evaluate((e) => (e.textContent ?? '').replace(/\s+/g, ' ').trim());

test('a change in Tiles adds the pencil to that block alone, in both editors and the saved film', async ({
  page,
}) => {
  await openFilm(page, FILM, 'Tiles');
  await expect(tilesBadges(page)).toHaveCount(MARKED);
  await expect(tilesPencils(page)).toHaveCount(0);
  await expect(page.locator('.pr-tiles .tl-title .tl-ai-badge')).toHaveText('AI');
  expect(await name(page, ids.turn)).toMatch(/, Made with AI AI$/);
  const { violations } = await new AxeBuilder({ page }).include('.pr-tiles').analyze();
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

  // Only to read: the pointer is the row's own.
  const row = tilesRow(page, ids.turn);
  const pointer = (e: Element) => getComputedStyle(e).cursor;
  expect(await row.locator('.tl-ai-badge').evaluate(pointer)).toBe(await row.evaluate(pointer));

  await tilesPill(page, WAY).click();
  await answerByPointer(page, 'direction', 'right');
  await expect(tilesPencils(page)).toHaveCount(1);
  await expect(row.locator('.tl-ai-pencil')).toBeVisible();
  expect(await name(page, ids.turn)).toMatch(/, Made with AI, then changed AI$/);
  // The row isn't drawn afresh, so focus is still in it.
  await expect.poll(() => row.evaluate((e) => e.contains(document.activeElement))).toBe(true);

  // Blocks says the same of the same block.
  await switchTo(page, 'Blocks');
  await expect(page.locator('.pr-workspace .blocklyBlockCanvas .ss-ai-mark')).toHaveCount(MARKED);
  await expect(page.locator('.pr-workspace .ss-ai-pencil')).toHaveCount(1);
  await expect(block(page, ids.turn).locator(':scope > .ss-ai-mark .ss-ai-pencil')).toHaveCount(1);

  const saved = indexProgram(await savedProgram(page));
  const marks = (value: string) =>
    [...saved.values()].filter(({ node }) => 'ai' in node && node.ai === value).length;
  expect(saved.get(ids.turn)?.node).toMatchObject({ ai: 'changed' });
  expect(marks('changed')).toBe(1);

  await switchTo(page, 'Tiles');
  await undoButton(page).click();
  await expect(tilesPencils(page)).toHaveCount(0);
  await expect(tilesBadges(page)).toHaveCount(MARKED);

  // Switching a block off, or moving it, isn't a change to what it says.
  await tilesRow(page, ids.say).focus();
  await page.keyboard.press('Control+/');
  await expect(tilesRow(page, ids.say)).toHaveClass(/tl-off/);
  await page.keyboard.press('Alt+ArrowDown');
  await expect(undoButton(page)).toContainText(/move/i);
  await expect(tilesPencils(page)).toHaveCount(0);
});

for (const theme of ['dark', 'light'] as const)
  test(`the badge has its row's own text colour, switched off too, in the ${theme} theme`, async ({
    page,
  }) => {
    await page.addInitScript(
      (t) =>
        window.localStorage.setItem(
          'storystage.appearance',
          JSON.stringify({ theme: t, textSize: 1 }),
        ),
      theme,
    );
    await openFilm(page, FILM, 'Tiles');
    const colour = (e: Element) => getComputedStyle(e).color;
    for (const id of [OFF, ids.say, ids.note, ids.count]) {
      const row = tilesRow(page, id);
      expect(await row.locator('.tl-ai-badge').evaluate(colour), id).toBe(
        await row.evaluate(colour),
      );
    }
  });
