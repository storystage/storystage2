import { useCallback, useState } from 'react';
import { NO_LENGTHS, withLength, type OnPlayed, type SceneLengths } from './sceneLengths.ts';

/**
 * How long each scene of the open film is now (0097), kept while the studio is open for the last
 * few films opened, by `film` (its session), so a study task's film doesn't lose the learner's own.
 */
export function useSceneLengths(film: object): { lengths: SceneLengths; onPlayed: OnPlayed } {
  const [byFilm, setByFilm] = useState<readonly (readonly [object, SceneLengths])[]>([]);
  const onPlayed = useCallback<OnPlayed>(
    (played) =>
      setByFilm((kept) => [
        ...kept.filter(([f]) => f !== film).slice(-3),
        [film, withLength(kept.find(([f]) => f === film)?.[1] ?? NO_LENGTHS, played)],
      ]),
    [film],
  );
  return { lengths: byFilm.find(([f]) => f === film)?.[1] ?? NO_LENGTHS, onPlayed };
}
