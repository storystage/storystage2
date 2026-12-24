import { expect, it } from 'vitest';
import { nextStep } from './NumberBox.tsx';

// Where an arrow key goes from a number that may not be on its box's step.

it('goes to the next step past the number, either way', () => {
  expect(nextStep(0.23, 0.125, 1)).toBe(0.25);
  expect(nextStep(0.23, 0.125, -1)).toBe(0.125);
  expect(nextStep(-1.27, 0.1, 1)).toBe(-1.2);
  expect(nextStep(-1.27, 0.1, -1)).toBe(-1.3);
});

it('goes one whole step from a number on it, though a tenth isn’t exact', () => {
  for (let i = -50; i < 50; i++) {
    expect(nextStep(i / 10, 0.1, 1)).toBe((i + 1) / 10);
    expect(nextStep((i + 1) / 10, 0.1, -1)).toBe(i / 10 + 0);
    expect(nextStep(i / 40, 0.025, 1)).toBe((i + 1) / 40);
  }
});
