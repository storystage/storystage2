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
const SECOND = 1_000_000;
/** How often a gradual change is looked at. */
const STEP = Math.round(SECOND / 120);
/**
 * The least change that counts as a swing, of a measure from 0 to 1. WCAG's is a tenth of a
 * screen's light, which is at least 0.044 of the values a screen is sent (near white, where they
 * tell most). This is under half that, as two looks can change together.
 */
const SWING = 0.02;
/** A change this big is a swing to anyone, however dark or light it is: the other end of WCAG's tenth. */
const PLAIN = 0.35;
/** A change at once this big is seen, even one that goes on the same way as the last. */
const JUMP = 0.1;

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
  return [brightness(light(r), light(g), light(b)), brightness(r, g, b), Math.max(0, r - g - b)];
}

/** How far a measure last went, and which way it was going: 0 before it has moved. */
interface Going {
  readonly furthest: number;
  readonly way: -1 | 0 | 1;
  /** Where it turned, and when that swing was counted. */
  readonly from: number;
  readonly counted: Micros;
}

/** Whether going to `to` at `t` is a swing: a first move, a turn back, or a late jump further on. */
function swings({ furthest, way, counted }: Going, to: number, t: Micros): boolean {
  const by = to - furthest;
  if (Math.abs(by) < SWING - 1e-9) return false;
  return Math.sign(by) !== way || (Math.abs(by) >= JUMP && counted + SECOND <= t);
}

/**
 * The measure at `to` at `t`. A gradual swing is counted once it's plain, not as it begins, and
 * one made of jumps the same way at its last jump.
 */
function onwards(was: Going, to: number, t: Micros): Going {
  const by = to - was.furthest;
  if (swings(was, to, t))
    return { furthest: to, way: by > 0 ? 1 : -1, from: was.furthest, counted: t };
  if (by * was.way <= 0) return was;
  const plain = Math.abs(was.furthest - was.from) >= PLAIN && Math.abs(by) < JUMP;
  return { ...was, furthest: to, counted: plain ? was.counted : t };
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
  /** When the last six swings were shown. */
  readonly swings: readonly Micros[];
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
    // Nothing new had started by then, and the limit was already being worked out.
    const kept =
      this.changes.length > MOST_SWINGS &&
      (changes[started]?.start ?? Infinity) > last.at &&
      (started === 0 || changes[started - 1]!.start <= last.at);
    this.changes.splice(0, this.changes.length, ...changes);
    if (!kept) this.restart();
  }

  /** What's drawn at `t`. */
  at(t: Micros): Looks {
    // Too few changes for a seventh swing: they're shown as asked.
    const limited = this.changes.length > MOST_SWINGS;
    if (t < this.last.at) this.restart();
    for (let next = this.next(); next <= t; next = this.next()) {
      this.start(next);
      this.last = limited ? this.look(next) : { ...this.last, at: next };
    }
    const shown = limited ? this.look(t).shown : null;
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
      going: measures(this.base[part]).map((furthest) => ({
        furthest,
        way: 0,
        from: furthest,
        counted: 0 as Micros,
      })),
      held: false,
    });
    return {
      at: -1 as Micros,
      shown: Object.fromEntries(PARTS.map((p) => [p, shown(p)])) as Moment['shown'],
      swings: [],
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
    for (const { start, end } of this.newest.values())
      if (end > at) times.push(Math.min(end, start + (Math.floor((at - start) / STEP) + 1) * STEP));
    if (PARTS.some((p) => shown[p].held))
      for (const swing of swings) if (swing + SECOND > at) times.push(swing + SECOND);
    return Math.min(...times);
  }

  /** What's shown at `t`, given what was shown before it. */
  private look(t: Micros): Moment {
    const recent = this.last.swings.filter((s) => s + SECOND > t);
    const free = recent.length < MOST_SWINGS;
    let swung = false;
    /** Gradual swings still growing: when each was counted before, and so not until now. */
    const growing = new Set<Micros>();
    const shown = Object.fromEntries(
      PARTS.map((part): [LookPart, Shown] => {
        const before = this.last.shown[part];
        const look = this.asked(part, t);
        const to = measures(look);
        const swing = before.going.some((g, i) => swings(g, to[i]!, t));
        if (swing && !free) return [part, { ...before, held: true }];
        // Several looks that swing at one moment are one swing to the eye.
        swung ||= swing;
        const going = before.going.map((g, i) => onwards(g, to[i]!, t));
        before.going.forEach((g, i) => {
          if (g.way === going[i]!.way && g.counted !== going[i]!.counted) growing.add(g.counted);
        });
        return [part, { look, going, held: false }];
      }),
    ) as Moment['shown'];
    const counted = recent.map((s) => (growing.has(s) ? t : s));
    return { at: t, shown, swings: swung ? [...counted, t] : counted };
  }
}
