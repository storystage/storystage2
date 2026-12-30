/**
 * The Gate (use case 9, ages 9 to 11): a guessing game. The gatekeeper thinks of a number from
 * 1 to 9 and answers each number key the viewer presses. D's spec:
 * `docs/curriculum/teacher-pack/class-films.md`. Three films: Lesson 1's demonstration
 * (`answer-back-demo`: click a character and it replies), Lesson 3's bug (`the-gate-local-count`:
 * the count as a local in the listener, so it always says 1) and the finished game (`the-gate`).
 * Blocks: listeners (when … is clicked, when a number key is pressed, with its `number`), if/else,
 * a local variable, scene variables, random whole number, less than, join, play and go to scene.
 *
 * An exported film can't press keys, so the game scene waits for the viewer, as a learner's does
 * in Rehearse; the end scene plays when the viewer guesses.
 *
 * Staging as `three-little-pigs.ts`: +x is the camera's left; a turn of 180 faces the camera, 90
 * faces left and -90 faces right; each shot leads with the gate, turned to the camera.
 */
import { backstageId } from '@storystage/story-api';
import {
  call,
  equal,
  given,
  join,
  less,
  local,
  localVar,
  play,
  plusWhole,
  random,
  set,
  setLocal,
  speak,
  when,
  type Code,
  type ListenerSpec,
  type ObjectSpec,
  type SceneSpec,
  type StarterSpec,
} from '../build.ts';

const GATEKEEPER = backstageId('osa/Biped/polybot');
// Niamh, a girl of 11 (the owner's card of 5 Dec): Seed-san's robot arm, side on, read as a gun.
const TRAVELLER = backstageId('makehuman/Biped/p06');
const CASTLE = backstageId('polypizza/Prop/castle');
const FENCE = backstageId('polypizza/Prop/wooden-fence');
const RIGHT_ANSWER = 'kenney/Effect/a-right-answer';
const WRONG_ANSWER = 'kenney/Effect/a-wrong-answer';

const [FRONT, RIGHT] = [180, -90];

/** The castle behind, the gate across the path, the gatekeeper beside it. */
const gateway = (traveller: readonly [number, number], facing: number): ObjectSpec[] => [
  { name: 'castle', model: CASTLE, class: 'Prop', at: [0, 0, 18], turn: FRONT },
  { name: 'gate', model: FENCE, class: 'Prop', at: [-0.5, 0, 6], turn: FRONT, scale: 1.5 },
  {
    name: 'gatekeeper',
    model: GATEKEEPER,
    class: 'Biped',
    at: [-2.6, 0, 4.5],
    turn: FRONT,
    scale: 1.5,
  },
  {
    name: 'traveller',
    model: TRAVELLER,
    class: 'Biped',
    at: [traveller[0], 0, traveller[1]],
    turn: facing,
  },
];

const ARC = { template: 'threePart', parts: ['beginning', 'middle', 'end'] } as const;
const STORY = {
  title: 'The Gate',
  ages: [9, 11] as const,
  logline: 'A traveller must guess the gatekeeper’s number to get into the castle.',
  synopsis:
    'A traveller comes to a castle gate. The robot gatekeeper will only open it for someone who guesses its number from 1 to 9. The viewer guesses with the number keys, and the gatekeeper answers each guess, until the gate opens.',
  arc: ARC,
  backdrop: { template: 'grass', ground: 'grass' },
};

/** "when the gatekeeper is clicked": the rules. */
const rules: ListenerSpec = {
  event: 'clickOnObject',
  details: { setOfVisuals: 'gatekeeper' },
  body: [
    call('gatekeeper', 'say', [
      "I'm thinking of a number from 1 to 9. Press a number key to guess.",
    ]),
  ],
};

/**
 * "when number key … is pressed", for every key from 1 to 9: one guess for each press, however long
 * the key is held.
 */
const guess = (body: readonly Code[]): ListenerSpec => ({
  event: 'numberKeyPress',
  details: {
    keys: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `digit${n}`).join(', '),
    heldKeyPolicy: 'fireOnceOnPress',
  },
  body,
});

/** Higher! or Lower!, and the wrong sound, for a guess below or above `secret`. */
const wrong = (secret: string | number): Code =>
  when(
    less(given('number'), secret),
    [call('gatekeeper', 'say', ['Higher!']), play('gatekeeper', WRONG_ANSWER)],
    [call('gatekeeper', 'say', ['Lower!']), play('gatekeeper', WRONG_ANSWER)],
  );

const arrival: SceneSpec = {
  name: 'arrival',
  heading: 'The castle gate, morning',
  arcPart: 'beginning',
  objects: gateway([5, 4], RIGHT),
  start: [
    call('camera', 'frameShot', ['wide', 'gate, gatekeeper, traveller'], {}, 'f1-1'),
    call('traveller', 'moveToward', ['gate', 2.5], { duration: 2.5 }, 'f1-1'),
    call('gatekeeper', 'turnToFace', ['traveller'], { duration: 0.75 }, 'f1-2'),
    call('camera', 'frameShot', ['medium', 'gate, gatekeeper'], { duration: 0 }, 'f1-2'),
    speak('gatekeeper', 1, 'f1-2'),
    speak('traveller', 2, 'f1-2'),
  ],
  frames: [
    {
      name: 'f1-1',
      caption: 'A traveller comes to the castle gate.',
      shot: 'wide',
      seconds: 4,
      sketches: [
        { object: 'gate', x: 0.52, y: 0.72, scale: 1.3 },
        { object: 'gatekeeper', x: 0.7, y: 0.7, facing: 'front' },
        { object: 'traveller', x: 0.3, y: 0.68, facing: 'side', flipped: true },
      ],
    },
    {
      name: 'f1-2',
      caption: 'The gatekeeper stops her.',
      shot: 'medium',
      seconds: 6,
      sketches: [
        { object: 'gate', x: 0.4, y: 0.75, scale: 1.4 },
        { object: 'gatekeeper', x: 0.65, y: 0.6, facing: 'side', scale: 1.5 },
      ],
    },
  ],
  script: [
    {
      character: 'Gatekeeper',
      text: 'Halt! Only someone who guesses my number may pass.',
      frame: 'f1-2',
    },
    { character: 'Traveller', text: "I'll try!", frame: 'f1-2' },
  ],
};

/** The game, with its listeners and the code before them. */
const game = (
  start: readonly Code[],
  listeners: readonly ListenerSpec[],
  variables: SceneSpec['variables'] = [],
): SceneSpec => ({
  name: 'game',
  heading: 'The castle gate',
  arcPart: 'middle',
  objects: gateway([1.2, 4], RIGHT),
  variables,
  start: [
    ...start,
    call('camera', 'frameShot', ['medium', 'gatekeeper'], {}, 'f2-1'),
    call('gatekeeper', 'delay', [3], {}, 'f2-1'),
    call('gatekeeper', 'delay', [3], {}, 'f2-2'),
  ],
  listeners,
  frames: [
    {
      name: 'f2-1',
      caption: 'The gatekeeper thinks of a number. Click the gatekeeper for the rules.',
      shot: 'medium',
      seconds: 4,
      sketches: [{ object: 'gatekeeper', x: 0.5, y: 0.6, facing: 'front', scale: 1.8 }],
    },
    {
      name: 'f2-2',
      caption: 'Press a number key to guess. The gatekeeper says "Higher!", "Lower!" or "Right!".',
      shot: 'medium',
      // The scene waits for the viewer, so its last frame runs on until it's stopped.
      seconds: 6,
      sketches: [{ object: 'gatekeeper', x: 0.5, y: 0.6, facing: 'front', scale: 1.8 }],
    },
  ],
  script: [{ text: 'The viewer guesses with the number keys.' }],
});

const inside: SceneSpec = {
  name: 'inside',
  heading: 'Inside the castle',
  arcPart: 'end',
  objects: gateway([1.2, 4], RIGHT),
  start: [
    call('camera', 'frameShot', ['wide', 'gate, gatekeeper, traveller'], {}, 'f3-1'),
    call('gate', 'turn', ['left', 0.25], { duration: 1.5 }, 'f3-1'),
    speak('gatekeeper', 1, 'f3-1'),
    speak('traveller', 2, 'f3-1'),
    call('traveller', 'turnToFace', ['castle'], { duration: 0.75 }, 'f3-2'),
    call('traveller', 'moveToward', ['castle', 5], { duration: 3 }, 'f3-2'),
    call('this', 'fadeToBlack'),
  ],
  frames: [
    {
      name: 'f3-1',
      caption: 'The gate opens.',
      shot: 'wide',
      seconds: 6,
      sketches: [
        { object: 'gate', x: 0.52, y: 0.72, facing: 'side', scale: 1.3 },
        { object: 'traveller', x: 0.38, y: 0.68, facing: 'side', flipped: true },
      ],
    },
    {
      name: 'f3-2',
      caption: 'The traveller goes into the castle.',
      shot: 'wide',
      seconds: 5,
      sketches: [{ object: 'traveller', x: 0.5, y: 0.6, facing: 'back', scale: 0.8 }],
    },
  ],
  script: [
    { character: 'Gatekeeper', text: 'Well guessed. You may pass.', frame: 'f3-1' },
    { character: 'Traveller', text: 'Thank you!', frame: 'f3-1' },
  ],
};

/** Lesson 1: click a character and it replies. Nothing else. */
export const answerBackDemo: StarterSpec = {
  ...STORY,
  id: 'answer-back-demo',
  filmKind: 'interactive',
  scenes: [
    {
      name: 'gate',
      heading: 'The castle gate',
      arcPart: 'beginning',
      objects: gateway([1.5, 4], FRONT),
      start: [call('camera', 'frameShot', ['wide', 'gate, gatekeeper, traveller'], {}, 'f1-1')],
      listeners: [
        {
          event: 'clickOnObject',
          details: { setOfVisuals: 'gatekeeper' },
          body: [call('gatekeeper', 'say', ['Who goes there?'])],
        },
        {
          event: 'clickOnObject',
          details: { setOfVisuals: 'traveller' },
          body: [call('traveller', 'say', ['Only me, a traveller!'])],
        },
      ],
      frames: [
        {
          name: 'f1-1',
          caption: 'Click a character.',
          shot: 'wide',
          seconds: 4,
          sketches: [
            { object: 'gate', x: 0.52, y: 0.72, scale: 1.3 },
            { object: 'gatekeeper', x: 0.7, y: 0.7, facing: 'front' },
            { object: 'traveller', x: 0.35, y: 0.68, facing: 'front' },
          ],
        },
      ],
      script: [],
    },
  ],
};

/**
 * Lesson 3's bug: coded as far as Lesson 2, with the count as a local in the listener, so it
 * starts at 0 on every key and always says 1. The secret is fixed at 7, and there's no go to the
 * end scene yet: learners add it in Lesson 3, step 4.
 */
export const theGateLocalCount: StarterSpec = {
  ...STORY,
  id: 'the-gate-local-count',
  filmKind: 'interactive',
  scenes: [
    arrival,
    game(
      [],
      [
        rules,
        guess([
          local('guesses', 'WholeNumber', 0),
          setLocal('guesses', plusWhole(localVar('guesses'), 1)),
          call('gatekeeper', 'say', [join('', localVar('guesses'))]),
          when(
            equal(given('number'), 7),
            [call('gatekeeper', 'say', ['Right!']), play('gatekeeper', RIGHT_ANSWER)],
            [wrong(7)],
          ),
        ]),
      ],
    ),
    inside,
  ],
};

/** The finished game: the teacher's answer. */
export const theGate: StarterSpec = {
  ...STORY,
  id: 'the-gate',
  filmKind: 'interactive',
  scenes: [
    arrival,
    game(
      [set('secret', random(1, 9))],
      [
        rules,
        guess([
          set('guesses', plusWhole('$guesses', 1)),
          when(
            equal(given('number'), '$secret'),
            [
              play('gatekeeper', RIGHT_ANSWER),
              call('gatekeeper', 'say', [join(join('Right! You took ', '$guesses'), ' guesses.')]),
              call('this', 'goToScene', ['inside']),
            ],
            [wrong('$secret')],
          ),
        ]),
      ],
      [
        { name: 'guesses', type: 'WholeNumber', value: 0 },
        { name: 'secret', type: 'WholeNumber', value: 0 },
      ],
    ),
    inside,
  ],
};
