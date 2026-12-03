/**
 * Under the Waves (ages 7 to 11). A narwhal guides a lost little shark home to a kelp forest,
 * with directions from a whale. Blocks: say, turn to face, move toward, move, turn, count up to,
 * do together, fade to black, and close-ups, two-shots, follow and medium shots. Learning:
 * habitats (a narwhal is an Arctic animal and heads home north at the end; kelp grows in cool
 * coastal water); repetition.
 *
 * Staging: as the Owl's (tools/starters/README.md), on the sea floor, with the swimmers a metre
 * or so above it. The cast are Backstage's own sizes.
 */
import { backstageId } from '@storystage/story-api';
import { call, count, together, type ObjectSpec, type StarterSpec } from '../build.ts';

const NARWHAL = backstageId('sketchfab/Swimmer/narwhal');
const SHARK = backstageId('sketchfab/Swimmer/shark');
const WHALE = backstageId('sketchfab/Swimmer/humpback-whale');
// S4's kelp and starfish (poly-google/Prop/kelp, sketchfab/Swimmer/happy-starfish) are on their
// way to Backstage (0081); until they're pinned, stand-ins of their size.
const KELP = { standIn: 'kelp', size: { x: 0.8, y: 2.5, z: 0.8 } };
const STARFISH = { standIn: 'starfish', size: { x: 0.35, y: 0.4, z: 0.12 } };
const rock = (letter: string) => backstageId(`kaykit-forest/Prop/rock-3-${letter}`);

/** Rocks on the sea floor, behind and beside where the swimmers are. */
const rocks: readonly ObjectSpec[] = [
  { name: 'rock', model: rock('g'), class: 'Prop', at: [-3.5, 0, 7], turn: 30 },
  { name: 'rock2', model: rock('h'), class: 'Prop', at: [4, 0, 9], turn: 200 },
  { name: 'rock3', model: rock('e'), class: 'Prop', at: [0.5, 0, 12], turn: 120 },
];

export const underTheWaves: StarterSpec = {
  id: 'under-the-waves',
  title: 'Under the Waves',
  ages: [7, 11],
  logline: 'A narwhal guides a lost shark home through a kelp forest.',
  synopsis:
    'A little shark is lost, far from its kelp forest. A narwhal, a long way from its own icy home, offers to help. They swim past the rocks, and a whale tells them the way. The shark is home at last, and the narwhal heads north, back to the Arctic.',
  arc: { template: 'threePart', parts: ['beginning', 'middle', 'end'] },
  pictureAt: 12.5,
  backdrop: { template: 'seaFloor', ground: 'oceanFloor', fog: 0.15 },
  scenes: [
    {
      name: 'lost',
      heading: 'The open sea',
      arcPart: 'beginning',
      objects: [
        ...rocks,
        { name: 'shark', model: SHARK, class: 'Swimmer', at: [1, 1, 3], turn: 180 },
        { name: 'narwhal', model: NARWHAL, class: 'Swimmer', at: [-6, 1.2, 5], turn: 270 },
      ],
      start: [
        call('camera', 'frameShot', ['closeUp', 'shark'], {}, 'f1-1'),
        call('shark', 'say', ['Where is my kelp forest?'], {}, 'f1-1'),
        call('narwhal', 'turnToFace', ['shark'], {}, 'f1-2'),
        call('narwhal', 'moveToward', ['shark', 5], { duration: 3 }, 'f1-2'),
        call('shark', 'turnToFace', ['narwhal'], {}, 'f1-2'),
        call('camera', 'frameShot', ['twoShot', 'narwhal, shark'], {}, 'f1-2'),
        call('narwhal', 'say', ["I'm a long way from my icy home too."], {}, 'f1-2'),
        call('narwhal', 'say', ['Follow me!'], {}, 'f1-2'),
      ],
      frames: [
        {
          name: 'f1-1',
          caption: 'A little shark was lost.',
          shot: 'closeUp',
          seconds: 3,
          sketches: [{ object: 'shark', x: 0.5, y: 0.5, scale: 2, facing: 'front' }],
        },
        {
          name: 'f1-2',
          caption: 'A narwhal swam by.',
          shot: 'twoShot',
          seconds: 6,
          sketches: [
            { object: 'shark', x: 0.3, y: 0.55, scale: 1.4, facing: 'side', flipped: true },
            { object: 'narwhal', x: 0.65, y: 0.5, scale: 1.6, facing: 'side' },
          ],
        },
      ],
      script: [
        { text: 'A little shark is lost in the open sea.' },
        { character: 'Shark', text: 'Where is my kelp forest?', frame: 'f1-1' },
        { text: 'A narwhal swims by.' },
        { character: 'Narwhal', text: "I'm a long way from my icy home too.", frame: 'f1-2' },
        { character: 'Narwhal', text: 'Follow me!', frame: 'f1-2' },
      ],
    },
    {
      name: 'journey',
      heading: 'Past the rocks',
      arcPart: 'middle',
      objects: [
        ...rocks,
        { name: 'narwhal', model: NARWHAL, class: 'Swimmer', at: [-0.7, 1.3, 2.5] },
        { name: 'shark', model: SHARK, class: 'Swimmer', at: [0.7, 1, 0.5] },
        { name: 'whale', model: WHALE, class: 'Swimmer', at: [0, 1.6, 15], turn: 180 },
      ],
      start: [
        call('camera', 'frameShot', ['follow', 'shark'], {}, 'f2-1'),
        count(
          3,
          together(
            call('narwhal', 'move', ['forward', 2], { duration: 1.5 }),
            call('shark', 'move', ['forward', 2], { duration: 1.5 }),
          ),
        ),
        call('camera', 'frameShot', ['medium', 'whale'], {}, 'f2-2'),
        call('whale', 'say', ['Hello, little ones!'], {}, 'f2-2'),
        call('whale', 'say', ['Kelp forest? Over there, by the starfish.'], {}, 'f2-2'),
      ],
      frames: [
        {
          name: 'f2-1',
          caption: 'They swam past the rocks.',
          shot: 'follow',
          seconds: 5,
          sketches: [
            { object: 'shark', x: 0.45, y: 0.65, scale: 1.4, facing: 'back' },
            { object: 'narwhal', x: 0.62, y: 0.5, scale: 1.1, facing: 'back' },
          ],
        },
        {
          name: 'f2-2',
          caption: 'A whale sang hello.',
          shot: 'medium',
          seconds: 4,
          sketches: [{ object: 'whale', x: 0.5, y: 0.5, scale: 1.8, facing: 'front' }],
        },
      ],
      script: [
        { text: 'The narwhal leads the shark past the rocks.' },
        { character: 'Whale', text: 'Hello, little ones!', frame: 'f2-2' },
        { character: 'Whale', text: 'Kelp forest? Over there, by the starfish.', frame: 'f2-2' },
      ],
    },
    {
      name: 'home',
      heading: 'The kelp forest',
      arcPart: 'end',
      objects: [
        { name: 'kelp', model: KELP, class: 'Prop', at: [0, 0, 6], turn: 180 },
        { name: 'kelp2', model: KELP, class: 'Prop', at: [-1.8, 0, 7], turn: 180, scale: 1.2 },
        { name: 'kelp3', model: KELP, class: 'Prop', at: [1.9, 0, 7.5], turn: 180, scale: 0.9 },
        { name: 'kelp4', model: KELP, class: 'Prop', at: [-0.6, 0, 9], turn: 180, scale: 1.3 },
        { name: 'starfish', model: STARFISH, class: 'Swimmer', at: [0.9, 0, 4.6], turn: 180 },
        { name: 'shark', model: SHARK, class: 'Swimmer', at: [-2.5, 1, 2.5], turn: 120 },
        { name: 'narwhal', model: NARWHAL, class: 'Swimmer', at: [-1.8, 1.3, 1.4], turn: 160 },
      ],
      start: [
        call('shark', 'turnToFace', ['kelp'], {}, 'f3-1'),
        call('shark', 'moveToward', ['kelp', 2], { duration: 2 }, 'f3-1'),
        call('camera', 'frameShot', ['twoShot', 'starfish, shark'], {}, 'f3-1'),
        call('starfish', 'say', ['Welcome home, little shark!'], {}, 'f3-1'),
        call('shark', 'turnToFace', ['narwhal'], {}, 'f3-1'),
        call('shark', 'say', ['Thank you! Kelp is my home.'], {}, 'f3-1'),
        call('camera', 'frameShot', ['medium', 'narwhal'], {}, 'f3-2'),
        call('narwhal', 'say', ['Back to the Arctic ice!'], {}, 'f3-2'),
        call('narwhal', 'turn', ['left', 0.5], { duration: 1 }, 'f3-2'),
        call('narwhal', 'move', ['forward', 5], { duration: 3 }, 'f3-2'),
        call('this', 'fadeToBlack'),
      ],
      frames: [
        {
          name: 'f3-1',
          caption: 'Home at last!',
          shot: 'twoShot',
          seconds: 7,
          sketches: [
            { object: 'starfish', x: 0.35, y: 0.7, scale: 1.4, facing: 'front' },
            { object: 'shark', x: 0.65, y: 0.5, scale: 1.4, facing: 'front' },
          ],
        },
        {
          name: 'f3-2',
          caption: 'The narwhal headed north.',
          shot: 'medium',
          seconds: 5,
          sketches: [{ object: 'narwhal', x: 0.5, y: 0.5, scale: 1.4, facing: 'back' }],
        },
      ],
      script: [
        { text: 'The shark is home at last, among the kelp.' },
        { character: 'Starfish', text: 'Welcome home, little shark!', frame: 'f3-1' },
        { character: 'Shark', text: 'Thank you! Kelp is my home.', frame: 'f3-1' },
        { character: 'Narwhal', text: 'Back to the Arctic ice!', frame: 'f3-2' },
        { text: 'The narwhal swims away north, to its home in the Arctic.' },
      ],
    },
  ],
};
