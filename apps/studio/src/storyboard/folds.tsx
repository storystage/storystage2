/**
 * Which Storyboard cards are rolled up (the owner's ask of 9 Dec; `07-ux.md` sections 6.3, 6.4):
 * the film's card, and every scene's card as one choice, kept on this device. Both unfolded until
 * the learner rolls one up.
 */
import { Button } from '@storystage/ui';
import { useSyncExternalStore } from 'react';
import { words } from '../strings.ts';

const KEY = 'storystage.storyboardFolds';

export interface StoryboardFolds {
  /** The film's card shows only its title and the plan's size. */
  readonly film: boolean;
  /** Each scene's card shows only its heading. */
  readonly scene: boolean;
}

const OPEN: StoryboardFolds = { film: false, scene: false };

function read(): StoryboardFolds {
  try {
    const kept = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as unknown;
    if (typeof kept !== 'object' || kept === null) return OPEN;
    const { film, scene } = kept as Partial<Record<keyof StoryboardFolds, unknown>>;
    return { film: film === true, scene: scene === true };
  } catch {
    return OPEN;
  }
}

/** The choice on this device, read once, then kept in step with `set`. */
export const storyboardFolds = (() => {
  const listeners = new Set<() => void>();
  let current: StoryboardFolds | null = null;
  return {
    get: () => (current ??= read()),
    set(next: StoryboardFolds) {
      current = next;
      try {
        window.localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // Storage refused: the choice lasts until the page closes.
      }
      for (const l of [...listeners]) l();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
})();

/** Whether one kind of card is rolled up, and a way to roll it up or unfold it. */
export function useFold(card: keyof StoryboardFolds): [boolean, (rolled: boolean) => void] {
  const folds = useSyncExternalStore(storyboardFolds.subscribe, storyboardFolds.get);
  return [
    folds[card],
    (rolled) => storyboardFolds.set({ ...storyboardFolds.get(), [card]: rolled }),
  ];
}

/**
 * Roll up or Unfold, at a card's bottom right: the card's last child, beside its last row, so it
 * stays the same button (and keeps focus) as the rows above it come and go.
 */
export function FoldButton({
  rolled,
  onRoll,
  rollName,
  unfoldName,
}: {
  rolled: boolean;
  onRoll: (rolled: boolean) => void;
  /** Names for a screen reader, saying which card: "Roll up scene 2". */
  rollName: string;
  unfoldName: string;
}) {
  return (
    <span className="sb-fold">
      <Button
        variant="quiet"
        icon={rolled ? 'expand_circle_down' : 'expand_circle_up'}
        aria-label={rolled ? unfoldName : rollName}
        aria-expanded={!rolled}
        onPress={() => onRoll(!rolled)}
      >
        {words.t(rolled ? 'storyboard.unfold' : 'storyboard.rollUp')}
      </Button>
    </span>
  );
}
