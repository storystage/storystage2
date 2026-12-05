import { exampleProduction, type Production } from '@storystage/production';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from '../App.tsx';
import { newProduction } from './edits.ts';

const field = (name: string) => screen.getByRole('textbox', { name }) as HTMLInputElement;
const button = (name: RegExp) => screen.getByRole('button', { name });

describe('the script header (10.1)', () => {
  it('starts empty, and the header says the film has no title yet', () => {
    render(<App start={newProduction()} />);
    expect(field('Title').value).toBe('');
    expect(field('Logline').value).toBe('');
    expect(field('Synopsis').value).toBe('');
    expect(screen.getByRole('banner').textContent).toContain('Untitled film');
    expect(screen.getByText('0 scenes · 0 s')).toBeTruthy();
  });

  it('shows the title in the header as it is typed', async () => {
    const user = userEvent.setup();
    render(<App start={newProduction()} />);
    await user.type(field('Title'), 'The Owl and the Key');
    expect(screen.getByRole('banner').textContent).toContain('The Owl and the Key');
  });

  it('shows an existing production’s plan size', () => {
    render(<App start={exampleProduction()} />);
    expect(field('Logline').value).toContain('A penguin lost in a forest');
    expect(screen.getByText(/^3 scenes · /)).toBeTruthy();
  });

  it('stops at the limit and says so', async () => {
    const user = userEvent.setup();
    render(<App start={newProduction()} />);
    await user.click(field('Logline'));
    await user.paste('x'.repeat(250));
    expect(field('Logline').value).toHaveLength(200);
    expect(screen.getByText('200 characters at most')).toBeTruthy();
  });
});

describe('undo (07-ux 6.8)', () => {
  it('undoes a field’s typing as one step, named for it', async () => {
    const user = userEvent.setup();
    render(<App start={newProduction()} />);
    expect(button(/^Undo/).hasAttribute('data-disabled')).toBe(true);
    await user.type(field('Logline'), 'A shy owl');
    await user.tab();
    expect(button(/^Undo/).textContent).toBe('Undo: Write logline');
    await user.click(button(/^Undo/));
    expect(field('Logline').value).toBe('');
    expect(screen.getByText('Undone: Write logline')).toBeTruthy();
    await user.click(button(/^Redo/));
    expect(field('Logline').value).toBe('A shy owl');
  });

  it('makes a new step after the learner leaves the field and comes back', async () => {
    const user = userEvent.setup();
    render(<App start={newProduction()} />);
    await user.type(field('Synopsis'), 'One.');
    await user.tab();
    await user.type(field('Synopsis'), ' Two.');
    await user.tab();
    await user.click(button(/^Undo/));
    expect(field('Synopsis').value).toBe('One.');
  });

  it('undoes and redoes with Ctrl+Z and Ctrl+Shift+Z outside a text field', async () => {
    const user = userEvent.setup();
    render(<App start={newProduction()} />);
    await user.type(field('Title'), 'Owl');
    await user.click(button(/^Undo/));
    await user.click(button(/^Redo/));
    expect(field('Title').value).toBe('Owl');
    (document.activeElement as HTMLElement).blur();
    await user.keyboard('{Control>}z{/Control}');
    expect(field('Title').value).toBe('');
    await user.keyboard('{Control>}{Shift>}z{/Shift}{/Control}');
    expect(field('Title').value).toBe('Owl');
  });

  it('leaves Ctrl+Z inside a text field to the field', async () => {
    const user = userEvent.setup();
    render(<App start={newProduction()} />);
    await user.type(field('Title'), 'Owl');
    await user.keyboard('{Control>}z{/Control}');
    expect(button(/^Undo/).textContent).toBe('Undo: Write title');
  });
});

describe('the arc (10.2)', () => {
  // One Arc menu (the owner's choice of 5 Dec): any story's arcs, then the class arcs (WP16.6).
  const arc = () => screen.getByRole('button', { name: /Arc$/ });
  const chooseArc = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
    await user.click(arc());
    await user.click(screen.getByRole('option', { name }));
  };

  it('starts as 3-part, and lists its parts', () => {
    render(<App start={newProduction()} />);
    expect(arc().textContent).toContain('3-part');
    expect(screen.getByText('Beginning · Middle · End')).toBeTruthy();
  });

  it('changes as one step, named for the new arc', async () => {
    const user = userEvent.setup();
    render(<App start={newProduction()} />);
    await chooseArc(user, '5-part');
    expect(screen.getByText('Setup · Conflict · Challenge · Climax · Resolution')).toBeTruthy();
    expect(button(/^Undo/).textContent).toBe('Undo: Change arc to 5-part');
    await chooseArc(user, 'Free');
    expect(screen.getByText('No parts: put your scenes in any order you like.')).toBeTruthy();
    await user.click(button(/^Undo/));
    expect(arc().textContent).toContain('5-part');
  });

  it('lists any story’s arcs, then the four from class (owner, 25 Oct)', async () => {
    const user = userEvent.setup();
    render(<App start={newProduction()} />);
    await user.click(arc());
    const group = (name: string) =>
      within(screen.getByRole('group', { name }))
        .getAllByRole('option')
        .map((o) => o.textContent);
    expect(group('Any story')).toEqual(['Free', '3-part', '5-part']);
    expect(group('From class')).toEqual([
      'Traditional tale',
      'Myth, legend or quest',
      'A scene from a play',
      'Explain how it works',
    ]);
  });

  it('names a class arc’s parts in words', async () => {
    const user = userEvent.setup();
    render(<App start={newProduction()} />);
    await chooseArc(user, 'Traditional tale');
    expect(
      screen.getByText(
        'Once upon a time · A problem · Three tries · It works! · Happily ever after',
      ),
    ).toBeTruthy();
    expect(button(/^Undo/).textContent).toBe('Undo: Change arc to Traditional tale');
    await chooseArc(user, 'Explain how it works');
    expect(
      screen.getByText('The question · What we see · Why it happens · What it means'),
    ).toBeTruthy();
  });

  it('chooses a scene’s part from a menu, and asks a class arc’s question under it', async () => {
    const user = userEvent.setup();
    const p = exampleProduction();
    const start: Production = {
      ...p,
      storyboard: {
        ...p.storyboard,
        arc: { template: { curriculum: 'myth' }, parts: ['call', 'journey', 'trial', 'return'] },
        cards: p.storyboard.cards.map((c, i) => (i === 0 ? { ...c, arcPart: 'trial' } : c)),
      },
    };
    render(<App start={start} />);
    // A menu too, as the arc is: five long names don't fit as buttons on an iPad.
    const part = () => screen.getByRole('button', { name: /Part of the arc$/ });
    const choosePart = async (name: string) => {
      await user.click(part());
      await user.click(screen.getByRole('option', { name }));
    };
    expect(part().textContent).toContain('The trial');
    expect(screen.getByText('What is the hardest test? What could they lose?')).toBeTruthy();
    await choosePart('The call');
    expect(screen.getByText('Who is the hero? What are they asked to do?')).toBeTruthy();
    expect(button(/^Undo/).textContent).toBe('Undo: Put scene 1 in The call');
    await choosePart('None');
    expect(screen.queryByText(/Who is the hero/)).toBeNull();
  });
});
