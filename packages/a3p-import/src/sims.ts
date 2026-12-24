import { isAliceMaker } from '@storystage/backstage/alice-gallery';

/**
 * The 95 Sims 2 models in Alice's gallery, as `<class folder>/<name>` keys: Electronic Arts's
 * art, which StoryStage will never ship (`docs/legal/licence-audit.md`, appendix A). An imported
 * object with one of these models gets a stand-in, and the report says so (spec 19, section 4.2).
 * `sims.test.ts` keeps this list the same as `docs/legal/letters/cmu-sims2-models-left-out.csv`.
 */
export const SIMS2_MODELS: ReadonlySet<string> = new Set([
  'Aircraft/HangGlider',
  'Aircraft/Helicopter',
  'Aircraft/HotAirBalloon',
  'Aircraft/UFO',
  'Automobile/Ambulance',
  'Automobile/BoxTruck',
  'Automobile/Bus',
  'Automobile/FireEngine',
  'Automobile/Hatchback',
  'Automobile/Humvee',
  'Automobile/Limousine',
  'Automobile/PickupTruck',
  'Automobile/PoliceCar',
  'Automobile/Sedan',
  'Automobile/SportsCar',
  'Automobile/Taxi',
  'Automobile/Towncar',
  'Automobile/Van',
  'Prop/Armoire',
  'Prop/BathSink',
  'Prop/Bathtub',
  'Prop/BayLaurelTree',
  'Prop/BedDouble',
  'Prop/BedSingle',
  'Prop/BiotechStation',
  'Prop/BirchTree',
  'Prop/BonsaiTree',
  'Prop/Bookcase',
  'Prop/Box',
  'Prop/Cake',
  'Prop/CandyFactory',
  'Prop/Cattails',
  'Prop/CenturyPlant',
  'Prop/Chair',
  'Prop/ClothingRack',
  'Prop/CoffeeMaker',
  'Prop/CoffeeTable',
  'Prop/Computer',
  'Prop/Crib',
  'Prop/CypressTree',
  'Prop/DaffodilVase',
  'Prop/Desk',
  'Prop/DiningTable',
  'Prop/Dishwasher',
  'Prop/Dollhouse',
  'Prop/Dresser',
  'Prop/Easel',
  'Prop/EndTable',
  'Prop/EspressoMachine',
  'Prop/Fern',
  'Prop/Ficus',
  'Prop/FigTree',
  'Prop/Fireplace',
  'Prop/FoodProcessor',
  'Prop/GardenGnome',
  'Prop/GrandfatherClock',
  'Prop/Grill',
  'Prop/HibiscusTree',
  'Prop/HotTub',
  'Prop/JadeHouseplant',
  'Prop/JapaneseMapleTree',
  'Prop/JoshuaTree',
  'Prop/KitchenCounter',
  'Prop/KitchenCounterCorner',
  'Prop/Lamp',
  'Prop/LilyPads',
  'Prop/Loveseat',
  'Prop/Microwave',
  'Prop/Orchid',
  'Prop/PaintBrush',
  'Prop/PaintingCanvas',
  'Prop/PaintPalette',
  'Prop/PalmTree',
  'Prop/Philodendron',
  'Prop/PinballMachine',
  'Prop/PineTree',
  'Prop/Refrigerator',
  'Prop/SaguaroCactus',
  'Prop/Shower',
  'Prop/ShowerBath',
  'Prop/Sofa',
  'Prop/Stereo',
  'Prop/Stove',
  'Prop/Suitcase',
  'Prop/SunflowerHouseplant',
  'Prop/Television',
  'Prop/TelevisionRemote',
  'Prop/ThistlePatch',
  'Prop/Toilet',
  'Prop/Trashcan',
  'Prop/TrashPile',
  'Prop/Volleyball',
  'Prop/WillowTree',
  'Watercraft/Sailboat',
  'Watercraft/WoodenBoat',
]);

/** The two of Alice's own bamboo that wear a Sims 2 picture; its other eight don't. */
const SIMS2_BAMBOO: ReadonlySet<string> = new Set(['THICKET_DARK_GREEN', 'THICKET_LIGHT_GREEN']);

/** The names alone. No other gallery model shares one, so a renamed folder doesn't hide them. */
const SIMS2_NAMES: ReadonlySet<string> = new Set([
  ...[...SIMS2_MODELS].map((k) => k.split('/')[1]!),
  // Older Alice's names for two of them, whose classes Alice still has.
  'HelicopterProp',
  'UFOProp',
]);

/** Alice's people, by the exact names it has for them: a learner's `SnowPerson` isn't one. */
const PEOPLE: ReadonlySet<string> = new Set(
  ['', 'Toddler', 'Child', 'Teen', 'Adult', 'Elder'].map((age) => `${age}Person`),
);

/** What an Alice Player export says it holds. */
export interface A3wContents {
  /** Each model's own manifest. */
  readonly models: readonly {
    readonly name: string;
    readonly maker: string;
    readonly variants: readonly string[];
  }[];
  /** The model classes in its code (`CypressTreeResource`). */
  readonly resources: readonly string[];
  /** Everything its main manifest names. */
  readonly references: readonly string[];
  /** The models and variants the code names. */
  readonly uses: readonly { readonly resource: string; readonly variant: string }[];
}

/** Electronic Arts, as Alice's files name it. */
const isElectronicArts = (maker: string) => /^(ea|electronic arts\b.*)$/i.test(maker);

/**
 * Whether a maker's name says a model called "Chair" is somebody's own. Alice's 95 records name EA
 * for 94 and nobody for the bookcase, so a blank says nothing, and a maker of Alice's own gallery
 * is a changed record (S1's review, 24 Dec 2026).
 */
const isSomebodyElse = (maker: string) =>
  maker !== '' && !isElectronicArts(maker) && !isAliceMaker(maker);

/**
 * Whether an `.a3w` has any of The Sims 2's models (decision 0095). The file carries its models,
 * and Electronic Arts' terms don't let anybody else use these, so StoryStage doesn't open it. An
 * `.a3p` carries no models, so it isn't asked: it gets stand-ins (spec 19, section 4.2).
 *
 * It looks at the models' own manifests, the main manifest and the code, so changing one of them
 * isn't enough. A model a learner brought into Alice and called "Chair" isn't one of these: its
 * manifest names somebody else as its maker.
 */
export function hasSims2Models(world: A3wContents): boolean {
  const own = new Set(
    world.models.filter((m) => isSomebodyElse(m.maker)).map((m) => `${m.name}Resource`),
  );
  const isSims = (resource: string) => {
    const name = resource.replace(/Resource$/, '');
    // People are all The Sims 2's: `PersonResource`, and `AdultPersonResource` and so on.
    return PEOPLE.has(name) || (SIMS2_NAMES.has(name) && !own.has(`${name}Resource`));
  };
  return (
    world.models.some(
      (m) =>
        isElectronicArts(m.maker) ||
        isSims(m.name) ||
        (m.name === 'Bamboo' && m.variants.some((v) => SIMS2_BAMBOO.has(v))),
    ) ||
    world.resources.some(isSims) ||
    world.references.some((r) => r.endsWith('Resource') && isSims(r)) ||
    world.uses.some(
      (u) => isSims(u.resource) || (u.resource === 'BambooResource' && SIMS2_BAMBOO.has(u.variant)),
    )
  );
}
