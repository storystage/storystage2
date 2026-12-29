import { describe, expect, it } from 'vitest';
import { ownStory, STARTING_STORY } from './starting-story.ts';

describe('ownStory', () => {
  it('is empty while it’s what an import put there, each on its own', () => {
    expect(ownStory(STARTING_STORY)).toEqual({ logline: '', synopsis: '' });
    const logline = 'A lost kite wants to go home.';
    expect(ownStory({ ...STARTING_STORY, logline })).toEqual({ logline, synopsis: '' });
    expect(ownStory({ logline: ` ${STARTING_STORY.logline} `, synopsis: 'It flies.' })).toEqual({
      logline: '',
      synopsis: 'It flies.',
    });
  });

  it('is the learner’s as soon as a word is changed', () => {
    const logline = 'Who wants what and what stands in their way? A kite!';
    expect(ownStory({ logline, synopsis: '' })).toEqual({ logline, synopsis: '' });
  });
});
