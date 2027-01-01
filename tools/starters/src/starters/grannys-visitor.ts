/**
 * Granny's Visitor (ages 7 to 10). Red Riding Hood retold, with an ending the class writes.
 * Blocks: walk to, wait, turn to face, run to, speak line, if … else on a scene variable (a choice
 * of two endings), medium and wide shots, fade to black. Learning: traditional tales; selection.
 *
 * The two endings are one "if … else" in the last scene, on its scene variable `sorry`: true, the
 * wolf says sorry and stays for tea; false, Granny chases him off. A learner changes it to see the
 * other ending, then writes a third. (A "go to" scene would carry on into the next scene in the
 * film, so both endings live in the one scene.)
 *
 * Staging: as the Owl's (tools/starters/README.md). The cast are Backstage's own sizes. The wolf
 * walks and runs on his own legs, in a straight line clear of everything, and comes in a little
 * nearer the back than Red, so the shot of the two stays on the camera's side.
 */
import { backstageId } from '@storystage/story-api';
import {
  allAlong,
  call,
  variable,
  voiced,
  when,
  type ObjectSpec,
  type StarterSpec,
} from '../build.ts';

const RED = backstageId('sketchfab/Biped/red-riding-hood');
const GRANNY = backstageId('sketchfab/Biped/grandmother');
const WOLF = backstageId('sketchfab/Quadruped/wolf');
const fir = backstageId('polypizza/Prop/fir-tree');

/** The forest along the path. */
const woods: readonly ObjectSpec[] = [
  { name: 'fir', model: fir, class: 'Prop', at: [-3, 0, 4.5], scale: 0.7 },
  { name: 'fir2', model: fir, class: 'Prop', at: [4, 0, 8] },
  { name: 'fir3', model: fir, class: 'Prop', at: [-7, 0, 10], scale: 1.1 },
  { name: 'fir4', model: fir, class: 'Prop', at: [1, 0, 13], scale: 0.9 },
  // Out of the picture, straight ahead of the wolf when he runs off.
  { name: 'fir5', model: fir, class: 'Prop', at: [-7.5, 0, 3] },
  {
    name: 'oak',
    model: backstageId('polypizza/Prop/tree'),
    class: 'Prop',
    at: [6, 0, 5],
    turn: 180,
    scale: 0.6,
  },
  { name: 'bush', model: backstageId('poly-google/Prop/bush'), class: 'Prop', at: [-1.5, 0, 5] },
  { name: 'stone', model: backstageId('polyhaven/Prop/flat-stone'), class: 'Prop', at: [0, 0, 2] },
];

/** Granny's cottage and garden. */
const garden: readonly ObjectSpec[] = [
  {
    name: 'cottage',
    model: backstageId('polypizza/Prop/house'),
    class: 'Prop',
    at: [0, 0, 7],
    turn: 180,
    scale: 0.6,
  },
  {
    name: 'fence',
    model: backstageId('polypizza/Prop/picket-fence'),
    class: 'Prop',
    at: [-3, 0, 4.5],
    turn: 180,
  },
  {
    name: 'roses',
    model: backstageId('poly-google/Prop/rose-bush'),
    class: 'Prop',
    at: [2.5, 0, 5],
    turn: 180,
  },
  { name: 'fir', model: fir, class: 'Prop', at: [6, 0, 10] },
  { name: 'fir2', model: fir, class: 'Prop', at: [-7, 0, 12], scale: 1.1 },
  // Out of the picture, straight ahead of the wolf when Granny chases him off.
  { name: 'fir3', model: fir, class: 'Prop', at: [-11, 0, 3.5] },
  {
    name: 'stone',
    model: backstageId('polyhaven/Prop/flat-stone'),
    class: 'Prop',
    at: [1.6, 0, 3],
  },
];

export const grannysVisitor: StarterSpec = {
  id: 'grannys-visitor',
  title: "Granny's Visitor",
  ages: [7, 10],
  logline: 'Red Riding Hood retold, with an ending the class writes.',
  synopsis:
    "Red Riding Hood meets a wolf on her way to Granny's cottage. The wolf runs ahead and pretends to be her, but Granny isn't fooled. What happens next is up to you: the wolf says sorry and stays for tea, or Granny chases him away.",
  arc: { template: 'threePart', parts: ['beginning', 'middle', 'end'] },
  pictureAt: 48.6,
  voices: { red: 'girl', granny: 'woman', wolf: 'big-animal' },
  backdrop: { template: 'northwestForest', ground: 'forestFloor', fog: 0.15 },
  scenes: [
    {
      name: 'path',
      heading: 'The forest path',
      arcPart: 'beginning',
      // Birdsong from the start, before anyone speaks (the owner, 1 Jan 2027).
      background: [allAlong('freesound/Effect/woodland-by-day', 27.052, 0.35)],
      objects: [
        ...woods,
        { name: 'red', model: RED, class: 'Biped', at: [3, 0, 2], turn: 180 },
        { name: 'wolf', model: WOLF, class: 'Quadruped', at: [-2.9, 0, 2.4], turn: 90 },
      ],
      start: [
        call('camera', 'frameShot', ['wide', 'red, stone'], {}, 'f1-1'),
        call('red', 'walkTo', ['stone'], {}, 'f1-1'),
        call('wolf', 'walkTo', ['stone'], {}, 'f1-2'),
        call('red', 'turnToFace', ['wolf'], {}, 'f1-2'),
        call('camera', 'frameShot', ['twoShot', 'red, wolf'], {}, 'f1-2'),
        voiced('wolf', 'Where are you going, little one?', 'f1-2'),
        voiced('red', 'To see my Granny. She lives in the cottage.', 'f1-2'),
        voiced('wolf', 'Then I know a short cut!', 'f1-3'),
        call('wolf', 'turnToFace', ['fir5'], {}, 'f1-3'),
        call('wolf', 'runTo', ['fir5'], {}, 'f1-3'),
      ],
      frames: [
        {
          name: 'f1-1',
          caption: 'Red Riding Hood walks through the woods.',
          shot: 'wide',
          seconds: 4,
          sketches: [{ object: 'red', x: 0.5, y: 0.7, facing: 'side', flipped: true }],
        },
        {
          name: 'f1-2',
          caption: 'A wolf stops her.',
          shot: 'twoShot',
          seconds: 12,
          sketches: [
            { object: 'red', x: 0.3, y: 0.6, facing: 'side', flipped: true },
            { object: 'wolf', x: 0.7, y: 0.7, facing: 'side' },
          ],
        },
        {
          name: 'f1-3',
          caption: 'The wolf runs ahead.',
          shot: 'medium',
          seconds: 7,
          sketches: [{ object: 'red', x: 0.3, y: 0.6, facing: 'side', flipped: true }],
        },
      ],
      script: [
        { text: 'Red Riding Hood walks through the woods to visit her Granny.' },
        { character: 'Wolf', text: 'Where are you going, little one?', frame: 'f1-2' },
        {
          character: 'Red Riding Hood',
          by: 'red',
          text: 'To see my Granny. She lives in the cottage.',
          frame: 'f1-2',
        },
        { character: 'Wolf', text: 'Then I know a short cut!', frame: 'f1-3' },
      ],
    },
    {
      name: 'door',
      heading: "Granny's cottage",
      arcPart: 'middle',
      objects: [
        ...garden,
        { name: 'granny', model: GRANNY, class: 'Biped', at: [0, 0, 4], turn: 180 },
        { name: 'wolf', model: WOLF, class: 'Quadruped', at: [-4.6, 0, 3.3], turn: 90 },
        { name: 'red', model: RED, class: 'Biped', at: [6, 0, 2], turn: 180 },
      ],
      start: [
        call('wolf', 'walkTo', ['granny'], {}, 'f2-1'),
        call('granny', 'turnToFace', ['wolf'], {}, 'f2-1'),
        call('camera', 'frameShot', ['twoShot', 'wolf, granny'], {}, 'f2-1'),
        voiced('wolf', "Hello, Granny! It's me, Red Riding Hood!", 'f2-1', 4),
        call('granny', 'delay', [1], {}, 'f2-1'),
        voiced('granny', 'Hmm. What big ears you have, for a little girl.', 'f2-1'),
        call('camera', 'frameShot', ['wide', 'granny, wolf'], {}, 'f2-2'),
        call('red', 'walkTo', ['stone'], {}, 'f2-2'),
        call('red', 'turnToFace', ['granny'], {}, 'f2-2'),
        voiced('red', "Granny! That's not me. It's the wolf!", 'f2-2'),
      ],
      frames: [
        {
          name: 'f2-1',
          caption: 'The wolf pretends to be Red Riding Hood.',
          shot: 'twoShot',
          seconds: 16,
          sketches: [
            { object: 'granny', x: 0.3, y: 0.55, facing: 'side', flipped: true },
            { object: 'wolf', x: 0.7, y: 0.7, facing: 'side' },
          ],
        },
        {
          name: 'f2-2',
          caption: 'The real Red Riding Hood arrives.',
          shot: 'wide',
          seconds: 11,
          sketches: [
            { object: 'red', x: 0.25, y: 0.6, facing: 'side', flipped: true },
            { object: 'granny', x: 0.5, y: 0.55, facing: 'side', flipped: true },
            { object: 'wolf', x: 0.7, y: 0.7, facing: 'side' },
          ],
        },
      ],
      script: [
        { text: "The wolf gets to Granny's cottage first." },
        { character: 'Wolf', text: "Hello, Granny! It's me, Red Riding Hood!", frame: 'f2-1' },
        {
          character: 'Granny',
          text: 'Hmm. What big ears you have, for a little girl.',
          frame: 'f2-1',
        },
        {
          character: 'Red Riding Hood',
          by: 'red',
          text: "Granny! That's not me. It's the wolf!",
          frame: 'f2-2',
        },
      ],
    },
    {
      name: 'ending',
      heading: 'The garden: what happens next?',
      arcPart: 'end',
      objects: [
        ...garden,
        { name: 'granny', model: GRANNY, class: 'Biped', at: [0, 0, 4], turn: 180 },
        { name: 'wolf', model: WOLF, class: 'Quadruped', at: [-1.6, 0, 3.2], turn: 90 },
        { name: 'red', model: RED, class: 'Biped', at: [1.6, 0, 3], turn: 180 },
      ],
      variables: [{ name: 'sorry', type: 'Boolean', value: true }],
      start: [
        call('camera', 'frameShot', ['twoShot', 'wolf, granny'], {}, 'f3-1'),
        call('granny', 'turnToFace', ['wolf'], {}, 'f3-1'),
        call('red', 'turnToFace', ['wolf'], {}, 'f3-1'),
        when(
          variable('sorry'),
          [
            voiced('wolf', "I'm sorry. I'm not bad. I'm just very hungry.", 'f3-1'),
            voiced('granny', 'Then come in, and have some tea with us!', 'f3-2'),
            call('camera', 'frameShot', ['wide', 'granny, wolf, red'], {}, 'f3-2'),
            voiced('red', 'Hooray! Tea with Granny and the wolf!', 'f3-2'),
          ],
          [
            voiced('granny', 'Out of my garden, you bad wolf!'),
            call('wolf', 'turnToFace', ['fir3']),
            call('wolf', 'runTo', ['fir3']),
            voiced('red', 'Hooray for Granny!'),
          ],
        ),
        call('this', 'fadeToBlack'),
      ],
      frames: [
        {
          name: 'f3-1',
          caption: 'The wolf says sorry.',
          shot: 'twoShot',
          seconds: 8,
          sketches: [
            { object: 'granny', x: 0.3, y: 0.55, facing: 'side', flipped: true },
            { object: 'wolf', x: 0.7, y: 0.7, facing: 'side' },
          ],
        },
        {
          name: 'f3-2',
          caption: 'Granny invites him in for tea.',
          shot: 'wide',
          seconds: 9,
          sketches: [
            { object: 'red', x: 0.25, y: 0.6, facing: 'side', flipped: true },
            { object: 'granny', x: 0.5, y: 0.55, facing: 'side', flipped: true },
            { object: 'wolf', x: 0.72, y: 0.7, facing: 'side' },
          ],
        },
      ],
      script: [
        { text: 'Granny looks at the wolf. What will he do?' },
        { character: 'Wolf', text: "I'm sorry. I'm not bad. I'm just very hungry.", frame: 'f3-1' },
        { character: 'Granny', text: 'Then come in, and have some tea with us!', frame: 'f3-2' },
        {
          character: 'Red Riding Hood',
          by: 'red',
          text: 'Hooray! Tea with Granny and the wolf!',
          frame: 'f3-2',
        },
        {
          text: 'Or the other ending: set sorry to false, and Granny chases the wolf away. Then write an ending of your own.',
        },
      ],
    },
  ],
};
