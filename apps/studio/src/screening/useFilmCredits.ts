/**
 * WP11.8: the credits the film must have, for the Screening room's Credits section, worked out by
 * the export's own code on the export's own terms, so the section lists what the export will roll:
 *
 * - what it plays comes from the rough cut's measuring run. A film with a scene that waits on the
 *   viewer is measured again as the export does (`measureForExport`), which gives that scene 5 more
 *   seconds, and so may play music the rough cut's run doesn't reach;
 * - its voices are credited when one speaks a line, asked of the same cache as the export's.
 */
import { logProblem } from '@storystage/diagnostics';
import {
  filmCredits,
  heardIn,
  mandatoryCredits,
  measureForExport,
  voicedLines,
  type FilmVoices,
} from '@storystage/export';
import { FILM_CAP, type RuntimeWorker, type Timeline } from '@storystage/playback';
import type { Production } from '@storystage/production';
import type { MandatoryCredits } from '@storystage/screening';
import { useEffect, useMemo, useRef, useState } from 'react';
import { hiddenCanvas, type StageMaker } from '../stage/makeStage.ts';
import type { ModelSourceHandle } from '../stage/useModelSource.ts';

/** How long the film has to have been at rest: Play is often pressed as soon as it's there. */
export const AT_REST_MS = 3000;
/** Export film is open, which wants them now: only long enough for its check to start first. */
export const SOON_MS = 300;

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
   * The rough cut is playing, or its first picture is on its way, or something else is running the
   * film: the second measuring gives way to it, and starts again after (S1's review; a 4 GB
   * Chromebook runs one at a time). It loads every scene again, so a big film's opening was lost
   * while it did (S3 and S6, 31 Dec 2026).
   */
  readonly busy: boolean;
  /** Somebody is waiting for the credits, so they needn't rest first. */
  readonly soon: boolean;
}

export function useFilmCredits(options: FilmCreditsOptions): MandatoryCredits {
  const { production, timeline, models } = options;
  // Each answer is kept with what it's for, so one for an earlier film is never shown.
  const [measured, setMeasured] = useState<{ of: Timeline; is: Timeline | null } | null>(null);
  const [voiced, setVoiced] = useState<{
    readonly of: Timeline;
    readonly by: FilmVoices | undefined;
    readonly cast: Production['manifest']['voices'];
    readonly is: boolean;
  } | null>(null);
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });

  const waits = timeline?.scenes.some((s) => s.waits) ?? false;
  const again = measured?.of === timeline ? measured : null;
  const wanted = waits && again === null && !options.busy;
  const { soon } = options;
  // Whether the film has been at rest for long enough. One that has begun isn't stopped by `soon`.
  const [rested, setRested] = useState(false);
  if (rested && !wanted) setRested(false);
  useEffect(() => {
    if (!wanted) return;
    const rest = setTimeout(() => setRested(true), soon ? SOON_MS : AT_REST_MS);
    return () => clearTimeout(rest);
  }, [timeline, wanted, soon]);
  const now = wanted && rested;
  useEffect(() => {
    if (!timeline || !now) return;
    const { production: film, makeStage, startWorker, seed } = latest.current;
    const stop = new AbortController();
    void (async () => {
      const stage = await makeStage(hiddenCanvas(), { hidden: true, models: models.source });
      // At once, even part-way through a scene's loading, which the signal alone doesn't stop.
      const letGo = () => stage.dispose();
      stop.signal.addEventListener('abort', letGo);
      try {
        stop.signal.throwIfAborted();
        const is = await measureForExport({
          production: film,
          stage,
          startWorker,
          seed,
          shelf: models.shelf,
          signal: stop.signal,
          // As long as the rough cut, whatever this device can export.
          limit: FILM_CAP,
        });
        if (!stop.signal.aborted) setMeasured({ of: timeline, is });
      } finally {
        stop.signal.removeEventListener('abort', letGo);
        stage.dispose();
      }
    })().catch((e: unknown) => {
      if (stop.signal.aborted) return;
      logProblem('The film could not be measured for its credits.', e);
      setMeasured({ of: timeline, is: null });
    });
    return () => stop.abort();
    // The model source lasts as long as the tab; a new shelf measures the rough cut again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeline, now]);

  const film = waits ? (again?.is ?? null) : timeline;
  const failed = options.failed || (waits && again !== null && again.is === null);

  const { voices } = options;
  const cast = production.manifest.voices;
  useEffect(() => {
    if (!film) return;
    let stop: (() => void) | undefined;
    const answer = (is: boolean) => {
      stop?.();
      stop = undefined;
      setVoiced({ of: film, by: voices, cast, is });
    };
    const heard = () => heardIn(latest.current.production, film, voices).voiced;
    const lines = voicedLines(film.lines);
    if (heard()) return answer(true);
    if (!voices || lines.length === 0) return answer(false);
    // One line with a sound is enough, so it doesn't wait for the rest to be made. The browser
    // version's voices can be downloaded while the section is open, too.
    let live = true;
    const ask = () => {
      if (live && heard()) answer(true);
    };
    stop = voices.subscribe?.(ask);
    const done = () => {
      if (!live) return;
      if (heard()) answer(true);
      // Still listening: they may be downloaded yet.
      else setVoiced({ of: film, by: voices, cast, is: false });
    };
    voices.prepare(lines).then(done, done);
    return () => {
      live = false;
      stop?.();
    };
  }, [film, voices, cast]);
  // An answer for other voices, or another cast, isn't this film's.
  const known =
    voiced && voiced.of === film && voiced.by === voices && voiced.cast === cast ? voiced : null;

  return useMemo((): MandatoryCredits => {
    if (failed) return { kind: 'failed' };
    if (film?.end.kind === 'error') return { kind: 'stops' };
    if (film?.end.kind === 'fault') return { kind: 'failed' };
    // Until Backstage has opened, its models and sounds would be missing from the list.
    if (!film || !known || models.opening) return { kind: 'working' };
    const facts = {
      ...heardIn(production, film),
      voiced: known.is,
      shelf: models.shelf,
    };
    return {
      kind: 'ready',
      blocks: mandatoryCredits(production, models.item, facts),
      roll: filmCredits(production, models.item, facts),
      film,
    };
  }, [failed, film, known, production, models]);
}
