/**
 * What takes the place of The Sims 2's models in an Alice world: the table the owner approved on
 * 24 December 2026 (decision 0095, point 3; workplan 9.5). Facts and Backstage ids only, one line
 * for each, so a better model from S4 changes one line. `sims-swaps.test.ts` checks it.
 *
 * It imports nothing, so the page can load it with `models.ts`.
 */

/**
 * - Alice's gallery key.
 * - The looks (variants) this line is for, by how their names begin, or '' for all the rest.
 * - What it is, in the words a learner uses, for the report.
 * - Backstage's closest model, made as tall as Alice's, or null where nothing is close: a
 *   labelled stand-in.
 */
export type ThingRow = readonly [key: string, looks: string, what: string, model: string | null];

/** Beside The Sims 2's, one of Alice's own: its cola bottle, which copies a brand (`ALICE_REPLACED`). */
export const SIMS_THINGS: readonly ThingRow[] = [
  ['Aircraft/HangGlider', '', 'hang glider', 'sketchfab/Transport/hang-glider'],
  ['Aircraft/Helicopter', '', 'helicopter', 'poly-google/Transport/helicopter'],
  ['Aircraft/HotAirBalloon', '', 'hot-air balloon', 'poly-google/Transport/hot-air-balloon'],
  ['Aircraft/UFO', '', 'flying saucer', 'poly-google/Transport/flying-saucer'],
  ['Automobile/Ambulance', '', 'ambulance', 'kenney/Transport/ambulance'],
  ['Automobile/BoxTruck', '', 'delivery lorry', 'kenney/Transport/lorry'],
  ['Automobile/Bus', '', 'bus', 'polypizza/Transport/bus'],
  ['Automobile/FireEngine', '', 'fire engine', 'kenney/Transport/fire-engine'],
  ['Automobile/Hatchback', '', 'hatchback car', 'kenney/Transport/sporty-hatchback'],
  ['Automobile/Humvee', '', 'large off-road car', 'kenney/Transport/large-off-road-car'],
  ['Automobile/Limousine', '', 'limousine', 'kenney/Transport/limousine'],
  ['Automobile/PickupTruck', '', 'pickup truck', 'kenney/Transport/white-pickup-truck'],
  ['Automobile/PoliceCar', '', 'police car', 'kenney/Transport/police-car'],
  ['Automobile/Sedan', '', 'saloon car', 'kenney/Transport/saloon-car'],
  ['Automobile/SportsCar', '', 'sports car', 'kenney/Transport/sporty-hatchback'],
  ['Automobile/Taxi', '', 'taxi', 'kenney/Transport/taxi'],
  ['Automobile/Towncar', '', 'large saloon car', 'kenney/Transport/saloon-car'],
  ['Automobile/Van', '', 'van', 'kenney/Transport/van'],
  ['Prop/Armoire', '', 'wardrobe', 'polypizza/Prop/cupboard'],
  ['Prop/Bamboo', 'THICKET_DARK_GREEN THICKET_LIGHT_GREEN', 'bamboo', 'poly-google/Prop/bamboo'],
  ['Prop/BathSink', '', 'bathroom basin', 'kenney/Prop/square-basin'],
  ['Prop/Bathtub', '', 'bath', 'kenney/Prop/bath'],
  ['Prop/BayLaurelTree', '', 'bay tree', 'storystage/Prop/bay-tree'],
  ['Prop/BedDouble', '', 'double bed', 'storystage/Prop/double-bed'],
  ['Prop/BedSingle', '', 'single bed', 'polypizza/Prop/bed'],
  ['Prop/BiotechStation', '', 'laboratory bench', 'storystage/Prop/laboratory-bench'],
  ['Prop/BirchTree', '', 'birch tree', 'storystage/Prop/birch-tree'],
  ['Prop/BonsaiTree', '', 'bonsai tree', 'polypizza/Prop/tree'],
  ['Prop/Bookcase', '', 'bookcase', 'polypizza/Prop/bookshelf'],
  ['Prop/Box', '', 'box', 'polyhaven/Prop/cardboard-box'],
  ['Prop/Cake', '', 'cake', 'polypizza/Prop/birthday-cake'],
  ['Prop/CandyFactory', '', 'sweet factory machine', 'storystage/Prop/sweet-machine'],
  ['Prop/Cattails', '', 'bulrushes', 'poly-google/Prop/bulrushes'],
  ['Prop/CenturyPlant', '', 'agave', 'storystage/Prop/century-plant'],
  ['Prop/Chair', 'LOFT_OFFICE', 'office chair', 'polypizza/Prop/desk-chair'],
  ['Prop/Chair', 'PARK_', 'park chair', 'polyhaven/Prop/painted-wooden-chair'],
  ['Prop/Chair', 'ART_NOUVEAU', 'wooden chair', 'polyhaven/Prop/painted-wooden-chair'],
  ['Prop/Chair', 'COLONIAL FANCY_COLONIAL', 'dining chair', 'polyhaven/Prop/leather-dining-chair'],
  ['Prop/Chair', 'CLUB', 'club chair', 'polyhaven/Prop/modern-armchair'],
  ['Prop/Chair', 'DANISH_MODERN', 'modern chair', 'polyhaven/Prop/lounge-chair'],
  ['Prop/Chair', 'MODERATE', 'padded chair', 'kaykit/Prop/blue-padded-chair'],
  ['Prop/Chair', 'MOROCCAN', 'armchair', 'kaykit/Prop/yellow-armchair'],
  ['Prop/Chair', '', 'chair', 'kaykit/Prop/blue-dining-chair'],
  ['Prop/ClothingRack', '', 'rail of clothes', 'storystage/Prop/clothes-rail'],
  ['Prop/CoffeeMaker', '', 'coffee maker', 'kenney/Prop/coffee-machine'],
  ['Prop/CoffeeTable', '', 'coffee table', 'kenney/Prop/glass-coffee-table'],
  ['Prop/ColaBottle', '', 'cola bottle', 'storystage/Prop/water-bottle'],
  ['Prop/Computer', '', 'computer', 'storystage/Prop/desktop-computer'],
  ['Prop/Crib', '', 'cot', 'storystage/Prop/cot'],
  ['Prop/CypressTree', '', 'cypress tree', 'poly-google/Prop/cypress'],
  ['Prop/DaffodilVase', '', 'vase of daffodils', 'poly-google/Prop/daffodils'],
  ['Prop/Desk', '', 'desk', 'polypizza/Prop/desk'],
  ['Prop/DiningTable', 'OUTDOOR', 'garden table', 'polypizza/Prop/picnic-table'],
  ['Prop/DiningTable', '', 'dining table', 'polypizza/Prop/table'],
  ['Prop/Dishwasher', '', 'dishwasher', 'sketchfab/Prop/dishwasher'],
  ['Prop/Dollhouse', '', 'doll’s house', 'sketchfab/Prop/dolls-house'],
  ['Prop/Dresser', '', 'chest of drawers', 'storystage/Prop/chest-of-drawers'],
  ['Prop/Easel', '', 'easel', 'polypizza/Prop/easel'],
  ['Prop/EndTable', '', 'side table', 'kenney/Prop/side-table'],
  ['Prop/EspressoMachine', '', 'espresso machine', 'kenney/Prop/coffee-machine'],
  ['Prop/Fern', '', 'fern', 'polyhaven/Prop/fern'],
  ['Prop/Ficus', '', 'house plant', 'polyhaven/Prop/potted-plant'],
  ['Prop/FigTree', '', 'fig tree', 'storystage/Prop/fig-tree'],
  ['Prop/Fireplace', '', 'fireplace', 'storystage/Prop/fireplace'],
  ['Prop/FoodProcessor', '', 'food processor', 'polypizza/Prop/food-processor'],
  ['Prop/GardenGnome', '', 'garden gnome', 'polyhaven/Prop/garden-gnome'],
  ['Prop/GrandfatherClock', '', 'grandfather clock', 'polyhaven/Prop/grandfather-clock'],
  ['Prop/Grill', '', 'barbecue', 'polypizza/Prop/barbecue'],
  ['Prop/HibiscusTree', '', 'hibiscus bush', 'storystage/Prop/hibiscus-bush'],
  ['Prop/HotTub', '', 'hot tub', 'storystage/Prop/hot-tub'],
  ['Prop/JadeHouseplant', '', 'jade plant in a pot', 'polyhaven/Prop/potted-succulent'],
  ['Prop/JapaneseMapleTree', '', 'Japanese maple', 'sketchfab/Prop/japanese-maple'],
  ['Prop/JoshuaTree', '', 'Joshua tree', 'sketchfab/Prop/joshua-tree'],
  ['Prop/KitchenCounter', '', 'kitchen worktop', 'kenney/Prop/kitchen-worktop'],
  ['Prop/KitchenCounterCorner', '', 'corner kitchen worktop', 'kenney/Prop/corner-worktop'],
  ['Prop/Lamp', 'GARDEN MOROCC STUDIO', 'lamp', 'polypizza/Prop/lantern'],
  ['Prop/Lamp', '', 'lamp', 'polypizza/Prop/floor-lamp'],
  ['Prop/LilyPads', '', 'lily pads', 'sketchfab/Prop/lily-pads'],
  ['Prop/Loveseat', 'PARK_BENCH', 'park bench', 'storystage/Prop/park-bench'],
  ['Prop/Loveseat', 'ADIRONDACK', 'garden seat', 'polypizza/Prop/bench'],
  ['Prop/Loveseat', '', 'small sofa', 'kenney/Prop/small-sofa'],
  ['Prop/Microwave', '', 'microwave', 'polyhaven/Prop/microwave'],
  ['Prop/Orchid', '', 'orchid in a pot', 'poly-google/Prop/orchid'],
  ['Prop/PaintBrush', '', 'paint brush', 'storystage/Prop/paintbrush'],
  ['Prop/PaintPalette', '', 'paint palette', 'storystage/Prop/palette'],
  ['Prop/PaintingCanvas', '', 'painting on canvas', 'storystage/Prop/canvas'],
  ['Prop/PalmTree', '', 'palm tree', 'polypizza/Prop/palm-tree'],
  ['Prop/Philodendron', '', 'house plant', 'polyhaven/Prop/potted-plant-big-leaves'],
  ['Prop/PinballMachine', '', 'pinball machine', 'sketchfab/Prop/pinball-machine'],
  ['Prop/PineTree', '', 'pine tree', 'polypizza/Prop/fir-tree'],
  ['Prop/Refrigerator', '', 'fridge', 'polypizza/Prop/fridge'],
  ['Prop/SaguaroCactus', '', 'tall desert cactus', 'poly-google/Prop/saguaro-cactus'],
  ['Prop/Shower', '', 'shower', 'kenney/Prop/curved-shower'],
  ['Prop/ShowerBath', '', 'bath with a shower', 'storystage/Prop/shower-bath'],
  ['Prop/Sofa', '', 'sofa', 'polypizza/Prop/sofa'],
  ['Prop/Stereo', '', 'stereo', 'polyhaven/Prop/boombox'],
  ['Prop/Stove', '', 'cooker', 'polypizza/Prop/cooker'],
  ['Prop/Suitcase', '', 'suitcase', 'storystage/Prop/suitcase'],
  ['Prop/SunflowerHouseplant', '', 'sunflower in a pot', 'sketchfab/Prop/potted-sunflower'],
  ['Prop/Television', 'BASIC', 'television', 'polypizza/Prop/television'],
  ['Prop/Television', '', 'television', 'kenney/Prop/flat-screen-television'],
  ['Prop/TelevisionRemote', '', 'television remote', 'storystage/Prop/tv-remote'],
  ['Prop/ThistlePatch', '', 'thistles', 'sketchfab/Prop/thistle-patch'],
  ['Prop/Toilet', '', 'toilet', 'kenney/Prop/square-toilet'],
  ['Prop/TrashPile', '', 'pile of rubbish', 'storystage/Prop/rubbish-pile'],
  ['Prop/Trashcan', '', 'dustbin', 'polyhaven/Prop/metal-bin'],
  ['Prop/Volleyball', '', 'volleyball', 'storystage/Prop/volleyball'],
  ['Prop/WillowTree', '', 'willow', 'storystage/Prop/weeping-willow'],
  ['Watercraft/Sailboat', '', 'sailing boat', 'poly-google/Transport/sailing-boat'],
  ['Watercraft/WoodenBoat', '', 'wooden boat', 'polypizza/Transport/rowing-boat'],
];

export type Age = 'Toddler' | 'Child' | 'Teen' | 'Adult' | 'Elder';
export type Sex = 'FEMALE' | 'MALE';
/** Alice's four skin tones as two: LIGHTER and LIGHT, DARK and DARKER. */
export type Tone = 'lighter' | 'darker';

/** Where Backstage's people are: `makehuman/Biped/p39`. */
export const PEOPLE = 'makehuman/Biped/';

/**
 * Alice's people have no list of models: each is put together. So it's a rule: somebody of the same
 * age, sex and nearest skin tone, and the next in the line for the next one like them. The five
 * people who wear a hijab, turban, patka or kippah aren't in it, as the learner didn't choose that.
 */
export const SIMS_PEOPLE: readonly (readonly [Age, Sex, Tone, string, readonly string[]])[] = [
  ['Toddler', 'FEMALE', 'lighter', 'toddler girl', ['p39', 'p38']], // Rose, Ivy
  ['Toddler', 'FEMALE', 'darker', 'toddler girl', ['p44']], // Ada
  ['Toddler', 'MALE', 'lighter', 'toddler boy', ['p46', 'p01']], // Finn, Alfie
  ['Toddler', 'MALE', 'darker', 'toddler boy', ['p45']], // Otis
  ['Child', 'FEMALE', 'lighter', 'girl', ['p10', 'p04', 'p08', 'p06', 'p42']], // Isla, Aisha, Mei, Niamh, Orla
  ['Child', 'FEMALE', 'darker', 'girl', ['p02']], // Amara
  ['Child', 'MALE', 'lighter', 'boy', ['p05', 'p03', 'p01']], // Rhys, Kai, Alfie
  ['Child', 'MALE', 'darker', 'boy', ['p09', 'p07']], // Kofi, Zain
  ['Teen', 'FEMALE', 'lighter', 'teenage girl', ['p12', 'p14', 'p41']], // Priya, Leah, Erin
  ['Teen', 'FEMALE', 'darker', 'teenage girl', ['p16', 'p17']], // Sam, Grace
  ['Teen', 'MALE', 'lighter', 'teenage boy', ['p15', 'p13']], // Hamza, Oskar
  ['Teen', 'MALE', 'darker', 'teenage boy', ['p11', 'p16']], // Jayden, Sam
  ['Adult', 'FEMALE', 'lighter', 'woman', ['p20', 'p23', 'p40']], // Hannah, Fatima, Freya
  ['Adult', 'FEMALE', 'darker', 'woman', ['p17']], // Grace
  ['Adult', 'MALE', 'lighter', 'man', ['p18', 'p19', 'p21']], // Tom, Yusuf, Chen
  ['Adult', 'MALE', 'darker', 'man', ['p22']], // Tunde
  ['Elder', 'FEMALE', 'lighter', 'older woman', ['p26', 'p30']], // Margaret, Eileen
  ['Elder', 'FEMALE', 'darker', 'older woman', ['p28']], // Lin
  ['Elder', 'MALE', 'lighter', 'older man', ['p29', 'p37']], // Ravi, George
  ['Elder', 'MALE', 'darker', 'older man', ['p27']], // Winston
];

/**
 * People in costume: how Alice's outfit's name ends, who wears it ('' is a grown-up), their sex
 * and tone ('' is any), what they are, and Backstage's. A child is never a grown-up in the same
 * costume (the owner, 24 Dec 2026: the same age, sex and race, in costume). Backstage's four are
 * children of `SIMS_PEOPLE` dressed up, the first in each line. Alice's only costume here for a
 * child is the pirate's, but one that says astronaut gets a child too.
 */
export const SIMS_DRESSED: readonly (readonly [
  string,
  Age | '',
  Sex | '',
  Tone | '',
  string,
  readonly string[],
])[] = [
  ['Astronaut', '', '', '', 'astronaut', ['poly-google/Biped/astronaut', 'osa/Biped/astronaut']],
  ['Pirate', '', 'FEMALE', '', 'pirate', ['osa/Biped/rose']],
  ['Pirate', '', 'MALE', '', 'pirate', ['storystage/Biped/pirate']],
  ['Pirate', 'Child', 'FEMALE', 'lighter', 'girl pirate', ['storystage/Biped/isla-pirate']],
  ['Pirate', 'Child', 'FEMALE', 'darker', 'girl pirate', ['storystage/Biped/amara-pirate']],
  ['Pirate', 'Child', 'MALE', 'lighter', 'boy pirate', ['storystage/Biped/rhys-pirate']],
  ['Pirate', 'Child', 'MALE', 'darker', 'boy pirate', ['storystage/Biped/kofi-pirate']],
  [
    'Astronaut',
    'Child',
    'FEMALE',
    'lighter',
    'girl astronaut',
    ['storystage/Biped/isla-astronaut'],
  ],
  [
    'Astronaut',
    'Child',
    'FEMALE',
    'darker',
    'girl astronaut',
    ['storystage/Biped/amara-astronaut'],
  ],
  ['Astronaut', 'Child', 'MALE', 'lighter', 'boy astronaut', ['storystage/Biped/rhys-astronaut']],
  ['Astronaut', 'Child', 'MALE', 'darker', 'boy astronaut', ['storystage/Biped/kofi-astronaut']],
];

/** Every Backstage model the table names. */
export const SWAP_MODELS: ReadonlySet<string> = new Set([
  ...SIMS_THINGS.flatMap(([, , , model]) => model ?? []),
  ...SIMS_PEOPLE.flatMap(([, , , , people]) => people.map((p) => PEOPLE + p)),
  ...SIMS_DRESSED.flatMap(([, , , , , models]) => models),
]);
