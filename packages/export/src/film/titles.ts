/**
 * WP11.4: the title card (spec 08, section 5). It comes first, for 4 seconds: the production's
 * title, and the byline under it. It fades in from black and into the first scene.
 */
import type { Production } from '@storystage/production';
import { micros, type Micros } from '@storystage/story-api';

/** How long the title card shows. */
export const TITLE_CARD = micros(4);

export interface TitleCard {
  readonly title: string;
  /** Left out when empty. */
  readonly byline: string | null;
  readonly duration: Micros;
}

/** The title card for a production, with the byline the learner typed in the export dialog. */
export function titleCard(production: Production, byline: string): TitleCard {
  const title = production.manifest.title.trim();
  return {
    title: title === '' ? 'Untitled film' : title,
    byline: byline.trim() === '' ? null : byline.trim(),
    duration: TITLE_CARD,
  };
}

/** The most names a byline offers: more would take over the title card. */
export const BYLINE_NAMES = 4;

/** The longest byline offered, in characters: one line of the title card (`card.ts`). */
export const BYLINE_LENGTH = 60;

/** The longest byline the export dialog takes: it's always drawn whole, over up to three lines. */
export const BYLINE_MAX = 120;

/**
 * The byline a film is offered (WP11.8): the names under the first heading of the learners' own
 * credits that has any, which come first in the roll. None when there are more than the title card
 * has room for, such as a whole class, or when there are none: the learner can type one.
 */
export function offeredByline(production: Production): string {
  const lists = (production.manifest.ownCredits?.above ?? []).map((s) =>
    s.names.map((n) => n.trim()).filter((n) => n !== ''),
  );
  const names = lists.find((l) => l.length > 0) ?? [];
  const byline = bylineFor(names);
  return names.length > BYLINE_NAMES || byline.length > BYLINE_LENGTH ? '' : byline;
}

/** "A film by Ana and Sam", or nothing for no names. */
export function bylineFor(names: readonly string[]): string {
  const kept = names.map((n) => n.trim()).filter((n) => n !== '');
  if (kept.length === 0) return '';
  const all = kept.length === 1 ? kept[0]! : `${kept.slice(0, -1).join(', ')} and ${kept.at(-1)!}`;
  return `A film by ${all}`;
}
