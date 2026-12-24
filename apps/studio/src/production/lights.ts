/**
 * A placed light in the set-up (spec 21 section 5): its own values over its Backstage item's, and
 * whether it's one of the few that shine. Pure functions; the boxes are `LightPanel.tsx`.
 */
import { LAMPS_MOST } from '@storystage/stage';
import type { LightChange, LightLook, SceneObjectSetup } from '@storystage/story-api';

/** A spotlight's cone when its item doesn't say, as the stage has it. */
export const CONE_DEGREES = 40;

export type LightNumber = 'brightness' | 'reach' | 'coneDegrees';

/** The limits a box keeps to: the format's, and a reach that stays within a world's size. */
export const LIGHT_LIMITS: Record<LightNumber, { min: number; max: number; step: number }> = {
  brightness: { min: 0, max: 1, step: 0.05 },
  reach: { min: 0.1, max: 100, step: 0.1 },
  coneDegrees: { min: 1, max: 160, step: 1 },
};

export const isLight = (o: SceneObjectSetup): boolean => o.class === 'Light';

/** What a light gives out: its item's values, and the set-up's over them. */
export const lightShown = (item: LightLook, own: LightChange = {}): Required<LightLook> => ({
  coneDegrees: CONE_DEGREES,
  ...item,
  ...own,
});

/**
 * A light's own values with some changed, for `withObject`: only where they differ from its
 * item's, so a value put back leaves nothing in the film.
 */
export function changedLight(
  item: LightLook,
  own: LightChange | undefined,
  change: LightChange,
): LightChange {
  const from = lightShown(item);
  return Object.fromEntries(
    Object.entries({ ...own, ...change }).filter(([k, v]) => from[k as keyof LightChange] !== v),
  );
}

/** The lights that give none: any past the first few in the set-up (S3's `LAMPS_MOST`). */
export const darkLights = (objects: readonly SceneObjectSetup[]): ReadonlySet<string> =>
  new Set(
    objects
      .filter(isLight)
      .slice(LAMPS_MOST)
      .map((o) => o.id),
  );
