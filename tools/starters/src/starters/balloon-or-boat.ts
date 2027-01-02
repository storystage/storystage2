/**
 * The Balloon or the Boat? (ages 6 to 9). Rabbit must cross the sea to a birthday party, and the
 * viewer clicks the balloon or the boat to choose the way: the interactive starter, a
 * choose-your-path story. Blocks: when … is clicked, when an arrow key is pressed, go to scene, set
 * vehicle, speak line, move, spread wings, do together, fade to black, and medium, wide, follow and
 * two-shots. Learning: branching stories; the same ending reached two ways.
 *
 * The paths: the beach waits for its viewer. The balloon (or the left arrow key) goes to the sky,
 * which ends by going to the party, past the sea. The boat (or the right arrow key) goes to the
 * sea, and the party is next. An exported film has nobody to click, so it plays the beach, the sky
 * and the party, and never shows the sea.
 *
 * Staging: as the Owl's (tools/starters/README.md); +x is the camera's left. On the beach the
 * balloon and the boat are big, well apart, and have nothing in front of them, so a small finger on
 * a tablet can't miss; the sea and the island show behind them, so it's plain why Rabbit needs
 * them. In the sky and on the sea the cast travel away from the camera (no turn),
 * towards the island.
 */
import { backstageId } from '@storystage/story-api';
import {
  call,
  together,
  voiced,
  type Code,
  type ListenerSpec,
  type ObjectSpec,
  type StarterSpec,
} from '../build.ts';

const RABBIT = backstageId('sketchfab/Quadruped/rabbit');
const HEDGEHOG = backstageId('poly-google/Quadruped/hedgehog');
const SEAGULL = backstageId('gobkit/Flyer/seagull');
const WHALE = backstageId('gobkit/Swimmer/whale');
const BALLOON = backstageId('poly-google/Transport/hot-air-balloon');
const BOAT = backstageId('poly-google/Transport/sailing-boat');
const ISLAND = backstageId('poly-google/Prop/palm-island');
const PALM = backstageId('polypizza/Prop/palm-tree');
const rock = (letter: string) => backstageId(`kaykit-forest/Prop/rock-3-${letter}`);

/** A wide beach laid on the sea, its far edge the shore, just behind the cast. */
const sand: ObjectSpec = {
  name: 'sand',
  model: backstageId('alice/Prop/terrain-flat-beach'),
  class: 'Prop',
  at: [0, 0.03, -8],
  scale: 4.4,
};

/** The island, across the sea. */
const island: ObjectSpec = {
  name: 'island',
  model: ISLAND,
  class: 'Prop',
  at: [0, 0, 60],
  turn: 180,
};

/** Rabbit's answer to the viewer's choice, then the scene it leads to. */
const chosen = (words: string, scene: string, seconds?: number): readonly Code[] => [
  voiced('rabbit', words, undefined, seconds),
  call('this', 'goToScene', [scene]),
];
const byBalloon = chosen("The balloon! Let's fly!", 'sky', 2.5);
const byBoat = chosen('The boat! All aboard!', 'sea');

const clicked = (object: string, body: readonly Code[]): ListenerSpec => ({
  event: 'clickOnObject',
  details: { setOfVisuals: object },
  body,
});
const pressed = (key: string, body: readonly Code[]): ListenerSpec => ({
  event: 'arrowKeyPress',
  details: { keys: key, heldKeyPolicy: 'fireOnceOnPress' },
  body,
});

export const balloonOrBoat: StarterSpec = {
  id: 'balloon-or-boat',
  title: 'The Balloon or the Boat?',
  ages: [6, 9],
  logline:
    'Rabbit must cross the sea to a birthday party, by balloon or by boat. The viewer chooses.',
  synopsis:
    "It's Hedgehog's birthday, and the party is on an island. Rabbit can fly there in the balloon or sail there in the boat, and the viewer clicks to choose. In the sky, a seagull shows Rabbit the way. At sea, a whale does. Both ways lead to the party, so play it again and choose the other one.",
  arc: { template: 'threePart', parts: ['beginning', 'middle', 'end'] },
  filmKind: 'interactive',
  pictureAt: 17,
  backdrop: { template: 'northwestIsland', ground: 'islandOcean', fog: 0.12 },
  voices: { rabbit: 'small-animal', seagull: 'animal', whale: 'big-animal', hedgehog: 'boy' },
  scenes: [
    {
      name: 'beach',
      heading: 'The beach, morning',
      arcPart: 'beginning',
      objects: [
        sand,
        { ...island, at: [0, 0, 75] },
        {
          name: 'balloon',
          model: BALLOON,
          class: 'Transport',
          at: [3.3, 0, 7],
          turn: 180,
          scale: 0.45,
        },
        { name: 'boat', model: BOAT, class: 'Transport', at: [-3.3, 0, 7], turn: 130, scale: 0.65 },
        {
          name: 'rabbit',
          model: RABBIT,
          class: 'Quadruped',
          at: [0, 0.665, 6.5],
          turn: 180,
          scale: 1.7,
        },
        // Tilted and part-buried so its flat top is level under Rabbit's paws.
        {
          name: 'stone',
          model: rock('j'),
          class: 'Prop',
          at: [0.15, -0.28, 6.35],
          turn: 320,
          tilt: 18,
          scale: 0.55,
        },
        { name: 'palm', model: PALM, class: 'Prop', at: [7.5, 0, 9.5], turn: 180, scale: 0.8 },
        { name: 'palm2', model: PALM, class: 'Prop', at: [-7.5, 0, 10], turn: 60, scale: 0.9 },
        {
          name: 'ball',
          model: backstageId('polypizza/Prop/beach-ball'),
          class: 'Prop',
          at: [-0.9, 0, 9],
        },
      ],
      start: [
        call('camera', 'frameShot', ['medium', 'rabbit'], {}, 'f1-1'),
        voiced('rabbit', "It's Hedgehog's birthday today!", 'f1-1', 2.5),
        call('camera', 'frameShot', ['twoShot', 'balloon, boat'], {}, 'f1-2'),
        voiced('rabbit', 'The party is on the island.', 'f1-2'),
        voiced('rabbit', 'Shall I take the balloon or the boat?', 'f1-2'),
      ],
      listeners: [
        clicked('balloon', byBalloon),
        clicked('boat', byBoat),
        pressed('left', byBalloon),
        pressed('right', byBoat),
      ],
      frames: [
        {
          name: 'f1-1',
          caption: 'Rabbit is off to a birthday party.',
          shot: 'medium',
          seconds: 4,
          sketches: [{ object: 'rabbit', x: 0.5, y: 0.55, scale: 1.8 }],
        },
        {
          name: 'f1-2',
          caption: 'The balloon or the boat? The viewer chooses.',
          shot: 'twoShot',
          seconds: 12,
          sketches: [
            { object: 'island', x: 0.49, y: 0.32, scale: 0.7 },
            { object: 'balloon', x: 0.25, y: 0.48, scale: 1.7 },
            { object: 'boat', x: 0.74, y: 0.52, scale: 1.6, facing: 'threeQuarter' },
            { object: 'rabbit', x: 0.49, y: 0.72, scale: 0.6 },
          ],
        },
      ],
      script: [
        { text: 'Rabbit stands on the beach. A balloon and a boat are waiting.' },
        { character: 'Rabbit', text: "It's Hedgehog's birthday today!", frame: 'f1-1' },
        { character: 'Rabbit', text: 'The party is on the island.', frame: 'f1-2' },
        { character: 'Rabbit', text: 'Shall I take the balloon or the boat?', frame: 'f1-2' },
      ],
    },
    {
      name: 'sky',
      heading: 'In the sky',
      arcPart: 'middle',
      objects: [
        island,
        { name: 'balloon', model: BALLOON, class: 'Transport', at: [0, 1, 4], scale: 0.45 },
        // Reared up in the middle of the basket, back paws on its floor, to look over its side. Flat on
        // the floor, a rabbit this size is longer than the basket is wide.
        {
          name: 'rabbit',
          model: RABBIT,
          class: 'Quadruped',
          at: [-0.05, 1.38, 4.08],
          tilt: -35,
          scale: 1.7,
        },
        {
          name: 'seagull',
          model: SEAGULL,
          class: 'Flyer',
          at: [1.5, 3.6, 9.3],
          turn: 15,
          scale: 2,
        },
      ],
      start: [
        call('camera', 'frameShot', ['follow', 'balloon'], { duration: 0 }, 'f2-1'),
        call('rabbit', 'setVehicle', ['balloon'], {}, 'f2-1'),
        call('seagull', 'spreadWings', [], { duration: 0 }, 'f2-1'),
        together(
          call('balloon', 'move', ['up', 2], { duration: 4 }, 'f2-1'),
          call('balloon', 'move', ['forward', 5], { duration: 4 }, 'f2-1'),
          voiced('rabbit', 'Up, up and away!', 'f2-1'),
        ),
        call('camera', 'frameShot', ['twoShot', 'seagull, rabbit'], { duration: 0 }, 'f2-2'),
        voiced('seagull', 'Hello! The island is this way.', 'f2-2'),
        voiced('rabbit', 'Thank you, Seagull!', 'f2-2'),
        call('this', 'goToScene', ['party'], {}, 'f2-2'),
      ],
      frames: [
        {
          name: 'f2-1',
          caption: 'The balloon floats up over the sea.',
          shot: 'follow',
          seconds: 4,
          sketches: [
            { object: 'island', x: 0.42, y: 0.25, scale: 1.4 },
            { object: 'balloon', x: 0.5, y: 0.6, scale: 1.5, facing: 'back' },
          ],
        },
        {
          name: 'f2-2',
          caption: 'A seagull shows Rabbit the way.',
          shot: 'twoShot',
          seconds: 5,
          sketches: [
            { object: 'balloon', x: 0.28, y: 0.42, scale: 1.9 },
            { object: 'seagull', x: 0.66, y: 0.5, scale: 1.1 },
          ],
        },
      ],
      script: [
        { text: 'Rabbit floats over the sea in the balloon.' },
        { character: 'Rabbit', text: 'Up, up and away!', frame: 'f2-1' },
        { character: 'Seagull', text: 'Hello! The island is this way.', frame: 'f2-2' },
        { character: 'Rabbit', text: 'Thank you, Seagull!', frame: 'f2-2' },
      ],
    },
    {
      name: 'sea',
      heading: 'On the sea',
      arcPart: 'middle',
      objects: [
        island,
        { name: 'boat', model: BOAT, class: 'Transport', at: [0, -0.2, 4], scale: 0.65 },
        { name: 'rabbit', model: RABBIT, class: 'Quadruped', at: [0.3, 0.305, 4.885], scale: 1.7 },
        { name: 'whale', model: WHALE, class: 'Swimmer', at: [3, -9, 10.2], turn: -65, scale: 1.5 },
      ],
      start: [
        call('camera', 'frameShot', ['follow', 'boat'], { duration: 0 }, 'f3-1'),
        call('rabbit', 'setVehicle', ['boat'], {}, 'f3-1'),
        together(
          call('boat', 'move', ['forward', 5], { duration: 4 }, 'f3-1'),
          voiced('rabbit', 'What a lovely breeze!', 'f3-1'),
        ),
        call('whale', 'move', ['up', 8.6], { duration: 1.5 }, 'f3-2'),
        call('camera', 'frameShot', ['twoShot', 'whale, rabbit'], { duration: 0 }, 'f3-2'),
        voiced('whale', 'Hello! Follow me to the island.', 'f3-2'),
        voiced('rabbit', "Whale, you're the best!", 'f3-2'),
      ],
      frames: [
        {
          name: 'f3-1',
          caption: 'The boat sails over the waves.',
          shot: 'follow',
          seconds: 4,
          sketches: [
            { object: 'island', x: 0.42, y: 0.25, scale: 1.4 },
            { object: 'boat', x: 0.5, y: 0.65, scale: 1.5, facing: 'back' },
          ],
        },
        {
          name: 'f3-2',
          caption: 'A whale shows Rabbit the way.',
          shot: 'twoShot',
          seconds: 7,
          sketches: [
            { object: 'boat', x: 0.2, y: 0.45, scale: 1.5, facing: 'threeQuarter' },
            { object: 'whale', x: 0.6, y: 0.6, scale: 1.5, facing: 'side' },
          ],
        },
      ],
      script: [
        { text: 'Rabbit sails over the sea in the boat.' },
        { character: 'Rabbit', text: 'What a lovely breeze!', frame: 'f3-1' },
        { character: 'Whale', text: 'Hello! Follow me to the island.', frame: 'f3-2' },
        { character: 'Rabbit', text: "Whale, you're the best!", frame: 'f3-2' },
      ],
    },
    {
      name: 'party',
      heading: 'The island',
      arcPart: 'end',
      objects: [
        sand,
        {
          name: 'table',
          model: backstageId('polypizza/Prop/picnic-table'),
          class: 'Prop',
          at: [0, 0, 6.5],
          turn: 180,
        },
        {
          name: 'cake',
          model: backstageId('polypizza/Prop/birthday-cake'),
          class: 'Prop',
          at: [0, 0.75, 6.5],
          turn: 180,
          scale: 1.8,
        },
        {
          name: 'hedgehog',
          model: HEDGEHOG,
          class: 'Quadruped',
          at: [1.25, 0, 6.3],
          turn: 240,
          scale: 4,
        },
        {
          name: 'rabbit',
          model: RABBIT,
          class: 'Quadruped',
          at: [-1.3, 0, 6.3],
          turn: 160,
          scale: 1.7,
        },
        { name: 'palm', model: PALM, class: 'Prop', at: [3.5, 0, 10], turn: 180, scale: 0.7 },
        { name: 'palm2', model: PALM, class: 'Prop', at: [-4.5, 0, 10.5], turn: 60, scale: 0.8 },
        { name: 'rocks', model: rock('a'), class: 'Prop', at: [-8, 0, 10], scale: 2.5 },
      ],
      start: [
        call('camera', 'frameShot', ['wide', 'hedgehog, table, cake'], { duration: 0 }, 'f4-1'),
        voiced('hedgehog', 'Rabbit! You came!', 'f4-1'),
        call('rabbit', 'turnToFace', ['hedgehog'], {}, 'f4-2'),
        call('camera', 'frameShot', ['twoShot', 'hedgehog, rabbit'], { duration: 0 }, 'f4-2'),
        voiced('rabbit', 'Happy birthday, Hedgehog!', 'f4-2'),
        voiced('rabbit', "Next time, I'll go the other way!", 'f4-2'),
        call('this', 'fadeToBlack', [], {}, 'f4-2'),
      ],
      frames: [
        {
          name: 'f4-1',
          caption: "Hedgehog's party!",
          shot: 'wide',
          seconds: 2,
          sketches: [
            { object: 'table', x: 0.52, y: 0.62, scale: 1.2 },
            { object: 'cake', x: 0.52, y: 0.36, scale: 0.7 },
            { object: 'hedgehog', x: 0.24, y: 0.64, scale: 0.9, facing: 'side', flipped: true },
            { object: 'rabbit', x: 0.82, y: 0.6, scale: 1 },
          ],
        },
        {
          name: 'f4-2',
          caption: 'Happy birthday, Hedgehog!',
          shot: 'twoShot',
          seconds: 7,
          sketches: [
            { object: 'hedgehog', x: 0.24, y: 0.6, scale: 1.3, facing: 'side', flipped: true },
            { object: 'rabbit', x: 0.74, y: 0.55, scale: 1.4, facing: 'side' },
          ],
        },
      ],
      script: [
        { text: 'Hedgehog is waiting by the birthday cake.' },
        { character: 'Hedgehog', text: 'Rabbit! You came!', frame: 'f4-1' },
        { character: 'Rabbit', text: 'Happy birthday, Hedgehog!', frame: 'f4-2' },
        { character: 'Rabbit', text: "Next time, I'll go the other way!", frame: 'f4-2' },
      ],
    },
  ],
};
