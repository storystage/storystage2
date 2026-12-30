import { expect, test } from '@playwright/test';
import { nodeId, type Expression, type Statement } from '@storystage/ast';
import { demoProduction, saveProduction } from '@storystage/production';
import { LOADING, openFilm } from './parity/film.ts';

// A block that asks a list for an item that isn't there (27.9): its line under the picture, and
// the way to the block, which is below the page's foot on a small laptop.

/** The demo film, whose first scene has a list of two and first waits for its item 9. */
function film(): Uint8Array {
  const p = demoProduction();
  let n = 0;
  const id = () => nodeId(`noitem${(n++).toString().padStart(3, '0')}`);
  const whole = (value: number): Expression => ({ id: id(), kind: 'wholeNumber', value });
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
    index: whole(9),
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

test('a missing item’s line leads to its block, in view', async ({ page }) => {
  await openFilm(page, film(), 'Blocks');
  await page.setViewportSize({ width: 1366, height: 768 });
  const rehearse = page.getByRole('button', { name: 'Rehearse', exact: true });
  await expect(rehearse).toBeEnabled(LOADING);
  await rehearse.click();
  await page.getByRole('button', { name: /^Go to the block: There’s no item 9/ }).click();
  await expect(page.locator('.pr-workspace .blocklySelected')).toBeInViewport({ ratio: 1 });
});
