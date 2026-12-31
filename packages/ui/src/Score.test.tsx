import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Score, scoreLine, type ScoreValue } from './Score.tsx';

// The score a film shows its viewer (spec 22 section 2.1).

const coins = (value: ScoreValue['value'], words = 'Coins', id = words): ScoreValue => ({
  id,
  words,
  value,
});

describe('a score’s line', () => {
  it.each([
    [3, 'Coins: 3'],
    [2.3333, 'Coins: 2.33'],
    [2.5, 'Coins: 2.5'],
    [-0.001, 'Coins: 0'],
    [true, 'Coins: yes'],
    [false, 'Coins: no'],
    ['Grandma’s basket', 'Coins: Grandma’s basket'],
    ['The very long name of a thing', 'Coins: The very long name o…'],
  ])('shows %s as “%s”', (value, line) => {
    expect(scoreLine(coins(value))).toBe(line);
  });
});

describe('Score', () => {
  beforeEach(
    () => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }),
  );
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });
  const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  const said = () => screen.getByRole('status').textContent;

  it('draws nothing where nothing is shown', () => {
    const { container } = render(<Score shown={[]} />);
    expect(container.querySelector('.ss-score')).toBeNull();
  });

  it('shows four at most, in their order', () => {
    const five = ['A', 'B', 'C', 'D', 'E'].map((w, i) => coins(i, w));
    const { container } = render(<Score shown={five} />);
    expect([...container.querySelectorAll('.ss-score > span')].map((s) => s.textContent)).toEqual([
      'A: 0',
      'B: 1',
      'C: 2',
      'D: 3',
    ]);
  });

  it('reads out what changed, the latest only, and not more than every few seconds', () => {
    const lives = coins(2, 'Lives');
    const { rerender } = render(<Score shown={[coins(0), lives]} />);
    expect(said()).toBe('');
    pass(1_000);
    expect(said()).toBe('Coins: 0. Lives: 2');
    // Many at once, as while a film runs ahead: only the last.
    for (let n = 1; n <= 5; n++) rerender(<Score shown={[coins(n), lives]} />);
    pass(3_900);
    expect(said()).toBe('Coins: 0. Lives: 2');
    pass(200);
    expect(said()).toBe('Coins: 5');
    // One that's back as it was read says nothing.
    rerender(<Score shown={[coins(6), lives]} />);
    rerender(<Score shown={[coins(5), lives]} />);
    pass(5_000);
    expect(said()).toBe('Coins: 5');
    rerender(<Score shown={[coins(5), coins(1, 'Lives')]} />);
    pass(1_000);
    expect(said()).toBe('Lives: 1');
  });
});
