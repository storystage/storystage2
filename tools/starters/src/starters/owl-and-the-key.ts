/**
 * The Owl and the Key (ages 6 to 8). An owl finds a key in a tree and must decide whether to give
 * it to the cat. Blocks: move to, move toward, walk to, spread and fold wings, place, speak line,
 * think, turn to face, ride on, medium shots, one of the owl and the cat together, fade to black.
 * Learning: a choice that drives a plot; sequence.
 *
 * Staging: a shot puts the camera in front of the way its first subject faces, and an unturned
 * object faces away from the scene's camera, so everything here starts turned half round, towards
 * the open side, with the forest behind. The owl and the cat are the same toy-like
 * Vuena pair, twice their Backstage size so they read beside the tree; the forest behind them is
 * the same in each scene.
 */
import { backstageId } from '@storystage/story-api';
import { allAlong, call, voiced, type ObjectSpec, type StarterSpec } from '../build.ts';

const OWL = backstageId('vuena/Flyer/owl');
const CAT = backstageId('vuena/Quadruped/cat');
// The key lies flat and is 15 cm long: stood up, bow at the top (tilt), and three times its size,
// it reads beside the owl and the cat, which are twice theirs.
const KEY = backstageId('sketchfab-history/Prop/brass-key');

/** The owl's tree, three and a half metres tall, and the forest behind it. */
const forest: readonly ObjectSpec[] = [
  {
    name: 'tree',
    model: backstageId('polypizza/Prop/tree'),
    class: 'Prop',
    at: [0, 0, 3],
    turn: 180,
    scale: 0.6,
  },
  { name: 'fir', model: backstageId('polypizza/Prop/fir-tree'), class: 'Prop', at: [-6, 0, 10] },
  {
    name: 'fir2',
    model: backstageId('polypizza/Prop/fir-tree'),
    class: 'Prop',
    at: [5, 0, 12],
    scale: 1.2,
  },
  {
    name: 'fir3',
    model: backstageId('polypizza/Prop/fir-tree'),
    class: 'Prop',
    at: [-1, 0, 15],
    scale: 0.9,
  },
  {
    name: 'oldtree',
    model: backstageId('kaykit-forest/Prop/bare-tree-2-a'),
    class: 'Prop',
    at: [4, 0, 6],
    turn: 40,
  },
  {
    name: 'log',
    model: backstageId('polyhaven/Prop/fallen-log'),
    class: 'Prop',
    at: [-3, 0, 5],
    turn: 20,
  },
  {
    name: 'rock',
    model: backstageId('polyhaven/Prop/mossy-rock'),
    class: 'Prop',
    at: [-4.5, 0, 7],
    scale: 0.6,
  },
  { name: 'bush', model: backstageId('poly-google/Prop/bush'), class: 'Prop', at: [3.5, 0, 5.5] },
];

/** In the tree, where the trunk forks. */
const BRANCH = [0.2, 1.4, 3] as const;

export const owlAndTheKey: StarterSpec = {
  id: 'owl-and-the-key',
  title: 'The Owl and the Key',
  ages: [6, 8],
  logline: 'An owl finds a key in a tree and must decide whether to give it to the cat.',
  synopsis:
    'An owl finds a shiny key in her tree. A cat comes by, looking for the key she has lost. The owl is a little scared of cats, but she flies down and gives the key back, and the cat says thank you.',
  arc: { template: 'threePart', parts: ['beginning', 'middle', 'end'] },
  pictureAt: 29.77,
  backdrop: { template: 'northwestForest', ground: 'forestFloor', fog: 0.15 },
  voices: { owl: 'animal', cat: 'small-animal' },
  scenes: [
    {
      name: 'find',
      heading: 'The tree, morning',
      // The birdsong of Granny's Visitor: nobody speaks for the first 7 seconds.
      background: [allAlong('freesound/Effect/woodland-by-day', 27.052, 0.35)],
      arcPart: 'beginning',
      objects: [
        ...forest,
        { name: 'owl', model: OWL, class: 'Flyer', at: [-2, 0, 2], turn: 180, scale: 2 },
        {
          name: 'key',
          model: KEY,
          class: 'Prop',
          at: [BRANCH[0], BRANCH[1] + 0.2, BRANCH[2] - 0.3],
          turn: 180,
          tilt: 90,
          scale: 3,
        },
      ],
      start: [
        call('camera', 'frameShot', ['wide', 'tree, owl'], {}, 'f1-1'),
        call('owl', 'spreadWings', [], { duration: 0.75 }, 'f1-1'),
        call('owl', 'moveTo', ['key'], { duration: 2.5 }, 'f1-1'),
        call('owl', 'foldWings', [], { duration: 0.75 }, 'f1-1'),
        // Out from under her, where she landed on it, so it can be seen.
        call('key', 'place', ['leftOf', 'owl'], { duration: 0.5 }, 'f1-1'),
        call('key', 'setVehicle', ['owl']),
        call('camera', 'frameShot', ['wide', 'owl, key'], {}, 'f1-2'),
        voiced('owl', 'A key! Whose key is this?', 'f1-2'),
      ],
      frames: [
        {
          name: 'f1-1',
          caption: 'The owl flies up into her tree.',
          shot: 'wide',
          seconds: 6,
          sketches: [
            // Where the frame ends: up in the tree, at its fork.
            { object: 'tree', x: 0.5, y: 0.5, scale: 2.7 },
            { object: 'owl', x: 0.5, y: 0.5 },
          ],
        },
        {
          name: 'f1-2',
          caption: 'She finds a key in the branches.',
          shot: 'wide',
          seconds: 4,
          sketches: [
            { object: 'owl', x: 0.42, y: 0.5, scale: 1.3 },
            // The key's sketch is drawn lying flat, long and thin: a third of standard size.
            { object: 'key', x: 0.62, y: 0.6, scale: 0.35 },
          ],
        },
      ],
      script: [
        { text: 'An owl flies up into her tree and finds a shiny key.' },
        { character: 'Owl', text: 'A key! Whose key is this?', frame: 'f1-2' },
      ],
    },
    {
      name: 'lost',
      heading: 'Under the tree, later',
      arcPart: 'middle',
      objects: [
        ...forest,
        { name: 'owl', model: OWL, class: 'Flyer', at: [...BRANCH], turn: 180, scale: 2 },
        { name: 'cat', model: CAT, class: 'Quadruped', at: [3.2, 0, 2], turn: -90, scale: 2 },
      ],
      start: [
        call('camera', 'frameShot', ['wide', 'tree, cat'], {}, 'f2-1'),
        call('cat', 'walkTo', ['tree'], {}, 'f2-1'),
        // Cuts, not moves, between the cat and the owl: a move would sweep across empty ground.
        call('camera', 'frameShot', ['medium', 'cat'], { duration: 0 }, 'f2-2'),
        voiced('cat', "I've lost my key! I can't get home.", 'f2-2'),
        call('owl', 'turnToFace', ['cat'], {}, 'f2-3'),
        call('camera', 'frameShot', ['medium', 'owl'], { duration: 0 }, 'f2-3'),
        call('owl', 'think', ['Cats scare me. Should I give it back?'], {}, 'f2-3'),
      ],
      frames: [
        {
          name: 'f2-1',
          caption: 'A cat comes looking for her key.',
          shot: 'wide',
          seconds: 7,
          sketches: [
            { object: 'cat', x: 0.2, y: 0.8, facing: 'side', flipped: true },
            { object: 'tree', x: 0.55, y: 0.55, scale: 1.6 },
          ],
        },
        {
          name: 'f2-2',
          caption: 'She has lost her key.',
          shot: 'medium',
          seconds: 4,
          sketches: [{ object: 'cat', x: 0.5, y: 0.6, scale: 1.8, facing: 'front' }],
        },
        {
          name: 'f2-3',
          caption: 'The owl has to choose.',
          shot: 'medium',
          seconds: 5,
          sketches: [{ object: 'owl', x: 0.5, y: 0.55, scale: 1.8 }],
        },
      ],
      script: [
        { text: 'A cat comes along, looking everywhere.' },
        { character: 'Cat', text: "I've lost my key! I can't get home.", frame: 'f2-2' },
        { text: 'The owl thinks: “Cats scare me. Should I give it back?”', frame: 'f2-3' },
      ],
    },
    {
      name: 'give',
      heading: 'Under the tree',
      arcPart: 'end',
      objects: [
        ...forest,
        { name: 'owl', model: OWL, class: 'Flyer', at: [...BRANCH], turn: 180, scale: 2 },
        {
          name: 'key',
          model: KEY,
          class: 'Prop',
          at: [BRANCH[0], BRANCH[1] + 0.3, BRANCH[2] - 0.45],
          // Face on once she has turned to face the cat.
          turn: 90,
          tilt: 90,
          scale: 3,
        },
        { name: 'cat', model: CAT, class: 'Quadruped', at: [1.8, 0, 2], turn: 180, scale: 2 },
      ],
      start: [
        call('key', 'setVehicle', ['owl']),
        call('owl', 'spreadWings', [], { duration: 0.5 }, 'f3-1'),
        call('owl', 'moveToward', ['cat', 1.5], { duration: 2 }, 'f3-1'),
        call('owl', 'move', ['down', 0.45], { duration: 0.5 }),
        call('owl', 'foldWings', [], { duration: 0.5 }),
        call('owl', 'turnToFace', ['cat']),
        call('cat', 'turnToFace', ['owl']),
        call('camera', 'frameShot', ['medium', 'owl, cat'], {}, 'f3-1'),
        voiced('owl', 'Is this your key?', 'f3-1', 2.5),
        voiced('cat', "That's my key! Thank you, Owl.", 'f3-2'),
        voiced('owl', "You're welcome!", 'f3-2'),
        call('this', 'fadeToBlack'),
      ],
      frames: [
        {
          name: 'f3-1',
          caption: 'The owl flies down to the cat.',
          shot: 'medium',
          seconds: 9,
          sketches: [
            { object: 'cat', x: 0.3, y: 0.7, facing: 'side', flipped: true },
            { object: 'owl', x: 0.65, y: 0.5, facing: 'side' },
          ],
        },
        {
          name: 'f3-2',
          caption: 'The cat says thank you.',
          shot: 'medium',
          seconds: 5,
          sketches: [
            { object: 'cat', x: 0.32, y: 0.7, facing: 'side', flipped: true },
            { object: 'owl', x: 0.65, y: 0.55, facing: 'side' },
          ],
        },
      ],
      script: [
        { text: 'The owl is brave. She flies down with the key.' },
        { character: 'Owl', text: 'Is this your key?', frame: 'f3-1' },
        { character: 'Cat', text: "That's my key! Thank you, Owl.", frame: 'f3-2' },
        { character: 'Owl', text: "You're welcome!", frame: 'f3-2' },
      ],
    },
  ],
};
