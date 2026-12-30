import { expect, test } from '@playwright/test';
import { nodeId, type Expression, type Statement } from '@storystage/ast';
import { demoProduction, saveProduction } from '@storystage/production';
import { LOADING, openFilm } from './parity/film.ts';

// A block that asks a list for an item that isn't there (27.9): its line under the picture, and
// the way to the block, which is below the page's foot on a small laptop.

/**
 * The demo film, whose first scene has a list of two and first waits for its item 9: written so,
 * or as 1 + 1 + …, a block wider than the code panel.
 */
function film(asking: 'wait' | 'wide block'): Uint8Array {
  const p = demoProduction();
  let n = 0;
  const id = () => nodeId(`noitem${(n++).toString().padStart(3, '0')}`);
  const whole = (value: number): Expression => ({ id: id(), kind: 'wholeNumber', value });
  const ones = (n: number): Expression =>
    n === 1
      ? whole(1)
      : { id: id(), kind: 'arithmetic', op: 'add', left: ones(n - 1), right: whole(1) };
  const self = (): Expression => ({ id: id(), kind: 'this' });
  const of = { kind: 'story', name: 'WholeNumber' } as const;
  const squares = {
    id: id(),
    kind: 'field',
    name: 'squares',
    type: { kind: 'array', of },
    initial: { id: id(), kind: 'arrayOf', of, items: [whole(1), whole(2)] },
  } as const;
  const ninth: Expression = {
    id: id(),
    kind: 'arrayItem',
    array: { id: id(), kind: 'fieldRef', target: self(), field: squares.id },
    index: asking === 'wait' ? whole(9) : ones(9),
  };
  const wait: Statement = {
    id: id(),
    kind: 'call',
    target: self(),
    callee: { kind: 'story', name: 'delay' },
    args: { duration: ninth },
    details: {},
  };
  const types = p.program.types.map((type) => ({
    ...type,
    fields: type.methods.some((m) => m.id === p.scenes[0]!.method)
      ? [...type.fields, squares]
      : type.fields,
    methods: type.methods.map((m) =>
      m.id === p.scenes[0]!.method ? { ...m, body: [wait, ...m.body] } : m,
    ),
  }));
  return saveProduction({ ...p, program: { ...p.program, types } });
}

for (const asking of ['wait', 'wide block'] as const)
  test(`a missing item’s line leads to its block, in view: a ${asking}`, async ({ page }) => {
    await openFilm(page, film(asking), 'Blocks');
    await page.setViewportSize({ width: 1366, height: 768 });
    const rehearse = page.getByRole('button', { name: 'Rehearse', exact: true });
    await expect(rehearse).toBeEnabled(LOADING);
    await rehearse.click();
    await page.getByRole('button', { name: /^Go to the block: There’s no item 9/ }).click();
    const block = page.locator('.pr-workspace .blocklySelected');
    await expect(block).toBeInViewport(asking === 'wait' ? { ratio: 1 } : {});
    // Only the page has moved, and only down. Were Blockly's own boxes to scroll, its blocks would
    // be drawn away from where it has them, and a click would land on another.
    const scrolled = await block.evaluate((el) => {
      const own = el.closest('.injectionDiv')!;
      const off: string[] = [];
      for (const e of [own, ...own.querySelectorAll('*')])
        if (e.scrollTop !== 0) off.push(`${e.getAttribute('class')}: down ${e.scrollTop}`);
      const round: Element[] = [];
      for (let e = own.parentElement; e; e = e.parentElement) round.push(e);
      for (const e of [own, ...own.querySelectorAll('*'), ...round])
        if (e.scrollLeft !== 0) off.push(`${e.getAttribute('class')}: across ${e.scrollLeft}`);
      return off;
    });
    expect(scrolled).toEqual([]);
    if (asking === 'wide block') {
      const code = await page.locator('.pr-workspace .injectionDiv').first().boundingBox();
      const { x, width } = (await block.boundingBox())!;
      expect(x + width, 'runs past the code’s edge').toBeGreaterThan(code!.x + code!.width);
    }
  });
