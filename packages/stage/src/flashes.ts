/**
 * The limit on flashing (the owner's decision, 23 Dec 2026, #1172; spec 21, section 1, rule 8;
 * WCAG 2.3.1). A loop of quick changes to the scene's light, sky, fog or fade, or to its placed
 * lights (26.5), can flash the picture many times a second, which can cause a seizure. So of
 * those changes, all counted together:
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
import { filmed, type FilmColours } from './film-looks.ts';

/**
 * Something that can flash the picture: a colour, an amount from 0 to 1, how far a light reaches,
 * or what the film does to every colour.
 */
export type Look = Colour | number | { readonly metres: number } | { readonly film: FilmColours };
/** All of them in a scene, by name: its sky, light, fog and fade, and its placed lights. */
export type Looks = Readonly<Record<string, Look>>;

/** One change to a look: from `start` on, `at` says what it is, moving until `end`. */
export interface LookChange {
  readonly part: string;
  readonly start: Micros;
  readonly end: Micros;
  readonly at: (t: Micros) => Look;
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
/**
 * A change that takes this long goes on whichever way the rest of the picture goes: there are at
 * most three a second of them, and a slow sunset shouldn't wait for a lamp to stop flickering.
 */
const SLOW = SECOND / 3;

/** A reach that lights half as much as it could, for `measures`: a room's worth. */
const ROOMFUL = 5;

/** The light a screen gives out for a value it's sent, each 0 to 1 (the sRGB curve). */
const light = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
const brightness = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/**
 * What an eye sees swing in a look: its brightness as WCAG counts it (relative luminance), strong
 * red, which WCAG counts apart, and its brightness as a screen is sent it, which tells dark
 * colours apart better. Two colours can be alike in one of these and far apart in another (S4's
 * review: #00ff00 and #b6b6b6).
 */
function measures(look: Look): readonly number[] {
  if (typeof look === 'number') return [look];
  if ('metres' in look) return [look.metres / (look.metres + ROOMFUL)];
  // What it does to a picture depends on the picture, so it's looked at on a few colours.
  if ('film' in look) return FILMED.flatMap((c) => measures(filmed(look.film, c)));
  const { r, g, b } = look;
  const red = Math.max(0, r - g - b);
  // WCAG counts red from where it's four-fifths of the colour.
  const strong = r >= 0.8 * (r + g + b) ? red : 0;
  // Close to a lamp a surface can be lit past white, and a grey looks white there where a green
  // stays green: from the grey to the green is then darker, not brighter.
  const lit = (x: number) => light(Math.min(1, 2 * x));
  const near = brightness(lit(r), lit(g), lit(b));
  return [brightness(light(r), light(g), light(b)), brightness(r, g, b), red, strong, near];
}
/** Which of a colour's measures are of how bright it is, rather than how red. */
const LIGHTS = [0, 1, 4];
/** How many there are. */
const MEASURES = 5;

/** The colours a film's look is judged on: white, grey, and red, green and blue. */
const FILMED: readonly Colour[] = [
  { r: 1, g: 1, b: 1 },
  { r: 0.5, g: 0.5, b: 0.5 },
  { r: 1, g: 0, b: 0 },
  { r: 0, g: 1, b: 0 },
  { r: 0, g: 0, b: 1 },
];
const WHITE = FILMED[0]!;
/** The amounts that darken the picture. */
const DARKENS = ['fade', 'darkCorners'];

/**
 * A swing: the moment it began, and a fraction that tells apart those that began together. Looks
 * that jump at one moment are one swing to the eye, and so are looks changing over the same time.
 * Others that happen to turn together move at speeds of their own, and are a swing each.
 */
type Swing = number;
const TOGETHER = 1 / 1024;

/** How bright a look makes the picture, in `placesOf`: a fade darkens it. */
function lightOf(part: string, look: Look): number {
  if (DARKENS.includes(part)) return -(look as number);
  if (typeof look === 'object' && 'film' in look) {
    const { r, g, b } = filmed(look.film, WHITE);
    return brightness(r, g, b);
  }
  if (typeof look === 'object' && !('metres' in look)) return brightness(look.r, look.g, look.b);
  return measures(look)[0]!;
}

/** How much a place that's lit mostly by one look gets from each of the others. */
const LESS = 0.25;

/**
 * How bright all the looks together make some places in the picture. Two lights stepping opposite
 * ways by turns never turn back themselves, but a wall they both light flashes at every step
 * (S4's review of #1193). There's a place for each look, where it counts most, and one where all
 * count alike. They come again with fog darkening instead of brightening, as which it does depends
 * on the sky's colour.
 */
function placesOf(lights: readonly number[], fog: number): readonly number[] {
  const places: number[] = [];
  for (const way of [1, -1]) {
    let all = 0;
    for (const [i, light] of lights.entries()) all += i === fog ? way * light : light;
    places.push(all);
    for (const [i, light] of lights.entries())
      places.push(LESS * all + (1 - LESS) * (i === fog ? way * light : light));
  }
  return places;
}

/** The swings that count now, with when each was last seen. */
type Swings = ReadonlyMap<Swing, Micros>;

/** A measure as last shown, how far its swing has gone, which way, and when that swing began. */
interface Going {
  readonly now: number;
  readonly furthest: number;
  /** 0 before it has moved. */
  readonly way: -1 | 0 | 1;
  readonly swing: Swing;
}

/** Whether going to `to` goes on the way it was going, even after a drift back too small to count. */
const goesOn = ({ now, way }: Going, to: number): boolean => (to - now) * way > 0;

/** Whether going to `to` is a swing begun: a first move, or a turn back. */
const turns = (was: Going, to: number, by = SWING): boolean =>
  !goesOn(was, to) && Math.abs(to - was.furthest) >= by - 1e-9;

/** A look's measures at `to`, or null when that needs a new swing, `begun`, and there's no place. */
function onwards(
  going: readonly Going[],
  to: readonly number[],
  begun: Swing,
  counted: Swings,
  free: boolean,
): readonly Going[] | null {
  // Measures of one look see a turn at slightly different moments: that's one swing to the eye.
  const on = going.flatMap((g, i) => (goesOn(g, to[i]!) && counted.has(g.swing) ? [g.swing] : []));
  const latest = Math.max(-1, ...on);
  let placed = true;
  const next = going.map((was, i): Going => {
    const now = to[i]!;
    const turned = turns(was, now);
    // Going on with a swing so old that it no longer counts is a new one too.
    const fresh = turned || (goesOn(was, now) && !counted.has(was.swing));
    const joins = latest > was.swing;
    if (fresh && !joins && !free) placed = false;
    const swing = fresh ? (joins ? latest : begun) : was.swing;
    if (turned) return { now, furthest: now, way: now > was.furthest ? 1 : -1, swing };
    const further = (now - was.furthest) * was.way > 0;
    return { ...was, now, furthest: further ? now : was.furthest, swing };
  });
  return placed ? next : null;
}

/** How bright one place in the picture is, with a count of swings of its own. */
interface Place {
  readonly going: Going;
  /** When each swing was last seen, oldest first; the last is the one it's in. */
  readonly seen: readonly Micros[];
}

/** Whether going from one look to another brightens the picture, darkens it, or may do either. */
function waysOf(part: string, from: Look, to: Look): { up: boolean; down: boolean } {
  const [was, now] = [measures(from), measures(to)];
  // A colour can be brighter in one of its measures and darker in another.
  const by = now.flatMap((x, i) =>
    now.length === 1 || LIGHTS.includes(i % MEASURES) ? [x - was[i]!] : [],
  );
  const [more, less] = [by.some((x) => x > 0), by.some((x) => x < 0)];
  if (part === 'fog') return { up: more || less, down: more || less };
  return DARKENS.includes(part) ? { up: less, down: more } : { up: more, down: less };
}

/**
 * A place's brightness at `to`, or null when that's a swing too many for it. When something gets
 * brighter at the same moment as something else gets darker, which way a place goes depends on
 * how much of each it gets, so that's `mixed`: a swing whichever way it was going (`new`), or
 * more of the same one (`same`), and whatever comes next is another (S4's review of #1193).
 */
function lightAt(
  was: Place,
  to: number,
  t: Micros,
  free: boolean,
  mixed: 'new' | 'same' | null,
): Place | null {
  const { going } = was;
  if (mixed) {
    const seen = was.seen.filter((at) => at + SECOND > t);
    if (mixed === 'new' || seen.length === 0) {
      if (seen.length >= MOST_SWINGS && !free) return null;
      seen.push(t);
    } else seen[seen.length - 1] = t;
    return { going: { ...going, now: to, furthest: to, way: 0 }, seen };
  }
  // A look that has moved far enough to count does so in every place, however little it lights it.
  const turned = turns(going, to, SWING * LESS);
  if (!turned && !goesOn(going, to))
    return to === going.now ? was : { ...was, going: { ...going, now: to } };
  const seen = was.seen.filter((at) => at + SECOND > t);
  // Going on with a swing so old that it no longer counts is a new one too.
  if (turned || seen.length === 0) {
    if (seen.length >= MOST_SWINGS && !free) return null;
    seen.push(t);
  } else seen[seen.length - 1] = t;
  if (turned)
    return { going: { ...going, now: to, furthest: to, way: to > going.furthest ? 1 : -1 }, seen };
  const further = (to - going.furthest) * going.way > 0;
  return { going: { ...going, now: to, furthest: further ? to : going.furthest }, seen };
}

interface Shown {
  readonly look: Look;
  readonly going: readonly Going[];
  /** Waiting, with something else asked for. */
  readonly held: boolean;
}

interface Moment {
  readonly at: Micros;
  readonly shown: Readonly<Record<string, Shown>>;
  /** The places `placesOf` tells apart, each held to three flashes a second itself. */
  readonly places: readonly Place[];
  /** The changes in the crossing that's going on, if one is. */
  readonly mix: ReadonlySet<LookChange>;
  /** A swing counts for as long as it goes on, and for a second after. */
  readonly swings: Swings;
}

export class FlashLimit {
  private readonly base: Looks;
  private readonly parts: readonly string[];
  private readonly changes: LookChange[] = [];
  private last: Moment;
  /** How many changes have started by `last`, and the newest of each part. */
  private started = 0;
  private newest = new Map<string, LookChange>();

  constructor(base: Looks) {
    this.base = base;
    this.parts = Object.keys(base);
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
    return Object.fromEntries(
      this.parts.map((part) => [part, shown ? shown[part]!.look : this.asked(part, t)]),
    );
  }

  private beginning(): Moment {
    const still = (now: number): Going => ({ now, furthest: now, way: 0, swing: -1 });
    const shown = (part: string): Shown => ({
      look: this.base[part]!,
      going: measures(this.base[part]!).map(still),
      held: false,
    });
    const start = Object.fromEntries(this.parts.map((p) => [p, shown(p)]));
    return {
      at: -1 as Micros,
      shown: start,
      places: placesOf(this.lights(start), this.parts.indexOf('fog')).map((now) => ({
        going: still(now),
        seen: [],
      })),
      mix: new Set(),
      swings: new Map(),
    };
  }

  /** How bright each look makes the picture, in the order of `parts`. */
  private lights(shown: Moment['shown']): number[] {
    return this.parts.map((part) => lightOf(part, shown[part]!.look));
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

  private asked(part: string, t: Micros): Look {
    return this.newest.get(part)?.at(t) ?? this.base[part]!;
  }

  /**
   * The next moment that matters after the last: a change starts or ends, a gradual one has moved
   * on a step, or a held one may be shown.
   */
  private next(): number {
    const { at, shown, swings, places } = this.last;
    const times = [this.changes[this.started]?.start ?? Infinity];
    for (const change of this.newest.values()) {
      const step = stepOf(change);
      const { start, end } = change;
      if (end > at) times.push(Math.min(end, start + (Math.floor((at - start) / step) + 1) * step));
    }
    if (this.parts.some((p) => shown[p]!.held))
      for (const seen of [...swings.values(), ...places.flatMap((place) => place.seen)])
        if (seen + SECOND > at) times.push(seen + SECOND);
    return Math.min(...times);
  }

  /** What's shown at `t`, given what was shown before it. */
  private look(t: Micros): Moment {
    const counted: Swings = new Map([...this.last.swings].filter(([, seen]) => seen + SECOND > t));
    const after = new Map(counted);
    const begun = new Map<string, Swing>();
    const lights = this.lights(this.last.shown);
    const fog = this.parts.indexOf('fog');
    let { places, mix } = this.last;
    const moving = this.parts.map((part) => {
      const before = this.last.shown[part]!;
      const look = this.asked(part, t);
      const to = measures(look);
      const change = this.newest.get(part);
      const moves = before.going.map((g, i) => goesOn(g, to[i]!) || turns(g, to[i]!));
      // One that was held jumps now, however slow it is.
      const slow = !!change && change.end - change.start >= SLOW && !before.held;
      return { part, before, look, to, change, moves, quick: moves.includes(true) && !slow };
    });
    /**
     * A crossing, some brighter as others get darker, is one swing for as long as just the same
     * changes go on together: a place then keeps going one way.
     */
    const quick = moving.filter((m) => m.quick && !m.before.held).map((m) => m.change!);
    const same = quick.length === mix.size && quick.every((c) => mix.has(c));
    let [up, down, jumped, stopped] = [false, false, false, false];
    const shown = Object.fromEntries(
      moving.map(({ part, before, look, to, change, moves, quick }, p): [string, Shown] => {
        const over = change && change.end > t ? `${change.start} ${change.end}` : 'at once';
        const swing = begun.get(over) ?? t + begun.size * TOGETHER;
        begun.set(over, swing);
        const free =
          this.started <= FEW ||
          after.size < MOST_SWINGS ||
          (after.has(swing) && !counted.has(swing));
        const going = onwards(before.going, to, swing, counted, free);
        if (!going) {
          stopped ||= !before.held;
          return [part, { ...before, held: true }];
        }
        if (moves.includes(true)) {
          const ways = quick ? waysOf(part, before.look, look) : { up: false, down: false };
          const [ups, downs, jumps] = [up || ways.up, down || ways.down, jumped || before.held];
          const mixed = ups && downs ? (same && !jumps ? 'same' : 'new') : null;
          const was = lights[p]!;
          lights[p] = lightOf(part, look);
          const now = placesOf(lights, fog);
          // From the last moment, not from the look before this one: what changes together is one.
          const next = this.last.places.map((place, i) =>
            lightAt(place, now[i]!, t, !quick || this.started <= FEW, mixed),
          );
          if (next.includes(null)) {
            lights[p] = was;
            stopped ||= !before.held;
            return [part, { ...before, held: true }];
          }
          places = next as Place[];
          [up, down, jumped] = [ups, downs, jumps];
          moves.forEach((moved, i) => {
            if (moved) after.set(going[i]!.swing, t);
          });
        }
        return [part, { look, going, held: false }];
      }),
    );
    if (up || down) mix = new Set(up && down && !jumped && !stopped ? quick : []);
    return { at: t, shown, places, mix, swings: after };
  }
}
