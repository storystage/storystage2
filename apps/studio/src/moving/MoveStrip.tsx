import type { ViewerMoves } from '@storystage/stage';
import { MoveThings, type MoveThing } from '@storystage/ui';
import { useMemo, useSyncExternalStore } from 'react';
import { movableThings, stageMoves } from './stageMoves.ts';

/** What the strip has open and chosen, for the badges. */
export interface MoveShown {
  readonly open: boolean;
  readonly chosen: string | null;
}
export const NOT_SHOWN: MoveShown = { open: false, chosen: null };

export interface MoveStripProps {
  readonly viewer: ViewerMoves;
  /** The scene being played. */
  readonly scene: string;
  readonly playing: boolean;
  /** The run is over: there's nothing to move, whatever the last picture has on it. */
  readonly ended: boolean;
  /** Something else has the row for now, such as a question to the viewer. */
  readonly hidden?: boolean;
  readonly onShow: (shown: MoveShown) => void;
  readonly onFocusHome: () => void;
}

/** Objects are called what the learner called them, as everywhere in the studio. */
const nameOf = (id: string) => id;
const NONE: readonly MoveThing[] = [];

/** Move things (spec 23, section 4) on a stage. Give it a new `key` for each run. */
export function MoveStrip(props: MoveStripProps) {
  const { viewer, scene, playing, ended, hidden = false, onShow, onFocusHome } = props;
  const store = useMemo(() => movableThings(viewer, nameOf), [viewer]);
  const moves = useMemo(() => stageMoves(viewer, nameOf), [viewer]);
  const things = useSyncExternalStore(store.subscribe, store.get);
  return (
    <MoveThings
      things={ended ? NONE : things}
      scene={scene}
      active={playing}
      hidden={hidden}
      onShow={onShow}
      onFocusHome={onFocusHome}
      {...moves}
    />
  );
}
