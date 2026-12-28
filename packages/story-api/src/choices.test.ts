import { describe, expect, it } from 'vitest';
import { CHOICES, choicesProblem } from './choices.ts';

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
