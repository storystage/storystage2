import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode, useState, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { CarryOnQuestion, PlaceLine, StartAgainQuestion } from './SavedPlace.tsx';

/** A Play button that a question covers once it's pressed, as a player has. */
function Player({ question }: { question: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <StrictMode>
      <button onClick={() => setOpen(true)}>Play</button>
      {open && question(() => setOpen(false))}
    </StrictMode>
  );
}

describe('carry on, or start again (spec 22, section 3)', () => {
  it('says where the place is kept, with neither answer chosen', async () => {
    const onCarryOn = vi.fn();
    const onStartAgain = vi.fn();
    const onBack = vi.fn();
    const calls = { onCarryOn, onStartAgain, onBack };
    const { rerender } = render(<CarryOnQuestion keptIn="device" {...calls} />);
    const words =
      'Somebody has played this before on this device. Carry on from their place, or start again? Starting again clears it.';
    expect(screen.getByRole('group', { name: words })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByText(words));
    const [carryOn, startAgain] = ['Carry on', 'Start again'].map((name) =>
      screen.getByRole('button', { name }),
    ) as [HTMLElement, HTMLElement];
    expect(carryOn.dataset.variant).toBe(startAgain.dataset.variant);

    // A key held for the game answers nothing.
    await userEvent.keyboard(' {Enter}');
    expect(onCarryOn).not.toHaveBeenCalled();
    expect(onStartAgain).not.toHaveBeenCalled();

    await userEvent.click(carryOn);
    expect(onCarryOn).toHaveBeenCalledTimes(1);
    await userEvent.click(startAgain);
    expect(onStartAgain).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    await userEvent.keyboard('{Escape}');
    expect(onBack).toHaveBeenCalledTimes(2);

    rerender(<CarryOnQuestion keptIn="browser" {...calls} />);
    expect(screen.getByText(/^Somebody has played this before in this browser\./)).toBeTruthy();
  });

  it('gives the focus back where it came from', async () => {
    render(
      <Player
        question={(close) => (
          <CarryOnQuestion keptIn="device" onCarryOn={close} onStartAgain={close} onBack={close} />
        )}
      />,
    );
    const play = screen.getByRole('button', { name: 'Play' });
    await userEvent.click(play);
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(document.activeElement).toBe(play);
  });
});

describe('start again, while playing', () => {
  it('says it clears the place only when there is one, and Escape keeps playing', async () => {
    const onStartAgain = vi.fn();
    const onKeepPlaying = vi.fn();
    const calls = { onStartAgain, onKeepPlaying };
    const { rerender } = render(<StartAgainQuestion saved {...calls} />);
    expect(
      screen.getByRole('group', {
        name: 'Start again from the beginning? This clears the saved place.',
      }),
    ).toBeTruthy();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'Keep playing' }));
    expect(onKeepPlaying).toHaveBeenCalledTimes(2);
    await userEvent.click(screen.getByRole('button', { name: 'Start again' }));
    expect(onStartAgain).toHaveBeenCalledTimes(1);
    rerender(<StartAgainQuestion saved={false} {...calls} />);
    expect(screen.getByRole('group', { name: 'Start again from the beginning?' })).toBeTruthy();
  });
});

describe('the line that says a place is saved', () => {
  it('speaks when it comes, without taking the focus, and goes with OK', async () => {
    const onOk = vi.fn();
    const { rerender } = render(<PlaceLine news={null} keptIn="device" onOk={onOk} />);
    const line = screen.getByRole('status');
    expect(line.textContent).toBe('');
    expect(screen.queryByRole('button')).toBeNull();
    const shown = vi.fn();
    line.parentElement!.scrollIntoView = shown;
    rerender(<PlaceLine news="saved" keptIn="device" onOk={onOk} />);
    // Below the window's edge, it would never be read.
    expect(shown).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' });
    // The same element, or a screen reader wouldn't hear it change.
    expect(screen.getByRole('status')).toBe(line);
    expect(line.textContent).toBe(
      'This device remembers your place in this story. Choose Start again to clear it.',
    );
    expect(document.activeElement).toBe(document.body);
    await userEvent.click(screen.getByRole('button', { name: 'OK' }));
    expect(onOk).toHaveBeenCalledTimes(1);

    rerender(<PlaceLine news="saved" keptIn="browser" onOk={onOk} />);
    expect(line.textContent).toMatch(/Anyone who uses this browser can see it\./);
    rerender(<PlaceLine news="off" keptIn="device" onOk={onOk} />);
    expect(line.textContent).toMatch(/^Your school has turned off saving/);
    rerender(<PlaceLine news="offForNow" keptIn="device" onOk={onOk} />);
    expect(line.textContent).toMatch(
      /^StoryStage can’t save your place on this device at the moment/,
    );
    rerender(<PlaceLine news="notOpened" keptIn="device" onOk={onOk} />);
    expect(line.textContent).toMatch(/^Your saved place can’t be opened right now/);
    rerender(<PlaceLine news="changed" keptIn="device" onOk={onOk} />);
    expect(line.textContent).toMatch(/^This film has changed/);
    rerender(<PlaceLine news="notSaved" keptIn="device" onOk={onOk} />);
    expect(line.textContent).toBe('Your place couldn’t be saved. You can keep playing.');
  });

  it('offers to save a film that isn’t in My films, or not now', async () => {
    const onOk = vi.fn();
    const onKeep = vi.fn();
    render(<PlaceLine news="notKept" keptIn="browser" onOk={onOk} onKeep={onKeep} />);
    expect(screen.getByRole('status').textContent).toBe(
      'This story can’t remember your place yet. Save it to My films to keep your place.',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save to My films' }));
    expect([onKeep.mock.calls.length, onOk.mock.calls.length]).toEqual([1, 0]);
    await userEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(onOk).toHaveBeenCalledTimes(1);
  });
});
