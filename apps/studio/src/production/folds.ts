/**
 * Which cards beside the Production stage's scene view are rolled up (the owner's ask of 25 Dec;
 * `07-ux.md` section 7.2): Objects in this scene and the automatic check, both until the learner
 * unfolds one, so the code below has the room.
 */
import { foldsOn, useFoldOf } from '../folds.tsx';

export const stageFolds = foldsOn('storystage.stageFolds', { objects: true, check: true });

export const useStageFold = (card: 'objects' | 'check') => useFoldOf(stageFolds, card);

/**
 * Blocks' list of blocks, which rolls up so the code has its room (07-ux 7.3): at large text in a
 * narrow window it takes most of the editor. Not kept, so the next learner here always has it.
 */
export const paletteFold = foldsOn(null, { blocks: false });

export const usePaletteFold = () => useFoldOf(paletteFold, 'blocks');
