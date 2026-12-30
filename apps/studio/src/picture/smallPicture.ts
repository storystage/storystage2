import type { FilmPicture } from '@storystage/production';
import { words } from '../strings.ts';

/** The longer side, in pixels, under which a picture may look blurry. A film is 1,920 wide. */
const SMALL_SIDE = 1000;

/**
 * What to say of a small picture, or `null` for one that's big enough (the owner, 30 Dec 2026). The
 * film's own size is enough to go by: a picture is never made bigger as it's drawn afresh.
 */
export const smallPicture = ({ width, height }: FilmPicture): string | null =>
  Math.max(width, height) < SMALL_SIDE
    ? words.t('billboard.small', { width: String(width), height: String(height) })
    : null;
