/**
 * Films that are there but that StoryStage can't open (issue 1496; spec 05 section 6.2): Class
 * set-up counts them, so no box or list says there are none. Words by D.
 */
import type { UnreadProduction, UnreadState } from '@storystage/host';
import { words } from '../strings.ts';

/** The films a folder, or the bin, can't open. `null` when that couldn't be checked. */
export type Unopened = readonly UnreadProduction[] | null;

const keyOf = (film: { readonly key: string; readonly pupil?: string }) =>
  `${film.pupil ?? ''}/${film.key}`;

/**
 * The films in a folder or the bin, and those there that can't be opened. It looks for the ones
 * it can't open before listing the rest and again after, so a film is counted, once, whether
 * another program lets it go or takes it meanwhile (S8's review of #1519).
 */
export async function lookForFilms<T extends { readonly key: string; readonly pupil?: string }>(
  unread: () => Promise<readonly UnreadProduction[]>,
  list: () => Promise<readonly T[]>,
): Promise<{ films: readonly T[]; unopened: Unopened }> {
  const before = await unread().catch(() => null);
  const films = await list();
  const after = await unread().catch(() => null);
  const listed = new Set(films.map(keyOf));
  // A pupil's own films don't say whose they are; the bin's do.
  const isListed = (film: UnreadProduction) =>
    listed.has(keyOf(film)) || listed.has(keyOf({ key: film.key }));
  if (!before || !after) return { films, unopened: null };
  const found = new Map([...before, ...after].map((film) => [keyOf(film), film]));
  return { films, unopened: [...found.values()].filter((film) => !isListed(film)) };
}

/** How many can't be opened at all, how many only not just now, and what to do about them. */
export function countUnopened(films: readonly { readonly state: UnreadState }[]) {
  const held = films.filter((film) => film.state === 'held').length;
  const newer = films.filter((film) => film.state === 'newer').length;
  const cant = films.length - held;
  const madeWith: 'this' | 'newer' | 'both' =
    newer === 0 ? 'this' : newer === cant ? 'newer' : 'both';
  return { held, cant, madeWith };
}

const join = (sentences: readonly string[]) => sentences.filter(Boolean).join(' ');

/** What removing a pupil does, as the box says it: a paragraph each. */
export function removeWords(name: string, films: number, unopened: Unopened): readonly string[] {
  const undo = words.t('settings.removeUndo');
  if (!unopened) {
    return [
      join([words.t('settings.removeUnchecked', { name }), undo]),
      join([words.t('settings.filmsUnchecked'), words.t('settings.removeCheckFirst')]),
    ];
  }
  const { held, cant } = countUnopened(unopened);
  const total = films + held;
  const what =
    total > 0
      ? words.plural('settings.removeFilms', total, { name })
      : cant > 0
        ? words.plural('settings.removeUnopened', cant, { name })
        : words.t('settings.removeNoFilms', { name });
  const more = total > 0 && cant > 0 ? words.plural('settings.removeMoreUnopened', cant) : '';
  return [
    join([what, more, undo]),
    held > 0 ? words.plural('settings.heldFilms', held) : '',
  ].filter(Boolean);
}

/** What emptying the bin deletes, as the box says it: a paragraph each. */
export function emptyBinWords({
  films,
  unopened,
  pupils,
  models,
  inBrowser,
}: {
  films: number;
  unopened: readonly UnreadProduction[];
  pupils: number;
  models: number;
  /** The browser version, where reloading the page is how to update. */
  inBrowser: boolean;
}): readonly string[] {
  const { held, cant, madeWith } = countUnopened(unopened);
  const total = films + held;
  return [
    join([
      total > 0 ? words.plural('settings.bin.emptyFilms', total) : '',
      cant > 0
        ? words.plural(
            total > 0 ? 'settings.bin.emptyMoreUnopened' : 'settings.bin.emptyUnopened',
            cant,
          )
        : '',
      pupils > 0 ? words.plural('settings.bin.emptyPupils', pupils) : '',
      models > 0 ? words.plural('settings.bin.emptyModels', models) : '',
      words.t('settings.bin.cantUndo'),
    ]),
    cant === 0
      ? ''
      : madeWith === 'both'
        ? words.t(inBrowser ? 'settings.bin.someNewerHelpInBrowser' : 'settings.bin.someNewerHelp')
        : words.plural(
            madeWith !== 'newer'
              ? 'settings.bin.unopenedHelp'
              : inBrowser
                ? 'settings.bin.newerHelpInBrowser'
                : 'settings.bin.newerHelp',
            cant,
          ),
    // Last, so each "it" follows the films it means (D).
    held > 0
      ? join([
          words.plural('settings.heldFilms', held),
          words.plural('settings.bin.heldHelp', held),
        ])
      : '',
  ].filter(Boolean);
}

/** What Collect left behind, or `''`. */
export function notCollectedWords(
  left: readonly { readonly pupil: string; readonly state: UnreadState }[],
  unchecked: boolean,
  inBrowser: boolean,
): string {
  const { held, cant, madeWith } = countUnopened(left);
  const whose = [...new Set(left.filter((f) => f.state !== 'held').map((f) => f.pupil))];
  return join([
    ...(cant > 0
      ? [
          words.plural('settings.collect.unopened', cant),
          words.plural('settings.collect.unopenedWhose', cant, {
            names: new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(whose),
          }),
          madeWith === 'this'
            ? ''
            : madeWith === 'both'
              ? words.t(
                  inBrowser ? 'settings.collect.someNewerInBrowser' : 'settings.collect.someNewer',
                )
              : words.plural(
                  inBrowser ? 'settings.collect.newerInBrowser' : 'settings.collect.newer',
                  cant,
                ),
        ]
      : []),
    held > 0 ? words.plural('settings.collect.held', held) : '',
    unchecked ? words.t('settings.collect.unchecked') : '',
  ]);
}

/** A row for one: it has no title to show, and no date (step 1 of issue 1496). */
export const unopenedRow = (state: UnreadState) =>
  words.t(
    state === 'held'
      ? 'settings.bin.held'
      : state === 'newer'
        ? 'settings.bin.newer'
        : 'settings.bin.unopened',
  );
