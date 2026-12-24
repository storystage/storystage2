/**
 * Placed lights (spec 21 section 5), as the Prompter sees them: how many shine, and which don't.
 */
import type { SceneObjectSetup } from '@storystage/story-api';

/**
 * How many placed lights in a scene shine: the first few in the set-up. The stage's
 * `LAMPS_MOST` (S3, packages/stage/src/lamps.ts); a test keeps the two the same.
 */
export const LIGHTS_SHINE = 3;

export const isLight = (o: Pick<SceneObjectSetup, 'class'>): boolean => o.class === 'Light';

/** The lights that give none: any after the first few in the set-up. */
export const darkLights = (objects: readonly SceneObjectSetup[]): ReadonlySet<string> =>
  new Set(
    objects
      .filter(isLight)
      .slice(LIGHTS_SHINE)
      .map((o) => String(o.id)),
  );

/** What a light's set-up can change, with the limits the studio's boxes keep to. */
export const LIGHT_VALUES = {
  brightness: { min: 0, max: 1 },
  reach: { min: 0.1, max: 100 },
} as const;
