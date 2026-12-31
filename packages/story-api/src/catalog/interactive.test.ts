import { describe, expect, it } from 'vitest';
import { enumValues, eventDefault } from './catalog.ts';
import { ENTRIES } from './entries.ts';
import { DETAILS } from './details.ts';
import { EVENTS } from './events.ts';
import type { EnumName } from './types.ts';
import {
  VIEWER_EVENTS,
  VIEWER_QUESTIONS,
  holdsNoBlocks,
  isViewerEvent,
  isViewerQuestion,
} from './interactive.ts';

describe('the interactive blocks (decision 0097)', () => {
  it('are the click and key events, the joystick’s two, and the two for moving things', () => {
    expect([...VIEWER_EVENTS].sort()).toEqual([
      'arrowKeyPress',
      'buttonPress',
      'clickOnObject',
      'clickOnScreen',
      'droppedOn',
      'keyPress',
      'letViewerMove',
      'moveWithArrowKeys',
      'numberKeyPress',
      'steerWithJoystick',
    ]);
    for (const e of EVENTS)
      expect(isViewerEvent(e.name), e.name).toBe(
        ['click', 'key', 'drag', 'dropped', 'steer', 'button'].includes(e.from),
      );
  });

  it('are three that hold no blocks, as they do what they say by themselves', () => {
    expect(EVENTS.map((e) => e.name).filter(holdsNoBlocks)).toEqual([
      'moveWithArrowKeys',
      'steerWithJoystick',
      'letViewerMove',
    ]);
    // One that hands over nothing has nothing to hand to a block, but the reverse isn't so.
    for (const e of EVENTS) if (e.alone) expect(e.gives, e.name).toEqual([]);
    expect(holdsNoBlocks('constructor')).toBe(false);
  });

  it('ignore a second one while the first’s blocks run, but a second drop waits (S1)', () => {
    for (const e of EVENTS.filter((e) => e.details.includes('multipleEventPolicy')))
      expect(eventDefault(e.name, 'multipleEventPolicy'), e.name).toBe(
        e.name === 'droppedOn' ? 'enqueue' : 'ignore',
      );
    expect(eventDefault('keyPress', 'heldKeyPolicy')).toBe('fireMultiple');
    // Holding Jump jumps once (spec 22, section 5.2).
    expect(eventDefault('buttonPress', 'heldKeyPolicy')).toBe('fireOnceOnPress');
    expect(eventDefault('nothing', 'nothing')).toBeNull();
    // A default of an event's own is for a detail it takes, and one of that detail's values.
    for (const e of EVENTS)
      for (const [detail, value] of Object.entries(e.defaults ?? {})) {
        expect(e.details, e.name).toContain(detail);
        const type = DETAILS[detail]?.type as EnumName;
        expect(['MultipleEventPolicy', 'HeldKeyPolicy']).toContain(type);
        expect(enumValues(type)).toContain(value);
      }
  });

  it('are the five questions, each a function in the catalogue, and nothing else there', () => {
    for (const name of VIEWER_QUESTIONS)
      expect(ENTRIES.find((e) => e.name === name)?.kind, name).toBe('function');
    const fromUser = ENTRIES.filter((e) => /FromUser$/.test(e.name)).map((e) => e.name);
    expect([...VIEWER_QUESTIONS].sort()).toEqual(fromUser.sort());
    expect(ENTRIES.filter((e) => isViewerQuestion(e.name))).toHaveLength(5);
  });
});
