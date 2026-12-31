import {
  ProductionSession,
  addObject,
  exampleProduction,
  frameId,
  sceneId,
  withFilmKind,
} from '@storystage/production';
import {
  createPrompterPanel,
  scriptedTransport,
  type PlanStep,
  type PrompterPanel,
} from '@storystage/prompter';
import { testReply } from '@storystage/prompter/testing';
import { checkProgram } from '@storystage/story-api/program-check';
import { ThemeRoot } from '@storystage/ui';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { StudioSource } from '../studio.ts';
import { PrompterAside } from './PrompterAside.tsx';

// Decisions, variables and what an event gives, in the plan and in Change step (spec 04 section
// 6.13). Claude isn't offered these steps yet, so each test puts its own into a plan of S7's panel,
// which checks every one as it's changed.

const step = (s: Partial<PlanStep> = {}, details: Record<string, string> = {}): PlanStep => ({
  words: '',
  kind: 'do',
  actor: 'penguin',
  action: 'move',
  target: '',
  details: Object.entries(
    (s.kind ?? 'do') === 'do' && (s.action ?? 'move') === 'move'
      ? { direction: 'forward', amount: '1', ...details }
      : details,
  ).map(([name, value]) => ({ name, value })),
  line: '',
  sketch: '',
  together: false,
  repeat: 1,
  holds: 0,
  why: '',
  ...s,
});
const move = () => step();
const YES_OR_NO = 'getBooleanFromUser';
const pressed = step({ kind: 'when', actor: 'this', action: 'numberKeyPress' });
const clicked = step({ kind: 'when', actor: 'penguin', action: 'clickOnObject' });
const make = (name: string, type = 'WholeNumber', value = '0') =>
  step({ kind: 'variable', actor: 'this', action: name }, { type, value });
const ask = (kind: 'if' | 'otherwise', holds: number, actor: string, details = {}, s = {}) =>
  step({ kind, actor, action: '', holds, ...s }, details);
const otherwise = (holds: number) => step({ kind: 'otherwise', actor: '', action: '', holds });

/** The panel with `steps` as its plan, put in one by one after a plan Claude could propose. */
async function planned(
  steps: readonly PlanStep[],
  film = withFilmKind(exampleProduction(), 'interactive'),
) {
  const reply = testReply([
    {
      type: 'tool_use',
      id: 't1',
      name: 'propose_plan',
      input: { steps: [step({ why: 'To start.', words: 'The penguin waddles.' })] },
    },
  ]);
  const replies = [reply, testReply([{ type: 'text', text: 'Here’s the plan.' }])];
  const scripted = scriptedTransport(() => replies.shift()!);
  const panel: PrompterPanel<StudioSource> = createPrompterPanel({
    production: new ProductionSession<StudioSource>(film, { check: (p) => checkProgram(p) }),
    transport: {
      status: async () => ({ available: true as const }),
      send: (r, s) => scripted.send(r, s),
    },
    source: 'prompter',
    level: () => 'full',
    scene: () => sceneId('s2'),
    backstageClass: () => null,
  });
  const onAnnounce = vi.fn<(text: string) => void>();
  render(
    <ThemeRoot>
      <PrompterAside
        panel={panel}
        frame={{ id: frameId('f2-1'), number: '2.1' }}
        onAnnounce={onAnnounce}
        world={{ lines: [] }}
      />
    </ThemeRoot>,
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole('radio', { name: 'Show me how' }));
  await user.type(
    screen.getByRole('textbox', { name: 'Ask the Prompter' }),
    'Make a guessing game.',
  );
  await user.click(screen.getByRole('button', { name: 'Send' }));
  const plan = await screen.findByRole('grid', { name: 'Plan before change' });
  // Held steps go in before what holds them, so each `holds` is right as it arrives.
  act(() => {
    panel.deleteStep(0);
    const blocks = steps.map((s, i) => [s, i] as const);
    for (const [s] of blocks.filter(([s]) => s.kind !== 'if' && s.kind !== 'otherwise'))
      panel.addStep(s);
    for (const [s, i] of blocks.filter(([s]) => s.kind === 'if' || s.kind === 'otherwise'))
      panel.addStep(s, i);
  });
  expect(panel.state.plan!.steps.map((s) => s.kind)).toEqual(steps.map((s) => s.kind));
  onAnnounce.mockClear();
  const rows = () => within(plan).getAllByRole('row');
  const said = () => onAnnounce.mock.calls.map((c) => c[0]).join(' | ');
  /** Opens Change step on step `n`, from 1. */
  const change = async (n: number) => {
    await user.click(within(plan).getByRole('button', { name: `Change step ${n}` }));
    return within(await screen.findByRole('dialog', { name: `Change step ${n}` }));
  };
  const save = async () => user.click(screen.getByRole('button', { name: 'Save' }));
  return { panel, plan, rows, said, user, change, save };
}
const list = (dialog: ReturnType<typeof within>, name: string) =>
  dialog.getByRole('combobox', { name }) as HTMLSelectElement;
const chosen = (select: HTMLSelectElement) => select.selectedOptions[0]!.textContent;
const offered = (select: HTMLSelectElement) => [...select.options].map((o) => o.textContent);

/** The Gate's middle (use case 9), with moves for its lines. */
const GATE = [
  make('secret'),
  pressed,
  ask('if', 2, '{number}', { is: 'equal', value: '{secret}' }),
  move(),
  move(),
  ask('otherwise', 1, '{number}', { is: 'less', value: '{secret}' }),
  move(),
  otherwise(1),
  move(),
];

describe('a decision in the plan (spec 04 section 6.13)', () => {
  it('draws one chain, its steps indented once, each row named by the step it’s in', async () => {
    const { panel, rows } = await planned([...GATE, move()]);
    expect(panel.state.plan!.problems).toEqual([]);
    expect(rows().map((r) => r.getAttribute('data-chain'))).toEqual([
      null,
      null,
      'part',
      'part',
      'part',
      'part',
      'part',
      'part',
      'end',
      null,
    ]);
    expect(rows().map((r) => r.getAttribute('data-inside') === 'true')).toEqual(
      [0, 0, 0, 1, 1, 0, 1, 0, 1, 0].map(Boolean),
    );
    const names = rows().map((r) => r.getAttribute('aria-label') ?? '');
    expect(names[2]).toMatch(/^Step 3: If the number pressed .*secret, with steps 4 and 5 inside$/);
    expect(names[3]).toMatch(/^Step 4, inside step 3: /);
    expect(names[7]).toBe('Step 8: Otherwise, with step 9 inside');
    expect(names[8]).toMatch(/^Step 9, inside step 8: /);
    expect(names[9]).toMatch(/^Step 10: /);
  });

  it('ends one chain’s line before an “If” of its own right after it', async () => {
    const { rows } = await planned([
      ask('if', 1, 'penguin', { is: 'true' }, { action: 'isFacing', target: 'fox' }),
      move(),
      ask('if', 1, 'penguin', { is: 'false' }, { action: 'isFacing', target: 'fox' }),
      move(),
    ]);
    expect(rows().map((r) => r.getAttribute('data-chain'))).toEqual(['part', 'end', 'part', 'end']);
  });

  it('asks before a delete that takes other steps, and keeps them all at Keep', async () => {
    const { panel, plan, user, said } = await planned(GATE);
    await user.click(within(plan).getByRole('button', { name: 'Delete step 8' }));
    const asked = await screen.findByRole('dialog', { name: 'Delete step 8?' });
    expect(within(asked).getByText(/Step 9 goes too\..*You can’t undo this\./)).toBeTruthy();
    await user.click(within(asked).getByRole('button', { name: 'Keep' }));
    expect(panel.state.plan!.steps).toHaveLength(9);

    await user.click(within(plan).getByRole('button', { name: 'Delete step 8' }));
    const again = await screen.findByRole('dialog', { name: 'Delete step 8?' });
    await user.click(within(again).getByRole('button', { name: 'Delete' }));
    expect(panel.state.plan!.steps).toHaveLength(7);
    expect(said()).toContain('Step 8 deleted.');
  });

  it('deletes an “If” on its own at once, and says so once, where everyone can read it', async () => {
    const { panel, plan, user, said } = await planned([
      ask('if', 1, 'penguin', { is: 'true' }, { action: 'isFacing', target: 'fox' }),
      move(),
    ]);
    await user.click(within(plan).getByRole('button', { name: 'Delete step 1' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(panel.state.plan!.steps).toHaveLength(1);
    expect(said()).toBe('Step 1 deleted. The step inside it will always happen.');
    expect(screen.getByText('Step 1 deleted. The step inside it will always happen.')).toBeTruthy();
  });

  it('moves an “If” with its chain by the keyboard, and says why an “Otherwise” stays', async () => {
    const { panel, rows, user, said } = await planned([
      ask('if', 1, 'penguin', { is: 'true' }, { action: 'isFacing', target: 'fox' }),
      move(),
      otherwise(1),
      move(),
      step({}, { direction: 'up' }),
    ]);
    // Carries step `n` from the keyboard to where `onto` says, among the places to put it.
    const carry = async (n: number, onto: RegExp) => {
      const at = () => document.activeElement?.getAttribute('aria-label') ?? '';
      act(() => rows()[n - 1]!.focus());
      await user.keyboard('{ArrowRight}{Enter}');
      await waitFor(() => expect(at()).toMatch(/^Insert/));
      for (let i = 0; i < 8 && !onto.test(at()); i++) await user.keyboard('{ArrowDown}');
      expect(at()).toMatch(onto);
      await user.keyboard('{Enter}');
    };
    await carry(3, /^Insert before Step 1/);
    expect(said()).toContain('“Otherwise” stays with its “If”.');
    expect(screen.getByText(/“Otherwise” stays with its “If”\./)).toBeTruthy();
    expect(panel.state.plan!.steps.map((s) => s.kind)).toEqual([
      'if',
      'do',
      'otherwise',
      'do',
      'do',
    ]);
    await carry(1, /^Insert after Step 5/);
    expect(said()).toContain('Step 1 moved to 2.');
    expect(screen.queryByText(/“Otherwise” stays with its “If”\./)).toBeNull();
    expect(panel.state.plan!.steps.map((s) => s.kind)).toEqual([
      'do',
      'if',
      'do',
      'otherwise',
      'do',
    ]);
  });
});

describe('Change step on a decision', () => {
  it('shows who, what’s asked, the answer and the steps inside, in words with no braces', async () => {
    const { change } = await planned(GATE);
    const dialog = await change(3);
    const who = list(dialog, 'Who or what');
    expect(chosen(who)).toBe('the number pressed');
    expect([...who.querySelectorAll('optgroup')].map((g) => g.label)).toEqual([
      'In this scene',
      'Variables',
      'From what just happened',
    ]);
    // Only its value can be asked about, so there's no Question to choose.
    expect(dialog.queryByRole('combobox', { name: 'Question' })).toBeNull();
    expect(chosen(list(dialog, 'Comparison'))).toBe('is equal to');
    expect(offered(list(dialog, 'Comparison'))).toHaveLength(6);
    expect(chosen(list(dialog, 'Value'))).toBe('secret');
    // Its Otherwise comes straight after, so what's inside changes in the plan.
    expect(dialog.queryByRole('spinbutton', { name: /Steps inside/ })).toBeNull();
    expect(dialog.getByText(/^This step has steps 4 and 5 inside\./)).toBeTruthy();
    expect(dialog.queryByRole('checkbox')).toBeNull();
    expect(screen.getByRole('dialog').textContent).not.toMatch(/[{}]/);
  });

  it('asks somebody a question instead, keeping what still fits, and the check passes it', async () => {
    const { panel, change, user, save } = await planned(GATE);
    const dialog = await change(3);
    await user.selectOptions(list(dialog, 'Who or what'), 'penguin');
    await user.selectOptions(list(dialog, 'Question'), 'isFacing');
    // Nobody is asked about themselves.
    expect(offered(list(dialog, 'Who or what else'))).not.toContain('penguin');
    await user.selectOptions(list(dialog, 'Who or what else'), 'fox');
    expect(offered(list(dialog, 'Yes or no'))).toEqual(['Yes', 'No']);
    await user.selectOptions(list(dialog, 'Yes or no'), 'No');
    expect(dialog.queryByLabelText('Value')).toBeNull();
    await save();
    expect(panel.state.plan!.steps[2]).toMatchObject({
      kind: 'if',
      actor: 'penguin',
      action: 'isFacing',
      target: 'fox',
      details: [{ name: 'is', value: 'false' }],
      holds: 2,
    });
    expect(panel.state.plan!.problems).toEqual([]);
    expect(panel.state.plan!.steps[2]!.words).toMatch(/^If penguin isn’t facing fox:$/);
  });

  it('types a number, or picks a variable, for what an answer is compared with', async () => {
    const { panel, change, user, save } = await planned([
      make('score'),
      ask(
        'if',
        1,
        'penguin',
        { is: 'less', value: '2' },
        { action: 'getDistanceTo', target: 'fox' },
      ),
      move(),
      move(),
    ]);
    let dialog = await change(2);
    const typed = dialog.getByRole('spinbutton', { name: 'Value, typed' });
    expect(typed).toHaveProperty('value', '2');
    expect(offered(list(dialog, 'Value'))).toEqual(['A number you type', 'score']);
    await user.selectOptions(list(dialog, 'Value'), 'score');
    expect(dialog.queryByRole('spinbutton', { name: 'Value, typed' })).toBeNull();
    const inside = dialog.getByRole('spinbutton', { name: /Steps inside/ });
    await user.clear(inside);
    await user.type(inside, '2');
    expect(dialog.getByText('This step has steps 3 and 4 inside.')).toBeTruthy();
    await save();
    expect(panel.state.plan!.problems).toEqual([]);
    expect(panel.state.plan!.steps[1]).toMatchObject({ holds: 2 });
    expect(panel.state.plan!.steps[1]!.details).toContainEqual({ name: 'value', value: '{score}' });

    // Back to a number, left empty: it isn't the variable again, nor nothing.
    dialog = await change(2);
    await user.selectOptions(list(dialog, 'Value'), 'A number you type');
    await user.clear(dialog.getByRole('spinbutton', { name: 'Value, typed' }));
    await save();
    expect(panel.state.plan!.steps[1]!.details).toContainEqual({ name: 'value', value: '1' });
  });

  it('makes the last “Otherwise, if” a plain one, and gives it a question again', async () => {
    const { panel, change, user, save } = await planned(GATE.slice(0, 7));
    let dialog = await change(6);
    await user.selectOptions(list(dialog, 'Question'), 'No question: just “Otherwise”');
    expect(dialog.queryByRole('combobox', { name: 'Comparison' })).toBeNull();
    await save();
    expect(panel.state.plan!.steps[5]).toMatchObject({ actor: '', action: '', details: [] });
    expect(panel.state.plan!.steps[5]!.words).toBe('Otherwise:');
    expect(panel.state.plan!.problems).toEqual([]);

    dialog = await change(6);
    await user.selectOptions(list(dialog, 'Who or what'), 'secret');
    await save();
    expect(panel.state.plan!.steps[5]!.words).toMatch(/^Otherwise, if secret is equal to 0:$/);
    expect(panel.state.plan!.problems).toEqual([]);
  });

  it('doesn’t offer “just Otherwise” where another comes after it', async () => {
    const { change } = await planned(GATE);
    const dialog = await change(6);
    expect(dialog.queryByRole('option', { name: /No question/ })).toBeNull();
  });

  it('shows the old random number in a plan that asks it already, and offers it nowhere else', async () => {
    const dice = { a: '1', b: '6', is: 'equal', value: '6' };
    const { panel, change, user, save } = await planned([
      ask('if', 1, 'this', dice, { action: 'getRandomWholeNumber' }),
      move(),
      ask('if', 1, 'this', { message: 'Shall we go?', is: 'true' }, { action: YES_OR_NO }),
      move(),
    ]);
    expect(panel.state.plan!.problems).toEqual([]);
    let dialog = await change(1);
    expect(chosen(list(dialog, 'Question'))).toBe('random whole number from');
    await user.selectOptions(list(dialog, 'Comparison'), 'greater');
    await save();
    expect(panel.state.plan!.steps[0]).toMatchObject({
      action: 'getRandomWholeNumber',
      details: expect.arrayContaining([
        { name: 'a', value: '1' },
        { name: 'b', value: '6' },
        { name: 'is', value: 'greater' },
      ]),
    });
    expect(panel.state.plan!.problems).toEqual([]);
    dialog = await change(3);
    expect(dialog.queryByRole('option', { name: /random/ })).toBeNull();
  });

  // Every list against the plan check: nothing a learner can choose is refused.
  it('makes only steps the plan check passes, whoever is asked and whatever is asked', async () => {
    const { panel, change, user, save } = await planned([
      make('score'),
      make('open', 'Boolean', 'true'),
      clicked,
      ask('if', 1, 'penguin', { is: 'true' }, { action: 'isFacing', target: 'fox' }),
      move(),
    ]);
    const actors = panel.questionActors(3);
    expect(actors).toEqual(expect.arrayContaining(['penguin', '{score}', '{open}', '{model}']));
    const refused: string[] = [];
    for (const actor of actors) {
      const dialog = await change(4);
      await user.selectOptions(list(dialog, 'Who or what'), actor);
      await save();
      const asked = panel.state.plan!.steps[3]!;
      expect(asked.actor).toBe(actor);
      for (const p of panel.state.plan!.problems) refused.push(`${actor}: ${p.message}`);
    }
    for (const q of panel.stepQuestions('{model}', 3)) {
      const dialog = await change(4);
      await user.selectOptions(list(dialog, 'Who or what'), '{model}');
      await user.selectOptions(list(dialog, 'Question'), q.name);
      // Only the learner can say what the viewer is asked, so it starts empty.
      if (q.name === 'getBooleanFromUser')
        await user.type(dialog.getByRole('textbox', { name: 'What to ask' }), 'Shall we go?');
      await save();
      for (const p of panel.state.plan!.problems) refused.push(`{model} ${q.name}: ${p.message}`);
    }
    expect(refused).toEqual([]);
  }, 60_000);
});

describe('Change step on a variable, and on setting one', () => {
  it('changes a variable’s name, what it holds and what it starts as', async () => {
    const { panel, change, user, save } = await planned([make('score')]);
    const dialog = await change(1);
    const name = dialog.getByRole('textbox', { name: 'Name' });
    await user.clear(name);
    await user.type(name, 'points ');
    await user.selectOptions(list(dialog, 'What it holds'), 'Number');
    const starts = dialog.getByRole('spinbutton', { name: 'What it starts as' });
    await user.clear(starts);
    await user.type(starts, '2.5');
    expect(dialog.queryByRole('checkbox', { name: /^At the same time/ })).toBeNull();
    expect(dialog.queryByRole('spinbutton', { name: 'How many times' })).toBeNull();
    await save();
    expect(panel.state.plan!.steps[0]).toMatchObject({
      action: 'points',
      details: [
        { name: 'type', value: 'Number' },
        { name: 'value', value: '2.5' },
      ],
    });
    expect(panel.state.plan!.problems).toEqual([]);
  });

  it('starts true or false as one of the two, and an empty number as it was', async () => {
    const { panel, change, user, save } = await planned([make('score', 'WholeNumber', '3')]);
    let dialog = await change(1);
    await user.clear(dialog.getByRole('spinbutton', { name: 'What it starts as' }));
    await save();
    expect(panel.state.plan!.steps[0]!.details).toContainEqual({ name: 'value', value: '3' });
    dialog = await change(1);
    await user.selectOptions(list(dialog, 'What it holds'), 'Boolean');
    expect(offered(list(dialog, 'What it starts as'))).toEqual(['true', 'false']);
    await save();
    expect(panel.state.plan!.problems).toEqual([]);
  });

  it('sets a variable to a value, adds to it, or makes it random', async () => {
    const { panel, change, user, save } = await planned([
      make('score'),
      make('bonus'),
      make('open', 'Boolean', 'true'),
      step({ kind: 'set', actor: 'this', action: 'score' }, { by: '1' }),
    ]);
    let dialog = await change(4);
    expect(chosen(list(dialog, 'Does what'))).toBe('Add a number to it');
    // D's words: taking a life away is one of the first things a learner tries.
    const by = dialog.getByRole('spinbutton', {
      name: 'Number to add, typed',
      description: 'To take away, use a minus number, such as -1.',
    });
    await user.clear(by);
    await user.type(by, '-1');
    await save();
    expect(panel.state.plan!.steps[3]!.words).toBe('Take 1 from score.');
    expect(panel.state.plan!.problems).toEqual([]);
    dialog = await change(4);
    await user.selectOptions(list(dialog, 'Number to add'), 'bonus');
    await save();
    expect(panel.state.plan!.steps[3]!.words).toBe('Add bonus to score.');

    dialog = await change(4);
    await user.selectOptions(list(dialog, 'Does what'), 'Set it to a random whole number');
    const highest = dialog.getByRole('spinbutton', { name: 'Highest, typed' });
    await user.clear(highest);
    await user.type(highest, '6');
    await save();
    expect(panel.state.plan!.steps[3]!.words).toBe(
      'Set score to a random whole number from 1 to 6.',
    );

    // One that holds true or false can't be added to, nor be a random number.
    dialog = await change(4);
    await user.selectOptions(list(dialog, 'Variable'), 'open');
    expect(offered(list(dialog, 'Does what'))).toEqual(['Set it to a value', 'Ask the viewer']);
    await user.selectOptions(list(dialog, 'Value'), 'false');
    await save();
    expect(panel.state.plan!.steps[3]).toMatchObject({
      action: 'open',
      details: [{ name: 'to', value: 'false' }],
    });
    expect(panel.state.plan!.problems).toEqual([]);
  });
});

describe('Change step on what the viewer sees and is asked (WP27.1, WP27.6)', () => {
  const detailsOf = (panel: PrompterPanel<StudioSource>, i: number) =>
    Object.fromEntries(panel.state.plan!.steps[i]!.details.map((d) => [d.name, d.value]));
  const coins = (details = {}) =>
    step({ kind: 'variable', actor: 'this', action: 'coinsFound' }, details);
  const question = (details: Record<string, string>, action = 'way') =>
    step({ kind: 'set', actor: 'this', action }, details);

  it('keeps which scenes it’s for, and what the viewer sees, when what it holds changes', async () => {
    const { panel, change, user, save } = await planned([
      coins({ type: 'WholeNumber', value: '3', for: 'film', shown: 'Coins' }),
    ]);
    const dialog = await change(1);
    await user.selectOptions(list(dialog, 'What it holds'), 'Number');
    await save();
    expect(detailsOf(panel, 0)).toEqual({
      type: 'Number',
      value: '3',
      for: 'film',
      shown: 'Coins',
    });
    expect(panel.state.plan!.problems).toEqual([]);
  });

  it('makes a variable for the whole film, and shows it with words of the learner’s', async () => {
    const { panel, change, user, save } = await planned([
      coins({ type: 'WholeNumber', value: '0' }),
    ]);
    let dialog = await change(1);
    expect(chosen(list(dialog, 'Which scenes'))).toBe('This scene');
    expect(dialog.queryByRole('textbox', { name: 'Words the viewer sees' })).toBeNull();
    await user.selectOptions(list(dialog, 'Which scenes'), 'The whole film');
    await user.click(dialog.getByRole('checkbox', { name: 'Show on the screen' }));
    await save();
    // With no words typed, it's the variable's name.
    expect(panel.state.plan!.steps[0]!.words).toBe(
      'Make a film variable, coinsFound: a whole number that starts as 0, shown on the screen as “Coins found”.',
    );
    dialog = await change(1);
    await user.type(dialog.getByRole('textbox', { name: 'Words the viewer sees' }), 'Gold');
    await save();
    expect(detailsOf(panel, 0)).toMatchObject({ for: 'film', shown: 'Gold' });
    expect(panel.state.plan!.problems).toEqual([]);
    dialog = await change(1);
    await user.click(dialog.getByRole('checkbox', { name: 'Show on the screen' }));
    await save();
    expect(detailsOf(panel, 0)).not.toHaveProperty('shown');
  });

  it('has which button, the words on it and how fast, and leaves out what’s empty', async () => {
    const press = { kind: 'when', actor: 'scene', action: 'buttonPress' } as const;
    const { panel, change, user, save } = await planned([
      step({ kind: 'when', action: 'steerWithJoystick' }),
      step(press, { button: 'button1' }),
    ]);
    let dialog = await change(2);
    // A button isn't about anybody.
    expect(dialog.queryByRole('combobox', { name: 'Who' })).toBeNull();
    const which = list(dialog, 'which button');
    expect([chosen(which), offered(which)]).toEqual(['button 1', ['button 1', 'button 2']]);
    await user.selectOptions(which, 'button 2');
    await user.type(dialog.getByRole('textbox', { name: 'words on the button' }), 'Jump');
    await save();
    expect(detailsOf(panel, 1)).toEqual({ button: 'button2', buttonWords: 'Jump' });
    expect(panel.state.plan!.steps[1]!.words).toBe('When button 2, which says “Jump”, is pressed.');

    dialog = await change(2);
    await user.clear(dialog.getByRole('textbox', { name: 'words on the button' }));
    await save();
    expect(detailsOf(panel, 1)).toEqual({ button: 'button2' });

    dialog = await change(1);
    await user.type(dialog.getByRole('spinbutton', { name: 'how fast' }), '3');
    await save();
    expect(detailsOf(panel, 0)).toEqual({ speed: '3' });
    dialog = await change(1);
    await user.clear(dialog.getByRole('spinbutton', { name: 'how fast' }));
    await save();
    expect(detailsOf(panel, 0)).toEqual({});
    expect(panel.state.plan!.problems).toEqual([]);
  });

  it('says to choose a button, where the step has none or one there isn’t', async () => {
    const press = { kind: 'when', actor: 'scene', action: 'buttonPress' } as const;
    const { panel, change, user, save } = await planned([
      step(press),
      step(press, { button: 'button3' }),
    ]);
    for (const n of [1, 2]) {
      const which = list(await change(n), 'which button');
      expect([chosen(which), offered(which)]).toEqual([
        'Choose…',
        ['Choose…', 'button 1', 'button 2'],
      ]);
      await user.selectOptions(which, 'button 1');
      expect(offered(which)).toEqual(['button 1', 'button 2']);
      await save();
      expect(detailsOf(panel, n - 1)).toEqual({ button: 'button1' });
    }
  });

  it('asks the viewer, by typing or by choosing, and the check passes each', async () => {
    const { panel, change, user, save } = await planned([
      make('way', 'Text', ''),
      question({ to: 'left' }),
    ]);
    let dialog = await change(2);
    await user.selectOptions(list(dialog, 'Does what'), 'Ask the viewer');
    const asked = dialog.getByRole('textbox', {
      name: 'What to ask',
      description:
        'Ask about the story, not the player. Don’t ask for a name, an age or anything private.',
    });
    await user.type(asked, 'Which way?');
    expect(chosen(list(dialog, 'How they answer'))).toBe('They type an answer');
    await save();
    expect(detailsOf(panel, 1)).toEqual({ ask: 'Which way?' });
    expect(panel.state.plan!.problems).toEqual([]);

    dialog = await change(2);
    await user.selectOptions(list(dialog, 'How they answer'), 'They choose from 3 answers');
    for (const [i, words] of ['the forest', 'the cave', 'home'].entries())
      await user.type(dialog.getByRole('textbox', { name: `Choice ${i + 1}` }), words);
    await save();
    expect(panel.state.plan!.steps[1]!.words).toBe(
      'Ask the viewer “Which way?”, with “the forest”, “the cave” or “home” to choose from, and set way to the answer.',
    );
    expect(panel.state.plan!.problems).toEqual([]);

    // Fewer keeps the first ones, and typing takes them all out.
    dialog = await change(2);
    await user.selectOptions(list(dialog, 'How they answer'), 'They choose from 2 answers');
    await save();
    expect(detailsOf(panel, 1)).toEqual({
      ask: 'Which way?',
      choice1: 'the forest',
      choice2: 'the cave',
    });
    dialog = await change(2);
    await user.selectOptions(list(dialog, 'How they answer'), 'They type an answer');
    await save();
    expect(detailsOf(panel, 1)).toEqual({ ask: 'Which way?' });
  });

  it('keeps the question for another variable, with choices only where it holds text', async () => {
    const { panel, change, user, save } = await planned([
      make('way', 'Text', ''),
      make('age'),
      question({ ask: 'Which way?', choice1: 'left', choice2: 'right' }),
    ]);
    const dialog = await change(3);
    await user.selectOptions(list(dialog, 'Variable'), 'age');
    expect(dialog.queryByRole('combobox', { name: 'How they answer' })).toBeNull();
    await save();
    expect(detailsOf(panel, 2)).toEqual({ ask: 'Which way?' });
    expect(panel.state.plan!.problems).toEqual([]);
  });

  it('offers neither in a linear film, and still shows one a plan has', async () => {
    const { change, user } = await planned(
      [make('way', 'Text', ''), question({ to: 'left' }), question({ ask: 'Which way?' })],
      withFilmKind(exampleProduction(), 'linear'),
    );
    let dialog = await change(1);
    expect(dialog.queryByRole('checkbox', { name: 'Show on the screen' })).toBeNull();
    await user.click(dialog.getByRole('button', { name: 'Cancel' }));
    dialog = await change(2);
    expect(dialog.queryByRole('combobox', { name: 'Does what' })).toBeNull();
    await user.click(dialog.getByRole('button', { name: 'Cancel' }));
    dialog = await change(3);
    expect(chosen(list(dialog, 'Does what'))).toBe('Ask the viewer');
  });
});

describe('Change step with what an event gives', () => {
  it('offers the one clicked to act, by its words, with the blocks it can do', async () => {
    const { panel, change, user, save } = await planned([clicked, move()]);
    const dialog = await change(2);
    const who = list(dialog, 'Who');
    expect(offered(who)).toContain('the one clicked');
    await user.selectOptions(who, 'the one clicked');
    await save();
    expect(panel.state.plan!.steps[1]).toMatchObject({ actor: '{model}', action: 'move' });
    expect(panel.state.plan!.problems).toEqual([]);
  });

  it('puts a value among a step’s words, and not in a spoken line’s', async () => {
    const { change, user } = await planned([
      make('guesses'),
      step({ action: 'say' }, { text: 'You took' }),
    ]);
    const dialog = await change(2);
    const names = dialog.getByRole('group', { name: /^Add a value: / });
    await user.click(within(names).getByRole('button', { name: 'guesses' }));
    expect(dialog.getByRole('textbox')).toHaveProperty('value', 'You took {guesses}');
    await user.selectOptions(list(dialog, 'Does what'), 'speakLine');
    expect(dialog.queryByRole('group', { name: /^Add a value: / })).toBeNull();
  });

  it('keeps a number a plain field where no variable is there', async () => {
    const { change } = await planned([move()]);
    const dialog = await change(1);
    expect(dialog.getAllByRole('spinbutton').length).toBeGreaterThan(0);
    expect(dialog.queryByRole('option', { name: 'A number you type' })).toBeNull();
  });

  // Every setting a name can fill, on every block, against the plan check.
  it('offers a variable only for settings that can take one', async () => {
    const { panel } = await planned([make('score'), clicked, move()]);
    const refused = new Set<string>();
    for (const actor of ['this', 'penguin', '{model}'])
      for (const block of panel.stepBlocks(actor, 2))
        for (const input of block.inputs) {
          if (input.type !== 'Number' && input.type !== 'WholeNumber') continue;
          const details = block.inputs
            .filter((i) => i.objects === null)
            .map((i) => ({ name: i.name, value: i.name === input.name ? '{score}' : '1' }));
          act(() => void panel.changeStep(2, { actor, action: block.name, details, target: '' }));
          for (const p of panel.state.plan!.problems)
            if (p.message.includes('score'))
              refused.add(`${block.name} ${input.name}: ${p.message}`);
        }
    expect([...refused]).toEqual([]);
  });
});

describe('a plan in a scene with 3D text and a 3D shape (S5, 30 Dec 2026)', () => {
  /** Both as Backstage adds them. */
  const film = () =>
    (
      [
        { name: 'sign', class: 'Text', model: { standIn: 'Keep out', shape: 'text' } },
        { name: 'ball', class: 'Prop', model: { standIn: 'Ball', shape: 'ball' } },
      ] as const
    ).reduce(
      (p, o) => {
        const s2 = sceneId('s2');
        const { transform } = p.scenes.find((s) => s.id === s2)!.setup.objects[0]!;
        const added = addObject(p, s2, { ...o, transform }, `Add ${o.name}`);
        if (!added.ok) throw new Error(added.refusal.code);
        return added.step.production;
      },
      withFilmKind(exampleProduction(), 'interactive'),
    );

  it('opens, says each step, and offers both in Change step', async () => {
    const { panel, rows, change, save, user } = await planned(
      [
        step({ kind: 'when', actor: 'ball', action: 'clickOnObject' }),
        step({ actor: 'sign', action: 'setValue' }, { text: 'Well done' }),
        step({ actor: 'ball' }),
        step({ action: 'turnToFace', target: 'ball' }),
      ],
      film(),
    );
    expect(panel.state.plan!.problems).toEqual([]);
    const names = rows().map((r) => r.getAttribute('aria-label') ?? '');
    expect(names[0]).toContain('ball');
    expect(names[1]).toContain('Well done');
    const dialog = await change(3);
    expect(offered(list(dialog, 'Who'))).toEqual(expect.arrayContaining(['sign', 'ball']));
    await user.selectOptions(list(dialog, 'Who'), 'sign');
    await save();
    expect(panel.state.plan!.steps[2]!.actor).toBe('sign');
    expect(panel.state.plan!.problems).toEqual([]);
  });
});
