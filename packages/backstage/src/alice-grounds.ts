/**
 * Backstage's ground for each of Alice's ground appearances (`SGround.SurfaceAppearance`), for
 * importing an Alice world (spec 19, WP9b, S6): a world painted `MOON` keeps a moon ground.
 *
 * The grounds are the stage's built-in Backdrops (`packages/stage/src/backdrops.ts`, S3): flat
 * colours for now, since Alice's own textures are CMU's and aren't ours to copy. CC0 textures
 * can replace the colours later (WP3b) under the same ids, so this table won't change.
 *
 * Keyed by all 30 of Alice's names (3.9), in her own spelling (`BROWN_SAVANA_GRASS`). A
 * world whose ground is a colour or picture of its own gets none, and the report says so.
 * `@storystage/backstage-import`'s tests check every id against the stage's `GROUND_TYPES`.
 */
import { backstageId, type BackstageId } from '@storystage/story-api';

const ground = (name: string) => backstageId(`storystage/Ground/${name}`);

export const ALICE_GROUNDS: Readonly<Record<string, BackstageId>> = {
  BRICK: ground('brick'),
  BROWN_SAVANA_GRASS: ground('brownSavannaGrass'),
  DARK_FOREST_FLOOR: ground('darkForestFloor'),
  DARK_GRASS: ground('darkGrass'),
  DESERT: ground('desert'),
  DIRT: ground('dirt'),
  DRY_GRASS: ground('dryGrass'),
  FOREST_FLOOR: ground('forestFloor'),
  GOLD_COINS: ground('goldCoins'),
  GRASS: ground('grass'),
  GREEN_SAVANA_GRASS: ground('greenSavannaGrass'),
  ICE: ground('ice'),
  JUNGLE: ground('jungle'),
  MARS: ground('mars'),
  MOON: ground('moon'),
  OCEAN: ground('ocean'),
  // Blue water with waves in Alice, whatever its name says. Backstage's own sea floor is sand.
  OCEAN_FLOOR: ground('water'),
  OCEAN_NIGHT: ground('oceanNight'),
  POISON_SWAMP: ground('poisonSwamp'),
  RED_FOREST_FLOOR: ground('redForestFloor'),
  ROCKY_BROWN: ground('rockyBrown'),
  ROCKY_RED: ground('rockyRed'),
  ROCKY_SAND: ground('rockySand'),
  SAND: ground('sand'),
  SANDY_DESERT: ground('sandyDesert'),
  SNOW: ground('snow'),
  SWAMP: ground('swamp'),
  SWAMP_WATER: ground('swampWater'),
  WATER: ground('water'),
  WOOD: ground('wood'),
};

/**
 * How solid each of those you can see into is, from 0 to 1, in Alice as on the stage. Alice's own
 * sea and swamp worlds write it down, though it's how those grounds are.
 */
export const ALICE_CLEAR_GROUNDS: Readonly<Record<string, number>> = {
  ICE: 0.7,
  OCEAN: 0.7,
  OCEAN_NIGHT: 0.5,
  SWAMP: 0.7,
};
