/**
 * What the studio says as a film made in an older StoryStage opens (07-ux section 9.1): that it was
 * brought up to date, and, in one message for the whole film, which scenes may look different
 * (issues 1441 and 1488).
 */
import type { LeftAsItWas, Production } from '@storystage/production';
import { words } from '../strings.ts';

/** Names to say for one scene. The rest are only counted: "agnes, pat, bench and 2 more". */
const MOST_NAMES = 3;
/** From this many scenes on, only their numbers, so that the note stays short. */
const NUMBERS_ONLY = 4;

const list = (items: readonly string[]) =>
  new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(items);

function namesIn(scene: string, left: readonly LeftAsItWas[]): string {
  const all = [...new Set(left.filter((l) => l.scene === scene).map((l) => l.object))];
  if (all.length <= MOST_NAMES) return list(all);
  return list([
    ...all.slice(0, MOST_NAMES),
    words.t('lesson.migrated.more', { count: all.length - MOST_NAMES }),
  ]);
}

/** The note for a film that was brought up to date. */
export function updatedMessage(
  production: Production,
  mayLookDifferent: readonly LeftAsItWas[] = [],
): string {
  const updated = words.t('lesson.migrated');
  // In running order, by the numbers the Storyboard gives them.
  const scenes = production.manifest.runningOrder.flatMap(({ scene }, i) => {
    const names = namesIn(scene, mayLookDifferent);
    return names ? [{ n: i + 1, names }] : [];
  });
  if (scenes.length === 0) return updated;
  const look =
    scenes.length === 1
      ? words.t('lesson.migrated.lookOne', scenes[0]!)
      : words.t('lesson.migrated.lookMany', {
          scenes:
            scenes.length < NUMBERS_ONLY
              ? list(scenes.map((s) => words.t('lesson.migrated.scene', s)))
              : words.t('lesson.migrated.scenes', { list: list(scenes.map((s) => `${s.n}`)) }),
        });
  return `${updated} ${look}`;
}
