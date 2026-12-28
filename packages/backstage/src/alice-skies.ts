/**
 * Backstage's sky and lighting for each colour Alice's own starting scenes have, for importing an
 * Alice world (spec 19, 4.4, S6): a world started from her grass keeps that sky exactly, and has it
 * before the film plays. A world with another colour keeps its blocks, in the nearest colour the
 * Story API has a name for.
 *
 * They're the stage's Backdrops templates (`packages/stage/src/backdrops.ts`, S3), the first of
 * those that share one. The stage's tests check each of them.
 */
import { backstageId, type BackstageId } from '@storystage/story-api';

const sky = (name: string) => backstageId(`storystage/Sky/${name}`);
const lighting = (name: string) => backstageId(`storystage/Lighting/${name}`);

/** By the sky's colour. */
export const ALICE_SKIES: Readonly<Record<string, BackstageId>> = {
  '#96e2fc': sky('grass'),
  '#006edb': sky('seaFloor'),
  '#1c222d': sky('moon'),
  '#d8b096': sky('mars'),
  '#d1f0ff': sky('snow'),
  '#8080ff': sky('room'),
  '#00184b': sky('wonderland'),
  '#a8e6eb': sky('seaSurface'),
  '#4bdcff': sky('lagoonFloor'),
  '#111e1f': sky('swamp'),
  '#e2d482': sky('desert'),
  '#836047': sky('dirt'),
  '#001c26': sky('seaSurfaceNight'),
  '#004764': sky('ice'),
  '#eaff78': sky('amazon'),
  '#a9b7d7': sky('northwestIsland'),
  '#6d8882': sky('northwestForest'),
  '#111e20': sky('magic'),
  '#d5c484': sky('grassyDesert'),
  '#1c1541': sky('marsNight'),
};

/** By the light from above, then the light from below. */
export const ALICE_LIGHTING: Readonly<Record<string, BackstageId>> = {
  '#ffffff #000000': lighting('grass'),
  '#ffffff #008c90': lighting('seaFloor'),
  '#ffffff #001e65': lighting('moon'),
  '#ffffff #8a3300': lighting('mars'),
  '#ffffff #ffffff': lighting('snow'),
  '#ffffff #8a0020': lighting('wonderland'),
  '#ffffff #006cc2': lighting('seaSurface'),
  '#ffffff #ffd900': lighting('lagoonFloor'),
  '#ffffff #00ffbd': lighting('swamp'),
  '#ffffff #521300': lighting('desert'),
  '#ffffff #620038': lighting('dirt'),
  '#ffffff #87ff00': lighting('seaSurfaceNight'),
  '#ffffff #00dbff': lighting('ice'),
  '#5793ff #000261': lighting('amazon'),
  '#ffffff #003c27': lighting('northwestIsland'),
  '#ffffff #2b3b4a': lighting('magic'),
};
