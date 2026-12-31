/**
 * Two keys held at once. A computer repeats only the key that went down last, so a held arrow would
 * stop as a second is pressed, and stay stopped when that one is let go.
 *
 * One key held is left to the computer, so whoever has made its repeats slower, or switched them
 * off, keeps that. A key it has left behind is repeated here, at the pace last seen from the
 * computer, until it's let go. Until the computer has repeated one, nothing is repeated here
 * either, as its repeats may be switched off (D and S1, 31 Dec 2026).
 */

/** As Windows has a keyboard do to begin with, until the computer has shown its own. */
const FIRST_MS = 500;
const GAP_MS = 33;
/** What counts as the computer's pace: a page that was busy shows others. */
const SHORTEST_MS = 20;
const LONGEST_MS = 2000;
/** The pace is the middle one of so many. */
const SEEN = 5;

export interface KeyDown {
  /** Which key it is on the keyboard, the same with Shift and without; empty for a button on the screen. */
  readonly code: string;
  /** By its Story API name; null for one that has none. */
  readonly name: string | null;
  /** The computer repeats it, rather than somebody pressing it. */
  readonly repeat: boolean;
  /** With Ctrl, Alt or Cmd: its release may never be heard. */
  readonly shortcut: boolean;
}

interface Held {
  name: string | null;
  since: number;
  /** When the computer last repeated it; null for never. */
  repeated: number | null;
  shortcut: boolean;
  /** When it's repeated here next; null while the computer has it. */
  due: number | null;
}

export class HeldKeys {
  private readonly held = new Map<string, Held>();
  /** The key the computer repeats: the last to go down, though it may be up by now. */
  private latest: string | null = null;
  private first = FIRST_MS;
  private readonly gaps: number[] = [];
  /** The computer has repeated a key. */
  private repeats = false;

  private readonly press: (name: string) => void;
  private readonly release: (name: string) => void;

  constructor(press: (name: string) => void, release: (name: string) => void) {
    this.press = press;
    this.release = release;
  }

  /** A key pressed, or repeated by the computer. Times are in milliseconds. */
  down(key: KeyDown, now: number): void {
    const id = key.code || `name:${key.name}`;
    const was = this.held.get(id);
    // With Shift since, a 1 is repeated as an exclamation mark: it's still the key it was.
    const name = key.repeat && was ? was.name : key.name;
    // The buttons on the screen repeat by themselves, each for its own key.
    if (key.code) {
      if (this.latest !== null && this.latest !== id) this.leave(this.latest, now);
      this.latest = id;
      if (key.repeat) this.saw(was, now);
    }
    this.held.set(id, {
      name,
      since: key.repeat && was ? was.since : now,
      repeated: key.repeat ? now : null,
      shortcut: key.shortcut,
      due: null,
    });
    if (name !== null) this.press(name);
  }

  /** The computer goes on to another key. */
  private leave(id: string, now: number): void {
    const key = this.held.get(id);
    if (!key || key.name === null || key.shortcut || key.due !== null) return;
    key.due =
      key.repeated === null ? Math.max(now, key.since + this.first) : key.repeated + this.gap();
  }

  /** The computer's own pace. */
  private saw(was: Held | undefined, now: number): void {
    this.repeats = true;
    if (!was || was.due !== null) return;
    const gap = now - (was.repeated ?? was.since);
    if (gap < SHORTEST_MS || gap > LONGEST_MS) return;
    if (was.repeated === null) this.first = gap;
    else if (this.gaps.push(gap) > SEEN) this.gaps.shift();
  }

  private gap(): number {
    return [...this.gaps].sort((a, b) => a - b)[this.gaps.length >> 1] ?? GAP_MS;
  }

  /** A key let go. The page may say so twice, and only one that went down here counts. */
  up(code: string, name: string | null): void {
    const key = this.held.get(code);
    const its = key ? key.name : name;
    let was = false;
    for (const [id, other] of this.held)
      if (id === code || (its !== null && other.name === its)) was = this.held.delete(id);
    if (was && its !== null) this.release(its);
  }

  /** Everything is let go, as nothing says so later. */
  clear(): void {
    const names = new Set([...this.held.values()].map((key) => key.name));
    this.held.clear();
    this.latest = null;
    for (const name of names) if (name !== null) this.release(name);
  }

  /** Whether any key is repeated here, so `frame` has something to do. */
  get repeating(): boolean {
    return [...this.held.values()].some((key) => key.due !== null);
  }

  /** For each picture drawn: at most one repeat of each key, and none saved up on a slow computer. */
  frame(now: number): void {
    if (!this.repeats) return;
    for (const key of [...this.held.values()]) {
      if (key.due === null || key.name === null || now < key.due) continue;
      key.due = Math.max(key.due + this.gap(), now);
      this.press(key.name);
    }
  }
}
