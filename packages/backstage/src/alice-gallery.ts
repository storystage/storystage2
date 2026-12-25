/**
 * What StoryStage knows about Alice 3's gallery, as facts and never as models: the 340 models that
 * are Alice's own, who made them, which class and section each belongs in, and which one never ships.
 * The offline converter (`tools/convert-alice-models`) and the import of a world's own models
 * (`@storystage/backstage-import/alice-models`; decision 0095) both read it, so they can't differ.
 *
 * A subpath of its own (`@storystage/backstage/alice-gallery`), so the studio doesn't load it.
 */
import type { StoryClass } from '@storystage/story-api';
import type { Section } from './manifest.ts';

/**
 * **The one switch for bringing in Alice's own models from a world's file (decision 0095).** `true`:
 * Carnegie Mellon University (CMU) has agreed, by word of mouth, and its letter is to follow
 * (decision 0096). If the letter says no, make this `false`: the gallery models in a world opened
 * after that become labelled stand-ins. A learner's own models aren't affected.
 *
 * It covers only a file's own copies. The ones Backstage ships are in its source list, which
 * `tools/convert-alice-models` writes (`shipped.ts`).
 */
export const ALICE_GALLERY_CLEARED: boolean = true;

/**
 * Whether a film that already holds Alice's gallery models shows them. If CMU says no, the owner
 * decides this then (0095): `false` shows outlines instead. Nothing is deleted from a film.
 */
export const ALICE_GALLERY_IN_FILMS: boolean = true;

/** Alice's page: where a gallery model's credit points, since no model has a page of its own. */
export const ALICE_PAGE = 'https://www.alice.org/';

/**
 * Alice's 340 own models by gallery folder, from the licence audit's appendix A (a test keeps the
 * two the same). The gallery's other 95 are drawn from The Sims 2's art, and are never here.
 */
const GALLERY: Readonly<Record<string, string>> = {
  Aircraft: 'Biplane SpaceShip',
  Biped:
    'Alice Alien Bat BigBadWolf BlackCat Bunny CheshireCat Curupira Freya Ghost GoldenMonkey ' +
    'Hare IceSkater Loki MadHatter Mandril Mapinguari MarchHare MonkeyKing Odin Ogre Panda ' +
    'Pig Pixie PlayingCard PumpkinHead QueenOfHearts Rakshasa Skadi Skeleton SnowMan ' +
    'SnowWoman StuffedTiger Thor Tortoise Troll Utahraptor Valkyrie WhiteRabbit Witch Yeti ' +
    'YetiBaby',
  Fish: 'Arapaima BlueTang Carp ClownFish PajamaFish Piranha Shark',
  Flyer:
    'Bluebird Chicken Eagle Falcon Flamingo Ostrich OstrichBaby Owl Peacock Penguin Phoenix ' +
    'Raven Seagull Toucan',
  MarineMammal: 'Dolphin Manatee Orca Walrus WalrusBaby',
  Prop:
    'AcaciaTree AdelaideBust AlienHelmet AncientTempleArch AncientTempleBlock ' +
    'AncientTempleIvy AncientTemplePiece AncientTemplePillar AncientTempleTile ' +
    'AncientTempleTreeStump AncientTempleWall AncientTempleWell Arm Arrow Arrows Bamboo ' +
    'Banana BananaTree BaobabTree Bell BonePile Boulder Bow BowlingPin Bridge Bush ' +
    'CanyonSpires CastleGate CastleTowerBase CastleTowerMiddle CastleTowerTop CastleWall ' +
    'Cauldron CauldronLid Cave CedarPole CedarTree CedarTreeLog CedarTreeStump ' +
    'CircusBleachers CircusGround CircusPost CircusPoster CircusRing CircusTent ' +
    'CircusTrampoline CircusTrapeze CircusWagon CliffWall Cloud Coal CoatRack Coconut ' +
    'CoconutPalm CoinPile CoinStack ColaBottle ConiferTree CoralShelf Diamond Docks ' +
    'ElephantStable Emerald EstherBust Femur FirTreeMountain FirTreeTrunk FishingBasket ' +
    'FishingBasketLid FishingBoatCanopy FishingLantern FishingLanternPole FishingNet ' +
    'FishingPole Flames FlatRocks Foot GideonBust Gong GongMallet GopherHole Hand ' +
    'HatOfSkeleton HauntedHouse HeadOfPumpkin Hedge Hogan HookAndBobber Iceberg IceBlock ' +
    'IceBlockHalf IceFloe IceMountain IceRamp IceSkate Island JapaneseCypress JungleHill ' +
    'JungleLog JunglePlant JungleTree Kite KiteSpool LeatherBook Leg Lightning Logs LogWall ' +
    'MagicSpoon MagicStaff MagicStone MagicWand Mango MangoTree MarsOutpostBunker ' +
    'MarsOutpostCompound MarsOutpostComputer MarsOutpostFloor MarsOutpostSatellite ' +
    'MarsOutpostStage MarsOutpostStairs MarsOutpostWall Mausoleum MausoleumPieces Mjolnir ' +
    'MoonFace Mushroom NavajoBlanket NicholasBust NordicHouse NordicOutpost Oar OldShipWheel ' +
    'OvenMitts PaperLantern PeabodyGarage PeridexionTree Pillow PillowSitting PlankHouse ' +
    'Plateau PocketWatch Pond Potion PrayerFlags PricklyPearCactus Pumpkin Quilt Quiver ' +
    'RailroadTrack RattlerCottage RedRover RibCage RingmasterCoat RiverPiece RiverRock ' +
    'RockyOutcrop Rose RoyalHotel Ruby Sandcastle Saucer SavanaGrass ScubaHelmet Seashell ' +
    'SeaSponge Seaweed Shovel Shrine ShrineLantern Ski Skull Sled SnailHouse Snowboard ' +
    'SoccerBall SoccerGoal SpaceStation Spear SpellBook SpiralShell Staff StaircaseDown ' +
    'StaircaseUp Starfish StoneBridge SunFace Teacup Teapot TeaTable TeaTray Tent ' +
    'TermiteMound Terrain Track TrackFinish TrackHurdle TrainStation TreasureChest Treehouse ' +
    'TreeTrunk Trestle TrestleTriangle Tumbleweed Tunnel UpperArm WackAMole WackAMoleHammer ' +
    'WagonBed WagonDesk WateringHole WaterTank WaterTankPillar WaterTankShrine WaterTankTower' +
    ' WaterTankWall WaterTankWell WaterTower WonderlandBush WonderlandTree WychElm ZumaRock',
  Quadruped:
    'AbyssinianCat AlienRobot Bear BearCub BillyGoat Bison Caiman Camel Cow Coyote Dalmatian ' +
    'DesertTortoise Dragon DragonBaby Elephant Elk Fox Gopher Hippo HornedLizard Horse Hyena ' +
    'Jaguar Lioness ManxCat Moose Peccary Poodle Rhino RiverOtter ScottyDog ShortHairCat ' +
    'Skunk Squirrel StuffedZombieKitten Tiger Wolf Yak Yali',
  Slitherer: 'HermitSnail LongNeckSnail Nagi',
  Train: 'TrainCar TrainCarFlat TrainEngine',
  Watercraft: 'FishingBoat PirateShip Submarine',
};

/** Alice's own gallery models, as `<folder>/<name>` keys (`Biped/Alice`). */
export const ALICE_GALLERY: ReadonlySet<string> = new Set(
  Object.entries(GALLERY).flatMap(([folder, names]) =>
    names.split(' ').map((name) => `${folder}/${name}`),
  ),
);

/** The makers Alice's own model files name. */
const ALICE_MAKERS: ReadonlySet<string> = new Set([
  'Ethan Gagorik',
  'Greg Mirles',
  'Gregory Mirles',
  'John DeRiggi',
  'Laura Paoletti',
  'Mathew Kline',
  'Matt Gillmeister',
  'Matt Kline',
  'Megan Johns',
  'Pei Hong Tan',
  'Sahana Vijai',
  'Yi-Yi',
]);

/** Whether Alice's own files name `maker` as a model's maker. */
export const isAliceMaker = (maker: string): boolean => ALICE_MAKERS.has(maker);

/**
 * Whether a model is Alice's own: its key is in the gallery, and its maker is one Alice names, or
 * is blank, as `Quadruped/Tiger`'s is. A blank maker counts as Alice's for every key, so taking the
 * name out of a file can't turn a gallery model into somebody's own (S1's review). A model somebody
 * added to Alice can share a gallery model's name, and has their own as its maker.
 */
export const isAliceGallery = (key: string, maker: string): boolean =>
  ALICE_GALLERY.has(key) && (maker === '' || isAliceMaker(maker));

/**
 * Alice's own models that StoryStage never uses, each with the Backstage model that takes its place
 * (the owner, 25 Dec 2026; decision 0096). The cola bottle copies a well-known cola's lettering and
 * shape. It isn't shipped, and an Alice world that has one gets a plain bottle of water.
 */
export const ALICE_REPLACED: Readonly<Record<string, string>> = {
  'Prop/ColaBottle': 'storystage/Prop/water-bottle',
};

const CLASS_OF: Readonly<Record<string, StoryClass>> = {
  biped: 'Biped',
  quadruped: 'Quadruped',
  flyer: 'Flyer',
  fish: 'Swimmer',
  marinemammal: 'Swimmer',
  slitherer: 'Slitherer',
  prop: 'Prop',
  aircraft: 'Transport',
  automobile: 'Transport',
  train: 'Transport',
  watercraft: 'Transport',
};

/** The Story API class for one of Alice's gallery folders or packages (`Fish`, `fish`). */
export const aliceStoryClass = (folder: string): StoryClass => {
  const name = folder.toLowerCase();
  return Object.hasOwn(CLASS_OF, name) ? CLASS_OF[name]! : 'Prop';
};

/** Alice doesn't say which props are scenery: these words do (not reviewed, WP3.10). */
const SET =
  /Tree|Temple|Arch$|Bamboo|Boulder|Bridge|Bush|Canyon|Castle(?!$)|Cave$|Cedar(Tree|Pole)|Bleachers|CircusGround|CircusPost$|CircusRing|CircusTent|Trapeze|CliffWall|Cloud|CoralShelf|Docks|Stable|Mountain|FlatRocks|GopherHole|HauntedHouse|Hedge|Hogan|Iceberg|IceFloe|IceRamp|Island|Cypress|Jungle|LogWall|MarsOutpost(Bunker|Compound|Floor|Satellite|Stage|Stairs|Wall)|Mausoleum|MoonFace|Nordic|Garage|Plateau|PlankHouse|Pond|RailroadTrack|Cottage|RiverPiece|RiverRock|RockyOutcrop|Hotel|SavanaGrass|Seaweed|SeaSponge|Shrine$|SpaceStation|Staircase|SunFace|Tent$|TermiteMound|Terrain|Track$|TrackFinish|TrainStation|Trestle|Tunnel|WateringHole|WaterTank|WaterTower|WychElm|ZumaRock|CoconutPalm|Cactus/;
/** Two that only look like scenery by those words. */
const NOT_SET = new Set(['SoccerGoal', 'Treasure']);

/** The home section of a model of `storyClass` that Alice calls `name` (workplan WP3). */
export function aliceSection(storyClass: StoryClass, name: string): Section {
  if (storyClass === 'Transport') return 'props';
  if (storyClass !== 'Prop') return 'cast';
  return SET.test(name) && !NOT_SET.has(name) ? 'set' : 'props';
}

/** One of Alice's names as words, in lower case: `BigBadWolf` and `BIG_BAD_WOLF` alike. */
export const aliceWords = (name: string): string =>
  name
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .replace(/([a-z])(\d)/gi, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

/**
 * A shipped gallery model's name in its two parts, for a list that shows one entry for each model
 * with its looks inside: "Dragon, green" is the model "Dragon" and the look "green". Only a model
 * with several looks has one. The build names them so (`tools/convert-alice-models`, `shipped.ts`,
 * whose test checks it), and every look of a model has the same `alice.key` and section.
 */
export function aliceLook(displayName: string): {
  readonly model: string;
  readonly look: string | null;
} {
  const at = displayName.indexOf(', ');
  return at < 0
    ? { model: displayName, look: null }
    : { model: displayName.slice(0, at), look: displayName.slice(at + 2) };
}
