import type { Movable, ViewerMoves } from '@storystage/stage';
import { Icon } from '@storystage/ui';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { badged } from './stageMoves.ts';
import './moving.css';

export interface MoveBadgesProps {
  readonly viewer: ViewerMoves;
  readonly playing: boolean;
  readonly open: boolean;
  readonly chosen: string | null;
}

/**
 * The sign on each thing the viewer can move (spec 23, section 5), over the picture and behind its
 * captions. It takes no clicks, and a screen reader hears the Move things button instead. Each
 * frame moves the badges without redrawing the page; only a change in which there are does that.
 */
export function MoveBadges({ viewer, playing, open, chosen }: MoveBadgesProps) {
  const [ids, setIds] = useState<readonly string[]>([]);
  const on = useRef(new Map<string, HTMLElement>());
  const place = useRef<() => void>(() => {});
  /** What the mouse is over: the stage only says when that changes. */
  const hover = useRef<string | null>(null);

  useEffect(() => {
    let last: readonly Movable[] = viewer.movable();
    place.current = () => {
      const shown = badged(last, { playing, open, chosen, hover: hover.current });
      setIds((was) =>
        was.length === shown.length && was.every((id, i) => id === shown[i]!.object)
          ? was
          : shown.map((m) => m.object),
      );
      for (const m of shown) {
        const el = on.current.get(m.object);
        if (!el || !m.badge) continue;
        el.style.setProperty('--x', `${m.badge.x * 100}%`);
        el.style.setProperty('--y', `${m.badge.y * 100}%`);
      }
    };
    place.current();
    return viewer.onFrame((movable) => {
      last = movable;
      place.current();
    });
  }, [viewer, playing, open, chosen]);

  useEffect(() => {
    const stop = viewer.onHover((object) => {
      hover.current = object;
      place.current();
    });
    return () => {
      hover.current = null;
      stop();
    };
  }, [viewer]);

  // A badge that has just come is put in its place before it's seen.
  useLayoutEffect(() => place.current(), [ids]);

  return (
    <div className="mv-badges" aria-hidden="true">
      {ids.map((id) => (
        <span
          key={id}
          className="mv-badge"
          data-object={id}
          ref={(el) => {
            if (el) on.current.set(id, el);
            else on.current.delete(id);
          }}
        >
          <Icon name="drag_pan" size={20} />
        </span>
      ))}
    </div>
  );
}
