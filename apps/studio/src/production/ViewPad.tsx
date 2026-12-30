/**
 * The arrows for moving the scene view, over the foot of its picture as in Alice (`07-ux.md`
 * section 7.2; the owner, 24 Nov and 29 Dec 2026): slide it left, right, up and down; circle round
 * to the left or right, and tilt, rising to look down or dropping to look up; and zoom in and out.
 * The keys, a drag, the wheel and a pinch do the same, but a learner may not know them. Each arrow
 * says what it does in plain words, as its name, as its tooltip, and over the arrows while a finger
 * holds it. It repeats while held, as a held key does. In Look around they move its own view; in
 * Camera view, the scene's camera, as one undo step for each press or hold (`onMoveEnd`).
 */
import type { ViewStep } from '@storystage/stage';
import { Icon, useThemeStyle, type IconName } from '@storystage/ui';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Toolbar, Tooltip, TooltipTrigger } from 'react-aria-components';
import { words } from '../strings.ts';

type Side = 'left' | 'up' | 'down' | 'right';

/** The clusters, in the order they're read. An arrow is drawn once and turned to its side. */
const CLUSTERS: readonly {
  readonly group: 'slide' | 'circle';
  readonly steps: readonly { readonly step: ViewStep; readonly side: Side }[];
}[] = [
  {
    group: 'slide',
    steps: [
      { step: 'panLeft', side: 'left' },
      { step: 'panUp', side: 'up' },
      { step: 'panDown', side: 'down' },
      { step: 'panRight', side: 'right' },
    ],
  },
  {
    group: 'circle',
    steps: [
      { step: 'circleLeft', side: 'left' },
      { step: 'riseAndLookDown', side: 'up' },
      { step: 'dropAndLookUp', side: 'down' },
      { step: 'circleRight', side: 'right' },
    ],
  },
];
const ZOOM: readonly { readonly step: ViewStep; readonly icon: IconName }[] = [
  { step: 'zoomIn', icon: 'zoom_in' },
  { step: 'zoomOut', icon: 'zoom_out' },
];

/** The arrow to the right, on a cluster 88 across: straight to slide, bent round to circle. */
const ARROWS = {
  slide: 'M75 44 L62 33 V40 H50 V48 H62 V55 Z',
  circle: 'M54 33 Q68 33 74 43 L80 40 L78 58 L62 51 L68 47 Q63 41 54 41 Z',
} as const;
const TURNS: Record<Side, string | undefined> = {
  right: undefined,
  left: 'matrix(-1 0 0 1 88 0)',
  up: 'rotate(-90 44 44)',
  down: 'matrix(0 1 1 0 0 0)',
};

export const VIEW_STEPS: readonly ViewStep[] = [
  ...CLUSTERS.flatMap((c) => c.steps.map((s) => s.step)),
  ...ZOOM.map((z) => z.step),
];

/** A held button's first repeat, then each after it: a held key's rhythm. */
const FIRST_REPEAT_MS = 400;
const REPEAT_MS = 80;

export interface ViewPadProps {
  /** One step: on press, then again and again while held. */
  onMove(step: ViewStep): void;
  /** The press or hold is over: in Camera view, its steps become one undo step. */
  onMoveEnd(): void;
  /** Nothing can move the view now (a run, or the stage not ready). */
  isDisabled?: boolean;
  /** A held button's rhythm, in ms: its first repeat, then each after it. For tests. */
  repeat?: { readonly first: number; readonly every: number };
}

export function ViewPad({
  onMove,
  onMoveEnd,
  isDisabled = false,
  repeat = { first: FIRST_REPEAT_MS, every: REPEAT_MS },
}: ViewPadProps) {
  const themeStyle = useThemeStyle();
  /** What a finger is holding: a tooltip only comes for a mouse or the keyboard. */
  const [touched, setTouched] = useState<ViewStep | null>(null);
  const timer = useRef<{ first: number; every: number } | null>(null);
  const stop = () => {
    if (!timer.current) return;
    window.clearTimeout(timer.current.first);
    window.clearInterval(timer.current.every);
    timer.current = null;
  };
  // A hold the pad is taken away in the middle of stops with it.
  useEffect(() => stop, []);

  const start = (step: ViewStep) => {
    stop();
    onMove(step);
    const held = { first: 0, every: 0 };
    held.first = window.setTimeout(() => {
      held.every = window.setInterval(() => onMove(step), repeat.every);
    }, repeat.first);
    timer.current = held;
  };
  const end = () => {
    setTouched(null);
    if (!timer.current) return;
    stop();
    onMoveEnd();
  };

  const arrow = (step: ViewStep, side: Side | 'zoom', drawing: ReactNode) => {
    const name = words.t(`production.view.step.${step}`);
    return (
      // Its words as a tooltip too: on hover after a moment, and at once on focus.
      <TooltipTrigger key={step} delay={600}>
        <Button
          className="pr-view-arrow"
          aria-label={name}
          data-step={step}
          data-side={side}
          isDisabled={isDisabled}
          onPressStart={(e) => {
            if (e.pointerType === 'touch') setTouched(step);
            start(step);
          }}
          onPressEnd={end}
        >
          {drawing}
        </Button>
        {/* Drawn in a portal, outside the studio's root: it brings the theme with it. */}
        <Tooltip className="ss-root pr-tooltip" style={themeStyle} offset={8}>
          {name}
        </Tooltip>
      </TooltipTrigger>
    );
  };

  return (
    // React Aria's toolbar: one Tab stop, and the arrow keys between its buttons.
    <Toolbar
      className="pr-view-pad"
      aria-label={words.t('production.view.pad')}
      data-off={isDisabled || undefined}
    >
      {CLUSTERS.map(({ group, steps }) => (
        <div
          key={group}
          role="group"
          aria-label={words.t(`production.view.pad.${group}`)}
          className="pr-view-cluster"
        >
          {steps.map(({ step, side }) =>
            arrow(
              step,
              side,
              <svg viewBox="0 0 88 88" aria-hidden="true">
                <g transform={TURNS[side]}>
                  {/* What a press can land on: the whole quarter, right to its corners. */}
                  <path className="pr-view-quarter" d="M44 44 L88 0 V88 Z" />
                  <path className="pr-view-glyph" d={ARROWS[group]} />
                </g>
              </svg>,
            ),
          )}
        </div>
      ))}
      <div
        role="group"
        aria-label={words.t('production.view.pad.zoom')}
        className="pr-view-cluster pr-view-zoom"
      >
        {ZOOM.map(({ step, icon }) => arrow(step, 'zoom', <Icon name={icon} />))}
      </div>
      {touched && (
        <span className="pr-view-touched" aria-hidden="true">
          {words.t(`production.view.step.${touched}`)}
        </span>
      )}
    </Toolbar>
  );
}
