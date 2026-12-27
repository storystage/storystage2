/**
 * What choosing a backdrop in Backstage sets on the scene (07-ux section 7.2). Pure, so a test can
 * try it on every backdrop Backstage ships.
 */
import type { BackstageItem } from '@storystage/backstage';
import type { Production, SceneId } from '@storystage/production';
import { PICTURE_SKY_TYPES } from '@storystage/stage';
import { backdropPartOf, withBackdrop, type BackdropPart } from '@storystage/staging';

/**
 * The part of the scene a backdrop sets, or `null` for anything else. A shipped sky is of the
 * class `Scene`, as the Story API has no sky class (spec 17 section 2).
 */
export function partOfBackdrop(item: {
  readonly section: string;
  readonly class: string;
}): BackdropPart | null {
  if (item.section !== 'backdrops') return null;
  return item.class === 'Scene' ? 'sky' : backdropPartOf(item.class);
}

/**
 * The production with a scene's backdrop chosen. A picture sky brings the lighting of its own
 * name, made to suit it, so a night isn't lit like noon (S3). The fog stays: its colour follows
 * the sky's.
 */
export function withChosenBackdrop(
  p: Production,
  scene: SceneId,
  part: BackdropPart,
  id: BackstageItem['id'],
): Production {
  const set = withBackdrop(p, scene, part, id);
  return part === 'sky' && PICTURE_SKY_TYPES.some((sky) => sky === id)
    ? withBackdrop(set, scene, 'lighting', id.replace('/Sky/', '/Lighting/'))
    : set;
}
