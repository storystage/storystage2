/**
 * The stage's shared humanoid clips (WP4.6): KayKit's, retargeted (`kaykit-clips.ts`, and the
 * owner's 50 of 17 Dec 2026 in `kaykit-more-clips.ts`), and the gestures and the fall written in
 * `gestures.ts`. They're loaded when a scene first has a humanoid in it, so a page that never has
 * one doesn't download them.
 */
import type { SceneSetup, StoryClass } from '@storystage/story-api';
import { loadNavigation, type NavigationMaker } from '../navigation.ts';
import { GO_ROUND } from '../walk-way.ts';
import { codedClips } from './gestures.ts';
import { unpack } from './packed.ts';
import type { HumanClip } from './pose.ts';

export type HumanLibrary = ReadonlyMap<string, HumanClip>;

/** The clips that leave the ground, so a body playing one isn't held down on it. */
const AIRBORNE = new Set([
  'jump',
  'jumpLong',
  'jumpStart',
  'jumpInAir',
  'jumpLand',
  'appearFromAir',
  'appearFromGround',
]);

let loading: Promise<HumanLibrary> | null = null;

export function loadHumanLibrary(): Promise<HumanLibrary> {
  loading ??= Promise.all([import('./kaykit-clips.ts'), import('./kaykit-more-clips.ts')]).then(
    ([{ KAYKIT_CLIPS }, { KAYKIT_MORE_CLIPS }]) => {
      const clips = new Map<string, HumanClip>(
        [...KAYKIT_CLIPS, ...KAYKIT_MORE_CLIPS].map((p) => [
          p.name,
          {
            ...unpack(p),
            armsHeld: true,
            ...(AIRBORNE.has(p.name) ? { airborne: true } : {}),
            ...(p.name.startsWith('appearFrom') ? { entrance: true } : {}),
          },
        ]),
      );
      const coded = codedClips(clips.get('idle')!.keys[0]!.pose, clips.get('lying')!.keys[0]!.pose);
      for (const c of coded) clips.set(c.name, c);
      return clips;
    },
  );
  return loading;
}

/**
 * What a scene's characters need: the shared clips, for a scene with a biped in it, and a maker of
 * walkable areas, for one with anyone who goes round things. A scene without loads neither.
 */
export async function humanoidsFor(
  setup: SceneSetup,
): Promise<{ library: HumanLibrary | null; navigation: NavigationMaker | null }> {
  const has = (classes: readonly StoryClass[]) =>
    setup.objects.some((o) => classes.includes(o.class));
  const [library, navigation] = await Promise.all([
    has(['Biped']) ? loadHumanLibrary() : null,
    has(GO_ROUND) ? loadNavigation() : null,
  ]);
  return { library, navigation };
}
