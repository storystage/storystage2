import { exampleProduction } from '@storystage/production';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import type { CheckRun } from '../check/useCheckRun.ts';
import { foldsOn } from '../folds.tsx';
import { useStudio } from '../studio.ts';
import { FrameCheck } from './FrameCheck.tsx';
import { stageFolds } from './folds.ts';
import { ObjectsPanel } from './ObjectsPanel.tsx';

// The owner's ask of 25 Dec: Objects in this scene and the automatic check start rolled up, and
// Check this frame stays in view and unfolds its card.

const p = exampleProduction();
const frame = p.frames[0]!;
const asked: unknown[] = [];
const check = {
  running: null,
  failed: false,
  run: async (what: unknown) => void asked.push(what),
  keep: () => {},
} as unknown as CheckRun;
const Check = () => (
  <FrameCheck
    production={p}
    frame={frame}
    number="1.1"
    check={check}
    readOnly={false}
    onGoToBlock={() => {}}
    onGoToStoryboard={() => {}}
    onEdit={() => {}}
  />
);
const Objects = () => (
  <ObjectsPanel
    studio={useStudio(p)}
    scene={frame.scene}
    modelName={() => null}
    chosen={null}
    onChoose={() => {}}
  />
);

beforeEach(() => {
  asked.length = 0;
  window.localStorage.clear();
  stageFolds.set({ objects: true, check: true });
});

describe('the cards beside the stage', () => {
  it('start rolled up on a new device, and keep the learner’s choice', () => {
    window.localStorage.clear();
    const start = { objects: true, check: true };
    expect(foldsOn('storystage.stageFolds', start).get()).toEqual(start);
    stageFolds.set({ objects: false, check: true });
    expect(foldsOn('storystage.stageFolds', start).get()).toEqual({ objects: false, check: true });
    window.localStorage.setItem('storystage.stageFolds', '{"objects":"yes"}');
    expect(foldsOn('storystage.stageFolds', start).get()).toEqual(start);
  });

  it('open for what’s in them until the app closes, but not one the learner rolled up', () => {
    const start = { objects: true, check: true };
    const folds = foldsOn('storystage.stageFolds', start);
    folds.open('objects', true);
    expect(folds.get()).toEqual({ objects: false, check: true });
    // Not kept: the next start is rolled up again, and so it stays when another card is chosen.
    folds.roll('check', false);
    expect(folds.get()).toEqual({ objects: false, check: false });
    expect(foldsOn('storystage.stageFolds', start).get()).toEqual({ objects: true, check: false });
    folds.roll('objects', true);
    folds.open('objects', true);
    expect(folds.get().objects).toBe(true);
    folds.open('objects');
    expect(folds.get().objects).toBe(false);
  });

  it('can be for as long as the app is open, and not kept: the list of blocks', () => {
    const folds = foldsOn(null, { blocks: false });
    folds.roll('blocks', true);
    expect(folds.get()).toEqual({ blocks: true });
    expect(window.localStorage.length).toBe(1); // stageFolds', from beforeEach
    expect(foldsOn(null, { blocks: false }).get()).toEqual({ blocks: false });
  });

  it('shows only the objects’ title until it’s unfolded, keeping focus on the button', async () => {
    const user = userEvent.setup();
    render(<Objects />);
    const card = screen.getByRole('region', { name: 'Objects in this scene' });
    expect(within(card).queryByRole('listbox')).toBeNull();
    const unfold = within(card).getByRole('button', { name: 'Unfold the objects in this scene' });
    expect(unfold.getAttribute('aria-expanded')).toBe('false');
    await user.click(unfold);
    expect(within(card).getByRole('listbox', { name: 'Objects in this scene' })).toBeTruthy();
    const roll = within(card).getByRole('button', { name: 'Roll up the objects in this scene' });
    expect(document.activeElement).toBe(roll);
    await user.click(roll);
    expect(within(card).queryByRole('listbox')).toBeNull();
  });

  it('keeps Check this frame in view, which checks the frame and unfolds the card', async () => {
    const user = userEvent.setup();
    render(<Check />);
    const card = screen.getByRole('region', { name: 'Automatic check: frame 1.1' });
    expect(
      within(card)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual([expect.stringContaining('Check this frame'), 'Unfold']);
    expect(within(card).queryByRole('status')).toBeNull();
    await user.click(within(card).getByRole('button', { name: 'Check this frame' }));
    expect(asked).toEqual([{ kind: 'frame', frame: frame.id }]);
    expect(within(card).getByRole('status')).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'Check this scene' })).toBeTruthy();
    await user.click(within(card).getByRole('button', { name: 'Roll up the automatic check' }));
    expect(within(card).queryByRole('status')).toBeNull();
    expect(asked).toHaveLength(1);
  });
});
