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
 * - Backstage's closest model, or null where nothing is close yet: a labelled stand-in.
 * - Made as tall as Alice's, unless this says it keeps its own size, where the two are too
 *   different in shape: a rowing boat as tall as a mast would be 40 metres long.
 */
export type ThingRow = readonly [
  key: string,
  looks: string,
  what: string,
  model: string | null,
  size?: 'its own size',
];

export const SIMS_THINGS: readonly ThingRow[] = [
  ['Aircraft/HangGlider', '', 'hang glider', null],
  ['Aircraft/Helicopter', '', 'helicopter', null],
  ['Aircraft/HotAirBalloon', '', 'hot-air balloon', null],
  ['Aircraft/UFO', '', 'flying saucer', null],
  ['Automobile/Ambulance', '', 'ambulance', 'polypizza/Transport/bus'],
  ['Automobile/BoxTruck', '', 'delivery lorry', 'polypizza/Transport/bus'],
  ['Automobile/Bus', '', 'bus', 'polypizza/Transport/bus'],
  ['Automobile/FireEngine', '', 'fire engine', 'polypizza/Transport/bus'],
  ['Automobile/Hatchback', '', 'hatchback car', 'polypizza/Transport/car'],
  ['Automobile/Humvee', '', 'large off-road car', 'polypizza/Transport/car'],
  ['Automobile/Limousine', '', 'limousine', 'polypizza/Transport/car'],
  ['Automobile/PickupTruck', '', 'pickup truck', 'polypizza/Transport/car'],
  ['Automobile/PoliceCar', '', 'police car', 'polypizza/Transport/car'],
  ['Automobile/Sedan', '', 'saloon car', 'polypizza/Transport/car'],
  ['Automobile/SportsCar', '', 'sports car', 'polypizza/Transport/car'],
  ['Automobile/Taxi', '', 'taxi', 'polypizza/Transport/car'],
  ['Automobile/Towncar', '', 'large saloon car', 'polypizza/Transport/car'],
  ['Automobile/Van', '', 'van', 'polypizza/Transport/car'],
  ['Prop/Armoire', '', 'wardrobe', 'polypizza/Prop/cupboard'],
  ['Prop/Bamboo', 'THICKET_DARK_GREEN THICKET_LIGHT_GREEN', 'bamboo', 'poly-google/Prop/bamboo'],
  ['Prop/BathSink', '', 'bathroom basin', null],
  ['Prop/Bathtub', '', 'bath', null],
  ['Prop/BayLaurelTree', '', 'bay tree', 'polypizza/Prop/tree'],
  ['Prop/BedDouble', '', 'double bed', 'polypizza/Prop/bed'],
  ['Prop/BedSingle', '', 'single bed', 'polypizza/Prop/bed'],
  ['Prop/BiotechStation', '', 'laboratory bench', null],
  ['Prop/BirchTree', '', 'birch tree', 'polypizza/Prop/tree'],
  ['Prop/BonsaiTree', '', 'bonsai tree', 'polypizza/Prop/tree'],
  ['Prop/Bookcase', '', 'bookcase', 'polypizza/Prop/bookshelf'],
  ['Prop/Box', '', 'box', null],
  ['Prop/Cake', '', 'cake', 'polypizza/Prop/birthday-cake'],
  ['Prop/CandyFactory', '', 'sweet factory machine', null],
  ['Prop/Cattails', '', 'bulrushes', 'poly-google/Prop/bulrushes'],
  ['Prop/CenturyPlant', '', 'agave', 'polyhaven/Prop/young-quiver-tree'],
  ['Prop/Chair', 'PARK_', 'park chair', 'polypizza/Prop/bench'],
  ['Prop/Chair', '', 'chair', 'polypizza/Prop/desk-chair'],
  ['Prop/ClothingRack', '', 'rail of clothes', null],
  ['Prop/CoffeeMaker', '', 'coffee maker', 'polypizza/Prop/kettle'],
  ['Prop/CoffeeTable', '', 'coffee table', 'polypizza/Prop/table'],
  ['Prop/Computer', '', 'computer', 'polypizza/Prop/computer'],
  ['Prop/Crib', '', 'cot', 'polypizza/Prop/bed'],
  ['Prop/CypressTree', '', 'cypress tree', 'polypizza/Prop/fir-tree'],
  ['Prop/DaffodilVase', '', 'vase of daffodils', 'poly-google/Prop/daffodils'],
  ['Prop/Desk', '', 'desk', 'polypizza/Prop/desk'],
  ['Prop/DiningTable', 'OUTDOOR', 'garden table', 'polypizza/Prop/picnic-table'],
  ['Prop/DiningTable', '', 'dining table', 'polypizza/Prop/table'],
  ['Prop/Dishwasher', '', 'dishwasher', null],
  ['Prop/Dollhouse', '', 'doll’s house', 'polypizza/Prop/house'],
  ['Prop/Dresser', '', 'chest of drawers', 'polypizza/Prop/cupboard'],
  ['Prop/Easel', '', 'easel', null],
  ['Prop/EndTable', '', 'side table', 'polypizza/Prop/table'],
  ['Prop/EspressoMachine', '', 'espresso machine', 'polypizza/Prop/kettle'],
  ['Prop/Fern', '', 'fern', 'polyhaven/Prop/fern'],
  ['Prop/Ficus', '', 'house plant', 'polyhaven/Prop/potted-plant'],
  ['Prop/FigTree', '', 'fig tree', 'polypizza/Prop/tree'],
  ['Prop/Fireplace', '', 'fireplace', null],
  ['Prop/FoodProcessor', '', 'food processor', null],
  ['Prop/GardenGnome', '', 'garden gnome', null],
  ['Prop/GrandfatherClock', '', 'grandfather clock', null],
  ['Prop/Grill', '', 'barbecue', 'polypizza/Prop/cooker'],
  ['Prop/HibiscusTree', '', 'hibiscus bush', 'poly-google/Prop/rose-bush'],
  ['Prop/HotTub', '', 'hot tub', null],
  ['Prop/JadeHouseplant', '', 'jade plant in a pot', 'polyhaven/Prop/potted-succulent'],
  ['Prop/JapaneseMapleTree', '', 'Japanese maple', 'polypizza/Prop/tree'],
  ['Prop/JoshuaTree', '', 'Joshua tree', 'polyhaven/Prop/quiver-tree'],
  ['Prop/KitchenCounter', '', 'kitchen worktop', 'polypizza/Prop/desk'],
  ['Prop/KitchenCounterCorner', '', 'corner kitchen worktop', 'polypizza/Prop/desk'],
  ['Prop/Lamp', 'GARDEN MOROCC STUDIO', 'lamp', 'polypizza/Prop/lantern'],
  ['Prop/Lamp', '', 'lamp', 'polypizza/Prop/floor-lamp'],
  ['Prop/LilyPads', '', 'lily pads', null],
  ['Prop/Loveseat', 'PARK_BENCH', 'park bench', 'polypizza/Prop/bench'],
  ['Prop/Loveseat', '', 'small sofa', 'polypizza/Prop/sofa'],
  ['Prop/Microwave', '', 'microwave', null],
  ['Prop/Orchid', '', 'orchid in a pot', 'poly-google/Prop/orchid'],
  ['Prop/PaintBrush', '', 'paint brush', null],
  ['Prop/PaintPalette', '', 'paint palette', null],
  ['Prop/PaintingCanvas', '', 'painting on canvas', null],
  ['Prop/PalmTree', '', 'palm tree', 'polypizza/Prop/palm-tree'],
  ['Prop/Philodendron', '', 'house plant', 'polyhaven/Prop/potted-plant-big-leaves'],
  ['Prop/PinballMachine', '', 'pinball machine', null],
  ['Prop/PineTree', '', 'pine tree', 'polypizza/Prop/fir-tree'],
  ['Prop/Refrigerator', '', 'fridge', 'polypizza/Prop/fridge'],
  ['Prop/SaguaroCactus', '', 'tall desert cactus', 'poly-google/Prop/saguaro-cactus'],
  ['Prop/Shower', '', 'shower', null],
  ['Prop/ShowerBath', '', 'bath with a shower', null],
  ['Prop/Sofa', '', 'sofa', 'polypizza/Prop/sofa'],
  ['Prop/Stereo', '', 'stereo', null],
  ['Prop/Stove', '', 'cooker', 'polypizza/Prop/cooker'],
  ['Prop/Suitcase', '', 'suitcase', 'polypizza/Prop/backpack'],
  ['Prop/SunflowerHouseplant', '', 'sunflower in a pot', 'poly-google/Prop/sunflower'],
  ['Prop/Television', '', 'television', 'polypizza/Prop/television'],
  ['Prop/TelevisionRemote', '', 'television remote', null],
  ['Prop/ThistlePatch', '', 'thistles', 'polyhaven/Prop/nettle'],
  ['Prop/Toilet', '', 'toilet', null],
  ['Prop/TrashPile', '', 'pile of rubbish', null],
  ['Prop/Trashcan', '', 'dustbin', null],
  ['Prop/Volleyball', '', 'volleyball', 'polypizza/Prop/beach-ball'],
  ['Prop/WillowTree', '', 'willow', 'polypizza/Prop/tree'],
  ['Watercraft/Sailboat', '', 'sailing boat', 'polypizza/Transport/rowing-boat', 'its own size'],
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
  ['Toddler', 'FEMALE', 'darker', 'toddler girl', []],
  ['Toddler', 'MALE', 'lighter', 'toddler boy', ['p38', 'p01']], // Ivy, Alfie
  ['Toddler', 'MALE', 'darker', 'toddler boy', []],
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
 * costume (the owner, 24 Dec 2026: the same age, sex and race, in costume), so until Backstage has
 * one, that's a child from `SIMS_PEOPLE` in everyday clothes. Alice's only costume here for a
 * child is the pirate's; its astronauts are all grown up.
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
  ['Pirate', '', 'MALE', '', 'pirate', ['osa/Biped/rose']],
];

/** Every Backstage model the table names. */
export const SWAP_MODELS: ReadonlySet<string> = new Set([
  ...SIMS_THINGS.flatMap(([, , , model]) => model ?? []),
  ...SIMS_PEOPLE.flatMap(([, , , , people]) => people.map((p) => PEOPLE + p)),
  ...SIMS_DRESSED.flatMap(([, , , , , models]) => models),
]);
