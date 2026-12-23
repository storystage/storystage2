/**
 * The limit on flashing (the owner's decision, 23 Dec 2026, #1172; spec 21, section 1, rule 8;
 * WCAG 2.3.1). A loop of quick changes to the scene's light, sky, fog or fade can flash the whole
 * picture many times a second, which can cause a seizure. So of those changes:
 *
 * - One on its own is shown just as it was asked for, however sudden: night falling, lightning.
 * - Three flashes in any one second are shown. A flash is two swings: brighter and back, or
 *   darker and back.
 * - A swing past that waits, with the picture held as it is, until a second has passed since the
 *   sixth swing before it. Then the latest change asked for is shown.
 *
 * It's worked out from the scene's commands and the time alone, so it's the same live, after a
 * rewind and in an export. It changes only what's drawn: a program that asks for the sky's colour
 * still gets the one it set.
 */
import type { Micros } from '@storystage/story-api';
import type { Colour } from './backdrops.ts';

/** What can flash the whole picture. */
export interface Looks {
  readonly atmosphere: Colour;
  readonly fromAbove: Colour;
  readonly fromBelow: Colour;
  /** 0 to 1. */
  readonly fog: number;
  /** 0 (clear) to 1 (black). */
  readonly fade: number;
}
export type LookPart = keyof Looks;

/** One change to a look: from `start` on, `at` says what it is, moving until `end`. */
export interface LookChange<P extends LookPart = LookPart> {
  readonly part: P;
  readonly start: Micros;
  readonly end: Micros;
  readonly at: (t: Micros) => Looks[P];
}

/** Three flashes: each brighter and back, or darker and back. */
export const MOST_SWINGS = 6;
/**
 * How many changes can never be more than three flashes: a gradual one between two colours can
 * dip and come back, two swings. So a scene's first three are drawn exactly as asked.
 */
const FEW = MOST_SWINGS / 2;
const SECOND = 1_000_000;
/** How often a gradual change is looked at: 120 times a second, and a short one 16 times. */
const stepOf = ({ start, end }: LookChange) =>
  Math.max(1, Math.min(Math.round(SECOND / 120), Math.ceil((end - start) / 16)));
/**
 * The least change that counts as a swing, of a measure from 0 to 1. WCAG's is a tenth of a
 * screen's light, which is at least 0.044 of the values a screen is sent (near white, where they
 * tell most). This is under half that, as two looks can change together.
 */
const SWING = 0.02;

const PARTS: readonly LookPart[] = ['atmosphere', 'fromAbove', 'fromBelow', 'fog', 'fade'];

/** The light a screen gives out for a value it's sent, each 0 to 1 (the sRGB curve). */
const light = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
const brightness = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/**
 * What an eye sees swing in a look: its brightness as WCAG counts it (relative luminance), strong
 * red, which WCAG counts apart, and its brightness as a screen is sent it, which tells dark
 * colours apart better. Two colours can be alike in one of these and far apart in another (S4's
 * review: #00ff00 and #b6b6b6).
 */
function measures(look: Colour | number): readonly number[] {
  if (typeof look === 'number') return [look];
  const { r, g, b } = look;
  const red = Math.max(0, r - g - b);
  // WCAG counts red from where it's four-fifths of the colour.
  const strong = r >= 0.8 * (r + g + b) ? red : 0;
  return [brightness(light(r), light(g), light(b)), brightness(r, g, b), red, strong];
}

/** The swings that count now: when each was last seen, by the moment it began. */
type Swings = ReadonlyMap<Micros, Micros>;

/** A measure as last shown, how far its swing has gone, which way, and when that swing began. */
interface Going {
  readonly now: number;
  readonly furthest: number;
  /** 0 before it has moved. */
  readonly way: -1 | 0 | 1;
  readonly swing: Micros;
}

/** Whether going to `to` goes on the way it was going, even after a drift back too small to count. */
const goesOn = ({ now, way }: Going, to: number): boolean => (to - now) * way > 0;

/** Whether going to `to` is a swing begun: a first move, or a turn back. */
const turns = (was: Going, to: number): boolean =>
  !goesOn(was, to) && Math.abs(to - was.furthest) >= SWING - 1e-9;

/** A look's measures at `to` at `t`, or null when that needs a new swing and there's no place. */
function onwards(
  going: readonly Going[],
  to: readonly number[],
  t: Micros,
  counted: Swings,
  free: boolean,
): readonly Going[] | null {
  // Measures of one look see a turn at slightly different moments: that's one swing to the eye.
  const on = going.flatMap((g, i) => (goesOn(g, to[i]!) && counted.has(g.swing) ? [g.swing] : []));
  const latest = Math.max(-1, ...on) as Micros;
  let placed = true;
  const next = going.map((was, i): Going => {
    const now = to[i]!;
    const turned = turns(was, now);
    // Going on with a swing so old that it no longer counts is a new one too.
    const fresh = turned || (goesOn(was, now) && !counted.has(was.swing));
    const joins = latest > was.swing;
    if (fresh && !joins && !free) placed = false;
    const swing = fresh ? (joins ? latest : t) : was.swing;
    if (turned) return { now, furthest: now, way: now > was.furthest ? 1 : -1, swing };
    const further = (now - was.furthest) * was.way > 0;
    return { ...was, now, furthest: further ? now : was.furthest, swing };
  });
  return placed ? next : null;
}

interface Shown {
  readonly look: Colour | number;
  readonly going: readonly Going[];
  /** Waiting, with something else asked for. */
  readonly held: boolean;
}

interface Moment {
  readonly at: Micros;
  readonly shown: Readonly<Record<LookPart, Shown>>;
  /** A swing counts for as long as it goes on, and for a second after. */
  readonly swings: Swings;
}

export class FlashLimit {
  private readonly base: Looks;
  private readonly changes: LookChange[] = [];
  private last: Moment;
  /** How many changes have started by `last`, and the newest of each part. */
  private started = 0;
  private newest = new Map<LookPart, LookChange>();

  constructor(base: Looks) {
    this.base = base;
    this.last = this.beginning();
  }

  /** The changes so far, in the order they start. What was worked out before new ones is kept. */
  use(changes: readonly LookChange[]): void {
    const { started, last } = this;
    // Nothing new had started by then.
    const kept =
      (changes[started]?.start ?? Infinity) > last.at &&
      (started === 0 || changes[started - 1]!.start <= last.at);
    this.changes.splice(0, this.changes.length, ...changes);
    if (!kept) this.restart();
  }

  /** What's drawn at `t`. */
  at(t: Micros): Looks {
    if (t < this.last.at) this.restart();
    for (let next = this.next(); next <= t; next = this.next()) {
      // While changes are drawn exactly, one that's cut short counts as far as it had gone.
      const before = (next - 1) as Micros;
      if (
        this.started <= FEW &&
        next === this.changes[this.started]?.start &&
        before > this.last.at
      )
        this.last = this.look(before);
      this.start(next);
      this.last = this.look(next);
    }
    // The last moment worked out, not one of its own: part of a change that isn't counted yet could
    // be held at the next, and the picture would jump back (S4's review). It's 1/120 s old at most.
    // This goes by what has started, as live play doesn't know what's to come and an export does.
    const shown = this.started > FEW ? this.last.shown : null;
    const of = <P extends LookPart>(part: P) =>
      (shown ? shown[part].look : this.asked(part, t)) as Looks[P];
    return {
      atmosphere: of('atmosphere'),
      fromAbove: of('fromAbove'),
      fromBelow: of('fromBelow'),
      fog: of('fog'),
      fade: of('fade'),
    };
  }

  private beginning(): Moment {
    const shown = (part: LookPart): Shown => ({
      look: this.base[part],
      going: measures(this.base[part]).map((now) => ({
        now,
        furthest: now,
        way: 0,
        swing: -1 as Micros,
      })),
      held: false,
    });
    return {
      at: -1 as Micros,
      shown: Object.fromEntries(PARTS.map((p) => [p, shown(p)])) as Moment['shown'],
      swings: new Map(),
    };
  }

  private restart(): void {
    this.last = this.beginning();
    this.started = 0;
    this.newest.clear();
  }

  private start(t: Micros): void {
    for (; this.started < this.changes.length; this.started++) {
      const change = this.changes[this.started]!;
      if (change.start > t) return;
      this.newest.set(change.part, change);
    }
  }

  private asked(part: LookPart, t: Micros): Colour | number {
    return this.newest.get(part)?.at(t) ?? this.base[part];
  }

  /**
   * The next moment that matters after the last: a change starts or ends, a gradual one has moved
   * on a step, or a held one may be shown.
   */
  private next(): number {
    const { at, shown, swings } = this.last;
    const times = [this.changes[this.started]?.start ?? Infinity];
    for (const change of this.newest.values()) {
      const step = stepOf(change);
      const { start, end } = change;
      if (end > at) times.push(Math.min(end, start + (Math.floor((at - start) / step) + 1) * step));
    }
    if (PARTS.some((p) => shown[p].held))
      for (const seen of swings.values()) if (seen + SECOND > at) times.push(seen + SECOND);
    return Math.min(...times);
  }

  /** What's shown at `t`, given what was shown before it. */
  private look(t: Micros): Moment {
    const counted: Swings = new Map([...this.last.swings].filter(([, seen]) => seen + SECOND > t));
    const free = counted.size < MOST_SWINGS || this.started <= FEW;
    const after = new Map(counted);
    const shown = Object.fromEntries(
      PARTS.map((part): [LookPart, Shown] => {
        const before = this.last.shown[part];
        const look = this.asked(part, t);
        const to = measures(look);
        const going = onwards(before.going, to, t, counted, free);
        if (!going) return [part, { ...before, held: true }];
        // Several looks that swing at one moment are one swing too.
        before.going.forEach((g, i) => {
          if (goesOn(g, to[i]!) || turns(g, to[i]!)) after.set(going[i]!.swing, t);
        });
        return [part, { look, going, held: false }];
      }),
    ) as Moment['shown'];
    return { at: t, shown, swings: after };
  }
}
