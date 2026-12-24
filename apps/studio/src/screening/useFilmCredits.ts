/**
 * WP11.8: the credits the film must have, for the Screening room's Credits section, worked out by
 * the export's own code on the export's own terms, so the section lists what the export will roll:
 *
 * - what it plays comes from the rough cut's measuring run. A film with a scene that waits on the
 *   viewer is measured again as the export does (`measureForExport`), which gives that scene 5 more
 *   seconds, and so may play music the rough cut's run doesn't reach;
 * - its voices are credited when one speaks a line, asked of the same cache as the export's.
 */
import {
  filmCredits,
  heardIn,
  mandatoryCredits,
  measureForExport,
  voicedLines,
  type FilmVoices,
} from '@storystage/export';
import type { RuntimeWorker, Timeline } from '@storystage/playback';
import type { Production } from '@storystage/production';
import type { MandatoryCredits } from '@storystage/screening';
import { useEffect, useMemo, useRef, useState } from 'react';
import { hiddenCanvas, type StageMaker } from '../stage/makeStage.ts';
import type { ModelSourceHandle } from '../stage/useModelSource.ts';

export interface FilmCreditsOptions {
  readonly production: Production;
  /** The rough cut's measuring run of the film as it is now; `null` until it's done. */
  readonly timeline: Timeline | null;
  /** The rough cut couldn't be measured. */
  readonly failed: boolean;
  readonly models: ModelSourceHandle;
  readonly voices: FilmVoices | undefined;
  readonly makeStage: StageMaker;
  readonly startWorker: () => RuntimeWorker;
  readonly seed: number;
  /**
   * The rough cut is playing, or something else is running the film: the second measuring gives
   * way to it, and starts again after (S1's review; a 4 GB Chromebook runs one at a time).
   */
  readonly busy: boolean;
}

export function useFilmCredits(options: FilmCreditsOptions): MandatoryCredits {
  const { production, timeline, models } = options;
  // Each answer is kept with what it's for, so one for an earlier film is never shown.
  const [measured, setMeasured] = useState<{ of: Timeline; is: Timeline | null } | null>(null);
  const [voiced, setVoiced] = useState<{ of: Timeline; is: boolean } | null>(null);
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });

  const waits = timeline?.scenes.some((s) => s.waits) ?? false;
  const again = measured?.of === timeline ? measured : null;
  const wanted = waits && again === null && !options.busy;
  useEffect(() => {
    if (!timeline || !wanted) return;
    const { production: film, makeStage, startWorker, seed } = latest.current;
    const stop = new AbortController();
    void (async () => {
      const stage = await makeStage(hiddenCanvas(), { hidden: true, models: models.source });
      try {
        const is = await measureForExport({
          production: film,
          stage,
          startWorker,
          seed,
          shelf: models.shelf,
          signal: stop.signal,
        });
        if (!stop.signal.aborted) setMeasured({ of: timeline, is });
      } finally {
        stage.dispose();
      }
    })().catch((e: unknown) => {
      if (stop.signal.aborted) return;
      console.error('The film could not be measured for its credits.', e);
      setMeasured({ of: timeline, is: null });
    });
    return () => stop.abort();
    // The model source lasts as long as the tab; a new shelf measures the rough cut again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeline, wanted]);

  const film = waits ? (again?.is ?? null) : timeline;
  const failed = options.failed || (waits && again !== null && again.is === null);

  const hasVoices = options.voices !== undefined;
  const cast = production.manifest.voices;
  useEffect(() => {
    if (!film) return;
    let live = true;
    const ask = () => {
      const { production: p, voices } = latest.current;
      if (live) setVoiced({ of: film, is: heardIn(p, film, voices).voiced });
    };
    const voices = latest.current.voices;
    const lines = voicedLines(film.lines);
    if (!voices || lines.length === 0) {
      ask();
      return;
    }
    // The browser version's voices can be downloaded while the section is open.
    const stop = voices.subscribe?.(() => {
      if (heardIn(latest.current.production, film, latest.current.voices).voiced) ask();
    });
    voices.prepare(lines).then(ask, ask);
    return () => {
      live = false;
      stop?.();
    };
  }, [film, hasVoices, cast]);

  return useMemo((): MandatoryCredits => {
    if (failed) return { kind: 'failed' };
    if (film?.end.kind === 'error') return { kind: 'stops' };
    if (film?.end.kind === 'fault') return { kind: 'failed' };
    if (!film || voiced?.of !== film) return { kind: 'working' };
    const facts = {
      ...heardIn(production, film),
      voiced: voiced.is,
      shelf: models.shelf,
    };
    return {
      kind: 'ready',
      blocks: mandatoryCredits(production, models.item, facts),
      roll: filmCredits(production, models.item, facts),
    };
  }, [failed, film, voiced, production, models]);
}
