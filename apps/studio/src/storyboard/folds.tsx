/**
 * Which Storyboard cards are rolled up (the owner's ask of 9 Dec; `07-ux.md` sections 6.3, 6.4):
 * the film's card shows only its title and the plan's size, and every scene's card, as one choice,
 * only its heading. Both unfolded until the learner rolls one up. The button is a card's last
 * child, at its bottom right, beside its last row.
 */
import { foldsOn, useFoldOf } from '../folds.tsx';

export { FoldButton } from '../folds.tsx';

export const storyboardFolds = foldsOn('storystage.storyboardFolds', { film: false, scene: false });

export const useFold = (card: 'film' | 'scene') => useFoldOf(storyboardFolds, card);
