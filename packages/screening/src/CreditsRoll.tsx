import {
  creditsLength,
  creditsScreens,
  drawPart,
  loadOverlayFonts,
  type CreditBlock,
} from '@storystage/export';
import { Button } from '@storystage/ui';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { words } from './strings.ts';

const LESS_MOTION = '(prefers-reduced-motion: reduce)';

/** Whether the learner's device asks for less motion, followed as it changes. */
function useLessMotion(): boolean {
  return useSyncExternalStore(
    (listener) => {
      const query = window.matchMedia(LESS_MOTION);
      query.addEventListener('change', listener);
      return () => query.removeEventListener('change', listener);
    },
    () => window.matchMedia(LESS_MOTION).matches,
  );
}

/** Drawn at this size, and shown as wide as the column. */
const SIZE = { width: 960, height: 540 };

export interface CreditsRollProps {
  /** The film's credits, whole: what the export rolls. */
  readonly blocks: readonly CreditBlock[];
}

/**
 * The credits as the film shows them (WP11.8), drawn by the export's own `drawPart` on black at
 * its own pace, without exporting. It rests on one still screen at a time, which the arrows turn;
 * **Play the credits** rolls them. A device that asks for less motion has the still screens only.
 * The words themselves are in the lists beside it, so a screen reader is told only which screen
 * this is.
 */
export function CreditsRoll({ blocks }: CreditsRollProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [page, setPage] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [fonts, setFonts] = useState(false);
  const lessMotion = useLessMotion();
  const screens = useMemo(() => creditsScreens(blocks), [blocks]);
  // The credits can get shorter while the last screen shows.
  const at = Math.min(page, screens.length - 1);
  const rolling = playing && !lessMotion;

  useEffect(() => {
    let live = true;
    void loadOverlayFonts().then(() => live && setFonts(true));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const draw = (progress: number) => drawPart(ctx, { kind: 'credits', blocks, progress }, SIZE);
    if (!rolling) {
      draw(screens[at]!);
      return;
    }
    const length = creditsLength(blocks) / 1000;
    let started: number | null = null;
    let next = requestAnimationFrame(function step(now) {
      started ??= now;
      const progress = (now - started) / length;
      if (progress >= 1) {
        setPlaying(false);
        setPage(0);
        return;
      }
      draw(progress);
      next = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(next);
    // Drawn again once the film's fonts are here.
  }, [blocks, screens, at, rolling, fonts]);

  return (
    <div className="sr-credits-roll">
      <canvas
        ref={canvas}
        width={SIZE.width}
        height={SIZE.height}
        role="img"
        aria-label={
          rolling
            ? words.t('credits.rolling')
            : words.t('credits.screen', { n: at + 1, count: screens.length })
        }
      />
      <div className="sr-credits-roll-controls">
        {!lessMotion && (
          <Button
            variant="secondary"
            icon={rolling ? 'stop' : 'play_arrow'}
            onPress={() => setPlaying(!rolling)}
          >
            {words.t(rolling ? 'credits.stop' : 'credits.play')}
          </Button>
        )}
        {!rolling && screens.length > 1 && (
          <>
            <Button
              variant="quiet"
              icon="chevron_left"
              aria-label={words.t('credits.previous')}
              isDisabled={at === 0}
              onPress={() => setPage(at - 1)}
            />
            <span role="status">
              {words.t('credits.screenOf', { n: at + 1, count: screens.length })}
            </span>
            <Button
              variant="quiet"
              icon="chevron_right"
              aria-label={words.t('credits.next')}
              isDisabled={at === screens.length - 1}
              onPress={() => setPage(at + 1)}
            />
          </>
        )}
      </div>
    </div>
  );
}
