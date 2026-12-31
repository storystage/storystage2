import type { UnreadProduction, UnreadState } from '@storystage/host';
import { expect, it } from 'vitest';
import { emptyBinWords, notCollectedWords } from './unopened.ts';

const films = (states: readonly UnreadState[]): UnreadProduction[] =>
  states.map((state, i) => ({
    pupil: 'Ava',
    key: `film-${i}`,
    state,
    versions: [],
    original: false,
  }));
const bin = (states: readonly UnreadState[], inBrowser: boolean) =>
  emptyBinWords({ films: 0, unopened: films(states), pupils: 0, models: 0, inBrowser }).join(' ');

// D's words, 30 Dec 2026. Settings may have a film open behind it, so it's checked first.
it.each([
  [['newer'], 'It was', 'To keep it'],
  [['newer', 'newer'], 'They were', 'To keep them'],
  [['newer', 'damaged'], 'Some were', 'To keep them all'],
] as const)('says to reload the page in the browser version: %j', (states, made, keep) => {
  const reload =
    'If a film is open, check that it says Saved. Then reload this page to get the newest StoryStage';
  const collected = notCollectedWords(films(states), false, true);
  expect(collected).toContain(
    `${made} made with a newer StoryStage. ${reload}, and collect again.`,
  );
  const emptied = bin(states, true);
  expect(emptied).toContain(
    `${made} made with a newer StoryStage. ${keep}, choose Cancel. ${reload}.`,
  );
  for (const said of [collected, emptied]) expect(said).not.toMatch(/update/i);
  // The apps have an update to press.
  expect(notCollectedWords(films(states), false, false)).toContain('Update StoryStage, then');
  expect(bin(states, false)).toContain('choose Cancel, then update StoryStage');
});
