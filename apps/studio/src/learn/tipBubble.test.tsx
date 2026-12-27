import { Segmented, ThemeRoot } from '@storystage/ui';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readingVoice, ReadingVoiceContext } from '../speech/readingVoice.ts';
import { LearnPanel } from './LearnPanel.tsx';
import { TipBubble } from './TipBubble.tsx';
import { readTips } from './tips.ts';
import { useTips } from './useTips.ts';

// The first-time tips (decision 0077; Direction A 13a and 13c): each shows once, the first time
// its control is used, with Got it; Learn has Show tips and Read tips aloud.

function Harness({ blocked = false }: { blocked?: boolean }) {
  const tips = useTips('sam', blocked);
  const [shot, setShot] = useState('medium');
  return (
    <ThemeRoot>
      <LearnPanel
        progress={{}}
        studying={false}
        onStart={() => {}}
        tips={tips.settings}
        onTips={({ show, read }) => {
          if (show !== undefined) tips.setShow(show);
          if (read !== undefined) tips.setRead(read);
        }}
      />
      <Segmented
        label="Shot"
        value={shot}
        onChange={setShot}
        options={[
          { id: 'wide', label: 'Wide' },
          { id: 'medium', label: 'Medium' },
        ]}
      />
      <button type="button">Rehearse</button>
      <button type="button">Somewhere else</button>
      <TipBubble
        watching={tips.watching}
        open={tips.open}
        read={tips.settings.read}
        onDismiss={tips.dismiss}
      />
    </ThemeRoot>
  );
}

const tip = (name: string) => screen.queryByRole('region', { name: `Tip · ${name}` });
/** A tip is hidden until its first animation frame has placed it, so the first look for one waits. */
const shownTip = (name: string) => screen.findByRole('region', { name: `Tip · ${name}` });

beforeEach(() => {
  localStorage.clear();
  // jsdom says a script drives it, where tips start off; a learner's browser doesn't.
  Object.defineProperty(navigator, 'webdriver', { value: false, configurable: true });
});
afterEach(() => {
  delete (navigator as { webdriver?: boolean }).webdriver;
});

describe('first-time tips', () => {
  it('has Show tips on and Read tips aloud off in Learn, kept for the learner', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const show = screen.getByRole('switch', { name: /^Show tips/ });
    const read = screen.getByRole('switch', { name: /^Read tips aloud/ });
    expect(show).toHaveProperty('checked', true);
    expect(read).toHaveProperty('checked', false);
    await user.click(read);
    expect(readTips('sam')).toMatchObject({ show: true, read: true });
  });

  it('shows a control’s tip the first time it’s used, beside it, and leaves focus there', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const rehearse = screen.getByRole('button', { name: 'Rehearse' });
    await user.click(rehearse);
    const shown = await shownTip('Rehearse');
    expect(within(shown).getByText(/^Rehearse plays your code\./)).toBeTruthy();
    expect(within(shown).getByText('New for you')).toBeTruthy();
    expect(document.activeElement).toBe(rehearse);
    // A screen reader hears it.
    expect(screen.getByRole('status').textContent).toMatch(/^Tip · Rehearse\. Rehearse plays/);
    // Drawn outside the studio's root, so it brings its colours with it.
    expect(shown.closest<HTMLElement>('.ss-root')!.style.getPropertyValue('--ss-text')).not.toBe(
      '',
    );

    await user.click(within(shown).getByRole('button', { name: 'Got it' }));
    expect(tip('Rehearse')).toBeNull();
    // Once only.
    await user.click(rehearse);
    expect(tip('Rehearse')).toBeNull();
    expect(readTips('sam').seen).toEqual(['Rehearse']);
  });

  it('finds Shot from one of its choices, and goes with a press anywhere else or Escape', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('radio', { name: 'Wide' }));
    await shownTip('Shot');
    await user.click(screen.getByRole('button', { name: 'Somewhere else' }));
    expect(tip('Shot')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Rehearse' }));
    await shownTip('Rehearse');
    await user.keyboard('{Escape}');
    expect(tip('Rehearse')).toBeNull();
  });

  it('shows nothing while tips are off', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('switch', { name: /^Show tips/ }));
    await user.click(screen.getByRole('button', { name: 'Rehearse' }));
    expect(tip('Rehearse')).toBeNull();
    expect(readTips('sam')).toMatchObject({ show: false, seen: [] });
  });

  it('waits while a guided film or Learn is open, and counts nothing then', async () => {
    const user = userEvent.setup();
    const view = render(<Harness blocked />);
    await user.click(screen.getByRole('button', { name: 'Rehearse' }));
    expect(tip('Rehearse')).toBeNull();
    view.rerender(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Rehearse' }));
    await shownTip('Rehearse');
  });

  it('waits for a dialog to close, then shows', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const scrim = document.createElement('div');
    scrim.className = 'ss-scrim';
    document.body.append(scrim);
    await user.click(screen.getByRole('button', { name: 'Rehearse' }));
    expect(tip('Rehearse')).toBeNull();
    act(() => scrim.remove());
    await shownTip('Rehearse');
  });

  it('loads nothing for reading while no tip is showing (S1, #876)', async () => {
    const kept = vi.fn(async () => true);
    const voice = readingVoice({
      engine: { sampleRate: 24_000, speak: async () => new Float32Array(0), dispose() {} },
      accent: () => 'british',
      kept,
      recordings: { has: () => true, get: async () => null },
    });
    render(
      <ThemeRoot>
        <ReadingVoiceContext value={voice}>
          <TipBubble watching open={null} read onDismiss={() => {}} />
        </ReadingVoiceContext>
      </ThemeRoot>,
    );
    await act(async () => {});
    expect(kept).not.toHaveBeenCalled();
  });
});
