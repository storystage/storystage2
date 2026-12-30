import { applyEdits, idMinter, type Expression, type TypeRef } from '@storystage/ast';
import { exampleProduction, type Production } from '@storystage/production';
import { addSceneList } from '@storystage/story-api/editing';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../App.tsx';

// A list that a scene remembers, made and changed in the scene variables' dialog (workplan 27.9;
// spec 22, section 2.2), on S6's shared edits, in D's words.

// Blockly can't draw in a test DOM: a stand-in Blocks editor, as sceneVariables.test.tsx has.
vi.mock('@storystage/blocks', () => ({
  createBlocksEditor: () => ({
    id: 'blocks',
    displayName: 'Blocks',
    mount: (element: HTMLElement) => {
      element.textContent = 'blocks';
    },
    unmount: () => ({ method: null, selection: [], focus: null }),
    openMethod: () => {},
    setPalette: () => {},
    foldPalette: () => {},
    setScriptLines: () => {},
    highlight: () => {},
    focus: () => {},
    selection: () => [],
    command: () => false,
  }),
}));

const undo = () =>
  within(screen.getByRole('toolbar', { name: 'Undo and redo' })).getByRole('button', {
    name: /^Undo/,
  });
const menu = () => screen.getByRole('button', { name: 'Scene variables in scene 1' });
const box = (dialog: HTMLElement, name: string) =>
  within(dialog).getByRole('textbox', { name }) as HTMLInputElement;
const COUNTS = 'A list counts from 0, so its first item is item 0.';
const KEEPS = 'The list keeps this many items while the scene plays.';

async function open(start: Production = exampleProduction()) {
  const user = userEvent.setup();
  render(<App start={start} />);
  await user.click(screen.getByRole('tab', { name: /Production stage/ }));
  /** A box's words changed, whatever it had. */
  const retype = async (at: HTMLElement, typed: string) => {
    await user.clear(at);
    if (typed) await user.type(at, typed);
  };
  return { user, retype };
}

/** The new scene variable dialog, with A list chosen. */
async function newList() {
  const opened = await open();
  const { user } = opened;
  await user.click(screen.getByRole('button', { name: 'New in scene 1' }));
  await user.click(screen.getByRole('menuitem', { name: 'Scene variable…' }));
  const dialog = screen.getByRole('dialog', { name: 'New scene variable' });
  await user.click(within(dialog).getByRole('radio', { name: 'A list' }));
  return { ...opened, dialog };
}

/** The example with a list `squares` in scene 1, of these items. */
function withList(of: TypeRef, items: (mint: () => string) => object[]): Production {
  const p = exampleProduction();
  const mint = idMinter(p.program);
  const made = items(mint) as Expression[];
  const type = p.program.types[0]!;
  const start = made[0]?.kind === 'wholeNumber' ? made : [];
  const whole = { kind: 'story', name: 'WholeNumber' } as const;
  const blank: Expression = { id: mint(), kind: 'wholeNumber', value: 0 };
  const added = addSceneList(
    p.program,
    type.id,
    'squares',
    whole,
    start.length > 0 && start.length <= 100 ? start : [blank],
  )!;
  // What an import can bring, that nobody can make here: an empty one, a long one, or of objects.
  const program = applyEdits(p.program, added.edits);
  return {
    ...p,
    program: {
      ...program,
      types: program.types.map((t) => ({
        ...t,
        fields: t.fields.map((f) =>
          f.id === added.id
            ? {
                ...f,
                type: { kind: 'array' as const, of },
                initial: { id: mint(), kind: 'arrayOf' as const, of, items: made },
              }
            : f,
        ),
      })),
    },
  };
}
const WHOLE: TypeRef = { kind: 'story', name: 'WholeNumber' };
const wholes =
  (...values: number[]) =>
  (mint: () => string) =>
    values.map((value) => ({ id: mint(), kind: 'wholeNumber', value }));

describe('a list that a scene remembers', () => {
  it('is made with two answers, and says in the menu what it is', async () => {
    const { user, retype, dialog } = await newList();
    expect(within(dialog).getByRole('radiogroup', { name: 'One thing, or a list?' })).toBeTruthy();
    // Said even while the rows it's about are folded away.
    expect(within(dialog).getByText(COUNTS)).toBeTruthy();
    expect(within(dialog).getByText(KEEPS)).toBeTruthy();
    // The rows are folded away, so there are no more stops on the way to Add.
    expect(within(dialog).queryByRole('textbox', { name: 'Item 0' })).toBeNull();
    await retype(box(dialog, 'Name'), 'squares');
    await retype(box(dialog, 'How many items?'), '9{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(undo().textContent).toBe('Undo: Add scene variable squares');
    await user.click(menu());
    expect(screen.getByRole('group', { name: 'squares: a list of 9 whole numbers' })).toBeTruthy();
  });

  it('changes single items, which keep what was typed while how many changes', async () => {
    const { user, retype, dialog } = await newList();
    await retype(box(dialog, 'Name'), 'squares');
    await retype(box(dialog, 'How many items?'), '9');
    const fold = within(dialog).getByRole('button', { name: 'Change single items' });
    expect(fold.getAttribute('aria-expanded')).toBe('false');
    await user.click(fold);
    expect(fold.getAttribute('aria-expanded')).toBe('true');
    await retype(box(dialog, 'Item 8'), '5');
    // From 9 to 12, by way of 1; and what each starts as changes only the others.
    await retype(box(dialog, 'How many items?'), '12');
    expect(box(dialog, 'Item 8').value).toBe('5');
    await retype(box(dialog, 'Each item starts as'), '2');
    expect(box(dialog, 'Item 11').value).toBe('2');
    expect(box(dialog, 'Item 8').value).toBe('5');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    // Opened again, it's as it was left, and one step changes how many as well.
    await user.click(menu());
    const squares = screen.getByRole('group', { name: 'squares: a list of 12 whole numbers' });
    await user.click(within(squares).getByRole('menuitem', { name: 'Change what it starts as…' }));
    const again = screen.getByRole('dialog', { name: 'What squares starts as' });
    expect(within(again).getByText(COUNTS)).toBeTruthy();
    expect(within(again).queryByRole('radio', { name: 'A list' })).toBeNull();
    expect(box(again, 'Each item starts as').value).toBe('2');
    await user.click(within(again).getByRole('button', { name: 'Change single items' }));
    expect(box(again, 'Item 8').value).toBe('5');
    await retype(box(again, 'How many items?'), '1{Enter}');
    await waitFor(() => expect(undo().textContent).toBe('Undo: Change what squares starts as'));
    await user.click(menu());
    expect(screen.getByRole('group', { name: 'squares: a list of 1 whole number' })).toBeTruthy();
  });

  it('opens the rows at the first that won’t do, and stays open while it’s put right', async () => {
    const { user, retype, dialog } = await newList();
    await retype(box(dialog, 'Name'), 'squares');
    const fold = within(dialog).getByRole('button', { name: 'Change single items' });
    await user.click(fold);
    await retype(box(dialog, 'Item 1'), '1.5');
    await retype(box(dialog, 'Item 2'), 'x');
    await user.click(fold);
    expect(within(dialog).queryByRole('textbox', { name: 'Item 1' })).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    const wrong = box(dialog, 'Item 1');
    await waitFor(() => expect(document.activeElement).toBe(wrong));
    expect(wrong.getAttribute('aria-invalid')).toBe('true');
    expect(box(dialog, 'Item 0').getAttribute('aria-invalid')).toBeNull();
    expect(within(dialog).getAllByText('Use a whole number, such as 0 or 3.')).toHaveLength(2);
    await retype(wrong, '1');
    await retype(box(dialog, 'Item 2'), '2');
    expect(box(dialog, 'Item 2').value).toBe('2');
    await user.type(box(dialog, 'Item 2'), '{Enter}');
    await waitFor(() => expect(undo().textContent).toBe('Undo: Add scene variable squares'));
  });

  it('says why that many items won’t do', async () => {
    const { user, retype, dialog } = await newList();
    await retype(box(dialog, 'Name'), 'squares');
    const count = box(dialog, 'How many items?');
    for (const [typed, why] of [
      ['0', 'Use a whole number from 1 to 100.'],
      ['101', 'A list can have 100 items at most.'],
    ] as const) {
      await retype(count, typed);
      await user.click(within(dialog).getByRole('button', { name: 'Add' }));
      await waitFor(() => expect(document.activeElement).toBe(count));
      expect(within(dialog).getByText(`${why} ${KEEPS}`)).toBeTruthy();
    }
    expect(undo().textContent).not.toMatch(/Add scene variable/);
  });

  it('holds text or true and false too', async () => {
    const { user, retype, dialog } = await newList();
    const holds = within(dialog).getByRole('radiogroup', { name: 'What each item holds' });
    await user.click(within(holds).getByRole('radio', { name: 'True or false' }));
    await retype(box(dialog, 'Name'), 'found');
    await user.click(within(dialog).getByRole('button', { name: 'Change single items' }));
    const second = within(dialog).getByRole('radiogroup', { name: 'Item 1' });
    await user.click(within(second).getByRole('radio', { name: 'true' }));
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await user.click(menu());
    const found = screen.getByRole('group', { name: 'found: a list of 3 true-or-false values' });
    await user.click(within(found).getByRole('menuitem', { name: 'Change what it starts as…' }));
    const again = screen.getByRole('dialog', { name: 'What found starts as' });
    await user.click(within(again).getByRole('button', { name: 'Change single items' }));
    const chosen = [0, 1, 2].map(
      (i) =>
        (
          within(within(again).getByRole('radiogroup', { name: `Item ${i}` })).getByRole('radio', {
            name: 'true',
          }) as HTMLInputElement
        ).checked,
    );
    expect(chosen).toEqual([false, true, false]);
  });
});

describe('a list from an imported world', () => {
  const actions = async (film: Production, name: string) => {
    const { user, retype } = await open(film);
    await user.click(menu());
    const group = screen.getByRole('group', { name });
    const items = within(group)
      .getAllByRole('menuitem')
      .map((i) => i.textContent);
    return { user, retype, group, items };
  };
  const ALL = ['Change what it starts as…', 'Rename scene variable…', 'Remove scene variable…'];

  it('can stay longer than 100, or be made shorter', async () => {
    const long = withList(WHOLE, wholes(...Array.from({ length: 120 }, () => 0)));
    const { user, retype, group, items } = await actions(
      long,
      'squares: a list of 120 whole numbers',
    );
    expect(items).toEqual(ALL);
    await user.click(within(group).getByRole('menuitem', { name: ALL[0]! }));
    const dialog = screen.getByRole('dialog', { name: 'What squares starts as' });
    await retype(box(dialog, 'Each item starts as'), '1{Enter}');
    await waitFor(() => expect(undo().textContent).toBe('Undo: Change what squares starts as'));
  });

  it('can be given items when it’s empty', async () => {
    const { user, retype, group } = await actions(
      withList(WHOLE, () => []),
      'squares: an empty list',
    );
    await user.click(within(group).getByRole('menuitem', { name: ALL[0]! }));
    const dialog = screen.getByRole('dialog', { name: 'What squares starts as' });
    await retype(box(dialog, 'How many items?'), '2{Enter}');
    await waitFor(() => expect(undo().textContent).toBe('Undo: Change what squares starts as'));
  });

  it('of objects can be renamed and removed, but not started another way', async () => {
    const film = withList({ kind: 'story', name: 'Model' }, (mint) => [
      { id: mint(), kind: 'none' },
      { id: mint(), kind: 'none' },
    ]);
    const { items } = await actions(film, 'squares: a list of 2 objects');
    expect(items).toEqual(ALL.slice(1));
  });
});
