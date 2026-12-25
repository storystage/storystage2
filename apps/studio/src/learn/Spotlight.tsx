/**
 * Show me where's ring (Direction A screen 13b): an amber ring round the control a guided film's
 * step names, drawn over the studio and kept on the control as the page scrolls or resizes. It's
 * only a picture (`aria-hidden`): the step's words say what to do.
 */
import { useLayoutEffect, useState } from 'react';
import { palettes } from './signals.ts';
import { clearOfCard } from './clear.ts';

/** How far the ring stands off the control, in pixels. */
const GAP = 6;

interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

const boxOf = (target: Element): Box => {
  const r = target.getBoundingClientRect();
  return {
    left: r.left - GAP,
    top: r.top - GAP,
    width: r.width + 2 * GAP,
    height: r.height + 2 * GAP,
  };
};

export function Spotlight({ target }: { target: Element }) {
  const [box, setBox] = useState<Box>(() => boxOf(target));
  useLayoutEffect(() => {
    // In view first: a palette that scrolls by itself (Blocks' flyout) is asked to, then the page
    // is scrolled to the control.
    palettes.reveal(target);
    target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    clearOfCard(target);
    let frame = 0;
    const follow = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() =>
        setBox((was) => {
          const now = boxOf(target);
          const same = (Object.keys(now) as (keyof Box)[]).every((k) => now[k] === was[k]);
          return same ? was : now;
        }),
      );
    };
    follow();
    window.addEventListener('scroll', follow, true);
    window.addEventListener('resize', follow);
    // A palette or editor can move its control without the page scrolling, so it's followed while
    // it's shown.
    const watch = setInterval(follow, 250);
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(watch);
      window.removeEventListener('scroll', follow, true);
      window.removeEventListener('resize', follow);
    };
  }, [target]);
  return (
    <div
      className="ln-spot"
      aria-hidden="true"
      style={{
        left: `${box.left}px`,
        top: `${box.top}px`,
        width: `${box.width}px`,
        height: `${box.height}px`,
      }}
    />
  );
}
