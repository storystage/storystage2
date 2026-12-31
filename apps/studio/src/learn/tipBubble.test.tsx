import { Segmented, ThemeRoot } from '@storystage/ui';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readingVoice, ReadingVoiceContext } from '../speech/readingVoice.ts';
import { LearnPanel } from './LearnPanel.tsx';
import { TipBubble } from './TipBubble.tsx';
import { readTips, sightTip } from './tips.ts';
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

  describe('for the AI mark, which nobody presses', () => {
    /** A block's row with the mark that's saved with a film, in view or scrolled off. */
    const badge = (top: number) => {
      const row = document.createElement('div');
      row.innerHTML = '<span class="ss-ai-saved">AI</span>';
      document.body.append(row);
      const mark = row.firstElementChild!;
      mark.getBoundingClientRect = () => new DOMRect(100, top, 30, 20);
      return row;
    };
    let under: Element | null = null;
    beforeEach(() => {
      vi.useFakeTimers();
      under = null;
      document.elementFromPoint = () => under;
    });
    afterEach(() => {
      vi.useRealTimers();
      document.querySelectorAll('.ss-ai-saved').forEach((mark) => mark.parentElement!.remove());
      delete (document as { elementFromPoint?: unknown }).elementFromPoint;
    });
    /** Time for a look, then for the tip to be placed, as it's hidden until then. */
    const wait = () => {
      act(() => void vi.advanceTimersByTime(3000));
      act(() => void vi.advanceTimersByTime(100));
    };

    it('shows as one first comes into view, and once only', () => {
      render(<Harness />);
      wait();
      expect(tip('AI')).toBeNull();
      const row = badge(200);
      under = row;
      wait();
      expect(tip('AI')?.textContent).toMatch(/A pencil means it’s been changed since/);
      expect(readTips('sam').seen).toEqual(['AI']);
      act(() => within(tip('AI')!).getByRole('button', { name: 'Got it' }).click());
      wait();
      expect(tip('AI')).toBeNull();
    });

    it('waits while the mark is out of view, or something lies over it', () => {
      render(<Harness />);
      const row = badge(5000);
      under = row;
      wait();
      expect(tip('AI')).toBeNull();
      row.firstElementChild!.getBoundingClientRect = () => new DOMRect(100, 200, 30, 20);
      under = document.body;
      wait();
      expect(tip('AI')).toBeNull();
      under = row;
      wait();
      expect(tip('AI')).toBeTruthy();
    });

    it('waits while something is being dragged, so it never covers where it goes', () => {
      render(<Harness />);
      const press = (type: string) =>
        act(() => void document.body.dispatchEvent(new PointerEvent(type, { bubbles: true })));
      press('pointerdown');
      under = badge(200);
      wait();
      expect(tip('AI')).toBeNull();
      expect(readTips('sam').seen).toEqual([]);
      press('pointerup');
      wait();
      expect(tip('AI')).toBeTruthy();
    });

    it('goes beside the top one, whatever their order in the page', () => {
      badge(400);
      const above = badge(200);
      document.elementFromPoint = (_, y) =>
        document.querySelectorAll('.ss-ai-saved')[y > 300 ? 0 : 1]!;
      expect(sightTip([])?.anchor).toBe(above.firstElementChild);
    });

    it('is the only one nobody pressed for until StoryStage is opened again (D, 31 Dec)', () => {
      const words = 'Change the words to';
      const { unmount } = render(<Harness />);
      const row = badge(200);
      row.insertAdjacentHTML('beforeend', '<span class="ss-sets-words">change the words to</span>');
      row.lastElementChild!.getBoundingClientRect = () => new DOMRect(140, 200, 90, 20);
      under = row;
      wait();
      expect(tip('AI')).toBeTruthy();
      act(() => within(tip('AI')!).getByRole('button', { name: 'Got it' }).click());
      wait();
      expect(tip(words)).toBeNull();
      expect(readTips('sam').seen).toEqual(['AI']);
      // One the learner brings up by pressing something shows as ever.
      act(() => screen.getByRole('button', { name: 'Rehearse' }).click());
      act(() => void vi.advanceTimersByTime(100));
      expect(tip('Rehearse')).toBeTruthy();
      unmount();
      render(<Harness />);
      wait();
      expect(tip(words)?.textContent).toMatch(/To show a score/);
    });

    it('waits while tips can’t show, and isn’t counted as seen', () => {
      const { rerender } = render(<Harness blocked />);
      under = badge(200);
      wait();
      expect(readTips('sam').seen).toEqual([]);
      rerender(<Harness />);
      wait();
      expect(tip('AI')).toBeTruthy();
    });
  });

  describe('for “change the words to”, which can show a score', () => {
    const words = 'change the words to';
    let under: Element | null = null;
    const put = (html: string, mark: string) => {
      const box = document.createElement('div');
      box.className = 'put';
      box.innerHTML = html;
      document.body.append(box);
      const found = box.querySelector(mark)!;
      found.getBoundingClientRect = () => new DOMRect(100, 200, 90, 20);
      return found;
    };
    beforeEach(() => {
      document.elementFromPoint = () => under;
    });
    afterEach(() => {
      document.querySelectorAll('.put').forEach((el) => el.remove());
      delete (document as { elementFromPoint?: unknown }).elementFromPoint;
    });

    it.each([
      ['Blocks', '<svg><g><text class="ss-sets-words">change the words to</text></g></svg>'],
      ['Tiles', '<ul><li class="tl-row tl-sets-words">score: change the words to 0</li></ul>'],
    ])('shows beside it in %s, once the AI mark’s has been seen or isn’t there', (_, html) => {
      under = put(html, '.ss-sets-words, .tl-sets-words');
      expect(sightTip(['AI'])).toMatchObject({ tip: { control: words }, anchor: under });
      expect(sightTip([])?.tip.control).toBe(words);
      expect(sightTip(['AI', words])).toBeNull();
    });

    it('waits in Blocks’ palette, where the block hasn’t been chosen', () => {
      under = put(
        '<svg class="blocklyFlyout"><text class="ss-sets-words">change the words to</text></svg>',
        '.ss-sets-words',
      );
      expect(sightTip(['AI'])).toBeNull();
    });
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
