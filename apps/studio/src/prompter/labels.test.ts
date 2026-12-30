/**
 * What Claude calls a button or a box has to be what the studio calls it, or it sends a learner to
 * something that isn't there (spec 04, section 6.13).
 */
import { describe, expect, it } from 'vitest';
import { INSTRUCTIONS } from '@storystage/prompter';
import strings from '../strings/en-GB.json';

/** Labels the instructions name for 3D text and 3D shapes, as the studio shows them. */
const LABELS = [
  '3D text',
  '3D shapes',
  'What should it say?',
  'Objects in this scene',
  'What it says when the scene starts',
];

describe('the labels Claude names', () => {
  it.each(LABELS)('“%s” is in the instructions, and in the studio', (label) => {
    expect(INSTRUCTIONS).toContain(`"${label}"`);
    expect(Object.values(strings)).toContain(label);
  });
});
