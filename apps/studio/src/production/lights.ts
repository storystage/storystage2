/**
 * A placed light in the set-up (spec 21 section 5): its boxes' limits, and whether it's one of the
 * few that shine. Its values are worked out in `@storystage/production`; the boxes are
 * `LightPanel.tsx`.
 */
import { LAMPS_MOST } from '@storystage/stage';
import type { SceneObjectSetup } from '@storystage/story-api';

export { CONE_DEGREES, changedLight, lightShown } from '@storystage/production';

export type LightNumber = 'brightness' | 'reach' | 'coneDegrees';

/** The limits a box keeps to: the format's, and a reach that stays within a world's size. */
export const LIGHT_LIMITS: Record<LightNumber, { min: number; max: number; step: number }> = {
  brightness: { min: 0, max: 1, step: 0.05 },
  reach: { min: 0.1, max: 100, step: 0.1 },
  coneDegrees: { min: 1, max: 160, step: 1 },
};

export const isLight = (o: SceneObjectSetup): boolean => o.class === 'Light';

/** The lights that give none: any past the first few in the set-up (S3's `LAMPS_MOST`). */
export const darkLights = (objects: readonly SceneObjectSetup[]): ReadonlySet<string> =>
  new Set(
    objects
      .filter(isLight)
      .slice(LAMPS_MOST)
      .map((o) => o.id),
  );
