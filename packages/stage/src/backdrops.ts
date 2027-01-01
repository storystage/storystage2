/**
 * WP5.2: Backstage's Backdrops section, built in: ground types, skies and lighting, and the
 * starting templates that combine them. The templates' numbers are Alice's. Her ground textures
 * aren't ours to copy, so each surface is a flat colour, unless Backstage has a CC0 texture for it
 * under the same id (spec 17 section 2). Picture skies come from Backstage too.
 */
import {
  StageError,
  backstageId,
  type BackstageId,
  type SceneSetup,
  type Vec3,
} from '@storystage/story-api';
import type { Box } from './hull.ts';

export interface Colour {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

export interface Ground {
  /** Its material's colour: `look` divided by how much brighter Alice's lights make it. */
  readonly colour: Colour;
  /** How it looks on screen under white light, `#rrggbb` in sRGB: the table's own hex. */
  readonly look: string;
  /** Below 1 you can see into it: water, ice and swamp. */
  readonly opacity: number;
  /**
   * Where a film gives the ground its own opacity: how much of the usual is left, at most 1. A soft
   * shadow patch, drawn over the ground, is as much fainter (`soft-patches.ts`).
   */
  readonly left?: number;
  /** Set for a room: its walls and ceiling. The ground is then its floor. */
  readonly room?: {
    readonly walls: Colour;
    readonly ceiling: Colour;
    /** Seen into from outside, as Alice's is: each wall shows only its inside. */
    readonly open?: true;
  };
}

export interface Sky {
  /**
   * The sky's colour, which fog fades to. Alice calls it the atmosphere colour. For a picture sky,
   * the average of its horizon.
   */
  readonly atmosphere: Colour;
  /** True for a picture sky: a dome from Backstage under the sky's id (spec 17 section 2). */
  readonly picture?: true;
}

export interface Lighting {
  readonly above: Colour;
  readonly below: Colour;
}

export interface BackdropTemplate {
  readonly id: string;
  readonly name: string;
  readonly backdrop: SceneSetup['backdrop'];
}

const rgb = (r: number, g: number, b: number): Colour => ({ r, g, b });
const hex = (rrggbb: string): Colour => {
  const n = parseInt(rrggbb, 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

const WHITE = rgb(1, 1, 1);
const BLACK = rgb(0, 0, 0);
/** The sky of a scene that doesn't set one, as in Alice. */
const DEFAULT_SKY = rgb(0.5, 0.5, 1);
const DEFAULT_LIGHTING: Lighting = { above: WHITE, below: BLACK };

/** Under Alice's white lights a surface facing up is this much brighter than its colour. */
const BRIGHTNESS_FACING_UP = 0.3 + 3 * 0.533 * Math.SQRT1_2;

/**
 * What a ground's texture is multiplied by, so it shows on screen as its pixels are: its average
 * then looks like the flat ground's `look` (spec 17 section 2).
 */
export const TEXTURE_SHADE = 1 / BRIGHTNESS_FACING_UP;

/** A ground that looks like `rrggbb` under white light, so the table says what you'll see. */
const surface = (rrggbb: string, opacity = 1): Ground => {
  const { r, g, b } = hex(rrggbb);
  const k = 1 / BRIGHTNESS_FACING_UP;
  return { colour: rgb(r * k, g * k, b * k), look: `#${rrggbb}`, opacity };
};

/** Alice's surface appearances, as flat colours. */
const GROUND_LIST: Readonly<Record<string, Ground>> = {
  grass: surface('5f9e3a'),
  darkGrass: surface('2f5a2c'),
  dryGrass: surface('a8a05a'),
  dirt: surface('7a5a3c'),
  sand: surface('d9c48f'),
  mars: surface('a8552e'),
  desert: surface('e0c98f'),
  sandyDesert: surface('c9a86a'),
  snow: surface('f2f6fa'),
  ice: surface('a9d6e8', 0.7),
  swamp: surface('47573a', 0.7),
  swampWater: surface('3c5a4a'),
  poisonSwamp: surface('5a8c32'),
  jungle: surface('2c6e36'),
  ocean: surface('1f6f9e', 0.7),
  islandOcean: surface('1f6f9e', 0.5),
  oceanNight: surface('0f2c44', 0.5),
  water: surface('3c8fb8'),
  oceanFloor: surface('c2b280'),
  moon: surface('8c8c8c'),
  brownSavannaGrass: surface('a58a54'),
  greenSavannaGrass: surface('8a9a4a'),
  forestFloor: surface('5c4630'),
  redForestFloor: surface('7a3c28'),
  darkForestFloor: surface('33291f'),
  goldCoins: surface('d4af37'),
  rockySand: surface('b5a282'),
  rockyBrown: surface('6e5442'),
  rockyRed: surface('8a4632'),
  wood: surface('8c5a32'),
  brick: surface('9c4a36'),
  room: { ...surface('8a5a3c'), room: { walls: rgb(0.95, 0.87, 0.55), ceiling: WHITE } },
};

type Row = readonly [
  id: string,
  name: string,
  ground: string,
  sky?: Colour,
  fog?: number,
  above?: Colour,
  below?: Colour,
];

/** Alice's starting templates, in her order. */
const TEMPLATE_ROWS: readonly Row[] = [
  ['grass', 'Grass', 'grass', rgb(150 / 255, 226 / 255, 252 / 255)],
  ['seaFloor', 'Sea floor', 'oceanFloor', rgb(0, 0.431, 0.859), 0.3, WHITE, rgb(0, 0.549, 0.565)],
  ['moon', 'Moon', 'moon', rgb(0.11, 0.133, 0.178), 0, WHITE, rgb(0, 0.118, 0.396)],
  ['mars', 'Mars', 'mars', rgb(0.847, 0.69, 0.588), 0.25, WHITE, rgb(0.541, 0.2, 0)],
  ['snow', 'Snow', 'snow', rgb(0.82, 0.941, 1), 0.22, WHITE, WHITE],
  ['room', 'Room', 'room'],
  [
    'wonderland',
    'Wonderland',
    'darkGrass',
    rgb(0, 0.0941, 0.294),
    0.1,
    WHITE,
    rgb(0.541, 0, 0.125),
  ],
  [
    'seaSurface',
    'Sea surface',
    'ocean',
    rgb(0.659, 0.902, 0.922),
    0.16,
    WHITE,
    rgb(0, 0.424, 0.761),
  ],
  ['lagoonFloor', 'Lagoon floor', 'desert', rgb(0.294, 0.863, 1), 0.16, WHITE, rgb(1, 0.851, 0)],
  ['swamp', 'Swamp', 'swamp', rgb(0.0667, 0.118, 0.122), 0.27, WHITE, rgb(0, 1, 0.741)],
  ['desert', 'Desert', 'sandyDesert', rgb(0.886, 0.831, 0.51), 0.2, WHITE, rgb(0.322, 0.0745, 0)],
  ['dirt', 'Dirt', 'rockyBrown', rgb(0.514, 0.376, 0.278), 0, WHITE, rgb(0.384, 0, 0.22)],
  [
    'seaSurfaceNight',
    'Sea surface at night',
    'oceanNight',
    rgb(0, 0.11, 0.149),
    0.2,
    WHITE,
    rgb(0.529, 1, 0),
  ],
  ['ice', 'Ice', 'ice', rgb(0, 0.278, 0.392), 0.15, WHITE, rgb(0, 0.859, 1)],
  [
    'amazon',
    'Amazon',
    'jungle',
    rgb(0.918, 1, 0.471),
    0.25,
    rgb(0.341, 0.576, 1),
    rgb(0, 0.00784, 0.38),
  ],
  [
    'northwestIsland',
    'Northwest island',
    'islandOcean',
    rgb(0.663, 0.718, 0.843),
    0.15,
    WHITE,
    rgb(0, 0.235, 0.153),
  ],
  ['northwestForest', 'Northwest forest', 'forestFloor', rgb(0.427, 0.533, 0.51), 0.2],
  ['magic', 'Magic', 'swamp', rgb(0.0667, 0.118, 0.125), 0.27, WHITE, rgb(0.169, 0.231, 0.29)],
  ['grassyDesert', 'Grassy desert', 'dryGrass', rgb(0.835, 0.769, 0.518), 0.13],
  ['marsNight', 'Mars at night', 'mars', rgb(0.11, 0.0824, 0.255), 0.25, WHITE, rgb(0.541, 0.2, 0)],
];

const groundId = (name: string) => backstageId(`storystage/Ground/${name}`);
const skyId = (name: string) => backstageId(`storystage/Sky/${name}`);
const lightingId = (name: string) => backstageId(`storystage/Lighting/${name}`);

const GROUNDS = new Map<BackstageId, Ground>(
  Object.entries(GROUND_LIST).map(([name, ground]) => [groundId(name), ground]),
);
const SKIES = new Map<BackstageId, Sky>();
const LIGHTING = new Map<BackstageId, Lighting>();

/**
 * The picture skies (the owner's choice, 10 Nov 2026), each with a lighting of the same name.
 * Each atmosphere colour is the average of its picture's band just above the horizon, and each
 * lighting suits its picture: both from S4's build (backstage-assets#9, 10 Nov 2026), the
 * sunset's lighting warm, with its sun low ahead.
 */
const PICTURE_SKIES: readonly (readonly [name: string, horizon: Colour, lighting: Lighting])[] = [
  ['clearDay', hex('aebfd0'), { above: hex('99bdec'), below: hex('454c53') }],
  ['cloudy', hex('99a1b3'), { above: hex('acbfe9'), below: hex('3d4048') }],
  ['sunset', hex('c6c1b4'), { above: hex('f2c08c'), below: hex('4f4d48') }],
  ['night', hex('1c2647'), { above: hex('374d8f'), below: hex('0b0f1c') }],
];

export const BACKDROP_TEMPLATES: readonly BackdropTemplate[] = TEMPLATE_ROWS.map(
  ([id, name, ground, sky, fog = 0, above, below]) => {
    SKIES.set(skyId(id), { atmosphere: sky ?? DEFAULT_SKY });
    LIGHTING.set(lightingId(id), {
      above: above ?? DEFAULT_LIGHTING.above,
      below: below ?? DEFAULT_LIGHTING.below,
    });
    return {
      id,
      name,
      backdrop: { ground: groundId(ground), sky: skyId(id), lighting: lightingId(id), fog },
    };
  },
);

for (const [name, horizon, lighting] of PICTURE_SKIES) {
  SKIES.set(skyId(name), { atmosphere: horizon, picture: true });
  LIGHTING.set(lightingId(name), lighting);
}

/** The picture skies' ids, each also a lighting's name (`storystage/Lighting/<name>`). */
export const PICTURE_SKY_TYPES: readonly BackstageId[] = PICTURE_SKIES.map(([name]) => skyId(name));

/** Every built-in ground type, for Backstage's Backdrops section. */
export const GROUND_TYPES: readonly BackstageId[] = [...GROUNDS.keys()];

/** Alice's room, in metres: its floor is centred on the origin. */
export const ROOM = { width: 10, height: 3, depth: 10 } as const;

/**
 * How a built-in ground looks on screen under white light, `#rrggbb` in sRGB, or null if there's
 * no such ground. A ground's texture (spec 17 section 2) is made to match it on average.
 */
export const groundLook = (id: BackstageId): string | null => GROUNDS.get(id)?.look ?? null;

/** A built-in ground's colour, for painting something with a surface. */
export const groundColour = (id: BackstageId): Colour | null => GROUNDS.get(id)?.colour ?? null;

export interface Backdrop {
  /** Null if the scene has no ground. */
  readonly ground: Ground | null;
  /** The ground's and sky's ids, which a ground texture or a picture sky comes under. */
  readonly ids: { readonly ground: BackstageId | null; readonly sky: BackstageId | null };
  readonly sky: Sky;
  readonly lighting: Lighting;
  readonly fogDensity: number;
}

/**
 * A scene's fog runs from 0 to 1, as Alice's does. She cubes it to get the density of her
 * exponential fog, so that small values stay subtle.
 */
export const fogDensity = (fog: number) => fog * fog * fog;

/**
 * A scene's backdrop, with any part that isn't built in (its ground, sky or lighting) as the
 * default instead, and the ids that weren't found (spec 03 section 1.3: the scene plays on).
 */
export function resolveBackdropKnown(backdrop: SceneSetup['backdrop']): {
  readonly backdrop: Backdrop;
  readonly missing: readonly BackstageId[];
} {
  const missing: BackstageId[] = [];
  const known = <T>(table: ReadonlyMap<BackstageId, T>, id: BackstageId | undefined) => {
    if (id === undefined || table.has(id)) return id;
    missing.push(id);
    return undefined;
  };
  const ground = known(GROUNDS, backdrop.ground);
  const sky = known(SKIES, backdrop.sky);
  const lighting = known(LIGHTING, backdrop.lighting);
  const kept = {
    ...backdrop,
    ground,
    sky,
    lighting,
  } as SceneSetup['backdrop'];
  return { backdrop: resolveBackdrop(kept), missing };
}

/** A room as its film has it: seen into from outside, or not. Any other ground is as it was. */
const withRoomOpen = (ground: Ground, open: boolean | undefined): Ground =>
  ground.room && open ? { ...ground, room: { ...ground.room, open } } : ground;

/** Whether a backdrop's ground is a room, which keeps rain and snow out (spec 21, section 4.2). */
export function isRoom(backdrop: SceneSetup['backdrop']): boolean {
  return backdrop.ground !== undefined && GROUNDS.get(backdrop.ground)?.room !== undefined;
}

/** The space in the room, from just under its floor. */
export const ROOM_INSIDE: Box = {
  min: { x: -ROOM.width / 2, y: -0.05, z: -ROOM.depth / 2 },
  max: { x: ROOM.width / 2, y: ROOM.height, z: ROOM.depth / 2 },
};

/** A centimetre, so rounding can't put a camera on a wall's own line outside. */
const ON_THE_LINE = 0.01;

/**
 * Whether a camera here is in the room, and so sees no rain or snow. One on a wall's own line is:
 * a new scene's camera starts on the front wall's.
 */
export const seesFromInside = ({ min, max }: Box, { x, y, z }: Vec3): boolean =>
  x >= min.x - ON_THE_LINE &&
  x <= max.x + ON_THE_LINE &&
  y >= min.y - ON_THE_LINE &&
  y <= max.y + ON_THE_LINE &&
  z >= min.z - ON_THE_LINE &&
  z <= max.z + ON_THE_LINE;

/** Whether a backdrop is a room with this camera in it, where rain and snow aren't seen. */
export const inRoom = (backdrop: SceneSetup['backdrop'], camera: Vec3): boolean =>
  isRoom(backdrop) && seesFromInside(ROOM_INSIDE, camera);

/** A ground as solid as a film has it. A room's floor always is: its walls would stand on nothing. */
function withOpacity(ground: Ground, opacity: number | undefined): Ground {
  if (opacity === undefined || ground.room) return ground;
  return { ...ground, opacity, left: Math.min(1, opacity / ground.opacity) };
}

/** What a scene's backdrop looks like. Rejects an id that isn't built in with `unknown_model`. */
export function resolveBackdrop(backdrop: SceneSetup['backdrop']): Backdrop {
  const find = <T>(table: ReadonlyMap<BackstageId, T>, id: BackstageId): T => {
    const found = table.get(id);
    if (!found) throw new StageError('unknown_model', `There is no backdrop called ${id}.`);
    return found;
  };
  const ground = backdrop.ground ? find(GROUNDS, backdrop.ground) : null;
  return {
    ground: ground && withOpacity(withRoomOpen(ground, backdrop.roomOpen), backdrop.groundOpacity),
    ids: { ground: backdrop.ground ?? null, sky: backdrop.sky ?? null },
    sky: backdrop.sky ? find(SKIES, backdrop.sky) : { atmosphere: DEFAULT_SKY },
    lighting: backdrop.lighting ? find(LIGHTING, backdrop.lighting) : DEFAULT_LIGHTING,
    fogDensity: fogDensity(backdrop.fog ?? 0),
  };
}
