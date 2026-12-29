/**
 * What an imported Alice world's logline and synopsis start as (spec 19, section 8): real text in the
 * film, for the learner to write over. Until they do, it isn't their story.
 */
import type { Storyboard } from './types.ts';

export const STARTING_STORY = {
  logline: 'Who wants what and what stands in their way?',
  synopsis: 'What happens, from the beginning to the end?',
} as const;

/**
 * The logline and synopsis as the learner wrote them: each is empty while it's still word for word
 * what an import put there.
 */
export function ownStory({
  logline,
  synopsis,
}: Pick<Storyboard, 'logline' | 'synopsis'>): Pick<Storyboard, 'logline' | 'synopsis'> {
  return {
    logline: logline.trim() === STARTING_STORY.logline ? '' : logline,
    synopsis: synopsis.trim() === STARTING_STORY.synopsis ? '' : synopsis,
  };
}
