/**
 * Moving things while a film plays (spec 23): what the Move things strip and the badges need from
 * the stage, for Rehearse and the Screening room alike. The strip knows nothing of the stage.
 */
import type { Movable, ViewerMoves } from '@storystage/stage';
import { objectId, StageError } from '@storystage/story-api';
import type { MovePlace, MoveThing, MoveThingsProps } from '@storystage/ui';

export type StageMoves = Pick<
  MoveThingsProps,
  'onStep' | 'others' | 'onMoveTo' | 'onPutBack' | 'onDone' | 'where'
>;

/**
 * What `ask` gives, or `gone` if the scene hasn't got the thing asked about. The next scene can be
 * on the stage a moment before the page is told, with the strip still on something from the last.
 */
function unlessGone<T>(gone: T, ask: () => T): T {
  try {
    return ask();
  } catch (error) {
    if (error instanceof StageError && error.code === 'unknown_object') return gone;
    throw error;
  }
}

/**
 * The strip's calls on the stage. A pause lets go of what's held, so each of them picks it up
 * again first; one that can't be picked up now is left where it is.
 */
export function stageMoves(viewer: ViewerMoves, nameOf: (id: string) => string): StageMoves {
  const take = (id: string) => viewer.held() === id || viewer.pickUp(objectId(id));
  const inPicture = (id: string) => viewer.where(objectId(id)).inPicture;
  return {
    onStep: (id, step, big) =>
      unlessGone('lost', () => {
        if (!take(id)) return 'lost';
        if (viewer.step(step, big)) return 'moved';
        // Let go by something else as it was asked for, it wasn't stopped by an edge.
        return viewer.held() === id ? 'stopped' : 'lost';
      }),
    others: (id) =>
      unlessGone([], () =>
        viewer
          .neighbours(objectId(id))
          .map((o) => ({ id: o, name: nameOf(o), inPicture: inPicture(o) })),
      ),
    onMoveTo: (id, other) =>
      unlessGone(false, () => take(id) && viewer.putTouching(objectId(other))),
    onPutBack: (id) => unlessGone(false, () => take(id) && viewer.putBack()),
    onDone: () => viewer.putDown(),
    where: (id) =>
      unlessGone<MovePlace>({ inPicture: true, nearest: null, touching: [] }, () => {
        const { nearest, touching, ...at } = viewer.where(objectId(id));
        return {
          inPicture: at.inPicture,
          nearest: nearest && { name: nameOf(nearest.object), way: nearest.way },
          touching: touching.map(nameOf),
        };
      }),
  };
}

/**
 * What can be moved, for the strip's buttons: read after every frame, and a new list only when
 * something in it changed, so a playing film doesn't redraw the page. For `useSyncExternalStore`.
 */
export function movableThings(viewer: ViewerMoves, nameOf: (id: string) => string) {
  let now: readonly MoveThing[] = [];
  const read = (movable: readonly Movable[]): boolean => {
    const same =
      movable.length === now.length &&
      movable.every((m, i) => m.object === now[i]!.id && m.inPicture === now[i]!.inPicture);
    if (same) return false;
    now = movable.map((m) => ({ id: m.object, name: nameOf(m.object), inPicture: m.inPicture }));
    return true;
  };
  read(viewer.movable());
  return {
    get: () => now,
    subscribe: (changed: () => void) => {
      if (read(viewer.movable())) changed();
      return viewer.onFrame((movable) => {
        if (read(movable)) changed();
      });
    },
  };
}

/** With more than this to move in the picture, badges on them all would cover it. */
const MANY = 8;

/** Which things have a badge now (spec 23, section 5). */
export function badged(
  movable: readonly Movable[],
  at: {
    readonly playing: boolean;
    /** The strip, and what's chosen in it. */
    readonly open: boolean;
    readonly chosen: string | null;
    /** What the mouse is over. */
    readonly hover: string | null;
  },
): readonly Movable[] {
  if (!at.playing) return [];
  const seen = movable.filter((m) => m.badge !== null);
  const few = seen.length <= MANY;
  return seen.filter((m) => {
    // Whoever drags it sees it, unless it has gone behind something.
    if (m.dragged) return m.outOfSight;
    if (at.open) return at.chosen === null || at.chosen === m.object;
    return few || at.hover === m.object;
  });
}

/** How far a press moves before it's a drag, in pixels, and for a finger (spec 23, section 3). */
const SLOP = { mouse: 6, finger: 12 };

/**
 * Whether the click that comes now on `host` is only the end of a drag: something was held as the
 * press was let go, and it had moved further than a click does. The strip may be holding a thing
 * while the viewer clicks the picture, and that is a click.
 */
export function isDrag(host: HTMLElement, held: () => boolean) {
  let from: { x: number; y: number } | null = null;
  let was = false;
  const down = (e: PointerEvent) => {
    from = { x: e.clientX, y: e.clientY };
    was = false;
  };
  const up = (e: PointerEvent) => {
    const slop = e.pointerType === 'touch' ? SLOP.finger : SLOP.mouse;
    was = from !== null && held() && Math.hypot(e.clientX - from.x, e.clientY - from.y) > slop;
    from = null;
  };
  // Before the stage hears of it, and lets go.
  host.addEventListener('pointerdown', down, true);
  host.addEventListener('pointerup', up, true);
  return {
    was: () => was,
    stop: () => {
      host.removeEventListener('pointerdown', down, true);
      host.removeEventListener('pointerup', up, true);
    },
  };
}
