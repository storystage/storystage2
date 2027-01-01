/**
 * Who Took the Apple? (ages 6 to 9). An apple vanishes from the kitchen table, and Autumn the dog
 * asks three suspects. Blocks: speak line, turn to face, walk to, change opacity, look (a face),
 * close-ups, medium shots and a follow shot, and "when … is clicked". Learning: events (each
 * suspect answers its own click); clues and a reveal.
 *
 * The film tells the whole story from "When the scene starts", as an exported film can't click.
 * The clicks in the last scene are extras a learner tries in the file: each suspect gives a clue.
 *
 * Staging: as the Owl's (tools/starters/README.md), in the stage's room, which is the kitchen:
 * ten metres square, its floor centred on the origin, so its back wall is at z = 5 and the scene's
 * camera starts at its front wall. Everything happens at the back, where a shot's camera stays
 * inside the room, and each shot's subject faces the camera's side. No wide shots: one would put
 * the camera outside the room. The cast are Backstage's own sizes; the kitchen is the same in
 * each scene.
 */
import { backstageId } from '@storystage/story-api';
import { call, voiced, type ObjectSpec, type StarterSpec } from '../build.ts';

const COOK = backstageId('osa/Biped/eugenia');
const AUTUMN = backstageId('blender-studio/Quadruped/autumn');
const CAT = backstageId('styloo/Quadruped/cat');
const JUANITA = backstageId('osa/Biped/juanita');
const RAT = backstageId('gobkit/Quadruped/rat');
const APPLE = backstageId('polyhaven/Prop/apple');

/** The table, and the apple on its top. */
const TABLE = [0, 0, 3] as const;
const ON_TABLE = [0, 0.76, 2.9] as const;

/** The kitchen, against its back wall: the table, the fridge, a cupboard and plates. */
const kitchen: readonly ObjectSpec[] = [
  {
    name: 'table',
    model: backstageId('polypizza/Prop/table'),
    class: 'Prop',
    at: [...TABLE],
    turn: 180,
  },
  {
    name: 'plates',
    model: backstageId('polypizza/Prop/plates'),
    class: 'Prop',
    at: [-0.4, 0.76, 3.1],
  },
  {
    name: 'fridge',
    model: backstageId('polypizza/Prop/fridge'),
    class: 'Prop',
    at: [-3.6, 0, 4.4],
    turn: 180,
  },
  {
    name: 'cupboard',
    model: backstageId('polypizza/Prop/cupboard'),
    class: 'Prop',
    at: [3.4, 0, 4.5],
    turn: 180,
  },
];

/** The three suspects, where they wait, facing the camera's side. */
const suspects: readonly ObjectSpec[] = [
  { name: 'cat', model: CAT, class: 'Quadruped', at: [2, 0, 2.4], turn: 165 },
  { name: 'juanita', model: JUANITA, class: 'Biped', at: [-1.6, 0, 3.6], turn: 195 },
  { name: 'rat', model: RAT, class: 'Quadruped', at: [-3.2, 0, 3.4], turn: 200 },
];

export const whoTookTheApple: StarterSpec = {
  id: 'who-took-the-apple',
  filmKind: 'interactive',
  title: 'Who Took the Apple?',
  ages: [6, 9],
  logline: 'An apple vanishes from the kitchen and Autumn the dog investigates three suspects.',
  synopsis:
    'A lovely apple sits on the kitchen table, until it vanishes. Autumn the dog sniffs for clues and asks the cat, Juanita and the rat. The rat says it knows nothing, but there is the apple, right beside it. The cook is cross, then laughs, and they share it.',
  arc: { template: 'threePart', parts: ['beginning', 'middle', 'end'] },
  pictureAt: 37.63,
  backdrop: { template: 'room', ground: 'room' },
  voices: {
    cook: 'woman',
    autumn: 'animal',
    cat: 'small-animal',
    juanita: 'girl',
    rat: 'small-animal',
  },
  scenes: [
    {
      name: 'gone',
      heading: 'The kitchen, morning',
      arcPart: 'beginning',
      objects: [
        ...kitchen,
        { name: 'apple', model: APPLE, class: 'Prop', at: [...ON_TABLE], turn: 180 },
        { name: 'cook', model: COOK, class: 'Biped', at: [1.1, 0, 2.6], turn: 190 },
      ],
      start: [
        call('camera', 'frameShot', ['medium', 'cook, table'], {}, 'f1-1'),
        call('cook', 'showExpression', ['happy'], {}, 'f1-1'),
        voiced('cook', 'My apple looks delicious!', 'f1-1', 2.5),
        call('cook', 'turnToFace', ['cupboard'], {}, 'f1-2'),
        call('camera', 'frameShot', ['closeUp', 'apple'], {}, 'f1-2'),
        call('apple', 'setOpacity', [0], { duration: 1 }, 'f1-2'),
        call('cook', 'turnToFace', ['camera'], {}, 'f1-2'),
        call('camera', 'frameShot', ['closeUp', 'cook'], {}, 'f1-3'),
        call('cook', 'showExpression', ['surprised'], {}, 'f1-3'),
        voiced('cook', 'My apple has gone!', 'f1-3'),
        call('cook', 'delay', [1], {}, 'f1-3'),
      ],
      frames: [
        {
          name: 'f1-1',
          caption: 'An apple sat on the kitchen table.',
          shot: 'medium',
          seconds: 4,
          sketches: [
            { object: 'cook', x: 0.3, y: 0.5, scale: 1.6, facing: 'front' },
            { object: 'table', x: 0.6, y: 0.7, scale: 1.4 },
            { object: 'apple', x: 0.6, y: 0.55 },
          ],
        },
        {
          name: 'f1-2',
          caption: 'Then it was gone!',
          shot: 'closeUp',
          seconds: 4,
          // An empty frame: the apple has gone.
          sketches: [],
        },
        {
          name: 'f1-3',
          caption: 'The cook was surprised.',
          shot: 'closeUp',
          seconds: 5,
          sketches: [{ object: 'cook', x: 0.5, y: 0.5, scale: 2.5, facing: 'front' }],
        },
      ],
      script: [
        { text: 'A lovely apple sits on the kitchen table.' },
        { character: 'Cook', text: 'My apple looks delicious!', frame: 'f1-1' },
        { text: 'The cook turns away for a moment. When she turns back, the apple has gone.' },
        { character: 'Cook', text: 'My apple has gone!', frame: 'f1-3' },
      ],
    },
    {
      name: 'suspects',
      heading: 'The kitchen',
      arcPart: 'middle',
      objects: [
        ...kitchen,
        ...suspects,
        { name: 'autumn', model: AUTUMN, class: 'Quadruped', at: [0.4, 0, 0.4] },
      ],
      start: [
        call('camera', 'frameShot', ['follow', 'autumn'], {}, 'f2-1'),
        call('autumn', 'walkTo', ['table'], {}, 'f2-1'),
        voiced('autumn', 'Sniff, sniff…', 'f2-1'),
        call('autumn', 'turnToFace', ['cat'], {}, 'f2-2'),
        call('camera', 'frameShot', ['closeUp', 'cat'], {}, 'f2-2'),
        voiced('cat', 'Not me! I only eat fish.', 'f2-2'),
        call('autumn', 'turnToFace', ['juanita'], {}, 'f2-3'),
        call('camera', 'frameShot', ['medium', 'juanita'], {}, 'f2-3'),
        voiced('juanita', 'Not me! I was planting carrots.', 'f2-3', 3.5),
        call('autumn', 'turnToFace', ['rat'], {}, 'f2-4'),
        call('camera', 'frameShot', ['closeUp', 'rat'], {}, 'f2-4'),
        voiced('rat', "Apple? I can't see any apples!", 'f2-4'),
      ],
      frames: [
        {
          name: 'f2-1',
          caption: 'Autumn sniffed for clues.',
          shot: 'follow',
          seconds: 7,
          sketches: [
            { object: 'table', x: 0.5, y: 0.45 },
            { object: 'autumn', x: 0.5, y: 0.75, scale: 1.4, facing: 'back' },
          ],
        },
        {
          name: 'f2-2',
          caption: 'Was it the cat?',
          shot: 'closeUp',
          seconds: 5,
          sketches: [{ object: 'cat', x: 0.5, y: 0.55, scale: 2, facing: 'front' }],
        },
        {
          name: 'f2-3',
          caption: 'Was it Juanita?',
          shot: 'medium',
          seconds: 6,
          sketches: [{ object: 'juanita', x: 0.5, y: 0.5, scale: 2, facing: 'front' }],
        },
        {
          name: 'f2-4',
          caption: 'Was it the rat?',
          shot: 'closeUp',
          seconds: 5,
          sketches: [{ object: 'rat', x: 0.5, y: 0.6, scale: 2, facing: 'front' }],
        },
      ],
      script: [
        { text: 'Autumn the dog sniffs round the table for clues, then asks each suspect.' },
        { character: 'Cat', text: 'Not me! I only eat fish.', frame: 'f2-2' },
        { character: 'Juanita', text: 'Not me! I was planting carrots.', frame: 'f2-3' },
        { character: 'Rat', text: "Apple? I can't see any apples!", frame: 'f2-4' },
      ],
    },
    {
      name: 'reveal',
      heading: 'The kitchen, by the fridge',
      arcPart: 'end',
      objects: [
        ...kitchen,
        ...suspects.map((s): ObjectSpec =>
          // Beside the cook, so it's in the last shot, where the viewer clicks each suspect.
          s.name === 'cat' ? { ...s, at: [-0.2, 0, 2.2], turn: 190 } : s,
        ),
        { name: 'apple', model: APPLE, class: 'Prop', at: [-2.85, 0, 3.3], turn: 180 },
        { name: 'autumn', model: AUTUMN, class: 'Quadruped', at: [-2.3, 0, 2.5], turn: 150 },
        { name: 'cook', model: COOK, class: 'Biped', at: [-1.1, 0, 2.6], turn: 200 },
      ],
      start: [
        call('camera', 'frameShot', ['twoShot', 'rat, apple'], {}, 'f3-1'),
        voiced('autumn', 'Woof! The apple is right by the rat!', 'f3-1'),
        call('camera', 'frameShot', ['closeUp', 'cook'], {}, 'f3-2'),
        call('cook', 'showExpression', ['angry'], {}, 'f3-2'),
        voiced('cook', 'You took my apple!', 'f3-2'),
        call('cook', 'showExpression', ['happy'], {}, 'f3-3'),
        call('camera', 'frameShot', ['twoShot', 'cook, rat'], {}, 'f3-3'),
        voiced('cook', "Oh, never mind. Let's share it.", 'f3-3'),
        voiced('rat', 'Thank you!', 'f3-3'),
      ],
      listeners: [
        {
          event: 'clickOnObject',
          details: { setOfVisuals: 'cat' },
          body: [voiced('cat', 'I saw a tail by the fridge…')],
        },
        {
          event: 'clickOnObject',
          details: { setOfVisuals: 'juanita' },
          body: [voiced('juanita', 'My hands are muddy, not sticky!')],
        },
        {
          event: 'clickOnObject',
          details: { setOfVisuals: 'rat' },
          body: [
            call('rat', 'turnToFace', ['apple']),
            voiced('rat', 'Crunch! Um… nothing.', undefined, 2.5),
          ],
        },
      ],
      frames: [
        {
          name: 'f3-1',
          caption: 'The apple was right by the rat!',
          shot: 'twoShot',
          seconds: 5,
          sketches: [
            { object: 'apple', x: 0.35, y: 0.65, scale: 1.6 },
            { object: 'rat', x: 0.6, y: 0.6, scale: 2, facing: 'front' },
          ],
        },
        {
          name: 'f3-2',
          caption: 'The cook was cross.',
          shot: 'closeUp',
          seconds: 3,
          sketches: [{ object: 'cook', x: 0.5, y: 0.5, scale: 2.5, facing: 'front' }],
        },
        {
          name: 'f3-3',
          caption: 'Then they shared it. Click each suspect for more clues.',
          shot: 'twoShot',
          seconds: 7,
          sketches: [
            { object: 'cook', x: 0.3, y: 0.45, scale: 1.4, facing: 'front' },
            { object: 'rat', x: 0.75, y: 0.75, facing: 'front' },
          ],
        },
      ],
      script: [
        { text: 'Autumn finds the apple, right beside the rat.' },
        { character: 'Autumn', text: 'Woof! The apple is right by the rat!', frame: 'f3-1' },
        { character: 'Cook', text: 'You took my apple!', frame: 'f3-2' },
        { character: 'Cook', text: "Oh, never mind. Let's share it.", frame: 'f3-3' },
        { character: 'Rat', text: 'Thank you!', frame: 'f3-3' },
      ],
    },
  ],
};
