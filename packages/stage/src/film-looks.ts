/**
 * Camera looks (WP26.6, spec 21 section 6): what a colour look does to a colour, and what the
 * camera is focused on. The stage draws them over the finished picture (`babylon/film-looks.ts`),
 * and everything here is worked out from the scene and the time alone.
 */
import type { ColourLook } from '@storystage/story-api';
import type { Colour } from './backdrops.ts';

/**
 * A colour look as nine numbers, three for each of red, green and blue: how much of the picture's
 * own red, green and blue goes into it. Black always stays black, so a fade looks the same before
 * or after a look, and part of the way between two looks is part of the way between their numbers.
 */
export type FilmColours = readonly number[];

/** How bright a colour is to the eye, by its red, green and blue. */
const LIGHT = [0.2126, 0.7152, 0.0722] as const;

/**
 * Takes `keep` of a colour as it is and the rest from how bright it is, then multiplies the
 * result's red, green and blue by `tint`.
 */
const toned = (keep: number, tint: readonly [number, number, number]): FilmColours =>
  tint.flatMap((t, row) =>
    LIGHT.map((light, col) => t * ((1 - keep) * light + (row === col ? keep : 0))),
  );

const COLOUR_LOOKS: Readonly<Record<ColourLook, FilmColours>> = {
  natural: toned(1, [1, 1, 1]),
  blackAndWhite: toned(0, [1, 1, 1]),
  sepia: toned(0.1, [1.08, 0.92, 0.7]),
  night: toned(0.45, [0.4, 0.52, 0.82]),
  warm: toned(1, [1.1, 0.99, 0.78]),
  cool: toned(0.9, [0.82, 0.98, 1.14]),
};

/** How much of a colour look is on: what isn't given is natural. */
export interface ColourLookOn {
  readonly look: Exclude<ColourLook, 'natural'>;
  /** Above 0, to 1. */
  readonly amount: number;
}

/** The looks that are on, mixed. */
export function filmColours(on: readonly ColourLookOn[]): FilmColours {
  const { natural } = COLOUR_LOOKS;
  return natural.map((own, i) =>
    on.reduce((sum, { look, amount }) => sum + amount * (COLOUR_LOOKS[look][i]! - own), own),
  );
}

/** A colour as a look shows it. A screen shows nothing brighter than white. */
export function filmed(film: FilmColours, { r, g, b }: Colour): Colour {
  const row = (i: number) => Math.min(1, film[i]! * r + film[i + 1]! * g + film[i + 2]! * b);
  return { r: row(0), g: row(3), b: row(6) };
}

/** Where the camera's focus is now: from `near` to `far` is sharp, in metres in front of it. */
export interface Focus {
  readonly near: number;
  readonly far: number;
  /** How blurry the rest gets, 0 (not at all) to 1. */
  readonly blur: number;
}

/**
 * How blurred something `away` metres in front of the camera is, from -1 (nearest) through 0
 * (sharp) to 1 (furthest). It goes by how many times nearer or further it is than what's in focus,
 * so a model village and a real one look alike: half as far away, or endlessly far, is the most.
 */
export function blurAt({ near, far, blur }: Focus, away: number): number {
  if (away < near) return -blur * Math.min(1, near / away - 1);
  return away > far ? blur * (1 - far / away) : 0;
}
