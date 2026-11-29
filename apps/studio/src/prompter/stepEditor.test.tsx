import type { PlanStep, StepBlock } from '@storystage/prompter';
import { ThemeRoot } from '@storystage/ui';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { StepEditor, type StepChoices, type StepWorld } from './StepEditor.tsx';

// A step whose actor is a joint, `penguin.head` (spec 04 section 6.11; S7's #802): the Who list
// keeps it and words it as the editors do, "penguin’s head", not as an object not in the scene.

const TURN: StepBlock = { name: 'turn', words: 'turn', own: false, inputs: [], details: [] };

const step = (actor: string): PlanStep => ({
  words: 'penguin’s head turn left',
  kind: 'do',
  actor,
  action: 'turn',
  target: '',
  details: [],
  line: '',
  sketch: '',
  together: false,
  repeat: 1,
  holds: 0,
  why: '',
});

const CHOICES: StepChoices = {
  actors: ['this', 'penguin', 'fox'],
  blocks: () => [TURN],
};

function open(actor: string, world: StepWorld) {
  const onSave = vi.fn();
  render(
    <ThemeRoot>
      <StepEditor
        step={step(actor)}
        number={1}
        world={world}
        choices={CHOICES}
        onSave={onSave}
        onClose={() => {}}
      />
    </ThemeRoot>,
  );
  const dialog = screen.getByRole('dialog', { name: 'Change step 1' });
  const who = within(dialog).getByRole('combobox', { name: 'Who' }) as HTMLSelectElement;
  return { dialog, who, onSave };
}

describe('StepEditor and a joint', () => {
  it('words a joint actor as the editors do, by its class’s joint map', () => {
    const { who } = open('penguin.jaw', {
      lines: [],
      classOf: (name) => (name === 'penguin' ? 'Flyer' : null),
    });
    expect(who.value).toBe('penguin.jaw');
    expect(who.selectedOptions[0]!.textContent).toBe('penguin’s mouth');
  });

  it('splits a joint’s id into words when the class isn’t known', () => {
    const { who } = open('penguin.leftWingTip', { lines: [] });
    expect(who.selectedOptions[0]!.textContent).toBe('penguin’s left wing tip');
  });

  it('keeps the joint actor on Save', async () => {
    const user = userEvent.setup();
    const { dialog, onSave } = open('penguin.head', { lines: [] });
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ actor: 'penguin.head' }));
  });

  it('still says an object that isn’t there is not in this scene', () => {
    const { who } = open('owl', { lines: [] });
    expect(who.selectedOptions[0]!.textContent).toBe('owl, not in this scene');
  });
});
