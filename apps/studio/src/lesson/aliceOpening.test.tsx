import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AliceOpening } from './AliceOpening.tsx';

describe('Opening the Alice world…, read out (D’s rule)', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('says the first line, then the count only now and then, and shows every one', () => {
    const at = (n: number | null) => (
      <AliceOpening progress={n === null ? null : { n, total: 40 }} onCancel={() => {}} />
    );
    const said: string[] = [];
    const listen = () => {
      act(() => void vi.advanceTimersByTime(500));
      const now = screen.getByRole('status').textContent;
      if (now && now !== said.at(-1)) said.push(now);
    };
    const { rerender } = render(at(null));
    expect(screen.getByRole('status').textContent).toBe('');
    listen();
    for (let n = 1; n <= 40; n++) {
      rerender(at(n));
      expect(screen.getAllByText(`Checking model ${n} of 40.`).length).toBeGreaterThan(0);
      listen();
    }
    expect(said).toEqual([
      'This can take a minute, or longer for a big world.',
      'Checking model 1 of 40.',
      'Checking model 10 of 40.',
      'Checking model 20 of 40.',
      'Checking model 30 of 40.',
      'Checking model 40 of 40.',
    ]);
  });
});
