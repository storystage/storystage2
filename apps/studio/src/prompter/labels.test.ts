/**
 * What Claude calls a button or a box has to be what the studio calls it, or it sends a learner to
 * something that isn't there (spec 04, section 6.13).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { INSTRUCTIONS } from '@storystage/prompter';
import strings from '../strings/en-GB.json';

/** Labels the instructions name for tracks, 3D text, 3D shapes and billboards, as the studio shows them. */
const LABELS = [
  'Add a track',
  '3D text',
  '3D shapes',
  'What should it say?',
  'Objects in this scene',
  'What it says when the scene starts',
  'Set',
  'Billboard',
  'Front picture',
  'Back picture',
  'Picture',
  'Add a picture…',
  'Thickness (m)',
  'Opacity',
  'Front colour',
  'Back colour',
];

/** The Screening room keeps its own words. */
const screening = JSON.parse(
  readFileSync(
    join(import.meta.dirname, '../../../../packages/screening/src/strings/en-GB.json'),
    'utf8',
  ),
) as Record<string, string>;

describe('the labels Claude names', () => {
  it('“Retake notes” is in the instructions, and in the Screening room', () => {
    expect(INSTRUCTIONS).toContain('"Retake notes"');
    expect(screening['notes.title']).toBe('Retake notes');
  });

  it.each(LABELS)('“%s” is in the instructions, and in the studio', (label) => {
    expect(INSTRUCTIONS).toContain(`"${label}"`);
    expect(Object.values(strings)).toContain(label);
  });
});
