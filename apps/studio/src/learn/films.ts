/**
 * Learn's guided films (decision 0077; Direction A screen 13a): short step sequences, each step
 * checked against the film's state. D writes their words, one JSON file a film in `docs/learn`
 * (its README gives the fields); the studio reads them from there, so the words have one home.
 */
import type { Mode } from '@storystage/ui';
import checkAndExport from '../../../../docs/learn/check-and-export.json' with { type: 'json' };
import firstFrame from '../../../../docs/learn/first-frame.json' with { type: 'json' };
import makeItInteractive from '../../../../docs/learn/make-it-interactive.json' with { type: 'json' };
import makeThemSpeak from '../../../../docs/learn/make-them-speak.json' with { type: 'json' };
import markTheSpot from '../../../../docs/learn/mark-the-spot.json' with { type: 'json' };
import sameCodeTiles from '../../../../docs/learn/same-code-tiles.json' with { type: 'json' };

/** One step: what the card says (read aloud as written), and what Check my step says if not yet. */
export interface GuidedStep {
  readonly id: string;
  readonly say: string;
  /** In plain words, what must be true: `checks.ts` makes it code. */
  readonly check: string;
  /** What Show me where points at, by its visible name. */
  readonly where: string;
  readonly notYet: string;
}

export interface GuidedFilm {
  readonly id: string;
  readonly title: string;
  readonly intro: string;
  readonly steps: readonly GuidedStep[];
  /** Said when its last step is checked. */
  readonly done?: string;
}

export interface FilmEntry {
  readonly film: GuidedFilm;
  /** The mode it's made in, for its tag on the list (13a). */
  readonly mode: Mode;
  /** Built and offered: every step has its check. */
  readonly offered: boolean;
}

export const FILMS: readonly FilmEntry[] = [
  { film: firstFrame, mode: 'storyboard', offered: true },
  { film: makeThemSpeak, mode: 'production', offered: true },
  { film: sameCodeTiles, mode: 'production', offered: true },
  { film: checkAndExport, mode: 'screening', offered: true },
  { film: makeItInteractive, mode: 'production', offered: true },
  { film: markTheSpot, mode: 'production', offered: true },
];

export const filmNamed = (id: string): FilmEntry | undefined => FILMS.find((f) => f.film.id === id);
