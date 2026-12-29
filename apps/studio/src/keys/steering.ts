/**
 * One push for the film from everything that can steer it (spec 22, section 5.2): the joystick, its
 * arrow buttons, a keyboard and a gamepad. The film hears of a change only, in steps of a tenth and
 * at most 10 times a second, as each adds to what the stage works out; and of a let go at once.
 */
export interface Push {
  /** From -1, left, to 1, right. */
  readonly across: number;
  /** From -1, backwards, to 1, forwards. */
  readonly forwards: number;
}

export type Steers = 'joystick' | 'arrows' | 'keyboard' | 'gamepad';

export const NO_PUSH: Push = { across: 0, forwards: 0 };
const APART_MS = 100;

/** `+ 0`, so none is never -0. */
const tenth = (v: number) => Math.round(Math.max(-1, Math.min(1, v)) * 10) / 10 + 0;
const same = (a: Push, b: Push) => a.across === b.across && a.forwards === b.forwards;
const size = (p: Push) => Math.hypot(p.across, p.forwards);

/** The push of the directions held, by their arrows' names. Opposite ones cancel out. */
export function pushOf(held: ReadonlySet<string>): Push {
  const one = (name: string) => (held.has(name) ? 1 : 0);
  return { across: one('right') - one('left'), forwards: one('up') - one('down') };
}

export interface Steering {
  /** Where one of them is now. The one pushed furthest steers. */
  push(from: Steers, push: Push): void;
  /** Everything is let go. */
  letGo(): void;
}

export function steering(send: (push: Push) => void): Steering {
  const from = new Map<Steers, Push>();
  let sent = NO_PUSH;
  let last = -Infinity;
  let later: ReturnType<typeof setTimeout> | null = null;

  const furthest = () => [...from.values()].reduce((a, b) => (size(b) > size(a) ? b : a), NO_PUSH);
  const update = () => {
    if (later !== null) clearTimeout(later);
    later = null;
    const { across, forwards } = furthest();
    const next = { across: tenth(across), forwards: tenth(forwards) };
    if (same(next, sent)) return;
    const wait = last + APART_MS - performance.now();
    if (wait > 0 && !same(next, NO_PUSH)) {
      later = setTimeout(update, wait);
      return;
    }
    sent = next;
    last = performance.now();
    send(next);
  };
  return {
    push(which, push) {
      from.set(which, push);
      update();
    },
    letGo() {
      from.clear();
      update();
    },
  };
}
