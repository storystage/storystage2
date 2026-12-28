/**
 * The Three Little Pigs (use case 1, ages 6 to 8): the class production, finished, as the
 * teacher's model answer and the film screened in Lesson 4. D's spec:
 * `docs/curriculum/teacher-pack/class-films.md`. Blocks: speak line, say, play, count up to 3,
 * do together, walk to, run to, enter, exit, move, roll, turn to face. `-to-code` is the same storyboard, script and
 * stage with no code, and scene 3's animals left for "Set up this scene from your storyboard?".
 *
 * On the Traditional tale arc (`{ curriculum: 'tale' }`, D, 5 Dec): once upon a time, a problem,
 * three tries, it works! and happily ever after. The studio's Arc menu offers it from #1072.
 *
 * Staging: the spec codes the camera only in scene 1, so the other scenes are seen from the
 * scene's own camera, as a learner's are: at z = -5, 1.6 m up, looking along +z. +x is the
 * picture's left; a turn of 180 faces the camera, 90 faces left and -90 faces right. Scene 1's
 * shots lead with Mum and Pip, who face each other, so the camera stays on its side of them. The
 * pigs and the wolf walk and run on their own legs (D's spec, 26 Dec), each at its own pace: only
 * the wolf's lean as he huffs still slides. When a house falls, Pip runs to the bush and Pod to
 * the tree, so they don't stop on the same spot.
 */
import { backstageId } from '@storystage/story-api';
import {
  call,
  count,
  play,
  speak,
  together,
  toCode,
  type Code,
  type ObjectSpec,
  type StarterSpec,
} from '../build.ts';

const PIG = backstageId('poly-google/Quadruped/pig');
const WOLF = backstageId('sketchfab/Quadruped/wolf');
const STRAW = backstageId('sketchfab-history/Prop/roundhouse-simple');
const STICKS = backstageId('polypizza/Prop/barn');
const BRICKS = backstageId('polypizza/Prop/house');
const TREE = backstageId('polypizza/Prop/tree');
const FIR = backstageId('polypizza/Prop/fir-tree');
const BUSH = backstageId('poly-google/Prop/bush');
// The shelf has no short whoosh; D chose this for the huff (5 Dec).
const HUFF = 'kenney/Effect/a-force-field-1';
const THUD = 'kenney/Effect/a-wooden-thud-1';
const HOWL = 'freesound/Effect/wolf-howling';

const [FRONT, LEFT, RIGHT] = [180, 90, -90];
/** Mum larger, the three little pigs smaller and each a little apart (the spec). */
const SIZE = { mum: 1.3, pip: 0.8, pod: 0.85, peg: 0.9 } as const;
const pig = (name: keyof typeof SIZE, x: number, z: number, turn: number): ObjectSpec => ({
  name,
  model: PIG,
  class: 'Quadruped',
  at: [x, 0, z],
  turn,
  scale: SIZE[name],
});
const wolf = (x: number, z: number, turn: number): ObjectSpec => ({
  name: 'wolf',
  model: WOLF,
  class: 'Quadruped',
  at: [x, 0, z],
  turn,
  scale: 1.5,
});
const prop = (name: string, model: typeof TREE, x: number, z: number, scale: number, turn = 0) =>
  ({ name, model, class: 'Prop', at: [x, 0, z], turn, scale }) as ObjectSpec;

/** Trees behind the houses: the same in each scene in the open. */
const trees: readonly ObjectSpec[] = [
  prop('tree', TREE, 5, 10, 0.6, FRONT),
  prop('fir', FIR, -6, 12, 0.5),
  prop('fir2', FIR, 1, 15, 0.6),
];
/** At the picture's left edge, for Pip to run to when a house falls. */
const bush = prop('bush', BUSH, 4.6, 6, 0.7, FRONT);

/**
 * "count up to 3": the wolf says Huff!, the huff plays, and he leans back and forward again.
 * `frame` starts with the first Huff!.
 */
const huffs = (frame?: string): Code =>
  count(
    3,
    call('wolf', 'say', ['Huff!'], { duration: 1 }, frame),
    play('wolf', HUFF),
    call('wolf', 'move', ['backward', 0.4], { duration: 0.4 }),
    call('wolf', 'move', ['forward', 0.4], { duration: 0.4 }),
  );

export const threeLittlePigs: StarterSpec = {
  id: 'three-little-pigs',
  title: 'The Three Little Pigs',
  ages: [6, 8],
  logline:
    'Three little pigs each build a house, but a hungry wolf blows them down, until one house is made of bricks.',
  synopsis:
    "Mum sends her three little pigs off to build their own houses. Pip builds with straw, Pod with sticks and Peg with bricks. A hungry wolf huffs and puffs and blows down the straw house, then the stick house. But he can't blow down the brick house, and the pigs live there happily together.",
  arc: {
    template: { curriculum: 'tale' },
    parts: ['onceUponATime', 'problem', 'tries', 'itWorks', 'happyEnding'],
  },
  backdrop: { template: 'grass', ground: 'grass' },
  scenes: [
    {
      name: 'farm',
      heading: 'The farm, morning',
      arcPart: 'onceUponATime',
      objects: [
        ...trees,
        pig('mum', 2.4, 3, RIGHT),
        pig('pip', 0.2, 3, LEFT),
        pig('pod', -1.3, 3, LEFT),
        // Half turned to Mum: she turns the rest of the way to answer her.
        pig('peg', -2.8, 3, 135),
      ],
      music: [
        {
          sound: 'musopen/Music/grieg-peer-gynt-morning-mood',
          start: 0,
          from: 0,
          to: 30,
          fadeIn: 0,
          fadeOut: 3,
          loop: false,
          volume: 0.8,
          carriesOn: false,
        },
      ],
      start: [
        call('camera', 'frameShot', ['wide', 'mum, pip, pod, peg'], {}, 'f1-1'),
        call('mum', 'delay', [2], {}, 'f1-1'),
        call('camera', 'frameShot', ['twoShot', 'mum, pip'], { duration: 0 }, 'f1-2'),
        speak('mum', 1, 'f1-2'),
        call('peg', 'turnToFace', ['mum'], { duration: 0.5 }),
        speak('peg', 2, 'f1-2'),
        // Of Mum and Pip alone: the pigs walk to the edge of the picture, which is nearer than in a
        // shot of all four (7 seconds, not 14).
        call('camera', 'frameShot', ['wide', 'mum, pip'], { duration: 0 }, 'f1-3'),
        together(
          call('pip', 'exitTo', ['right']),
          call('pod', 'exitTo', ['right']),
          call('peg', 'exitTo', ['right']),
        ),
      ],
      frames: [
        {
          name: 'f1-1',
          caption: 'Mum and her three little pigs.',
          shot: 'wide',
          seconds: 3,
          sketches: [
            { object: 'mum', x: 0.29, y: 0.72, facing: 'side', flipped: true, scale: 1.3 },
            { object: 'pip', x: 0.49, y: 0.75, facing: 'side', scale: 0.8 },
            { object: 'pod', x: 0.62, y: 0.75, facing: 'side', scale: 0.85 },
            { object: 'peg', x: 0.76, y: 0.75, facing: 'side', scale: 0.9 },
          ],
        },
        {
          name: 'f1-2',
          caption: 'It’s time to build their own houses.',
          // A two-shot of Mum and Pip: a medium shot of the two would leave them out.
          shot: 'twoShot',
          seconds: 7,
          sketches: [
            { object: 'mum', x: 0.33, y: 0.65, facing: 'side', flipped: true, scale: 1.8 },
            { object: 'pip', x: 0.75, y: 0.7, facing: 'side', scale: 1.2 },
          ],
        },
        {
          // Not in the spec's storyboard: the pigs leave in a frame of their own, so the check
          // doesn't see Pip walk out of frame 1.2.
          name: 'f1-3',
          caption: 'Off they go!',
          shot: 'wide',
          seconds: 7,
          sketches: [
            { object: 'mum', x: 0.29, y: 0.72, facing: 'side', flipped: true, scale: 1.3 },
          ],
        },
      ],
      script: [
        { character: 'Mum', text: 'You are big now. Go and build a house each.', frame: 'f1-2' },
        { character: 'Peg', text: 'We will, Mum!', frame: 'f1-2' },
      ],
    },
    {
      name: 'wood',
      heading: 'The wood, afternoon',
      arcPart: 'problem',
      backdrop: { template: 'northwestForest', ground: 'forestFloor', fog: 0.1 },
      objects: [
        prop('tree', TREE, 4, 8, 0.6, FRONT),
        prop('tree2', TREE, -2.5, 7, 0.55),
        prop('fir', FIR, 1, 9, 0.5),
        prop('fir2', FIR, 6, 11, 0.6),
        prop('fir3', FIR, -5, 12, 0.6),
        // In front of the trees, so none hides him as he comes out.
        wolf(0, 4.5, RIGHT),
      ],
      start: [
        call('wolf', 'enterFrom', ['left'], {}, 'f2-1'),
        call('wolf', 'turnToFace', ['camera'], { duration: 0.75 }, 'f2-2'),
        speak('wolf', 1, 'f2-2'),
      ],
      frames: [
        {
          name: 'f2-1',
          caption: 'A hungry wolf lives in the wood.',
          shot: 'wide',
          seconds: 6,
          sketches: [
            { object: 'tree', x: 0.16, y: 0.5, scale: 1.4 },
            { object: 'wolf', x: 0.5, y: 0.78, facing: 'side', flipped: true },
          ],
        },
        {
          name: 'f2-2',
          caption: 'He smells little pigs.',
          shot: 'medium',
          seconds: 4,
          sketches: [{ object: 'wolf', x: 0.5, y: 0.62, facing: 'front', scale: 1.8 }],
        },
      ],
      script: [{ character: 'Wolf', text: "I'm hungry. I can smell little pigs!", frame: 'f2-2' }],
    },
    {
      name: 'straw',
      heading: 'The straw house, evening',
      arcPart: 'tries',
      // Backstage’s sunset sky and its warm, low light.
      backdrop: { template: 'sunset', ground: 'grass' },
      objects: [
        ...trees,
        bush,
        prop('straw', STRAW, 0.5, 8.5, 0.4, FRONT),
        // A few steps from his door, so his walk to it shows.
        pig('pip', 0.6, 1.9, FRONT),
        wolf(-2.4, 3.4, LEFT),
      ],
      start: [
        call('wolf', 'enterFrom', ['right'], {}, 'f3-1'),
        speak('wolf', 1, 'f3-2'),
        call('pip', 'walkTo', ['straw']),
        call('pip', 'turnToFace', ['wolf'], { duration: 0.5 }),
        speak('pip', 2, 'f3-2'),
        speak('wolf', 3, 'f3-3'),
        huffs(),
        together(
          call('straw', 'roll', ['left', 0.25], { duration: 1 }, 'f3-4'),
          play('straw', THUD),
        ),
        call('pip', 'runTo', ['bush']),
      ],
      frames: [
        {
          name: 'f3-1',
          caption: 'Pip has built a house of straw.',
          shot: 'wide',
          seconds: 3,
          sketches: [
            { object: 'straw', x: 0.46, y: 0.5, scale: 1.4 },
            { object: 'bush', x: 0.05, y: 0.68, scale: 0.8 },
            { object: 'pip', x: 0.42, y: 0.84, facing: 'front', scale: 0.8 },
            { object: 'wolf', x: 0.83, y: 0.75, facing: 'side' },
          ],
        },
        {
          name: 'f3-2',
          caption: 'The wolf knocks.',
          shot: 'medium',
          seconds: 12,
          sketches: [
            // Three-quarters, not side on: the check then finds him facing his house if his
            // turn to the wolf is missing (Lesson 3).
            { object: 'pip', x: 0.43, y: 0.78, facing: 'threeQuarter', flipped: true, scale: 0.8 },
            { object: 'wolf', x: 0.83, y: 0.75, facing: 'side' },
          ],
        },
        {
          name: 'f3-3',
          caption: 'He huffs and puffs three times.',
          shot: 'wide',
          seconds: 14,
          sketches: [
            { object: 'straw', x: 0.46, y: 0.5, scale: 1.4 },
            { object: 'wolf', x: 0.83, y: 0.75, facing: 'side' },
          ],
        },
        {
          name: 'f3-4',
          caption: 'The straw house falls down!',
          shot: 'wide',
          seconds: 3,
          sketches: [
            { object: 'straw', x: 0.46, y: 0.6, scale: 1.4 },
            { object: 'pip', x: 0.08, y: 0.8, facing: 'side', scale: 0.8 },
          ],
        },
      ],
      script: [
        { character: 'Wolf', text: 'Little pig, little pig, let me come in!', frame: 'f3-2' },
        { character: 'Pip', text: 'Not by the hair on my chinny chin chin!', frame: 'f3-2' },
        {
          character: 'Wolf',
          text: "Then I'll huff, and I'll puff, and I'll blow your house in!",
          frame: 'f3-3',
        },
      ],
    },
    {
      name: 'sticks',
      heading: 'The stick house, night',
      arcPart: 'tries',
      // Backstage’s night sky and its blue light.
      backdrop: { template: 'night', ground: 'grass' },
      objects: [
        ...trees,
        bush,
        prop('sticks', STICKS, 0.8, 8, 0.4, FRONT),
        pig('pip', 1.9, 3.4, RIGHT),
        pig('pod', 0.3, 3.4, RIGHT),
        wolf(-2.6, 3.4, LEFT),
      ],
      start: [
        call('wolf', 'enterFrom', ['right'], {}, 'f4-1'),
        speak('wolf', 1, 'f4-1'),
        speak('pod', 2, 'f4-1'),
        huffs('f4-2'),
        together(
          call('sticks', 'roll', ['left', 0.25], { duration: 1 }, 'f4-3'),
          play('sticks', THUD),
        ),
        together(call('pip', 'runTo', ['bush']), call('pod', 'runTo', ['tree'])),
      ],
      frames: [
        {
          name: 'f4-1',
          caption: 'Pip runs to Pod’s house of sticks.',
          shot: 'wide',
          seconds: 10,
          sketches: [
            { object: 'sticks', x: 0.43, y: 0.5, scale: 1.4 },
            { object: 'pip', x: 0.25, y: 0.78, facing: 'side', flipped: true, scale: 0.8 },
            { object: 'pod', x: 0.46, y: 0.78, facing: 'side', flipped: true, scale: 0.85 },
            { object: 'wolf', x: 0.88, y: 0.75, facing: 'side' },
          ],
        },
        {
          name: 'f4-2',
          caption: 'The wolf huffs and puffs again.',
          shot: 'wide',
          seconds: 9,
          sketches: [
            { object: 'sticks', x: 0.43, y: 0.5, scale: 1.4 },
            { object: 'wolf', x: 0.88, y: 0.75, facing: 'side' },
          ],
        },
        {
          name: 'f4-3',
          caption: 'The stick house falls down too!',
          shot: 'wide',
          seconds: 5,
          sketches: [
            { object: 'sticks', x: 0.43, y: 0.6, scale: 1.4 },
            { object: 'pip', x: 0.1, y: 0.78, facing: 'side', scale: 0.8 },
            { object: 'pod', x: 0.3, y: 0.78, facing: 'side', scale: 0.85 },
          ],
        },
      ],
      script: [
        { character: 'Wolf', text: 'Little pigs, little pigs, let me come in!', frame: 'f4-1' },
        { character: 'Pod', text: 'Not by the hair on our chinny chin chins!', frame: 'f4-1' },
      ],
    },
    {
      name: 'bricks',
      heading: 'The brick house, night',
      arcPart: 'itWorks',
      // Backstage’s night sky and its blue light.
      backdrop: { template: 'night', ground: 'grass' },
      objects: [
        ...trees,
        prop('bricks', BRICKS, 1, 8, 0.55, FRONT),
        pig('pip', 3.3, 3.8, RIGHT),
        pig('pod', 1.8, 3.8, RIGHT),
        pig('peg', 0.3, 3.8, RIGHT),
        wolf(-2.4, 3.8, LEFT),
      ],
      start: [
        speak('wolf', 1, 'f5-1'),
        huffs('f5-2'),
        speak('wolf', 2, 'f5-2'),
        together(call('wolf', 'runTo', ['fir'], {}, 'f5-3'), play('wolf', HOWL)),
        speak('peg', 3, 'f5-3'),
      ],
      frames: [
        {
          name: 'f5-1',
          caption: 'All three pigs are safe in Peg’s house of bricks.',
          shot: 'wide',
          seconds: 5,
          sketches: [
            { object: 'bricks', x: 0.41, y: 0.5, scale: 1.4 },
            { object: 'pip', x: 0.09, y: 0.78, facing: 'side', flipped: true, scale: 0.8 },
            { object: 'pod', x: 0.28, y: 0.78, facing: 'side', flipped: true, scale: 0.85 },
            { object: 'peg', x: 0.46, y: 0.78, facing: 'side', flipped: true, scale: 0.9 },
            { object: 'wolf', x: 0.8, y: 0.75, facing: 'side' },
          ],
        },
        {
          name: 'f5-2',
          caption: 'The wolf huffs and puffs, but the house stands.',
          shot: 'wide',
          seconds: 10,
          sketches: [
            { object: 'bricks', x: 0.41, y: 0.5, scale: 1.4 },
            { object: 'wolf', x: 0.8, y: 0.75, facing: 'side' },
          ],
        },
        {
          name: 'f5-3',
          caption: 'The wolf gives up and runs away.',
          shot: 'wide',
          seconds: 10,
          sketches: [
            { object: 'bricks', x: 0.41, y: 0.5, scale: 1.4 },
            { object: 'wolf', x: 0.92, y: 0.75, facing: 'side', flipped: true },
          ],
        },
      ],
      script: [
        {
          character: 'Wolf',
          text: "I'll huff, and I'll puff, and I'll blow your house in!",
          frame: 'f5-1',
        },
        { character: 'Wolf', text: 'I give up!', frame: 'f5-2' },
        { character: 'Peg', text: 'Bricks are strong!', frame: 'f5-3' },
      ],
    },
    {
      name: 'ending',
      heading: 'The brick house, morning',
      arcPart: 'happyEnding',
      objects: [
        ...trees,
        prop('bricks', BRICKS, 1, 8, 0.55, FRONT),
        pig('pip', 2.4, 3.4, FRONT),
        pig('pod', 0.9, 3.4, FRONT),
        pig('peg', -0.6, 3.4, LEFT),
      ],
      music: [
        {
          sound: 'musopen/Music/haydn-string-quartet-the-lark-iv',
          start: 0,
          from: 0,
          to: 20,
          fadeIn: 0.5,
          fadeOut: 3,
          loop: false,
          volume: 0.8,
          carriesOn: false,
        },
      ],
      start: [
        together(
          call('pip', 'turnToFace', ['peg'], { duration: 0.5 }, 'f6-1'),
          call('pod', 'turnToFace', ['peg'], { duration: 0.5 }),
        ),
        speak('pip', 1, 'f6-1'),
        speak('pod', 2, 'f6-1'),
        together(
          call('pip', 'turnToFace', ['camera'], { duration: 0.75 }),
          call('pod', 'turnToFace', ['camera'], { duration: 0.75 }),
          call('peg', 'turnToFace', ['camera'], { duration: 0.75 }),
        ),
        call('this', 'fadeToBlack'),
      ],
      frames: [
        {
          name: 'f6-1',
          caption: 'The three little pigs live happily ever after.',
          shot: 'wide',
          seconds: 6,
          sketches: [
            { object: 'bricks', x: 0.41, y: 0.5, scale: 1.4 },
            { object: 'pip', x: 0.19, y: 0.78, facing: 'front', scale: 0.8 },
            { object: 'pod', x: 0.38, y: 0.78, facing: 'front', scale: 0.85 },
            { object: 'peg', x: 0.58, y: 0.78, facing: 'front', scale: 0.9 },
          ],
        },
      ],
      script: [
        { character: 'Pip', text: 'Thank you, Peg!', frame: 'f6-1' },
        { character: 'Pod', text: "Let's all live here together.", frame: 'f6-1' },
      ],
    },
  ],
};

/**
 * The class production on the board, with scene 3's animals left for the teacher to set up from
 * the storyboard in Lesson 3. The house stays on the stage: set up from the storyboard, it would be
 * its full size and 23 m away, too far for Pip to walk to.
 */
export const threeLittlePigsToCode = toCode(threeLittlePigs, 'three-little-pigs-to-code', {
  straw: ['pip', 'wolf'],
});
