import {
  applyEdits,
  idMinter,
  nodeId,
  type Expression,
  type MethodDecl,
  type Program,
  type Statement,
  type TypeDecl,
} from '@storystage/ast';
import { exampleProduction, type Production } from '@storystage/production';
import { addFilmVariable, addSceneVariable, showVariable } from '@storystage/story-api/editing';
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

/** The example with a whole-number variable made by `add`, shown to the viewer when `shown`. */
function withVariables(
  names: readonly (readonly ['scene' | 'film', name: string, shown: boolean])[],
): Production {
  const p = exampleProduction();
  let program: Program = p.program;
  for (const [of, name, shown] of names) {
    const holds = { kind: 'story', name: 'WholeNumber' } as const;
    const added =
      of === 'film'
        ? addFilmVariable(program, name, holds)!
        : addSceneVariable(program, program.types[0]!.id, name, holds)!;
    program = applyEdits(program, added.edits);
    if (shown) program = applyEdits(program, showVariable(program, added.id, name)!);
  }
  return { ...p, program };
}

describe('Film variables (27.1), and what the viewer sees of either kind', () => {
  const add = async (user: ReturnType<typeof userEvent.setup>, item: string, title: string) => {
    await user.click(screen.getByRole('button', { name: 'New in scene 1' }));
    await user.click(screen.getByRole('menuitem', { name: item }));
    return within(screen.getByRole('dialog', { name: title }));
  };

  it('makes one that shows on the screen, in one step to undo', async () => {
    const user = await open();
    const dialog = await add(user, 'Film variable…', 'New film variable');
    expect(dialog.getByText(/^Every scene can use it and set it\./)).toBeTruthy();
    await user.type(dialog.getByRole('textbox', { name: 'Name' }), 'hasKey');
    expect(dialog.queryByRole('textbox', { name: 'Words the viewer sees' })).toBeNull();
    const shows = dialog.getByRole('switch', { name: 'Show on the screen' });
    expect(document.getElementById(shows.getAttribute('aria-describedby')!)?.textContent).toBe(
      'The viewer sees it in the top right corner, in an interactive film.',
    );
    await user.click(shows);
    // The name's own words, until the maker writes others.
    const seen = dialog.getByRole('textbox', { name: 'Words the viewer sees' });
    expect(seen).toHaveProperty('value', 'Has key');
    await user.clear(seen);
    await user.click(dialog.getByRole('button', { name: 'Add' }));
    expect(seen.getAttribute('aria-invalid')).toBe('true');
    await user.type(seen, 'Has the key{Enter}');
    await waitFor(() => expect(undo().textContent).toBe('Undo: Add film variable hasKey'));

    await user.click(screen.getByRole('button', { name: 'Film variables' }));
    const hasKey = screen.getByRole('group', { name: 'hasKey: whole number, starts as 0' });
    await user.click(within(hasKey).getByRole('menuitem', { name: 'Show on the screen…' }));
    const showing = within(screen.getByRole('dialog', { name: 'Show hasKey on the screen' }));
    expect(showing.getByRole('textbox', { name: 'Words the viewer sees' })).toHaveProperty(
      'value',
      'Has the key',
    );
    await user.click(showing.getByRole('switch', { name: 'Show on the screen' }));
    await user.click(showing.getByRole('button', { name: 'Change' }));
    await waitFor(() => expect(undo().textContent).toMatch(/^Undo: Stop showing hasKey/));
  });

  it('renames and removes one, and says a name the film has already won’t do', async () => {
    const user = await open(withVariables([['film', 'coins', false]]));
    const menu = () => screen.getByRole('button', { name: 'Film variables' });
    const again = await add(user, 'Film variable…', 'New film variable');
    await user.type(again.getByRole('textbox', { name: 'Name' }), 'Coins{Enter}');
    expect(again.getByText('This film already has something called Coins.')).toBeTruthy();
    await user.click(again.getByRole('button', { name: 'Cancel' }));

    await user.click(menu());
    await user.click(screen.getByRole('menuitem', { name: 'Rename film variable…' }));
    const renaming = within(screen.getByRole('dialog', { name: 'Rename film variable coins' }));
    const name = renaming.getByRole('textbox', { name: 'Name' });
    await user.clear(name);
    await user.type(name, 'gems{Enter}');
    await waitFor(() =>
      expect(undo().textContent).toBe('Undo: Rename film variable coins to gems'),
    );
    await user.click(menu());
    await user.click(screen.getByRole('menuitem', { name: 'Remove film variable…' }));
    await waitFor(() => expect(undo().textContent).toBe('Undo: Remove film variable gems'));
    expect(screen.queryByRole('button', { name: 'Film variables' })).toBeNull();
  });

  it('says which scene still uses one', async () => {
    const p = withVariables([['film', 'coins', false]]);
    const coins = p.program.variables![0]!.id;
    const said = p.program.types[0]!.methods[0]!.body[0]! as Statement & { kind: 'call' };
    const mint = idMinter(p.program);
    const read = {
      id: mint(),
      kind: 'filmRef',
      field: coins,
    } as const;
    const program = applyEdits(p.program, [
      { kind: 'setArgument', node: said.id, slot: 'args', param: 'text', value: read, label: '' },
    ]);
    const user = await open({ ...p, program });
    await user.click(screen.getByRole('button', { name: 'Film variables' }));
    await user.click(screen.getByRole('menuitem', { name: 'Remove film variable…' }));
    expect(
      within(await screen.findByRole('dialog')).getByText(
        'coins is still used in scene 1. Take those blocks out first.',
      ),
    ).toBeTruthy();
  });

  it('names a character’s own move that uses one, after the scenes', async () => {
    const p = withVariables([['film', 'coins', false]]);
    const coins = p.program.variables![0]!.id;
    const said = p.program.types[0]!.methods[0]!.body[0]! as Statement & { kind: 'call' };
    const read = (id: string) => ({ id: nodeId(id), kind: 'filmRef', field: coins }) as const;
    const inScene = applyEdits(p.program, [
      {
        kind: 'setArgument',
        node: said.id,
        slot: 'args',
        param: 'text',
        value: read('readone'),
        label: '',
      },
    ]);
    const move: MethodDecl = {
      id: nodeId('waddles'),
      kind: 'method',
      name: 'waddle',
      params: [],
      returns: null,
      body: [
        {
          id: nodeId('setcoins'),
          kind: 'assign',
          target: read('readtwo'),
          value: { id: nodeId('fivecoins'), kind: 'wholeNumber', value: 5 },
        },
      ],
    };
    const penguin: TypeDecl = {
      id: nodeId('penguinclass'),
      kind: 'type',
      name: 'EmperorPenguin',
      extends: { kind: 'story', name: 'Flyer' },
      fields: [],
      methods: [move],
      listeners: [],
    };
    const program = { ...inScene, types: [...inScene.types, penguin] };
    const user = await open({ ...p, program });
    await user.click(screen.getByRole('button', { name: 'Film variables' }));
    await user.click(screen.getByRole('menuitem', { name: 'Remove film variable…' }));
    const dialog = await screen.findByRole('dialog', { name: 'You can’t remove coins yet' });
    expect(
      within(dialog).getByText(
        'coins is still used in scene 1 and emperor penguin’s waddle. Take those blocks out first.',
      ),
    ).toBeTruthy();
  });

  it('says it’s the film’s when a scene variable takes a film variable’s name', async () => {
    const user = await open(
      withVariables([
        ['film', 'coins', false],
        ['scene', 'guesses', false],
      ]),
    );
    const adding = await add(user, 'Scene variable…', 'New scene variable');
    await user.type(adding.getByRole('textbox', { name: 'Name' }), 'Coins{Enter}');
    expect(adding.getByText('This film already has something called Coins.')).toBeTruthy();
    await user.click(adding.getByRole('button', { name: 'Cancel' }));

    await user.click(screen.getByRole('button', { name: 'Scene variables in scene 1' }));
    await user.click(screen.getByRole('menuitem', { name: 'Rename scene variable…' }));
    const renaming = within(screen.getByRole('dialog', { name: /^Rename scene variable/ }));
    const name = renaming.getByRole('textbox', { name: 'Name' });
    await user.clear(name);
    await user.type(name, 'coins{Enter}');
    expect(renaming.getByText('This film already has something called coins.')).toBeTruthy();
  });

  it('lets four show at once, counting the film’s and the scene’s together', async () => {
    const user = await open(
      withVariables([
        ['film', 'a', true],
        ['film', 'b', true],
        ['scene', 'c', true],
        ['scene', 'd', true],
      ]),
    );
    const words = 'Four values already show in scene 1. Turn one off first.';
    for (const [item, title] of [
      ['Scene variable…', 'New scene variable'],
      ['Film variable…', 'New film variable'],
    ] as const) {
      const dialog = await add(user, item, title);
      expect(dialog.getByText(words)).toBeTruthy();
      expect(dialog.getByRole('switch', { name: 'Show on the screen' })).toHaveProperty(
        'disabled',
        true,
      );
      await user.click(dialog.getByRole('button', { name: 'Cancel' }));
    }
    // One of the four can still be changed or turned off.
    await user.click(screen.getByRole('button', { name: 'Scene variables in scene 1' }));
    const c = screen.getByRole('group', { name: /^c:/ });
    await user.click(within(c).getByRole('menuitem', { name: 'Show on the screen…' }));
    const showing = within(screen.getByRole('dialog', { name: 'Show c on the screen' }));
    expect(showing.queryByText(words)).toBeNull();
    expect(showing.getByRole('switch', { name: 'Show on the screen' })).toHaveProperty(
      'disabled',
      false,
    );
  });
});
