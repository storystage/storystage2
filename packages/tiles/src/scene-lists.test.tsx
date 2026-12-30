import { applyEdits, idMinter, type NodeId, type Program } from '@storystage/ast';
import { TestHost } from '@storystage/editor-contract/testing';
import { addSceneList, blankItems } from '@storystage/story-api/editing';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { TileEditor } from './editor.tsx';
import { fixture, IDS } from './fixture.ts';

// A list that a scene remembers (workplan 27.9; spec 14, 2.7.1; spec 22, 2.2).

const WHOLE = { kind: 'story', name: 'WholeNumber' } as const;
const FROM_ZERO = 'A list counts from 0, so its first item is item 0.';

let editor: TileEditor | null = null;

/** The fixture, its scene with a list of nine whole numbers for each of `names`. */
function setup(...names: string[]) {
  let program = fixture();
  const ids: NodeId[] = [];
  const scene = program.types[0]!.id;
  for (const name of names) {
    const items = blankItems(WHOLE, 9, idMinter(program));
    const added = addSceneList(program, scene, name, WHOLE, items)!;
    program = applyEdits(program, added.edits);
    ids.push(added.id);
  }
  return { host: open(program), user: userEvent.setup(), ids };
}

function open(program: Program) {
  const host = new TestHost(program, { apply: (p, edits) => applyEdits(p, edits) });
  const element = document.createElement('div');
  document.body.append(element);
  editor = new TileEditor();
  act(() => editor!.mount(element, host, { method: IDS.main, selection: [], focus: IDS.note }));
  return host;
}

afterEach(() => {
  if (editor) act(() => void editor!.unmount());
  editor = null;
  document.body.innerHTML = '';
});

const tile = (name: string) => screen.queryByRole('button', { name });
const body = (host: TestHost) => host.program().types[0]!.methods[0]!.body;
const last = (host: TestHost) => host.announcements.at(-1);
async function choice(name: string) {
  await screen.findByRole('menu');
  return screen.queryByRole('menuitem', { name }) ?? screen.getByRole('menuitemradio', { name });
}

describe('lists in Tiles', () => {
  it('has "set item" only while the scene has a list', () => {
    setup();
    expect(tile('set')).toBeTruthy();
    expect(tile('set item')).toBeNull();
    act(() => void editor!.unmount());
    document.body.innerHTML = '';
    setup('squares');
    expect(tile('set item')).toBeTruthy();
  });

  it('has "set item" for a method’s own list too, as an Alice world may have', () => {
    const program = fixture();
    const id = idMinter(program);
    const type = { kind: 'array', of: WHOLE } as const;
    const list = {
      ...({ id: id(), kind: 'local', name: 'counts', type } as const),
      value: { id: id(), kind: 'arrayOf', of: WHOLE, items: blankItems(WHOLE, 2, id) },
    } as const;
    const place = { parent: IDS.main, slot: 'body', index: 0 } as const;
    open(applyEdits(program, [{ kind: 'insert', ...place, node: list, label: '' }]));
    expect(tile('set item')).toBeTruthy();
  });

  it('changes one item: which, counting from 0 and saying so, then what to', async () => {
    const { host, user, ids } = setup('squares');
    await user.click(tile('set item')!);
    // One list, so there's nothing to ask about it.
    const which = await screen.findByRole('menu', { name: 'which item' });
    expect(screen.getByText(FROM_ZERO)).toBeTruthy();
    expect(which.getAttribute('aria-describedby')).toBe(screen.getByText(FROM_ZERO).id);
    expect(within(which).getByRole('menuitemradio', { name: '0' })).toBeTruthy();
    expect(within(which).queryByRole('menuitem', { name: '9' })).toBeNull();
    await user.click(await choice('4'));
    await screen.findByRole('menu', { name: 'value' });
    expect(screen.queryByText(FROM_ZERO)).toBeNull();
    await user.click(await choice('1'));
    expect(host.changes).toHaveLength(1);
    expect(last(host)).toBe('Add set item 4 of squares to 1');
    expect(body(host).at(-1)).toMatchObject({
      kind: 'assign',
      target: { kind: 'arrayItem', array: { field: ids[0] }, index: { value: 4 } },
      value: { value: 1 },
    });
  });

  it('asks which list when there are two', async () => {
    const { host, user } = setup('squares', 'scores');
    await user.click(tile('set item')!);
    await screen.findByRole('menu', { name: 'Which list' });
    await user.click(await choice('scores'));
    await screen.findByRole('menu', { name: 'which item' });
    await user.click(await choice('0'));
    await screen.findByRole('menu', { name: 'value' });
    await user.click(await choice('2'));
    expect(last(host)).toBe('Add set item 0 of scores to 2');
  });

  it('offers the whole list and one item in "set" as well', async () => {
    const { host, user } = setup('squares', 'scores');
    await user.click(tile('set')!);
    await screen.findByRole('menu', { name: 'Which variable to set' });
    await user.click(await choice('an item of squares'));
    await screen.findByRole('menu', { name: 'which item' });
    await user.keyboard('{Escape}');
    expect(host.changes).toHaveLength(0);
    await user.click(tile('set')!);
    await user.click(await choice('squares'));
    await screen.findByRole('menu', { name: 'value' });
    await user.click(await choice('scores'));
    expect(last(host)).toBe('Add set squares to scores');
  });

  it('reads one item and counts them, in a loop’s times', async () => {
    const { host, user } = setup('squares');
    await user.click(tile('count')!);
    await screen.findByRole('menu', { name: 'how many times' });
    await user.click(await choice('how many in squares'));
    expect(last(host)).toBe('Add count up to how many in squares');
    await user.click(tile('count')!);
    await user.click(await choice('an item of squares'));
    await screen.findByRole('menu', { name: 'which item' });
    await user.click(await choice('8'));
    expect(last(host)).toBe('Add count up to item 8 of squares');
  });

  it('takes a typed item, but none below 0', async () => {
    const { host, user } = setup('squares');
    await user.click(tile('count')!);
    await user.click(await choice('an item of squares'));
    await user.click(await choice('Other whole number…'));
    const field = await screen.findByRole('textbox', { name: 'which item' });
    expect(screen.getByText(FROM_ZERO)).toBeTruthy();
    await user.type(field, '-1{Enter}');
    expect((await screen.findByRole('alert')).textContent).toBe('That needs 0 or more.');
    await user.clear(field);
    await user.type(field, '12{Enter}');
    expect(last(host)).toBe('Add count up to item 12 of squares');
  });

  it('loops through one, and the item is what the list holds', async () => {
    const { host, user } = setup('squares');
    await user.click(tile('for each in')!);
    await screen.findByRole('menu', { name: 'list' });
    await user.click(await choice('squares'));
    expect(host.changes).toHaveLength(1);
    expect(body(host).at(-1)).toMatchObject({ kind: 'forEach', item: { type: WHOLE } });
  });

  it('can all be done by keyboard', async () => {
    const { host, user } = setup('squares');
    tile('set item')!.focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('menu', { name: 'which item' });
    // It opens on 0; two down is 2.
    await waitFor(() => expect(document.activeElement?.textContent).toBe('0'));
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    await screen.findByRole('menu', { name: 'value' });
    await waitFor(() => expect(document.activeElement?.textContent).toBe('1'));
    await user.keyboard('{Enter}');
    expect(last(host)).toBe('Add set item 2 of squares to 1');
  });

  it('opens on the item chosen before, so Enter keeps it', async () => {
    const { host, user } = setup('squares');
    await user.click(tile('set item')!);
    await screen.findByRole('menu', { name: 'which item' });
    await user.click(await choice('4'));
    await screen.findByRole('menu', { name: 'value' });
    await user.click(await choice('1'));
    screen.getByRole('button', { name: '4' }).focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('menu');
    await waitFor(() => expect(document.activeElement?.getAttribute('role')).toMatch(/^menuitem/));
    expect(document.activeElement?.textContent).toBe('4');
    await user.keyboard('{Enter}');
    expect(body(host).at(-1)).toMatchObject({ target: { index: { value: 4 } } });
  });
});
