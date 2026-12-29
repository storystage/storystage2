import { applyEdits, idMinter, type Expression, type Statement } from '@storystage/ast';
import { exampleProduction, type Production } from '@storystage/production';
import { addSceneVariable } from '@storystage/story-api/editing';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../App.tsx';

// "Scene variable…" in New, and the Scene variables menu (the owner's choice of 2 Dec 2026;
// workplan 7.18; spec 14, 2.7), on S6's shared edits (#912), in D's words.

// Blockly can't draw in a test DOM: a stand-in Blocks editor, as ProductionStage.test.tsx has.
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

async function open(start: Production = exampleProduction()) {
  const user = userEvent.setup();
  render(<App start={start} />);
  await user.click(screen.getByRole('tab', { name: /Production stage/ }));
  return user;
}

/** The example with a scene variable `greeting` that scene 1's script says. */
function withGreeting(): Production {
  const p = exampleProduction();
  const scene = p.program.types[0]!;
  const added = addSceneVariable(p.program, scene.id, 'greeting', { kind: 'story', name: 'Text' })!;
  let program = applyEdits(p.program, added.edits);
  const mint = idMinter(program);
  const script = program.types[0]!.methods[0]!;
  const said = script.body[0]! as Statement & { kind: 'call' };
  const read: Expression = {
    id: mint(),
    kind: 'fieldRef',
    target: { id: mint(), kind: 'this' },
    field: added.id,
  };
  program = applyEdits(program, [
    { kind: 'setArgument', node: said.id, slot: 'args', param: 'text', value: read, label: '' },
  ]);
  return { ...p, program };
}

describe('Scene variables', () => {
  it('adds one from New, each change one undo step, in D’s words', async () => {
    const user = await open();
    // None yet, so no menu of them.
    expect(screen.queryByRole('button', { name: 'Scene variables in scene 1' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'New in scene 1' }));
    await user.click(screen.getByRole('menuitem', { name: 'Scene variable…' }));
    const dialog = screen.getByRole('dialog', { name: 'New scene variable' });
    expect(
      within(dialog).getByText(/Every method and listener in scene 1 can use it/),
    ).toBeTruthy();
    const name = within(dialog).getByRole('textbox', { name: 'Name' });
    await user.clear(name);
    await user.type(name, 'penguin');
    const holds = within(dialog).getByRole('radiogroup', { name: 'What it holds' });
    await user.click(within(holds).getByRole('radio', { name: 'A whole number' }));
    const starts = within(dialog).getByRole('textbox', { name: 'What it starts as' });
    expect(starts).toHaveProperty('value', '0');
    // A name the scene has already, and a start that isn't whole, each say why.
    await user.clear(starts);
    await user.type(starts, '2.5');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(name.getAttribute('aria-invalid')).toBe('true');
    expect(within(dialog).getByText('Use a whole number, such as 0 or 3.')).toBeTruthy();
    await user.clear(name);
    await user.type(name, 'guesses');
    await user.clear(starts);
    await user.type(starts, '0{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(undo().textContent).toBe('Undo: Add scene variable guesses'));

    // Its menu: what it holds and starts as, then change, rename and remove, each one step.
    const menu = () => screen.getByRole('button', { name: 'Scene variables in scene 1' });
    await user.click(menu());
    const guesses = screen.getByRole('group', { name: 'guesses: whole number, starts as 0' });
    await user.click(within(guesses).getByRole('menuitem', { name: 'Change what it starts as…' }));
    const restart = screen.getByRole('dialog', { name: 'What guesses starts as' });
    expect(within(restart).queryByRole('textbox', { name: 'Name' })).toBeNull();
    const value = within(restart).getByRole('textbox', { name: 'What it starts as' });
    await user.clear(value);
    await user.type(value, '3{Enter}');
    await waitFor(() => expect(undo().textContent).toBe('Undo: Change what guesses starts as'));

    await user.click(menu());
    const three = screen.getByRole('group', { name: 'guesses: whole number, starts as 3' });
    await user.click(within(three).getByRole('menuitem', { name: 'Rename scene variable…' }));
    const renaming = screen.getByRole('dialog', { name: 'Rename scene variable guesses' });
    const renamed = within(renaming).getByRole('textbox', { name: 'Name' });
    await user.clear(renamed);
    await user.type(renamed, 'tries{Enter}');
    await waitFor(() =>
      expect(undo().textContent).toBe('Undo: Rename scene variable guesses to tries'),
    );

    await user.click(menu());
    const tries = screen.getByRole('group', { name: 'tries: whole number, starts as 3' });
    await user.click(within(tries).getByRole('menuitem', { name: 'Remove scene variable…' }));
    await waitFor(() => expect(undo().textContent).toBe('Undo: Remove scene variable tries'));
    expect(screen.queryByRole('button', { name: 'Scene variables in scene 1' })).toBeNull();

    // Undo brings it back as it was.
    await user.click(undo());
    await user.click(menu());
    expect(screen.getByRole('group', { name: 'tries: whole number, starts as 3' })).toBeTruthy();
  });

  it('shows and says which of them AI made (spec 14, 3j)', async () => {
    const p = withGreeting();
    const id = p.program.types[0]!.fields.find((f) => f.name === 'greeting')!.id;
    const marked = (ai: 'made' | 'changed') => ({
      ...p,
      program: applyEdits(p.program, [{ kind: 'setAi', node: id, ai, label: '' }]),
    });
    const sections = async (film: Production) => {
      const user = await open(film);
      await user.click(screen.getByRole('button', { name: 'Scene variables in scene 1' }));
      const menu = await screen.findByRole('menu', { name: 'Scene variables in scene 1' });
      const name = within(menu).getByRole('group').getAttribute('aria-labelledby')!;
      return document.getElementById(name)!;
    };
    const made = await sections(marked('made'));
    expect(made.textContent).toMatch(/^greeting: .*, Made with AIAI$/);
    expect(made.querySelector('[title="Made with AI"]')?.getAttribute('aria-hidden')).toBe('true');
    expect(made.querySelector('svg')).toBeNull();
    cleanup();
    const changed = await sections(marked('changed'));
    expect(changed.textContent).toMatch(/, Made with AI, then changedAI$/);
    expect(changed.querySelector('svg path')).not.toBeNull();
    cleanup();
    expect((await sections(p)).textContent).not.toContain('AI');
  });

  it('starts words empty, and true or false as false', async () => {
    const user = await open();
    await user.click(screen.getByRole('button', { name: 'New in scene 1' }));
    await user.click(screen.getByRole('menuitem', { name: 'Scene variable…' }));
    const dialog = screen.getByRole('dialog', { name: 'New scene variable' });
    const holds = within(dialog).getByRole('radiogroup', { name: 'What it holds' });
    await user.click(within(holds).getByRole('radio', { name: 'Text' }));
    expect(within(dialog).getByRole('textbox', { name: 'What it starts as' })).toHaveProperty(
      'value',
      '',
    );
    expect(within(dialog).getByText('Leave it empty to start with no words.')).toBeTruthy();
    await user.click(within(holds).getByRole('radio', { name: 'True or false' }));
    const starts = within(dialog).getByRole('radiogroup', { name: 'What it starts as' });
    expect(within(starts).getByRole('radio', { name: 'false' })).toHaveProperty('checked', true);
    await user.click(within(starts).getByRole('radio', { name: 'true' }));
    const name = within(dialog).getByRole('textbox', { name: 'Name' });
    await user.clear(name);
    await user.type(name, 'found');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(undo().textContent).toBe('Undo: Add scene variable found'));
    await user.click(screen.getByRole('button', { name: 'Scene variables in scene 1' }));
    expect(
      screen.getByRole('group', { name: 'found: true or false, starts as true' }),
    ).toBeTruthy();
  });

  it('says why a start too long to be a number won’t do (S6’s review)', async () => {
    const user = await open();
    await user.click(screen.getByRole('button', { name: 'New in scene 1' }));
    await user.click(screen.getByRole('menuitem', { name: 'Scene variable…' }));
    const dialog = screen.getByRole('dialog', { name: 'New scene variable' });
    const name = within(dialog).getByRole('textbox', { name: 'Name' });
    await user.clear(name);
    await user.type(name, 'big');
    const holds = within(dialog).getByRole('radiogroup', { name: 'What it holds' });
    const starts = () => within(dialog).getByRole('textbox', { name: 'What it starts as' });
    // Past a safe whole number, and past any number at all ("1" 400 times reads as Infinity).
    for (const [kind, typed, why] of [
      ['A whole number', '9007199254740993', 'Use a whole number, such as 0 or 3.'],
      ['A number', '1'.repeat(400), 'Use a number, such as 0 or 2.5.'],
    ] as const) {
      await user.click(within(holds).getByRole('radio', { name: kind }));
      await user.clear(starts());
      await user.click(starts());
      await user.paste(typed);
      await user.click(within(dialog).getByRole('button', { name: 'Add' }));
      expect(within(dialog).getByText(why)).toBeTruthy();
    }
    expect(undo().textContent).not.toMatch(/Add scene variable/);
  });

  it('won’t remove one the code still uses, and says where', async () => {
    const user = await open(withGreeting());
    await user.click(screen.getByRole('button', { name: 'Scene variables in scene 1' }));
    const greeting = // No words to start with is said so, not shown as empty quotes (D's review).
      screen.getByRole('group', { name: 'greeting: text, starts with no words' });
    await user.click(within(greeting).getByRole('menuitem', { name: 'Remove scene variable…' }));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(
        'greeting is still used in When the scene starts. Take those blocks out first.',
      ),
    ).toBeTruthy();
    expect(undo().textContent).not.toMatch(/Remove scene variable/);
  });
});
