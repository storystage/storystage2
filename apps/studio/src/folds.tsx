/**
 * Cards the learner can roll up and unfold (the owner's asks of 9 and 25 Dec), each choice kept on
 * this device: the Storyboard's (`07-ux.md` sections 6.3, 6.4) and the Production stage's (7.2).
 */
import { Button } from '@storystage/ui';
import { useSyncExternalStore } from 'react';
import { words } from './strings.ts';

/** Which of a screen's cards are rolled up. */
export type Folds<Card extends string> = Readonly<Record<Card, boolean>>;

/**
 * A screen's cards, kept on this device under `key`, and how each one starts. With no key, they're
 * kept only until the app closes.
 */
export function foldsOn<Card extends string>(key: string | null, start: Folds<Card>) {
  const listeners = new Set<() => void>();
  let current: Folds<Card> | null = null;
  const read = (): Folds<Card> => {
    if (key === null) return start;
    try {
      const kept = JSON.parse(window.localStorage.getItem(key) ?? 'null') as unknown;
      if (typeof kept !== 'object' || kept === null) return start;
      const next: Record<Card, boolean> = { ...start };
      for (const card of Object.keys(start) as Card[]) {
        const rolled = (kept as Partial<Record<Card, unknown>>)[card];
        if (typeof rolled === 'boolean') next[card] = rolled;
      }
      return next;
    } catch {
      return start;
    }
  };
  // Opened by something other than its own button: until the app closes, and not kept.
  const opened = new Set<Card>();
  // Rolled up by the learner since the app opened.
  const rolledUp = new Set<Card>();
  let kept: Folds<Card> | null = null;
  const told = () => {
    const next: Record<Card, boolean> = { ...(kept ??= read()) };
    for (const card of opened) next[card] = false;
    current = next;
    for (const l of [...listeners]) l();
  };
  return {
    get: () => (current ??= kept ??= read()),
    /** Every card at once, kept on this device. */
    set(next: Folds<Card>) {
      kept = next;
      opened.clear();
      rolledUp.clear();
      try {
        if (key !== null) window.localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Storage refused: the choice lasts until the page closes.
      }
      told();
    },
    /** The learner's own choice for one card, by its button, kept on this device. */
    roll(card: Card, rolled: boolean) {
      const others = [...opened].filter((c) => c !== card);
      const by = [...rolledUp].filter((c) => c !== card);
      this.set({ ...(kept ??= read()), [card]: rolled });
      for (const c of others) opened.add(c);
      for (const c of rolled ? [...by, card] : by) rolledUp.add(c);
      told();
    },
    /** Unfolds a card for what's in it. With `unlessRolled`, not one the learner has rolled up. */
    open(card: Card, unlessRolled = false) {
      if (!(current ??= kept ??= read())[card] || (unlessRolled && rolledUp.has(card))) return;
      opened.add(card);
      told();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

/** Whether one card is rolled up, and a way to roll it up or unfold it. */
export function useFoldOf<Card extends string>(
  folds: ReturnType<typeof foldsOn<Card>>,
  card: Card,
): [boolean, (rolled: boolean) => void] {
  const now = useSyncExternalStore(folds.subscribe, folds.get);
  return [now[card], (rolled) => folds.roll(card, rolled)];
}

/** Roll up or Unfold: always the same button, so it keeps focus as the card's rows come and go. */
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
