import {
  applyEdits,
  idMinter,
  indexProgram,
  type Expression,
  type NodeId,
  type Statement,
} from '@storystage/ast';
import { TestHost } from '@storystage/editor-contract/testing';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { TileEditor } from './editor.tsx';
import { fixture, IDS } from './fixture.ts';

// Maths and tests in a value's menu, as Alice offers them (the owner's choice of 2 Dec 2026;
// workplan 7.18): chosen, each asks for its sides in turn, and goes in as one step.

let editor: TileEditor | null = null;

function setup(focus: NodeId | null = null) {
  const host = new TestHost(fixture(), { apply: (p, edits) => applyEdits(p, edits) });
  const element = document.createElement('div');
  document.body.append(element);
  editor = new TileEditor();
  act(() => editor!.mount(element, host, { method: IDS.main, selection: [], focus }));
  return { host, user: userEvent.setup(), element };
}

afterEach(() => {
  if (editor) act(() => void editor!.unmount());
  editor = null;
  document.body.innerHTML = '';
});

const body = (host: TestHost) => host.program().types[0]!.methods[0]!.body;
const last = (host: TestHost) => host.announcements.at(-1);
/** A menu choice, `menuitemradio` where the menu marks one, else `menuitem`. */
async function choice(name: string) {
  await screen.findByRole('menu');
  return screen.queryByRole('menuitem', { name }) ?? screen.getByRole('menuitemradio', { name });
}
/** Opens a group in the menu ("maths") and chooses one of its items. */
async function inGroup(user: ReturnType<typeof userEvent.setup>, group: string, name: string) {
  await user.click(await choice(group));
  await user.click(await screen.findByRole('menuitem', { name }));
}

describe('chance in a value’s menu (spec 22, section 7.3)', () => {
  it('asks for both ends of a random whole number', async () => {
    const { host, user } = setup(IDS.note);
    await user.click(screen.getByRole('button', { name: 'count' }));
    await screen.findByRole('menu', { name: 'how many times' });
    await inGroup(user, 'random', 'random whole number from ??? to ???');
    await screen.findByRole('menu', { name: 'from' });
    await user.click(await choice('1'));
    await screen.findByRole('menu', { name: 'to' });
    await user.click(await choice('5'));
    expect(host.changes).toHaveLength(1);
    expect(last(host)).toBe('Add count up to random whole number from 1 to 5');
    // Each end has a pill of its own, so it can be changed.
    expect(body(host).at(-1)).toMatchObject({
      times: { kind: 'randomNumber', gives: 'WholeNumber', from: { value: 1 }, to: { value: 5 } },
    });
  });

  it('asks what to choose from', async () => {
    const { host, user } = setup(IDS.note);
    await user.click(screen.getByRole('button', { name: 'count' }));
    await screen.findByRole('menu', { name: 'how many times' });
    await inGroup(user, 'random', 'random item from ???');
    await screen.findByRole('menu', { name: 'list' });
    await user.click(await choice('A new list'));
    await screen.findByRole('menu', { name: 'item 0' });
    await user.click(await choice('2'));
    await screen.findByRole('menu', { name: 'item 1' });
    await user.click(await choice('5'));
    expect(host.changes).toHaveLength(1);
    expect(last(host)).toBe('Add count up to random item from a list of 2, 5');
  });

  // A test of its own: with the one above it took too long on a busy computer, and its last clicks
  // then landed in the next test's menus.
  it('puts a third in the list with "add ▾", then a sum', async () => {
    const { host, user } = setup(IDS.note);
    const id = idMinter(host.program());
    const whole = (value: number): Expression => ({ id: id(), kind: 'wholeNumber', value });
    const of = { kind: 'story', name: 'WholeNumber' } as const;
    const list: Expression = { id: id(), kind: 'arrayOf', of, items: [whole(2), whole(5)] };
    const count: Statement = {
      id: id(),
      kind: 'count',
      times: { id: id(), kind: 'randomItem', list },
      body: [],
    };
    const at = { parent: IDS.main, slot: 'body', index: body(host).length } as const;
    act(() => void host.apply([{ kind: 'insert', label: '', ...at, node: count }], '', 'blocks'));

    const add = () => screen.getByRole('button', { description: 'add another to list' });
    await user.click(add());
    // It says which one it will be, as Blocks does. A list counts from 0.
    await screen.findByRole('menu', { name: 'item 2' });
    await user.click(await choice('10'));
    expect(host.changes).toHaveLength(2);
    expect(body(host).at(-1)).toMatchObject({
      times: { kind: 'randomItem', list: { items: [{ value: 2 }, { value: 5 }, { value: 10 }] } },
    });
    // Focus stays there, so another can be added at once: here a sum, which asks for its sides.
    await waitFor(() => expect(document.activeElement).toBe(add()));
    await user.keyboard('{Enter}');
    await inGroup(user, 'maths', '??? + ???');
    await screen.findByRole('menu', { name: 'first value' });
    await user.click(await choice('1'));
    await screen.findByRole('menu', { name: 'second value' });
    await user.click(await choice('3'));
    expect(host.changes).toHaveLength(3);
    expect(body(host).at(-1)).toMatchObject({
      times: { list: { items: [{}, {}, {}, { kind: 'arithmetic', op: 'add' }] } },
    });
  });
});

describe('maths and tests in a value’s menu (7.18)', () => {
  it('asks for both sides of "??? + ???" in a new count, then puts it in as one step', async () => {
    const { host, user } = setup(IDS.note);
    await user.click(screen.getByRole('button', { name: 'count' }));
    await screen.findByRole('menu', { name: 'how many times' });
    await inGroup(user, 'maths', '??? + ???');
    await screen.findByRole('menu', { name: 'first value' });
    await user.click(await choice('2'));
    await screen.findByRole('menu', { name: 'second value' });
    // Whole numbers only, inside a whole number.
    expect(screen.queryByRole('menuitem', { name: '0.5' })).toBeNull();
    await user.click(await choice('3'));
    expect(host.changes).toHaveLength(1);
    expect(last(host)).toBe('Add count up to 2 + 3');
    expect(body(host).at(-1)).toMatchObject({
      kind: 'count',
      times: { kind: 'arithmetic', op: 'add', left: { value: 2 }, right: { value: 3 } },
    });
  });

  it('offers no ÷ for a whole number', async () => {
    const { user } = setup(IDS.note);
    await user.click(screen.getByRole('button', { name: 'count' }));
    await screen.findByRole('menu', { name: 'how many times' });
    await user.click(await choice('maths'));
    await screen.findByRole('menuitem', { name: '??? × ???' });
    expect(screen.queryByRole('menuitem', { name: '??? ÷ ???' })).toBeNull();
  });

  it('puts a test in an if’s condition, asking for each side', async () => {
    const { host, user } = setup(IDS.note);
    await user.click(screen.getByRole('button', { name: 'if' }));
    await screen.findByRole('menu', { name: 'condition' });
    await inGroup(user, 'compare', '??? < ???');
    await screen.findByRole('menu', { name: 'first value' });
    await user.click(await choice('1'));
    await user.click(await choice('5'));
    expect(last(host)).toBe('Add if 1 < 5');
    expect(body(host).at(-1)).toMatchObject({
      kind: 'if',
      condition: { kind: 'compare', op: 'less' },
    });
  });

  it('asks for a test inside a test: "not ???" then "??? = ???"', async () => {
    const { host, user } = setup(IDS.note);
    await user.click(screen.getByRole('button', { name: 'while' }));
    await screen.findByRole('menu', { name: 'condition' });
    await inGroup(user, 'and, or, not', 'not ???');
    await screen.findByRole('menu', { name: 'value' });
    await inGroup(user, 'compare', '??? = ???');
    await screen.findByRole('menu', { name: 'first value' });
    await user.click(await choice('2'));
    await user.click(await choice('2'));
    expect(last(host)).toBe('Add while not (2 = 2)');
    expect(host.changes).toHaveLength(1);
  });

  it('puts "??? × ???" from the Questions tab into the value in focus, asking for its sides', async () => {
    const { host, user, element } = setup();
    await user.click(screen.getByRole('tab', { name: 'Questions' }));
    expect(screen.getByRole('option', { name: '??? × ???' }).dataset['callee']).toBe(
      'value:multiply',
    );
    const amount = element.querySelector<HTMLElement>(`[data-place="${IDS.move}/args/amount"]`)!;
    act(() => amount.focus());
    await user.click(screen.getByRole('option', { name: '??? × ???' }));
    await screen.findByRole('menu', { name: 'first value' });
    await user.click(await choice('2'));
    await user.click(await choice('5'));
    expect(host.changes).toHaveLength(1);
    const move = indexProgram(host.program()).get(IDS.move)!.node as unknown as {
      args: Record<string, unknown>;
    };
    expect(move.args['amount']).toMatchObject({
      kind: 'arithmetic',
      op: 'multiply',
      left: { value: 2 },
      right: { value: 5 },
    });
  });

  it('Escape part way puts nothing in', async () => {
    const { host, user } = setup(IDS.note);
    await user.click(screen.getByRole('button', { name: 'count' }));
    await screen.findByRole('menu', { name: 'how many times' });
    await inGroup(user, 'maths', '??? × ???');
    await screen.findByRole('menu', { name: 'first value' });
    await user.keyboard('{Escape}');
    expect(host.changes).toHaveLength(0);
  });
});
