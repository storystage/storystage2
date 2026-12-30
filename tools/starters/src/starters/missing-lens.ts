/**
 * The Missing Observatory Lens (ages 8 to 11). A telescope's lens has gone, and the viewer works out
 * who borrowed it: two clues, three suspects, and a bell to ring before naming one. Blocks: when …
 * is clicked, when a number key is pressed, the scene's own procedures, true-or-false scene
 * variables, if/else, "both … and …", go to scene. Learning: selection on two tests at once; the
 * same block of code called from two events; a deduction the viewer really has to make.
 *
 * The deduction: the telescope shows that the borrower can fly, the lantern that they can see in
 * the dark. Cat can only see in the dark, Parrot can only fly, and Owl can do both. Neither clue is
 * enough by itself, and no clue names anybody.
 *
 * The paths: the scene "clues" waits for its viewer. Naming Owl goes to the last scene; a wrong
 * name gets the reason it can't be right, and the bell must be rung again. An exported film has
 * nobody to click, so it goes from the clues straight to the answer.
 *
 * Staging: as the Owl's (tools/starters/README.md); +x is the camera's left. The camera holds still
 * while the viewer plays, so nothing they may want to tap moves or leaves the picture. The
 * things stand apart in one row, none in front of another.
 */
import { backstageId } from '@storystage/story-api';
import {
  both,
  call,
  play,
  run,
  set,
  together,
  variable,
  when,
  type ListenerSpec,
  type ObjectSpec,
  type StarterSpec,
} from '../build.ts';

const MARYAM = backstageId('makehuman/Biped/p31');
const CAT = backstageId('vuena/Quadruped/cat');
const PARROT = backstageId('poly-google/Flyer/parrot');
const OWL = backstageId('vuena/Flyer/owl');

const BELL = 'kenney/Effect/a-heavy-bell-1';
const RIGHT = 'kenney/Effect/a-right-answer';
const WRONG = 'kenney/Effect/a-wrong-answer';

/** The hilltop, the same in each scene but for the bell: +x is the camera's left. */
const hilltop: readonly ObjectSpec[] = [
  {
    name: 'telescope',
    model: backstageId('poly-google/Prop/telescope'),
    class: 'Prop',
    at: [1.35, 0, 5.4],
    turn: 180,
    scale: 1.35,
  },
  // The telescope's tube and legs are thin, and only an exact tap counts, so its box is the same clue.
  {
    name: 'box',
    model: backstageId('polyhaven/Prop/cardboard-box'),
    class: 'Prop',
    at: [1.35, 0, 4.5],
    turn: 180,
    scale: 1.5,
  },
  {
    name: 'lantern',
    model: backstageId('polypizza/Prop/lantern'),
    class: 'Prop',
    at: [2.65, 0, 4.6],
    turn: 180,
    scale: 2.7,
  },
  { name: 'maryam', model: MARYAM, class: 'Biped', at: [3.75, 0, 5], turn: 180 },
  { name: 'cat', model: CAT, class: 'Quadruped', at: [-0.1, 0, 4.6], turn: 180, scale: 2.7 },
  { name: 'parrot', model: PARROT, class: 'Flyer', at: [-1.35, 0, 4.6], turn: 180, scale: 1.9 },
  { name: 'owl', model: OWL, class: 'Flyer', at: [-2.55, 0, 4.6], turn: 180, scale: 2.3 },
];

/**
 * Only where it's rung: it's Alice's bell, so it stays out of New film's picture and the other scenes
 * until Carnegie Mellon's agreement to share its models is in writing (0096).
 */
const bell: ObjectSpec = {
  name: 'bell',
  model: backstageId('alice/Prop/bell'),
  class: 'Prop',
  at: [-3.75, 0, 4.6],
  turn: 180,
  scale: 1.4,
};

/** What the viewer can choose: the object, its number key and what happens, from the left of the picture. */
const CHOICES = [
  ['lantern', 'digit1', 'lookAtLantern'],
  ['telescope, box', 'digit2', 'lookAtTelescope'],
  ['cat', 'digit3', 'askCat'],
  ['parrot', 'digit4', 'askParrot'],
  ['owl', 'digit5', 'askOwl'],
  ['bell', 'digit6', 'ringBell'],
] as const;

/** Each choice by click or tap, and the same procedure by its number key, once a press. */
const choices: readonly ListenerSpec[] = CHOICES.flatMap(
  ([object, key, procedure]): readonly ListenerSpec[] => [
    { event: 'clickOnObject', details: { setOfVisuals: object }, body: [run(procedure)] },
    {
      event: 'numberKeyPress',
      details: { keys: key, heldKeyPolicy: 'fireOnceOnPress' },
      body: [run(procedure)],
    },
  ],
);

/** A suspect who didn't do it: named after the bell, or just asked. */
const innocent = (suspect: string, answer: string, reason: string) => [
  when(
    variable('naming'),
    [set('naming', false), play('maryam', WRONG), call('maryam', 'say', [reason])],
    [call(suspect, 'say', [answer])],
  ),
];

export const missingLens: StarterSpec = {
  id: 'missing-observatory-lens',
  title: 'The Missing Observatory Lens',
  ages: [8, 11],
  logline:
    'The telescope’s lens has gone, just before the shooting stars. The viewer finds the clues and names who has it.',
  synopsis:
    'Maryam wants to watch the shooting stars, but somebody has borrowed the lens from her telescope. The viewer looks at two clues and talks to Cat, Parrot and Owl. Each clue rules somebody out. When the viewer has both, they ring the bell and name who has the lens, and everybody watches the sky together.',
  arc: { template: 'threePart', parts: ['beginning', 'middle', 'end'] },
  filmKind: 'interactive',
  pictureAt: 46.6,
  backdrop: { template: 'sunset', ground: 'grass' },
  scenes: [
    {
      name: 'gone',
      heading: 'Starfall Hill, sunset',
      arcPart: 'beginning',
      objects: hilltop,
      start: [
        call('camera', 'frameShot', ['wide', 'maryam, telescope'], { duration: 0 }, 'f1-1'),
        call('maryam', 'delay', [1.5], {}, 'f1-1'),
        call('maryam', 'say', ['The lens has gone from my telescope!'], {}, 'f1-1'),
        call('maryam', 'say', ['And the shooting stars come tonight.'], {}, 'f1-1'),
        call('camera', 'frameShot', ['wide', 'parrot, cat, owl'], { duration: 0 }, 'f1-2'),
        call('maryam', 'say', ['Who was here last night? Cat, Parrot and Owl!'], {}, 'f1-2'),
      ],
      frames: [
        {
          name: 'f1-1',
          caption: 'The telescope has lost its lens.',
          shot: 'wide',
          seconds: 8,
          sketches: [
            { object: 'maryam', x: 0.3, y: 0.6, scale: 1.5 },
            { object: 'telescope', x: 0.7, y: 0.6, scale: 1.4 },
          ],
        },
        {
          name: 'f1-2',
          caption: 'Three friends were on the hill last night.',
          shot: 'wide',
          seconds: 5,
          sketches: [
            { object: 'cat', x: 0.28, y: 0.62, scale: 1 },
            { object: 'parrot', x: 0.5, y: 0.62, scale: 1 },
            { object: 'owl', x: 0.72, y: 0.62, scale: 1 },
          ],
        },
      ],
      script: [
        { text: 'Sunset on the hill. Maryam looks at her telescope.' },
        { character: 'Maryam', text: 'The lens has gone from my telescope!', frame: 'f1-1' },
        { character: 'Maryam', text: 'And the shooting stars come tonight.', frame: 'f1-1' },
        {
          character: 'Maryam',
          text: 'Who was here last night? Cat, Parrot and Owl!',
          frame: 'f1-2',
        },
      ],
    },
    {
      name: 'clues',
      heading: 'Starfall Hill, a little later',
      arcPart: 'middle',
      objects: [...hilltop, bell],
      variables: [
        { name: 'canFly', type: 'Boolean', value: false },
        { name: 'seesInTheDark', type: 'Boolean', value: false },
        { name: 'naming', type: 'Boolean', value: false },
      ],
      procedures: [
        {
          name: 'lookAtTelescope',
          body: [
            set('canFly', true),
            call('maryam', 'say', ['No ladder, and no footprints. Whoever took it can fly.']),
          ],
        },
        {
          name: 'lookAtLantern',
          body: [
            set('seesInTheDark', true),
            call('maryam', 'say', [
              'The lantern was out last night. Whoever took it can see in the dark.',
            ]),
          ],
        },
        {
          name: 'askCat',
          body: innocent(
            'cat',
            'I see well in the dark. But I can’t fly!',
            'Not Cat. Cat can’t fly! Ring the bell to try again.',
          ),
        },
        {
          name: 'askParrot',
          body: innocent(
            'parrot',
            'I love flying. But I can’t see in the dark!',
            'Not Parrot. Parrot can’t see in the dark! Ring the bell to try again.',
          ),
        },
        {
          name: 'askOwl',
          body: [
            when(
              variable('naming'),
              [play('maryam', RIGHT), call('this', 'goToScene', ['found'])],
              [call('owl', 'say', ['Me? I was flying about all night. Why?'])],
            ),
          ],
        },
        {
          name: 'ringBell',
          body: [
            // Together, so a quick choice counts while the bell still rings.
            together(
              play('bell', BELL),
              when(
                both(variable('canFly'), variable('seesInTheDark')),
                [
                  set('naming', true),
                  call('maryam', 'say', ['We have both clues. Who has the lens? Choose!']),
                ],
                [call('maryam', 'say', ['Not yet! Look at the telescope and the lantern first.'])],
              ),
            ),
          ],
        },
      ],
      start: [
        // No shot: the scene's own camera is nearer than a wide shot of seven things would be, so each
        // is big enough for a small finger on a tablet.
        // Looking down a little lifts everybody above the captions.
        call('camera', 'turn', ['forward', 0.022], { duration: 0 }, 'f2-1'),
        call('maryam', 'say', ['Click or tap things for clues, and friends to talk.'], {}, 'f2-1'),
        call('maryam', 'say', ['Then ring the bell to say who has it!'], {}, 'f2-2'),
      ],
      listeners: choices,
      frames: [
        {
          name: 'f2-1',
          caption: 'Two clues and three friends. Click or tap them, or press 1 to 5.',
          shot: 'wide',
          seconds: 5,
          sketches: [
            { object: 'maryam', x: 0.08, y: 0.55, scale: 1.1 },
            { object: 'lantern', x: 0.22, y: 0.68, scale: 0.6 },
            { object: 'telescope', x: 0.36, y: 0.55, scale: 1.1 },
            { object: 'cat', x: 0.52, y: 0.65, scale: 0.7 },
            { object: 'parrot', x: 0.66, y: 0.65, scale: 0.7 },
            { object: 'owl', x: 0.8, y: 0.65, scale: 0.7 },
            { object: 'bell', x: 0.93, y: 0.66, scale: 0.6 },
          ],
        },
        {
          name: 'f2-2',
          caption: 'Ring the bell, or press 6, then choose who has the lens.',
          shot: 'wide',
          seconds: 8,
          sketches: [
            { object: 'maryam', x: 0.08, y: 0.55, scale: 1.1 },
            { object: 'cat', x: 0.52, y: 0.65, scale: 0.7 },
            { object: 'parrot', x: 0.66, y: 0.65, scale: 0.7 },
            { object: 'owl', x: 0.8, y: 0.65, scale: 0.7 },
            { object: 'bell', x: 0.93, y: 0.66, scale: 0.6 },
          ],
        },
      ],
      script: [
        { text: 'The viewer looks for clues and talks to Cat, Parrot and Owl.' },
        {
          character: 'Maryam',
          text: 'Click or tap things for clues, and friends to talk.',
          frame: 'f2-1',
        },
        { character: 'Maryam', text: 'Then ring the bell to say who has it!', frame: 'f2-2' },
      ],
    },
    {
      name: 'found',
      heading: 'Starfall Hill, night',
      arcPart: 'end',
      // The Moon's sky: dark, but with light enough to see everybody.
      backdrop: { template: 'moon', ground: 'grass' },
      objects: [
        ...hilltop,
        {
          name: 'star',
          model: backstageId('storystage/Prop/fireball'),
          class: 'Prop',
          at: [9, 4.6, 18],
          scale: 0.35,
        },
      ],
      start: [
        call('camera', 'frameShot', ['medium', 'owl'], { duration: 0 }, 'f3-1'),
        call('owl', 'say', ['It was me. Sorry! I can fly, and I see in the dark.'], {}, 'f3-1'),
        call('owl', 'say', ['I borrowed the lens to read my bedtime story.'], {}, 'f3-1'),
        call('camera', 'frameShot', ['wide', 'telescope, cat'], { duration: 0 }, 'f3-2'),
        call('maryam', 'say', ['Thank you, Owl. Next time, just ask!'], {}, 'f3-2'),
        together(
          call(
            'star',
            'move',
            ['right', 18],
            { duration: 4, animationStyle: 'beginAndEndAbruptly' },
            'f3-2',
          ),
          call('maryam', 'say', ['Look! A shooting star!'], {}, 'f3-2'),
        ),
        call('this', 'fadeToBlack', [], {}, 'f3-2'),
      ],
      frames: [
        {
          name: 'f3-1',
          caption: 'Owl had the lens.',
          shot: 'medium',
          seconds: 11,
          sketches: [{ object: 'owl', x: 0.5, y: 0.55, scale: 1.7 }],
        },
        {
          name: 'f3-2',
          caption: 'Everybody watches the shooting stars.',
          shot: 'wide',
          seconds: 8,
          sketches: [
            { object: 'maryam', x: 0.12, y: 0.58, scale: 1.1 },
            { object: 'telescope', x: 0.38, y: 0.58, scale: 1.1 },
            { object: 'cat', x: 0.55, y: 0.66, scale: 0.7 },
            { object: 'parrot', x: 0.7, y: 0.66, scale: 0.7 },
            { object: 'owl', x: 0.85, y: 0.66, scale: 0.7 },
          ],
        },
      ],
      script: [
        { text: 'Night. Owl gives back the lens.' },
        {
          character: 'Owl',
          text: 'It was me. Sorry! I can fly, and I see in the dark.',
          frame: 'f3-1',
        },
        { character: 'Owl', text: 'I borrowed the lens to read my bedtime story.', frame: 'f3-1' },
        { character: 'Maryam', text: 'Thank you, Owl. Next time, just ask!', frame: 'f3-2' },
        { character: 'Maryam', text: 'Look! A shooting star!', frame: 'f3-2' },
      ],
    },
  ],
};
