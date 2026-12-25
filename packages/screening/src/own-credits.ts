import { TEXT_LIMITS, type CreditSection, type FilmOwnCredits } from '@storystage/production';

/**
 * WP11.8: the learners' own credits, above and below the ones the film must have (spec 08 section
 * 7a): headings with their names. These functions change them for the Credits section; nothing
 * here reads or fills in a name from anywhere else.
 */
export type CreditPlace = keyof FilmOwnCredits;

/** A film with none of its own. */
export const NO_CREDITS: FilmOwnCredits = { above: [], below: [] };

const put = (
  c: FilmOwnCredits,
  place: CreditPlace,
  sections: readonly CreditSection[],
): FilmOwnCredits => (place === 'above' ? { ...c, above: sections } : { ...c, below: sections });

const countNames = (sections: readonly CreditSection[]) =>
  sections.reduce((n, s) => n + s.names.length, 0);

/** With an empty heading at the end of `place`; unchanged when it's full. */
export const addSection = (c: FilmOwnCredits, place: CreditPlace): FilmOwnCredits =>
  c[place].length >= TEXT_LIMITS.creditSections
    ? c
    : put(c, place, [...c[place], { heading: '', names: [] }]);

export const removeSection = (c: FilmOwnCredits, place: CreditPlace, at: number): FilmOwnCredits =>
  put(
    c,
    place,
    c[place].filter((_, i) => i !== at),
  );

/** One place up or down in its own list; unchanged at the end of it. */
export function moveSection(
  c: FilmOwnCredits,
  place: CreditPlace,
  at: number,
  by: -1 | 1,
): FilmOwnCredits {
  const list = [...c[place]];
  const [from, to] = [list[at], list[at + by]];
  if (!from || !to) return c;
  list[at] = to;
  list[at + by] = from;
  return put(c, place, list);
}

export const writeHeading = (
  c: FilmOwnCredits,
  place: CreditPlace,
  at: number,
  heading: string,
): FilmOwnCredits =>
  put(
    c,
    place,
    c[place].map((s, i) =>
      i === at ? { ...s, heading: heading.slice(0, TEXT_LIMITS.creditHeading) } : s,
    ),
  );

const linesOf = (typed: string) => (typed === '' ? [] : typed.split(/\r?\n/));

/** Names a heading has room for, with the others in the film as they are. */
const roomFor = (c: FilmOwnCredits, own: CreditSection) =>
  Math.max(
    0,
    TEXT_LIMITS.creditNames - countNames(c.above) - countNames(c.below) + own.names.length,
  );

/**
 * What `writeNames` leaves out of `typed`, so the section can say so: how many names were cut
 * short, and how many had no room.
 */
export function namesCut(c: FilmOwnCredits, place: CreditPlace, at: number, typed: string) {
  const own = c[place][at];
  const lines = own ? linesOf(typed) : [];
  const kept = lines.slice(0, own ? roomFor(c, own) : 0);
  return {
    short: kept.filter((n) => n.length > TEXT_LIMITS.creditName).length,
    left: lines.length - kept.length,
  };
}

/**
 * The names as typed, one on each line. A line being started is an empty name, which the film
 * leaves out. Each is cut at its limit, and the list at what's left of the film's.
 */
export function writeNames(
  c: FilmOwnCredits,
  place: CreditPlace,
  at: number,
  typed: string,
): FilmOwnCredits {
  const own = c[place][at];
  if (!own) return c;
  const names = linesOf(typed)
    .slice(0, roomFor(c, own))
    .map((n) => n.slice(0, TEXT_LIMITS.creditName));
  return put(
    c,
    place,
    c[place].map((s, i) => (i === at ? { ...s, names } : s)),
  );
}

/** How many more names the film's credits have room for. */
export const namesLeft = (c: FilmOwnCredits): number =>
  Math.max(0, TEXT_LIMITS.creditNames - countNames(c.above) - countNames(c.below));
