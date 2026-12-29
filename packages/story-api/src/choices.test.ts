import { describe, expect, it } from 'vitest';
import { CHOICES, choicesProblem, choicesToShow } from './choices.ts';

describe('a question’s choices (spec 22, section 7.1)', () => {
  it('are two to six, each with words in it, and all different', () => {
    expect(choicesProblem(['Left', 'Right'])).toBeNull();
    expect(choicesProblem(['1', '2', '3', '4', '5', '6'])).toBeNull();
    expect(choicesProblem([])).toBe('tooFewChoices');
    expect(choicesProblem(['Left'])).toBe('tooFewChoices');
    expect(choicesProblem(['1', '2', '3', '4', '5', '6', '7'])).toBe('tooManyChoices');
    expect(choicesProblem(['Left', ' '])).toBe('emptyChoice');
    expect(choicesProblem(['Left', 'Right', 'left '])).toBe('sameChoice');
  });

  it('are counted in characters as they’re seen, not in halves of an emoji', () => {
    expect(choicesProblem(['🐱'.repeat(CHOICES.longest), 'Dog'])).toBeNull();
    expect(choicesProblem(['a'.repeat(CHOICES.longest + 1), 'Dog'])).toBe('longChoice');
  });

  it('may have some not known yet', () => {
    expect(choicesProblem([null, null])).toBeNull();
    expect(choicesProblem([null, 'Left', 'Left'])).toBe('sameChoice');
  });
});

describe('a list worked out as the film plays', () => {
  const shown = (...choices: string[]) => {
    const it = choicesToShow(choices);
    return it.ok ? it.choices : it.problem;
  };

  it('shows a repeated choice once, and one alone will do', () => {
    expect(shown('Left', 'Right', 'left ')).toEqual(['Left', 'Right']);
    expect(shown('Left', 'LEFT')).toEqual(['Left']);
    // Eight in the list, but only six to show.
    expect(shown('1', '2', '3', '4', '5', '6', '1', '2')).toHaveLength(6);
  });

  it('stops the film for what can’t be shown', () => {
    expect(shown()).toBe('tooFewChoices');
    expect(shown(' ')).toBe('emptyChoice');
    expect(shown('Left', '')).toBe('emptyChoice');
    expect(shown('a'.repeat(CHOICES.longest + 1))).toBe('longChoice');
    expect(shown('1', '2', '3', '4', '5', '6', '7')).toBe('tooManyChoices');
  });
});
