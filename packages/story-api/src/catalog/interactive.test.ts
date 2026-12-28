import { describe, expect, it } from 'vitest';
import { ENTRIES } from './entries.ts';
import { EVENTS } from './events.ts';
import {
  VIEWER_EVENTS,
  VIEWER_QUESTIONS,
  holdsNoBlocks,
  isViewerEvent,
  isViewerQuestion,
} from './interactive.ts';

describe('the interactive blocks (decision 0097)', () => {
  it('are the click and key events, and the two for moving things (spec 23)', () => {
    expect([...VIEWER_EVENTS].sort()).toEqual([
      'arrowKeyPress',
      'clickOnObject',
      'clickOnScreen',
      'droppedOn',
      'keyPress',
      'letViewerMove',
      'moveWithArrowKeys',
      'numberKeyPress',
    ]);
    for (const e of EVENTS)
      expect(isViewerEvent(e.name), e.name).toBe(
        ['click', 'key', 'drag', 'dropped'].includes(e.from),
      );
  });

  it('are two that hold no blocks, as they do what they say by themselves', () => {
    expect(EVENTS.map((e) => e.name).filter(holdsNoBlocks)).toEqual([
      'moveWithArrowKeys',
      'letViewerMove',
    ]);
    // One that hands over nothing has nothing to hand to a block, but the reverse isn't so.
    for (const e of EVENTS) if (e.alone) expect(e.gives, e.name).toEqual([]);
    expect(holdsNoBlocks('constructor')).toBe(false);
  });

  it('are the five questions, each a function in the catalogue, and nothing else there', () => {
    for (const name of VIEWER_QUESTIONS)
      expect(ENTRIES.find((e) => e.name === name)?.kind, name).toBe('function');
    const fromUser = ENTRIES.filter((e) => /FromUser$/.test(e.name)).map((e) => e.name);
    expect([...VIEWER_QUESTIONS].sort()).toEqual(fromUser.sort());
    expect(ENTRIES.filter((e) => isViewerQuestion(e.name))).toHaveLength(5);
  });
});
