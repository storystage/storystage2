import { describe, expect, it } from 'vitest';
import { ENTRIES } from './entries.ts';
import { EVENTS } from './events.ts';
import {
  INTERACTIVE_EVENTS,
  INTERACTIVE_FUNCTIONS,
  isInteractiveEvent,
  isInteractiveFunction,
} from './interactive.ts';

describe('the interactive blocks (decision 0097)', () => {
  it('are the click and key events, as the decision names them', () => {
    expect([...INTERACTIVE_EVENTS].sort()).toEqual([
      'arrowKeyPress',
      'clickOnObject',
      'clickOnScreen',
      'keyPress',
      'moveWithArrowKeys',
      'numberKeyPress',
    ]);
    for (const e of EVENTS)
      expect(isInteractiveEvent(e.name), e.name).toBe(e.from === 'click' || e.from === 'key');
  });

  it('are the four questions, each a function in the catalogue, and nothing else there', () => {
    for (const name of INTERACTIVE_FUNCTIONS)
      expect(ENTRIES.find((e) => e.name === name)?.kind, name).toBe('function');
    const fromUser = ENTRIES.filter((e) => /FromUser$/.test(e.name)).map((e) => e.name);
    expect([...INTERACTIVE_FUNCTIONS].sort()).toEqual(fromUser.sort());
    expect(ENTRIES.filter((e) => isInteractiveFunction(e.name))).toHaveLength(4);
  });
});
