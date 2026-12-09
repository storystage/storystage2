import { exampleProduction } from '@storystage/production';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../App.tsx';
import { storyboardFolds } from './folds.tsx';

// The owner's ask of 9 Dec: the film's card and a scene's card each roll up, from a button at
// their bottom right, to free the screen once they're filled in; and a scene's Ends with sits in
// the row with its Part of the arc.

const filmCard = () => screen.getByRole('region', { name: 'Your film' });
const sceneCard = () => screen.getByRole('region', { name: 'Scene 1' });

beforeEach(() => {
  window.localStorage.clear();
  storyboardFolds.set({ film: false, scene: false });
});

describe('rolling up the Storyboard’s cards', () => {
  it('rolls the film’s card up to its title, and unfolds it, keeping focus on the button', async () => {
    const user = userEvent.setup();
    render(<App start={exampleProduction()} />);
    const roll = within(filmCard()).getByRole('button', { name: 'Roll up your film’s details' });
    expect(roll.getAttribute('aria-expanded')).toBe('true');
    expect(roll.textContent).toBe('Roll up');
    await user.click(roll);
    expect(within(filmCard()).queryByRole('textbox', { name: 'Logline' })).toBeNull();
    expect(within(filmCard()).queryByRole('textbox', { name: 'Synopsis' })).toBeNull();
    expect(within(filmCard()).queryByRole('button', { name: /Arc$/ })).toBeNull();
    // The title and the plan's size stay.
    expect(within(filmCard()).getByRole('textbox', { name: 'Title' })).toBeTruthy();
    expect(within(filmCard()).getByText(/^3 scenes · /)).toBeTruthy();
    const unfold = within(filmCard()).getByRole('button', { name: 'Unfold your film’s details' });
    expect(unfold.getAttribute('aria-expanded')).toBe('false');
    expect(unfold.textContent).toBe('Unfold');
    expect(document.activeElement).toBe(unfold);
    await user.click(unfold);
    expect(within(filmCard()).getByRole('textbox', { name: 'Logline' })).toBeTruthy();
    expect(document.activeElement).toBe(
      within(filmCard()).getByRole('button', { name: 'Roll up your film’s details' }),
    );
  });

  it('rolls a scene’s card up to its heading, for every scene, and remembers it on this device', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<App start={exampleProduction()} />);
    await user.click(within(sceneCard()).getByRole('button', { name: 'Roll up scene 1' }));
    expect(within(sceneCard()).getByRole('textbox', { name: 'Heading' })).toBeTruthy();
    expect(within(sceneCard()).queryByRole('button', { name: /Part of the arc$/ })).toBeNull();
    expect(within(sceneCard()).queryByRole('radiogroup', { name: 'Ends with' })).toBeNull();
    expect(within(sceneCard()).queryByText('Cast')).toBeNull();
    expect(within(sceneCard()).queryByRole('button', { name: 'Delete scene' })).toBeNull();
    // Another scene's card is rolled up too.
    const strip = screen.getByRole('grid', { name: 'Scenes' });
    await user.click(within(strip).getAllByRole('row')[1]!.querySelector('.sb-scene-title')!);
    const second = screen.getByRole('region', { name: 'Scene 2' });
    expect(within(second).getByRole('button', { name: 'Unfold scene 2' })).toBeTruthy();
    // The film's card is its own choice.
    expect(within(filmCard()).getByRole('textbox', { name: 'Logline' })).toBeTruthy();
    unmount();
    render(<App start={exampleProduction()} />);
    expect(within(sceneCard()).getByRole('button', { name: 'Unfold scene 1' })).toBeTruthy();
    expect(JSON.parse(window.localStorage.getItem('storystage.storyboardFolds')!)).toEqual({
      film: false,
      scene: true,
    });
  });

  it('puts Ends with in the row with Part of the arc', () => {
    render(<App start={exampleProduction()} />);
    const part = within(sceneCard()).getByRole('button', { name: /Part of the arc$/ });
    const ends = within(sceneCard()).getByRole('radiogroup', { name: 'Ends with' });
    expect(part.closest('.sb-details-row')).toBe(ends.closest('.sb-details-row'));
  });
});
