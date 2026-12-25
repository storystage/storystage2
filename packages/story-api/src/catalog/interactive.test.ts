import { describe, expect, it } from 'vitest';
import { ENTRIES } from './entries.ts';
import { EVENTS } from './events.ts';
import { VIEWER_EVENTS, VIEWER_QUESTIONS, isViewerEvent, isViewerQuestion } from './interactive.ts';

describe('the interactive blocks (decision 0097)', () => {
  it('are the click and key events, as the decision names them', () => {
    expect([...VIEWER_EVENTS].sort()).toEqual([
      'arrowKeyPress',
      'clickOnObject',
      'clickOnScreen',
      'keyPress',
      'moveWithArrowKeys',
      'numberKeyPress',
    ]);
    for (const e of EVENTS)
      expect(isViewerEvent(e.name), e.name).toBe(e.from === 'click' || e.from === 'key');
  });

  it('are the four questions, each a function in the catalogue, and nothing else there', () => {
    for (const name of VIEWER_QUESTIONS)
      expect(ENTRIES.find((e) => e.name === name)?.kind, name).toBe('function');
    const fromUser = ENTRIES.filter((e) => /FromUser$/.test(e.name)).map((e) => e.name);
    expect([...VIEWER_QUESTIONS].sort()).toEqual(fromUser.sort());
    expect(ENTRIES.filter((e) => isViewerQuestion(e.name))).toHaveLength(4);
  });
});
