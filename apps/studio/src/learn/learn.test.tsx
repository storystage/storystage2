import { exampleProduction, type Production } from '@storystage/production';
import { ThemeRoot, type Mode } from '@storystage/ui';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newProduction } from '../storyboard/edits.ts';
import { LearnPanel } from './LearnPanel.tsx';
import { dropHints, screenSignals } from './signals.ts';
import { StepCard } from './StepCard.tsx';
import { TIP_DEFAULTS } from './tips.ts';
import { useGuide } from './useGuide.ts';

// Learn (decision 0077; Direction A 13a and 13b): the guided films' list, and a film's step card
// checking each step against the film and the screen.

function Harness({
  production,
  mode,
  studying = false,
}: {
  production: Production;
  mode: Mode;
  studying?: boolean;
}) {
  const guide = useGuide(
    { production, mode, scene: null, exportOpen: false, exported: 'idle' },
    'sam',
  );
  return (
    <ThemeRoot>
      <LearnPanel
        progress={guide.progress}
        studying={studying}
        onStart={(film, again) => guide.start(film, again)}
        tips={TIP_DEFAULTS}
        onTips={() => {}}
      />
      <StepCard guide={guide} />
    </ThemeRoot>
  );
}

function open(production: Production = newProduction(), mode: Mode = 'production') {
  const view = render(<Harness production={production} mode={mode} />);
  return {
    show: (p: Production, m: Mode) => view.rerender(<Harness production={p} mode={m} />),
  };
}

const films = () => screen.getByRole('list', { name: 'Guided films' });
/** Film `n`'s place on the list. */
const listed = (n = 1) => within(films()).getAllByRole('listitem')[n - 1]!;
const card = () => screen.getByRole('region', { name: 'Guided film 1: Plan your first frame' });
const check = () => within(card()).getByRole('button', { name: 'Check my step' });

beforeEach(() => {
  localStorage.clear();
  screenSignals.reset();
  dropHints.set(null);
});

describe('Learn’s guided films', () => {
  it('lists the six films with their modes, steps and Start', () => {
    open();
    expect(
      within(films())
        .getAllByRole('heading')
        .map((h) => h.textContent),
    ).toEqual([
      '1 · Plan your first frame',
      '2 · Make your character speak',
      '3 · Same code, new look: Tiles',
      '4 · Check and export your film',
      '5 · Make your film interactive',
      '6 · Mark the spot',
    ]);
    expect(listed(4).textContent).toContain('Screening room');
    expect(listed(4).textContent).toContain('5 steps · Not started');
    expect(listed(2).textContent).toContain('Production stage');
    expect(listed(2).textContent).toContain('7 steps · Not started');
    const film = listed();
    expect(within(film).getByRole('heading', { name: '1 · Plan your first frame' })).toBeTruthy();
    expect(film.textContent).toContain('Storyboard');
    expect(film.textContent).toContain('11 steps · Not started');
    expect(within(film).getByRole('button', { name: 'Start Plan your first frame' })).toBeTruthy();
  });

  it('offers no films during a study task', () => {
    render(<Harness production={newProduction()} mode="storyboard" studying />);
    expect(screen.queryByRole('list', { name: 'Guided films' })).toBeNull();
    expect(screen.getByText('Guided films aren’t offered during a study task.')).toBeTruthy();
  });

  it('opens the step card, says what to do when a step isn’t done, and moves on when it is', async () => {
    const user = userEvent.setup();
    const { show } = open();
    await user.click(screen.getByRole('button', { name: 'Start Plan your first frame' }));
    expect(card().textContent).toContain('Step 1 of 11');
    expect(card().textContent).toContain('Every film starts with a plan.');
    expect(within(card()).getByText(/^Open the Storyboard\./)).toBe(document.activeElement);
    await user.click(check());
    expect(within(card()).getByRole('status').textContent).toBe(
      'Press the Storyboard tab at the top.',
    );
    show(newProduction(), 'storyboard');
    await user.click(check());
    expect(card().textContent).toContain('Step 2 of 11');
    expect(within(card()).getByRole('status').textContent).toBe('');
    // Its place is kept: Continue, 1 of 11.
    expect(listed().textContent).toContain('1 of 11');
    expect(
      within(films()).getByRole('button', { name: 'Continue Plan your first frame' }),
    ).toBeTruthy();
    await user.click(within(card()).getByRole('button', { name: 'Back' }));
    expect(card().textContent).toContain('Step 1 of 11');
    await user.click(within(card()).getByRole('button', { name: 'Close the guided film' }));
    expect(screen.queryByRole('region', { name: /^Guided film \d/ })).toBeNull();
  });

  it('counts a shot changed while its step was open, even changed back', async () => {
    const user = userEvent.setup();
    const p = exampleProduction();
    const scene = p.manifest.runningOrder[0]!.scene;
    const first = p.frames.filter((f) => f.scene === scene).sort((a, b) => a.order - b.order)[0]!;
    const shot = (s: 'medium' | 'closeUp'): Production => ({
      ...p,
      frames: p.frames.map((f) => (f.id === first.id ? { ...f, shot: s } : f)),
    });
    localStorage.setItem('storystage.learn.sam', JSON.stringify({ 'first-frame': { step: 9 } }));
    const { show } = open(shot('medium'), 'storyboard');
    await user.click(screen.getByRole('button', { name: 'Continue Plan your first frame' }));
    expect(card().textContent).toContain('Step 10 of 11');
    show(shot('closeUp'), 'storyboard');
    show(shot('medium'), 'storyboard');
    await user.click(check());
    expect(card().textContent).toContain('Step 11 of 11');
  });

  it('counts a Rehearse of scene 1 since its step began', async () => {
    const user = userEvent.setup();
    localStorage.setItem(
      'storystage.learn.sam',
      JSON.stringify({ 'make-them-speak': { step: 4 } }),
    );
    open(exampleProduction(), 'production');
    await user.click(screen.getByRole('button', { name: 'Continue Make your character speak' }));
    const card2 = screen.getByRole('region', { name: 'Guided film 2: Make your character speak' });
    expect(card2.textContent).toContain('Step 5 of 7');
    await user.click(within(card2).getByRole('button', { name: 'Check my step' }));
    expect(within(card2).getByRole('status').textContent).toBe(
      'Press Rehearse to see your code run.',
    );
    act(() => screenSignals.rehearsed(exampleProduction().manifest.runningOrder[0]!.scene));
    await user.click(within(card2).getByRole('button', { name: 'Check my step' }));
    expect(card2.textContent).toContain('Step 6 of 7');
  });

  describe('Show me where', () => {
    // jsdom lays nothing out: an element is drawn unless it's inside something hidden.
    beforeEach(() => {
      vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(function (this: Element) {
        return (this.closest('[hidden]')
          ? []
          : [new DOMRect(10, 20, 100, 40)]) as unknown as DOMRectList;
      });
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
        new DOMRect(10, 20, 100, 40),
      );
    });
    afterEach(() => {
      vi.restoreAllMocks();
      document.getElementById('the-tabs')?.remove();
    });
    const ring = () => document.querySelector('.ln-spot');
    const showMe = () => within(card()).getByRole('button', { name: 'Show me where' });

    it('rings the control a step names, until the step moves on', async () => {
      const user = userEvent.setup();
      const tabs = document.createElement('div');
      tabs.id = 'the-tabs';
      tabs.innerHTML = '<div role="tab">Storyboard</div>';
      document.body.append(tabs);
      const { show } = open();
      await user.click(screen.getByRole('button', { name: 'Start Plan your first frame' }));
      await user.click(showMe());
      expect(ring()).not.toBeNull();
      expect(ring()!.getAttribute('aria-hidden')).toBe('true');
      expect((ring() as HTMLElement).style.left).toBe('4px');
      expect(within(card()).getByRole('status').textContent).toBe('');
      show(newProduction(), 'storyboard');
      await user.click(check());
      expect(card().textContent).toContain('Step 2 of 11');
      expect(ring()).toBeNull();
    });

    it('shows the Code editor where the block goes, until the step moves on', async () => {
      const user = userEvent.setup();
      const tabs = document.createElement('div');
      tabs.id = 'the-tabs';
      tabs.innerHTML = '<div class="tl-palette"><div data-callee="story:say">say</div></div>';
      document.body.append(tabs);
      localStorage.setItem(
        'storystage.learn.sam',
        JSON.stringify({ 'make-them-speak': { step: 3 } }),
      );
      open(exampleProduction(), 'production');
      await user.click(screen.getByRole('button', { name: 'Continue Make your character speak' }));
      const card2 = screen.getByRole('region', {
        name: 'Guided film 2: Make your character speak',
      });
      expect(card2.textContent).toContain('Step 4 of 7');
      expect(dropHints.get()).toBeNull();
      await user.click(within(card2).getByRole('button', { name: 'Show me where' }));
      expect(dropHints.get()?.words).toBe('Drop the say block here');
      // Pressing something else takes the ring away, but not where the block goes.
      await user.click(document.body);
      expect(ring()).toBeNull();
      expect(dropHints.get()?.words).toBe('Drop the say block here');
      await user.click(within(card2).getByRole('button', { name: 'Check my step' }));
      expect(card2.textContent).toContain('Step 5 of 7');
      expect(dropHints.get()).toBeNull();
    });

    it('rings Unfold, and says to press it, when the film’s card is rolled up', async () => {
      const user = userEvent.setup();
      const tabs = document.createElement('div');
      tabs.id = 'the-tabs';
      tabs.innerHTML = '<button aria-label="Unfold your film’s details">Unfold</button>';
      document.body.append(tabs);
      localStorage.setItem('storystage.learn.sam', JSON.stringify({ 'first-frame': { step: 2 } }));
      open();
      await user.click(screen.getByRole('button', { name: 'Continue Plan your first frame' }));
      await user.click(showMe());
      expect(ring()).not.toBeNull();
      expect(within(card()).getByRole('status').textContent).toMatch(/^Press Unfold to see it\. /);
    });

    it('says what to do when the control isn’t on the screen', async () => {
      const user = userEvent.setup();
      open();
      await user.click(screen.getByRole('button', { name: 'Start Plan your first frame' }));
      await user.click(showMe());
      expect(ring()).toBeNull();
      expect(within(card()).getByRole('status').textContent).toBe(
        'You can’t see it yet. Press the Storyboard tab at the top.',
      );
    });
  });

  it('finishes the film on its last step, and offers it again', async () => {
    const user = userEvent.setup();
    localStorage.setItem('storystage.learn.sam', JSON.stringify({ 'first-frame': { step: 10 } }));
    open(exampleProduction(), 'storyboard');
    await user.click(screen.getByRole('button', { name: 'Continue Plan your first frame' }));
    await user.click(check());
    expect(card().textContent).toMatch(/planned your first frame!/);
    await user.click(within(card()).getByRole('button', { name: 'Finish' }));
    expect(listed().textContent).toContain('Done');
    await user.click(
      within(films()).getByRole('button', { name: 'Start Plan your first frame again' }),
    );
    expect(card().textContent).toContain('Step 1 of 11');
  });
});
